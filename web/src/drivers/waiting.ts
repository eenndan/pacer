// What waits for an answer, by whom, of what was read. Pure.
import type { Thread } from '../community/types'
import { asked } from '../messages/asked'
import type { Between } from '../messages/between'

/** A question that waited in the conversation `of` when a word went to several (still.ts). */
export interface Still { of: string; text: string; at: number }
/** What waits in a conversation: its last word, or what was asked before one that went to all; not where one's own review came after it. */
export function open(t: Thread, still: readonly Still[], two: readonly Between[]): { text: string; at: number } | null {
  const q = asked(t) ? t.last! : still.find((s) => s.of === t.id)
  return q && !two.some((x) => x.row.kind === 'review' && x.row.mine && x.who.id === t.people[0]?.id && x.at > q.at) ? q : null
}
export interface Open { of: string; says: string; text: string; href: string; at: number }
/** The oldest first. */
export const waiting = (two: readonly Between[], said: readonly Thread[], still: readonly Still[] = []): Open[] =>
  [...two.filter((x) => x.row.waits === 'me' && !x.row.sample).map((x): Open => ({ of: x.who.id, says: x.row.kind === 'duel' ? 'Challenges you' : 'Asks for your review', text: x.row.text, href: x.href, at: x.at })),
    ...said.flatMap((t): Open[] => { const q = open(t, still, two), of = t.people[0]?.id; return q && of ? [{ of, says: 'Asked you', text: q.text, href: `#/messages/${t.id}`, at: q.at }] : [] })].sort((a, b) => a.at - b.at)
