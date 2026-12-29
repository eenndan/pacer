// The words of the card for the next session (WEB-334): what the driver changed at a corner, and how far the other one is still. "+0.358" and "Level" under
// it read as level with the other driver.
import { hundredths } from '../app/format'
import { atFraction } from '../social/maths'
import { type CompareAnswer, type CornerCard, partLevel } from './types'

/** My later lap (2) beside mine of then (1) and the other driver's (0) at a corner of `a`, s; null: not found. One lap beside one lap, so level is what
 *  Compare calls level for the same two (WEB-334.1): the limits between sessions (sameEdges.ts) are for the usual pass, the middle of many. `two`: my
 *  two by themselves, the earlier one first, as Compare opens them. Asked for where the track has no line of its own: a corner's edges are then those
 *  of the first lap, and by the other driver's one corner in twenty was a change here and level there, or the other way round. */
export function sinceAt(a: Pick<CompareAnswer, 'parts'>, c: CornerCard, two?: Pick<CompareAnswer, 'parts' | 'corners' | 'laps'> | null, warp?: readonly number[], /** 1: of the way out of it, where what was to be tried is lost (SRV-104.46). */ way: 0 | 1 = 0): { s: number; level: number; left: number; leftLevel: number; part: number } | null {
  const p = a.parts[c.part + way], at = two && warp ? atFraction(warp, c.apex) : 0, k = two ? two.corners.find((x) => x.left === c.left && at >= x.enter && at <= x.exit) : c
  const q = two ? k && two.parts[k.part + way] : p
  if (!k || !p || !q || (two && !two.laps[1]!.real)) return null
  const [then, now] = two ? [0, 1] : [1, 2]
  return { s: (q.ms[now]! - q.ms[then]!) / 1000, level: partLevel(q, then, now) / 1000, left: (p.ms[2]! - p.ms[0]!) / 1000, leftLevel: partLevel(p, 0, 2) / 1000, part: k.part + way }
}
const two = (s: number): string => hundredths(Math.round(1000 * s))
/** `s`: the later lap less the earlier one. */
export const change = (s: number, even: boolean): string => (even ? 'no change' : `${two(s)} s ${s < 0 ? 'quicker' : 'slower'}`)
/** `s`: the later lap less the other driver's, level under `level`. `was`: theirs was the quicker one before as well. */
export const toGo = (s: number, level: number, name: string, was: boolean): string =>
  Math.abs(s) < level ? `Level with ${name}` : s < 0 ? `${two(s)} s ahead of ${name}` : `${was ? 'Still ' : ''}${two(s)} s to ${name}`
