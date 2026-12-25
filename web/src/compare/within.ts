// What is told of the inside of a corner (WEB-335): which third of it the time goes in, and which of two laps that brake at one place brakes longer.
// The limits are measured on laps whose truth is known (insideTruth.ts, held by `check -- inside`; web/docs/next/compare.md §9.7). Pure, no DOM.
import { differsAt, lossAt } from './say'
import { type CompareAnswer, type CornerCard, type Third, SLOW_MS, partLevel } from './types'

/** Under this many ms a third is level, by the worse lap's clock (steady.ts). Past the end of a row nothing is told of thirds: with 0.2 s lost in one of
 *  them, another was named in more than one case of twenty. */
const THIRD = { corner: [110, 150], slow: [150, 210] } as const
/** Nearer than this, metres, two ends of braking are one place; and the clocks it was measured for. */
export const LONGER_M = 10
const LONGER_CLOCKS = 3

const worst = (a: CompareAnswer, i: number, j: number) => Math.max(a.unsteady[i] ?? 0, a.unsteady[j] ?? 0)
const blind = (a: CompareAnswer, i: number, j: number, from: number, to: number) => [i, j].some((k) => a.spans[k]!.holes.some(([p, q]) => p < to && q > from))
export interface Inside { ms: Third; level: number; /** The third most of the corner's time went in; null: it is level, or none stands out. */ most: 0 | 1 | 2 | null }
/** Slower than the reference in each third, ms: they add up to the corner's own. null: GPS can't tell thirds here. */
export function insideOf(a: CompareAnswer, c: CornerCard, focus: number, ref = 0): Inside | null {
  const f = c.thirds[focus], r = c.thirds[ref], level: number | undefined = THIRD[Math.min(c.laps[focus]!.min, c.laps[ref]!.min) < SLOW_MS ? 'slow' : 'corner'][worst(a, focus, ref)]
  if (!f || !r || !level || blind(a, focus, ref, c.enter, c.exit)) return null
  const ms: Third = [f[0] - r[0], f[1] - r[1], f[2] - r[2]], by = lossAt(a, c.part, focus, ref), most = ([0, 1, 2] as const).reduce((p, q) => (Math.sign(by) * (ms[q] - ms[p]) > 0 ? q : p))
  return { ms, level, most: Math.abs(by) >= partLevel(a.parts[c.part]!, focus, ref) && Math.sign(by) * ms[most] >= level ? most : null }
}
/** Hundredths of a second that add up to the corner's, as it is printed. */
export function hundredths(ms: Third): Third {
  const at = (v: number) => Math.sign(v) * Math.round(Math.abs(v) / 10), a = at(ms[0]), b = at(ms[0] + ms[1]), c = at(ms[0] + ms[1] + ms[2])
  return [a, b - a, c - b]
}
/** Metres that the focus lap brakes on for after the reference has stopped (under 0: the other way round), where both begin at about one place; 0: not told. */
export function longerM(a: CompareAnswer, c: CornerCard, focus: number, ref = 0): number {
  const f = c.laps[focus]!, r = c.laps[ref]!
  if (f.brakeM === null || r.brakeM === null || f.offM === null || r.offM === null || worst(a, focus, ref) >= LONGER_CLOCKS || differsAt(a, c, focus, ref).brakeM) return 0
  if (blind(a, focus, ref, c.apex - Math.max(f.brakeM, r.brakeM) / a.laps[0]!.lap.lengthM, c.apex)) return 0
  const by = r.offM - f.offM
  return Math.abs(by) >= LONGER_M ? by : 0
}
