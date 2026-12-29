// The one thing that was advised last, on Home (SRV-97.31): what came of it, once it was driven; and what is advised for next time as soon as something is. The driver of five track days came upon neither: "nothing I saw led me to it".
import { useEffect } from 'preact/hooks'
import { useLive } from '../community/use'
import { whoReads } from '../community/reader'
import { reviewRequest, reviews } from '../community/api/reviews'
import { Icon } from '../kit/Icon'
import { to } from '../social/routes'
import { LAST, lasts, type Last } from './last'

/** Longer ago it is no news, and the list has it. */
const DAYS = 45, REST = 5 * 6e4
let asked = 0   // whoever signs in begins with a new page
/** What a review says of its first corner, where that is sure without its lap: of several tips it is not known here which is of that corner. */
const wordsOf = (v: { notes: readonly { kind: string; text: string }[]; summary: string }): string => { const t = v.notes.filter((n) => n.kind === 'try'); return ((t.length === 1 && t[0]!.text) || v.summary).replace(/^(?:@\S+\s+)+/, '') }
export default function LastSaid({ kept }: { /** When a corner was last put on the card for next time: that is newer, and stands there by itself. */ kept: number }) {
  const all = useLive(() => lasts.list(), [], [LAST]).data
  useEffect(() => {
    if (Date.now() - asked < REST) return
    void (async () => {
      const who = await whoReads(); if (!who.me) return
      // The newest eight questions, once in a while: most who open Home have no coach.
      const of = (await reviews('mine')).items.flatMap((q) => q.reviews.filter((v) => !v.sample && !who.muted(v.by.id)).map((v) => ({ q, v, at: v.changed ?? v.at }))).sort((a, b) => b.at - a.at), x = of[0]
      await lasts.change('said', (was) => { const now: Last | undefined = x && { id: 'said', at: x.at, n: x.v.first, by: x.v.by.name.split(' ')[0]!, says: wordsOf(x.v), tone: 'even', against: '', track: x.q.lap.track.name, review: x.q.id }; return JSON.stringify(now) === JSON.stringify(was) ? was : now })
      // One that was taken back, or is of somebody the reader hears no more, is gone from here too. One further back than these is asked for by itself.
      const l = await lasts.get('last'); if (l && !of.some((y) => y.q.id === l.review)) { const q = await reviewRequest(l.review).catch((e: { code?: string }) => (e.code === 'not-found' ? null : undefined)); if (q === null || (q && !q.reviews.some((v) => !who.muted(v.by.id)))) await lasts.change('last', () => undefined) }
      asked = Date.now()
    })().catch((e) => console.warn('[last]', e))
  }, [])
  const x = all?.filter((l) => l.at > Date.now() - DAYS * 864e5).sort((a, b) => b.at - a.at)[0]
  if (!x || x.at < kept) return null
  return x.id === 'said' ? <a class="fd-open" href={to.review(x.review)}><Icon name="steering-wheel" size={20} /><span class="fd-kept"><span><b>C{x.n}</b> next time at {x.track}</span>{x.says ? <small class="fd-two">{x.by}: {x.says}</small> : null}</span><Icon name="caret-right" size={16} /></a>
    : <a class="fd-open" href="#/me?progress"><Icon name="chart-line" size={20} /><span class="fd-kept"><span>What {x.by} said for <b>C{x.n}</b>: <b class={x.tone}>{x.says}</b></span>{x.against ? <small>{x.against}</small> : null}</span><Icon name="caret-right" size={16} /></a>
}
