// The one thing to try at a corner (SRV-43): what the quicker of two laps did there that the other did not, as something to do, with its place on the
// track. Measured on that lap, not worked out by a model of the kart (refused: studio/docs/refused-2026-09.md §16), so whose it is stands beside it, and
// no gain is promised. Nothing where the loss, or what differs, is under what GPS can tell. Pure, no DOM; compare/check.ts holds it.
import { U, kmh } from '../app/format'
import { slower as by, differsAt, longerM, lossAt, lossesOf, lostCorners, nearer, signed, speedsAt } from './say'
import { type CompareAnswer, type CornerCard, partLevel } from './types'

const shownM = (m: number): number => Math.round(Math.abs(m) * U.m)
/** No GPS on one of the two there, or two laps that do not lie on one another. */
const blind = (a: CompareAnswer, c: CornerCard, me: number, them: number): boolean => { const p = a.parts[c.part]!; return !a.laps[me]!.real || !a.laps[them]!.real || [me, them].some((i) => a.spans[i]!.holes.some(([f, t]) => f < p.to && t > p.from)) }
/** ms that `me` loses to `them` there; null: level, ahead, no GPS on one of the two, or two laps that do not lie on one another. */
export function lostAt(a: CompareAnswer, c: CornerCard, me: number, them: number): number | null {
  const p = a.parts[c.part]!, ms = lossAt(a, c.part, me, them)
  if (blind(a, c, me, them)) return null
  return ms >= partLevel(p, me, them) && !backAt(a, c, me, them) ? ms : null
}
/** What is lost there is won back on the way out (say.ts `lostCorners`): ms of that way, under 0. A slower corner for a quicker way out is a line of its own, and no fault to mend. */
export const backAt = (a: CompareAnswer, c: CornerCard, me: number, them: number): number => (lossesOf(a, me, them).lose.some((r) => r.part === c.part) && !lostCorners(a, me, them).some((r) => r.part === c.part) ? lossAt(a, c.part + 1, me, them) : 0)
/** Why there is nothing to try at a corner that is not lost (`lostAt` null). */
export function noneAt(a: CompareAnswer, c: CornerCard, me: number, them: number): string {
  const p = a.parts[c.part]!, ms = lossAt(a, c.part, me, them)
  if (blind(a, c, me, them)) return 'GPS says nothing certain here.'
  const back = ms > 0 ? backAt(a, c, me, them) : 0
  if (back) return `A trade: ${signed(ms).slice(1)} s lost here, ${signed(-back).slice(1)} s won back on the way out.`
  return ms <= -partLevel(p, me, them) ? `You are ${signed(-ms).slice(1)} s quicker here.` : 'Level here, as far as GPS can tell.'
}
/** The same of all of them, where none is lost. */
export const noneIn = (a: CompareAnswer, me: number, them: number): string => (a.corners.every((c) => blind(a, c, me, them)) ? 'GPS says nothing certain of these two.' : 'No corner stands out, as far as GPS can tell.')
/** '': no one difference stands out. */
export function tryAt(a: CompareAnswer, c: CornerCard, me: number, them: number): string {
  if (lostAt(a, c, me, them) === null) return ''
  const d = differsAt(a, c, them, me), r = c.laps[them]!, f = c.laps[me]!, { onset } = speedsAt(a, c, them)
  const slowest = d.min > 0 ? `${by(r.min, f.min)} ${U.speed} more at the slowest point` : '', out = d.exit > 0 ? `${by(r.exit, f.exit)} ${U.speed} more at the exit` : ''
  const at = r.brakeM === null ? '' : `~${shownM(r.brakeM)} ${U.dist} before the apex`
  if (d.brakeM < 0) return `Brake ~${nearer(r.brakeM, f.brakeM)} ${U.dist} later: ${at}${onset === null ? '' : `, at ${kmh(onset)} ${U.speed}`}.`
  // Earlier is no gain by itself: only with the speed that came of it.
  if (d.brakeM > 0 && (slowest || out)) return `Brake ~${nearer(r.brakeM, f.brakeM)} ${U.dist} earlier: ${at}. Then ${slowest || out}.`
  // Both begin to brake at about one place, and one lets go sooner: that is what to do, and the speed is what comes of it (SRV-104).
  const longer = longerM(a, c, me, them)
  if (longer > 0 && (slowest || out)) return `Be done with the brakes ~${shownM(longer)} ${U.dist} sooner: ~${shownM(r.offM!)} ${U.dist} before the apex.`   // the debrief's words (app/lead.ts), and no more than that: a phone keeps two lines for it, in wide letters too, and the speed stands over it and in the list
  if (slowest) return `Carry ${slowest}: ${kmh(r.min)} ${U.speed}.`
  if (out) return `Carry ${out}: ${kmh(r.exit)} ${U.speed}.`
  return d.entry > 0 ? `Come in with ${by(r.entry, f.entry)} ${U.speed} more: ${kmh(r.entry)} ${U.speed}.` : ''
}
/** What my later lap does otherwise there than my earlier one, of the same things; '': nothing that GPS can tell. */
export function didAt(a: CompareAnswer, c: CornerCard, now: number, then: number): string {
  if (!a.laps[now]!.real || !a.laps[then]!.real) return ''
  const d = differsAt(a, c, now, then), n = c.laps[now]!, w = c.laps[then]!, said: string[] = []
  if (d.brakeM) said.push(`brake ~${nearer(n.brakeM, w.brakeM)} ${U.dist} ${d.brakeM < 0 ? 'later' : 'earlier'}`)
  if (d.min) said.push(`carry ${by(n.min, w.min)} ${U.speed} ${d.min > 0 ? 'more' : 'less'} at the slowest point`)
  else if (d.exit) said.push(`carry ${by(n.exit, w.exit)} ${U.speed} ${d.exit > 0 ? 'more' : 'less'} at the exit`)
  else if (d.entry && !d.brakeM) said.push(`come in with ${by(n.entry, w.entry)} ${U.speed} ${d.entry > 0 ? 'more' : 'less'}`)
  return said.length ? `You now ${said.join(' and ')}.` : ''
}
/** The corner to begin with: `wanted` where time is lost there, else the one that costs the most. */
export function startAt(a: CompareAnswer, me: number, them: number, wanted?: (c: CornerCard) => boolean): { c: CornerCard; ms: number } | null {
  const all = a.corners.flatMap((c) => { const ms = lostAt(a, c, me, them); return ms === null ? [] : [{ c, ms }] })
  return (wanted && all.find((x) => wanted(x.c))) || (all.sort((p, q) => q.ms - p.ms || p.c.part - q.c.part)[0] ?? null)
}
