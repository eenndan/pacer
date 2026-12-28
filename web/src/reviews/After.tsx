// The lap after a review (WEB-220), against the one it was about: only where there is one (WEB-348).
import { useEffect, useRef, useState } from 'preact/hooks'
import { CompareCard } from '../community/CompareCard'
import { send, startThread } from '../community/api/messages'
import { resolve } from '../community/attach'
import { factsOf, type Facts as Pair } from '../community/facts'
import { lapsOf } from '../community/reader'
import type { Attached, ReviewRequest } from '../community/types'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'

const oops = (e: unknown) => void toast(lineOf(e), { bad: true })
/** What became of the corners. */
export default function After(props: { q: ReviewRequest }) {
  const { q } = props, [got, set] = useState<{ f: Pair; card: Attached } | null>(null), [busy, wait] = useState(false), key = useRef(requestKey()).current, after = q.after!
  useEffect(() => {
    let on = true
    void (async () => { const l = await lapsOf([q.lap.id, after.id]), was = l.get(q.lap.id), is = l.get(after.id); if (was && is) { const [f, card] = await Promise.all([factsOf(is, was), resolve({ kind: 'compare', a: is.id, b: was.id })]); if (on) set({ f, card }) } })().catch(() => {})
    return () => { on = false }
  }, [after.id])
  if (!got) return null
  const { f, card } = got, spoke = new Set(q.reviews.flatMap((v) => [v.first, ...v.notes.flatMap((n) => { const at = n.atM / q.lap.trace.lengthM; return f.compared.rows.find((r) => at >= r.enter - 0.01 && at <= r.exit + 0.01)?.n ?? [] })])), rows = f.compared.rows.filter((r) => spoke.has(r.n))
  const show = async () => {
    wait(true)
    try { const v = q.reviews[0]!, t = await startThread([v.by.handle]); await send(t.id, { key: key.of([t.id, after.id, q.id]), text: 'My next lap, after your review.', attach: { kind: 'compare', a: after.id, b: q.lap.id, ...(rows[0] ? { at: { atM: Math.round(rows[0].apex * q.lap.trace.lengthM) } } : {}) } }); key.forget(); location.hash = to.messages(t.id) } catch (e) { wait(false); oops(e) }
  }
  return (
    <section class="rb" aria-label="Before and after">
      <h2 class="k-head">The next lap</h2>
      <CompareCard of={card} />
      <ul>{rows.map((r) => { const even = Math.abs(r.dMs) < r.levelMs; return <li key={r.n}><b>C{r.n}</b><span class={even ? 'even' : r.dMs < 0 ? 'gain' : 'loss'}>{even ? 'Too close to tell' : `${(Math.abs(r.dMs) / 1000).toFixed(2)} s ${r.dMs < 0 ? 'quicker' : 'slower'}`}</span></li> })}</ul>
      {q.mine && q.reviews[0] ? <button type="button" class="k-btn wide" disabled={busy} onClick={() => void show()}><Icon name="paper-plane-tilt" size={20} />Show {q.reviews[0].by.name}</button> : null}
    </section>
  )
}
