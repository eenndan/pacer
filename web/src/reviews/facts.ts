// What was measured in a corner, in words (WEB-220). Filled in by itself beside a note, and never typed: the lap reviewed against the other.
import { ASKED_MOST } from './limits'
import { U, apartM, hundredths, kmh, shownM } from '../app/format'
import type { Place } from '../community/types'
import type { Spot } from '../messages/places'
import type { LapPost } from '../social/contracts'
import { type CornerRow, differsIn } from '../social/learn'

export interface Fact { text: string; tone: 'loss' | 'gain' | 'even' }
export function factsIn(r: CornerRow): Fact[] {
  const out: Fact[] = [{ text: Math.abs(r.dMs) < r.levelMs ? 'Too close for GPS to tell' : `${hundredths(r.dMs)} s ${r.dMs > 0 ? 'slower' : 'quicker'}`, tone: Math.abs(r.dMs) < r.levelMs ? 'even' : r.dMs > 0 ? 'loss' : 'gain' }]
  const { a, b } = r, is = differsIn(r)
  if (is.brakeM) out.push({ text: `Brakes ~${apartM(a.brakeM, b.brakeM)} ${U.dist} ${is.brakeM > 0 ? 'earlier' : 'later'}`, tone: 'even' })
  else if (r.longer) out.push({ text: `On the brakes ~${shownM(r.longer)} ${U.dist} ${r.longer > 0 ? 'longer' : 'shorter'}`, tone: 'even' })
  for (const [k, where] of [['min', 'at the slowest point'], ['exit', 'on the way out'], ...(is.min * is.entry > 0 || is.exit * is.entry > 0 /* what came of it says it */ ? [] : [['entry', 'on the way in'] as const])] as const) {
    const d = Number(kmh(a[k])) - Number(kmh(b[k]))
    if (is[k]) out.push({ text: `${Math.abs(d)} ${U.speed} ${d < 0 ? 'slower' : 'quicker'} ${where}`, tone: 'even' })
  }
  return out
}
/** Words to begin a note with: a tap puts them in the field. Of what to do, only what was measured here: a pedal and the hands on the wheel are in no GPS (WEB-334). */
export function starters(r: CornerRow, kind: 'keep' | 'try' | 'question'): string[] {
  const is = differsIn(r), early = is.brakeM > 0, slow = is.min < 0, exit = is.exit < 0, won = -r.dMs >= r.levelMs
  if (kind === 'keep') return [...(is.min > 0 ? ['Good speed at the slowest point, keep it.'] : []), ...(is.exit > 0 ? ['Lovely exit.'] : []), ...(won ? ['Quicker here. This is how to take it.'] : []), 'Leave it as it is.'].slice(0, 3)
  if (kind === 'question') return [...(early ? ['What do you brake by here?'] : []), ...(slow ? ['Could you carry more speed in?'] : []), 'What do you look at here?', 'Is there a bump on this line?'].slice(0, 3)
  return [...(early ? ['Brake a little later.'] : []), ...(slow ? ['Keep more speed at the slowest point.'] : []), ...(exit ? ['Leave the corner with more speed.'] : []), ...(is.entry < 0 ? ['Come in with more speed.'] : []), ...(r.dMs >= r.levelMs ? ['Watch both laps here, side by side.'] : [])].slice(0, 3)
}
/** "Leave the corner 4 km/h quicker" names none.
 *  The corners words name, each once, as they come: "Why am I slow in turn 2?" (SRV-101); a tip does too, and a review's one line. */
export const namedAll = (text: string, has: readonly { n: number }[]): number[] => [...new Set([...text.replace(/\b(?:[ct](?=\d)|TURN|CORNER)/g, (x) => (x.length > 1 ? x.toLowerCase() : x.toUpperCase())).matchAll(/\b(?:[Tt]urn|[Cc]orner)\s*(\d{1,2})\b(?![.,]\d|\s*(?:km|kph|mph|m|metres?|meters?|s|seconds?|tenths?|laps?|times|%)(?![a-z]))|\b[CT](\d{1,2})\b/g)].map((m) => Number(m[1] ?? m[2])))].filter((n) => has.some((r) => r.n === n))
export const named = (ask: string, has: readonly { n: number }[]): number | undefined => namedAll(ask, has)[0]
/** Where a review says to begin, of what its writer said themselves (SRV-97.10): the corner they pressed; the only one their line names, if a tip of theirs stands there ("Turn 2 was perfect" is none); or the only one that has tips, and not by the page's choice. Else null, and it is asked. */
export function beginsAt(o: { chosen?: number; summary: string; tips: readonly { corner: number; said?: boolean }[] }, has: readonly { n: number }[]): number | null {
  const line = namedAll(o.summary, has), tips = [...new Set(o.tips.map((t) => t.corner))]
  if (o.chosen !== undefined) return o.chosen
  if (line.length) return line.length === 1 && tips.includes(line[0]!) ? line[0]! : null
  return tips.length === 1 && o.tips.some((t) => t.said) ? tips[0]! : null
}
/** Of a board, the quickest first: the first lap of another driver, if it is quicker than this one and not the one that lies beside it already. Pure. */
export function topOf(board: readonly LapPost[], lap: LapPost, vs: Pick<LapPost, 'id'> | null): { lap: LapPost; first: boolean } | null {
  const top = board.find((p) => p.author.id !== lap.author.id)
  return !top || top.id === vs?.id || top.lapTimeS >= lap.lapTimeS ? null : { lap: top, first: board[0] === top }
}
/** The corners of a stretch, so many at most as a request may name: those it lies over, or else the one it is a hair beside. */
export const cornersAt = (all: readonly Spot[], { atM, toM = atM }: Place): number[] => { const over = (by: number) => all.filter((s) => s.toM > atM - by && s.fromM < toM + by), hit = over(0); return (hit.length ? hit : over(5).slice(0, 1)).slice(0, ASKED_MOST).map((s) => s.n) }
/** In the id of a review that a comment was made into (Advice.tsx), before the comment's own and the corner. */
export const ADVICE = 'advice-'
