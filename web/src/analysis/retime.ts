// WEB-154: the start/finish line moved. What of a recording does not hang on that line (its fixes, clock, GPS lag, g-meter and
// brake threshold) is never measured again, as on the desktop (Session.set_timing_lines): the Session keeps the few results of
// the IMU that the laps cut anew still read, and analysis/index.ts `recut` works them out from there.

import type { AxisCheck, CrossCheck, GMeter } from './gmeter'
import type { LagMeasure } from './lag'

type Line = readonly number[]
/** The gyro's yaw rate, ~200 a second: its stamps run evenly within a payload, so the bends alone are kept, [index, t, …]. */
export interface KeptYaw { at: Float64Array; yaw: Float32Array }
export interface Kept {
  lag: LagMeasure | null
  cross: CrossCheck | null
  coverage: GMeter['coverage']
  axis: AxisCheck | null
  yaw?: KeptYaw
}

const BEND_S = 1e-6
export function packYaw({ t, yaw }: { t: Float64Array; yaw: Float64Array }): KeptYaw {
  const at = [0, t[0]!], n = t.length
  for (let i = 0, j = 2, step = t[1]! - t[0]!; j < n; j++) {
    if (Math.abs(t[i]! + step * (j - i) - t[j]!) <= BEND_S) continue
    i = j - 1
    step = t[j]! - t[i]!
    at.push(i, t[i]!)
  }
  at.push(n - 1, t[n - 1]!)
  return { at: Float64Array.from(at), yaw: Float32Array.from(yaw) }
}
export function unpackYaw({ at, yaw }: KeptYaw): { t: Float64Array; yaw: Float64Array } {
  const t = new Float64Array(yaw.length)
  for (let k = 0; k + 3 < at.length; k += 2) {
    const i = at[k]!, j = at[k + 2]!, a = at[k + 1]!, step = (at[k + 3]! - a) / (j - i || 1)
    for (let m = i; m <= j; m++) t[m] = a + step * (m - i)
  }
  return { t, yaw: Float64Array.from(yaw) }
}

/** The larger of the two ends' distances, m. */
export const spread = (a: Line, b: Line): number => Math.max(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!), Math.hypot(a[2]! - b[2]!, a[3]! - b[3]!))
/** Session._start_line_matches: the line is still the loader's, to 1 m at both ends (_LINE_MATCH_TOL_M). */
export const near = (a: Line, b: Line): boolean => spread(a, b) <= 1.0
/** central_view._start_seg_moved: an edit that moved the line, whichever way round it is read; only that confirms the timing. */
export const startMoved = (a: Line, b: Line): boolean => Math.min(spread(a, b), spread(a, [b[2]!, b[3]!, b[0]!, b[1]!])) > 0.05

/** One entry of the undo stack (Session.push_timing_history): the lines before an edit. */
export interface TimingState<L extends Line = Line> { line: L; confirmed: boolean; sectors: L[]; /** SRV-100: Session.out. */ out?: readonly number[] | undefined }
const DEPTH = 32
/** ...pushed before an edit, unless what stands has no lap: that is not worth going back to, and one undo then takes back the
 *  edit that emptied the recording (CentralView._on_lines). A revert always pushes. */
export function pushState<L extends Line>(stack: TimingState<L>[], state: TimingState<L>, hasLap: boolean): void {
  if (hasLap && stack.push(state) > DEPTH) stack.shift()
}

/** central_view.undo_summary, as the map's plate prints it. */
export function undoLine(startMoved: boolean, sectorDelta: number): string {
  const n = Math.abs(sectorDelta), lines = `${n} sector line${n === 1 ? '' : 's'}`
  return startMoved ? `Reverted the last ${sectorDelta ? 'timing' : 'start/finish'}-line edit.`
    : sectorDelta > 0 ? `Put back ${lines}.` : sectorDelta ? `Removed ${lines}.` : 'Reverted the last timing-line edit.'
}
/** central_view._same_laps: the same numbers, each start and end within _SAME_LAP_S. */
export const sameLaps = (a: readonly { n: number; startT: number; endT: number }[], b: typeof a): boolean =>
  a.length === b.length && a.every((l, k) => l.n === b[k]!.n && Math.abs(l.startT - b[k]!.startT) <= 1e-4 && Math.abs(l.endT - b[k]!.endT) <= 1e-4)
