// What became of it (WEB-220): the asker's quickest lap since, against the one it was about, over the lap and in the corners that were named (SRV-97.8).
import { LANG } from '../kit/lang'
import { useEffect, useRef, useState } from 'preact/hooks'
import { send, startThread } from '../community/api/messages'
import { factsOf, type Facts as Pair } from '../community/facts'
import { lapsOf } from '../community/reader'
import type { ReviewRequest } from '../community/types'
import { lapLevel } from '../compare/level'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import type { LapPost } from '../social/contracts'
import { requestKey } from '../social/kept'
import { thanSaid } from '../social/quicker'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'

const oops = (e: unknown) => void toast(lineOf(e), { bad: true })
export default function After(props: { q: ReviewRequest }) {
  const { q } = props, [got, set] = useState<{ f: Pair; is: LapPost; was: LapPost } | null>(null), [busy, wait] = useState(false), key = useRef(requestKey()).current, after = q.after!
  useEffect(() => {
    let on = true
    void (async () => { const l = await lapsOf([q.lap.id, after.id]), was = l.get(q.lap.id), is = l.get(after.id); if (was && is) { const f = await factsOf(is, was); if (on) set({ f, is, was }) } })().catch(() => {})
    return () => { on = false }
  }, [after.id])
  if (!got) return null
  const { f, is, was } = got, at = (atM: number) => { const s = atM / q.lap.trace.lengthM; return f.compared.rows.find((r) => s >= r.enter - 0.01 && s <= r.exit + 0.01)?.n ?? [] }, /** What was advised before it was driven. */ gave = q.reviews.filter((v) => v.at < after.createdAt), firsts = [...new Set(gave.map((v) => v.first))]
  const spoke = [...new Set([...firsts, ...gave.flatMap((v) => v.notes.filter((n) => n.kind === 'try').flatMap((n) => at(n.atM)))])], rows = spoke.flatMap((n) => f.compared.rows.find((r) => r.n === n) ?? [])
  const show = async () => {
    wait(true)
    try { const v = gave.at(-1)!, t = await startThread([v.by.handle]); await send(t.id, { key: key.of([t.id, after.id, q.id]), text: 'My quickest since your review.', attach: { kind: 'compare', a: after.id, b: q.lap.id, ...(rows[0] ? { at: { atM: Math.round(rows[0].apex * q.lap.trace.lengthM) } } : {}) } }); key.forget(); location.hash = to.messages(t.id) } catch (e) { wait(false); oops(e) }
  }
  return (
    <section class="rb" aria-label="Did it work?">
      <h2 class="k-head">Did it work?</h2>
      <p>{q.mine ? 'Your' : `${q.lap.author.name}’s`} quickest here since, {is.droveOn ? 'on' : 'shared'} {new Date(is.droveOn ? `${is.droveOn}T12:00` : is.createdAt).toLocaleDateString(LANG, { day: 'numeric', month: 'short' })}: <b>{thanSaid(is.lapTimeS - was.lapTimeS, lapLevel(is, was))}</b> over the lap.</p>
      <ul>{rows.map((r) => { const even = Math.abs(r.dMs) < r.levelMs; return <li key={r.n}><b>C{r.n}</b><span class={even ? 'even' : r.dMs < 0 ? 'gain' : 'loss'}>{even ? 'Too close for GPS to tell' : `${(Math.abs(r.dMs) / 1000).toFixed(2)} s ${r.dMs < 0 ? 'quicker' : 'slower'}`}</span></li> })}</ul>
      {/* A lap a third of a second quicker over "C8: too close to tell" left three of three not knowing what that says of the advice. */}
      {rows.length && rows.every((r) => Math.abs(r.dMs) < r.levelMs) && was.lapTimeS - is.lapTimeS >= lapLevel(is, was) ? <p class="k-meta">So the time came from elsewhere on the lap, as far as GPS can tell.</p> : null}
      <div class="ra-end"><a class="k-btn" href={to.compare(was.id, is.id)}><Icon name="square-split-horizontal" size={20} />Compare the two</a>
        {q.mine && gave.length ? <button type="button" class="k-btn" disabled={busy} onClick={() => void show()}><Icon name="paper-plane-tilt" size={20} />Show it to {gave.at(-1)!.by.name}</button> : null}</div>
    </section>
  )
}
