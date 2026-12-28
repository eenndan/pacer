// What waits for an answer, by whom, of what was read. Pure.
import type { Thread } from '../community/types'
import { asked } from '../messages/asked'
import type { Between } from '../messages/between'

/** A question that waited when a word went to several: `word` is that one's id. */
export interface Still { id: string; word: string; text: string; at: number }
/** What waits in a conversation: its last word, or what was asked before one that went to all. */
export const open = (t: Thread, still: readonly Still[]): { text: string; at: number } | null => (asked(t) ? t.last : still.find((s) => s.id === t.id && s.word === t.last?.id) ?? null)
export interface Open { of: string; says: string; text: string; href: string; at: number }
/** The oldest first. One's own review said it, where it came after the question. */
export function waiting(two: readonly Between[], said: readonly Thread[], still: readonly Still[] = []): Open[] {
  const told = (id: string, at: number) => two.some((x) => x.row.kind === 'review' && x.row.mine && x.who.id === id && x.at > at)
  return [...two.filter((x) => x.row.waits === 'me' && !x.row.sample).map((x): Open => ({ of: x.who.id, says: x.row.kind === 'duel' ? 'Challenges you' : 'Asks for your review', text: x.row.text, href: x.href, at: x.at })),
    ...said.flatMap((t): Open[] => { const q = open(t, still), of = t.people[0]?.id; return q && of && !told(of, q.at) ? [{ of, says: 'Asked you', text: q.text, href: `#/messages/${t.id}`, at: q.at }] : [] })].sort((a, b) => a.at - b.at)
}
