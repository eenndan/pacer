// The ideal lap (WEB-32): the TypeScript port of studio/corner_model.py SegmentBests (built by
// CornerModel.segment_bests) and the gaps the desktop prints off it (Session.ideal_gap,
// stats_ideal.IdealSection, coaching.ideal_gap_s).
//
// The ideal is the CORNER/STRAIGHT PARTITION composite: per segment of the 2N+1-piece partition
// (S/F → C1, C1, C1 → C2, …, CN → finish), the quickest time any clean lap drove it in, summed. A
// lap may donate a segment only where it drove a comparable piece of track (its projected span
// within MAX_DONOR_SPAN_DEV of the expected one) and, where any lap can, where both of the
// segment's edges were matched on track. A reference target, not a lap anyone drove; it is an
// order statistic, so it falls with lap count (IdealSample) — the page states the sample.

import type { LapSegments } from './corners'

/** corner_model.POINT_SPAN_M: a reference segment this short is a point, admitted on every lap. */
export const POINT_SPAN_M = 0.5
/** corner_model.MAX_DONOR_SPAN_DEV: how far a lap's segment span may sit from the expected one. */
export const MAX_DONOR_SPAN_DEV = 0.05

export interface SegmentBests {
  cids: number[]
  lapIds: number[]                 // the laps that contributed a row (0-based ids)
  times: Float64Array[]            // per lap of lapIds, its 2N+1 segment times
  admitted: boolean[][]
  resolved: boolean[][]
  bests: number[]
  donors: (number | null)[]
  total: number
  /** WEB-93: per segment [enter, exit] on its donor's own odometer, m (SegmentBests.donor_span). */
  donorSpan: [number, number][]
}

/** CornerModel.lap_segment_resolved: piece j is resolved iff partition edges j and j+1 both were
 *  (the two end pieces are bounded by the timing line, matched by definition). */
export function segmentResolved(edgeOk: boolean[]): boolean[] {
  const out: boolean[] = []
  for (let j = 0; j <= edgeOk.length; j++) out.push((j === 0 || edgeOk[j - 1]) && (j === edgeOk.length || edgeOk[j]))
  return out
}

/** CornerModel.segment_bests over the clean laps (`_clean_lap_ids`: the consistency laps, the best
 *  lap appended when it is not one), each with its partition; null with no corner partition. */
export function segmentBests(cids: number[], refEdges: number[], totalRef: number, laps: number[],
  seg: (id: number) => LapSegments | undefined): SegmentBests | null {
  if (!cids.length) return null
  const nSeg = refEdges.length - 1
  const refSpan = refEdges.slice(1).map((e, j) => e - refEdges[j])
  const isPoint = refSpan.map((v) => v <= POINT_SPAN_M)
  const lapIds: number[] = [], times: Float64Array[] = [], spans: Float64Array[] = [], admitted: boolean[][] = [], resolved: boolean[][] = []
  for (const id of laps) {
    const s = seg(id)
    if (!s) continue
    const totalLap = s.totalLap
    const expected = refSpan.map((v) => totalRef > 0 ? v * (totalLap / totalRef) : v)
    lapIds.push(id)
    times.push(s.times)
    spans.push(s.spans)
    admitted.push(expected.map((e, j) => isPoint[j] || Math.abs(s.spans[j] - e) <= MAX_DONOR_SPAN_DEV * e))
    resolved.push(segmentResolved(s.edgeOk))
  }
  if (!lapIds.length) return null
  // A segment no lap was admitted to admits every lap; one no admitted lap resolved lets every
  // admitted lap donate (the desktop's two fallbacks, in its order).
  for (let j = 0; j < nSeg; j++) if (!admitted.some((a) => a[j])) for (const a of admitted) a[j] = true
  const bests: number[] = [], donors: (number | null)[] = [], donorSpan: [number, number][] = []
  for (let j = 0; j < nSeg; j++) {
    let may = admitted.map((a, i) => a[j] && resolved[i][j])
    if (!may.some(Boolean)) may = admitted.map((a) => a[j])
    let best = Infinity, arg = 0
    for (let i = 0; i < lapIds.length; i++) {
      const v = may[i] ? times[i][j] : Infinity
      if (v < best) { best = v; arg = i }
    }
    bests.push(best)
    donors.push(best <= 0 ? null : lapIds[arg])
    let lo = 0   // the lap's edges are its spans' running sum
    for (let k = 0; k < j; k++) lo += spans[arg][k]
    donorSpan.push(best <= 0 ? [0, 0] : [lo, lo + spans[arg][j]])
  }
  let total = 0
  for (const b of bests) total += b
  return { cids, lapIds, times, admitted, resolved, bests, donors, total, donorSpan }
}

/** SegmentBests.donor_ids */
export function donorIds(sb: SegmentBests): number[] {
  return [...new Set(sb.donors.filter((d): d is number => d !== null))].sort((a, b) => a - b)
}

// --- printing: the desktop's printed-gap rule (_signal.printed_ms, ms_text) ---------------------

/** `x` to `d` decimals as Python's f"{x:.{d}f}" prints it: correctly rounded on the double's exact
 *  value, an exact tie to even (JavaScript's toFixed takes a tie up: 0.125 → "0.13", Python "0.12"). */
export function pyFixed(x: number, d: number): string {
  if (!Number.isFinite(x)) return String(x)
  // A double in the ranges printed here is exact in 100 places (its expansion is finite).
  const exact = Math.abs(x).toFixed(100)
  const dot = exact.indexOf('.')
  const tail = exact.slice(dot + 1 + d)
  let k = BigInt(exact.slice(0, dot) + exact.slice(dot + 1, dot + 1 + d))
  if (tail[0] > '5' || (tail[0] === '5' && (/[1-9]/.test(tail.slice(1)) || k % 2n === 1n))) k += 1n
  let digits = k.toString().padStart(d + 1, '0')
  if (d > 0) digits = `${digits.slice(0, -d)}.${digits.slice(-d)}`
  return (x < 0 || Object.is(x, -0) ? '-' : '') + digits
}

/** _signal.printed_ms: the whole milliseconds a lap time PRINTS as (its {s:06.3f} rounding). */
export function printedMs(seconds: number): number {
  const sec = seconds % 60   // Python's divmod remainder (fmod, exact) for a positive time
  const m = Math.round((seconds - sec) / 60)
  return m * 60000 + Math.round(Number(pyFixed(sec, 3)) * 1000)
}

/** _signal.ms_text: |ms| as seconds to `decimals` places, rounded on the integer, half away. */
export function msText(ms: number, decimals: number): string {
  const q = Math.abs(Math.trunc(ms))
  if (decimals >= 3) return `${Math.trunc(q / 1000)}.${String(q % 1000).padStart(3, '0')}` + '0'.repeat(decimals - 3)
  const step = 10 ** (3 - decimals)
  let units = Math.trunc(q / step)
  const rem = q - units * step
  if (2 * rem >= step) units += 1
  if (decimals === 0) return String(units)
  const p = 10 ** decimals
  return `${Math.trunc(units / p)}.${String(units % p).padStart(decimals, '0')}`
}

/** Session.ideal_gap: a lap's gap to the ideal as the difference of the two printed times, ms. */
export function idealGapMs(lapS: number, idealS: number): number {
  return printedMs(lapS) - printedMs(idealS)
}
