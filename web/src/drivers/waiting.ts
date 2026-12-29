// What waits for an answer, by whom, of what was read. Pure.
import type { ReviewRequest, Thread, User } from '../community/types'
import { asked } from '../messages/asked'
import type { Between } from '../messages/between'

/** A question that waited in the conversation `of` when a word went to several (still.ts). */
export interface Still { of: string; text: string; at: number }
/** What waits in a conversation: its last word, or what was asked before one that went to all; not where one's own review came after it. */
export function open(t: Thread, still: readonly Still[], two: readonly Between[]): { text: string; at: number } | null {
  const q = asked(t) ? t.last! : still.find((s) => s.of === t.id)
  return q && !two.some((x) => x.row.kind === 'review' && x.row.mine && x.who.id === t.people[0]?.id && x.at > q.at) ? q : null
}
export interface Open { of: string; who: User; says: string; text: string; href: string; at: number; /** A question inside a review: which, and of what request. */ note?: { id: string; q: string } }
/** The oldest first. */
export const waiting = (two: readonly Between[], said: readonly Thread[], still: readonly Still[] = []): Open[] =>
  [...two.filter((x) => x.row.waits === 'me' && !x.row.sample).map((x): Open => ({ of: x.who.id, who: x.who, says: x.row.kind === 'duel' ? 'Challenges you' : 'Asks for your review', text: x.row.text, href: x.href, at: x.at })),
    ...said.flatMap((t): Open[] => { const q = open(t, still, two), of = t.people[0]?.id; return q && of ? [{ of, who: t.people[0]!, says: 'Asked you', text: q.text, href: `#/messages/${t.id}`, at: q.at }] : [] })].sort((a, b) => a.at - b.at)
/** A month: an older question was answered at the track, or is about a corner that is driven otherwise by now. */
const FRESH = 30 * 864e5
/** What a reviewer asked in their review of one's own lap, and was not told yet; of each reviewer the newest one alone. The oldest first. `left`: one is open that is not among them. */
export function askedBack(mine: readonly ReviewRequest[], now: number, muted: (id: string) => boolean = () => false): { all: Open[]; left: boolean } {
  const all = mine.flatMap((q) => q.reviews.filter((v) => !v.sample).map((v) => ({ q, v }))).sort((a, b) => b.v.at - a.v.at)
  const open = all.flatMap(({ q, v }, i) => v.notes.filter((n) => n.kind === 'question' && !n.done).map((n) => ({ q, v, n, on: now - v.at < FRESH && all.findIndex((x) => x.v.by.id === v.by.id) === i && !muted(v.by.id) })))
  return { left: open.some((x) => !x.on), all: open.filter((x) => x.on).map(({ q, v, n }): Open => ({ of: v.by.id, who: v.by, says: 'Asks you in their review', text: n.text, href: `#/review/${q.id}`, at: v.at, note: { id: n.id, q: q.id } })).reverse() }
}
