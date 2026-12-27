// What is told of the inside of a corner (WEB-335): which third of it the time goes in, and which of two laps that brake at one place brakes longer.
// The limits are measured on laps whose truth is known (insideTruth.ts, held by `check -- inside`; web/docs/next/compare.md §9.7). Pure, no DOM.
import { type CompareAnswer, type CornerCard, type Third, SLOW_MS } from './types'

export { LONGER_M, longerM } from './say'   // the list, the headline and what to try begin with it

/** Under this many ms a third is level, by the worse lap's clock (steady.ts). By a poorer clock, and in a slow corner by any, nothing is told of thirds: with
 *  0.2 s lost in one of them, another was told in more than one case of twenty. */
const THIRD_MS = [110, 150] as const

const worst = (a: CompareAnswer, i: number, j: number) => Math.max(a.unsteady[i] ?? 0, a.unsteady[j] ?? 0)
const blind = (a: CompareAnswer, i: number, j: number, from: number, to: number) => [i, j].some((k) => a.spans[k]!.holes.some(([p, q]) => p < to && q > from))
export interface Inside { ms: Third; level: number }
/** Slower than the reference in each third, ms: they add up to the corner's own. null: GPS can't tell thirds here. */
export function insideOf(a: CompareAnswer, c: CornerCard, focus: number, ref = 0): Inside | null {
  const f = c.thirds[focus], r = c.thirds[ref], level: number | undefined = Math.min(c.laps[focus]!.min, c.laps[ref]!.min) < SLOW_MS ? undefined : THIRD_MS[worst(a, focus, ref)]
  if (!f || !r || !level || blind(a, focus, ref, c.enter, c.exit)) return null
  return { ms: [f[0] - r[0], f[1] - r[1], f[2] - r[2]], level }
}
/** The thirds that are not level, by their place: those the page colours. */
export const told = ({ ms, level }: Inside): number[] => [0, 1, 2].filter((i) => Math.abs(ms[i]!) >= level)
/** Hundredths of a second that add up to the corner's, as it is printed. */
export function hundredths(ms: Third): Third {
  const at = (v: number) => Math.sign(v) * Math.round(Math.abs(v) / 10), a = at(ms[0]), b = at(ms[0] + ms[1]), c = at(ms[0] + ms[1] + ms[2])
  return [a, b - a, c - b]
}
