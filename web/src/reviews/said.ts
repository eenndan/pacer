// What was advised last, asked for Home, and while a recording is read: the page after it keeps room for what came of it before that is known (SRV-96, SRV-97.31).
import { reviewRequest, reviews } from '../community/api/reviews'
import { whoReads } from '../community/reader'
import { lasts, type Last } from './last'

const REST = 5 * 6e4
let asked = 0, asks: Promise<void> | undefined   // whoever signs in begins with a new page
/** What a review says of its first corner, where that is sure without its lap: of several tips it is not known here which is of that corner. */
const wordsOf = (v: { notes: readonly { kind: string; text: string }[]; summary: string }): string => { const t = v.notes.filter((n) => n.kind === 'try'); return ((t.length === 1 && t[0]!.text) || v.summary).replace(/^(?:@\S+\s+)+/, '') }
/** Somebody was muted or blocked: their words stood on Home for five minutes more (SRV-98). */
export const askAnew = (): Promise<void> => (asks ?? Promise.resolve()).then(() => { asked = 0; return askSaid() })
export function askSaid(): Promise<void> {
  if (Date.now() - asked < REST) return Promise.resolve()
  return asks ??= (async () => {
    const who = await whoReads(); if (!who.me) return
    // The newest eight questions, once in a while: most who open Home have no coach.
    const of = (await reviews('mine')).items.flatMap((q) => q.reviews.filter((v) => !v.sample && !who.muted(v.by.id)).map((v) => ({ q, v, at: v.changed ?? v.at }))).sort((a, b) => b.at - a.at), x = of[0]
    await lasts.change('said', (was) => { const now: Last | undefined = x && { id: 'said', at: x.at, n: x.v.first, by: x.v.by.name.split(' ')[0]!, says: wordsOf(x.v), tone: 'even', against: '', track: x.q.lap.track.name, review: x.q.id }; return JSON.stringify(now) === JSON.stringify(was) ? was : now })
    // One that was taken back, or is of somebody the reader hears no more, is gone from here too. One further back than these is asked for by itself.
    const l = await lasts.get('last'); const is = (v: { id: string; by: { name: string } }): boolean => (l?.answer ? v.id === l.answer : v.by.name.split(' ')[0] === l?.by);   /* kept before the answer was: by whom */ if (l && !of.some((y) => y.q.id === l.review && is(y.v))) { const q = await reviewRequest(l.review).catch((e: { code?: string }) => (e.code === 'not-found' ? null : undefined)); if (q === null || (q && !q.reviews.some((v) => is(v) && !who.muted(v.by.id)))) await lasts.change('last', () => undefined) }
    asked = Date.now()
  })().catch((e) => console.warn('[last]', e)).finally(() => { asks = undefined })
}
