// A review as the driver reads it (WEB-220): what to work on first, then a list to tick off, each note a moment that plays.
import { useEffect, useState } from 'preact/hooks'
import type { RefObject } from 'preact'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { factsOf, type Facts as Pair } from '../community/facts'
import { lapsOf, reader } from '../community/reader'
import { markHelped, noteDone, removeReview } from '../community/api/reviews'
import { send, startThread } from '../community/api/messages'
import type { Attached, Review, ReviewNote, ReviewRequest } from '../community/types'
import { api } from '../social/api'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { Voice } from '../talk/Voice'
import { ago, full } from '../messages/when'
import { Facts, Kind } from './Notes'
import type { StageHandle } from './Stage'
import { cornerAt, whoOf, type Laps } from './useLaps'

const oops = (e: unknown) => void toast(lineOf(e), { bad: true })
export function Answer(props: { q: ReviewRequest; v: Review; laps: Laps; lit: number | null; stage: RefObject<StageHandle>; /** One's own: it can be taken back. */ own?: boolean }) {
  const { q, v, laps } = props, mine = !!q.mine, [best, setBest] = useState<number | null>(null), todo = v.notes.filter((n) => n.kind === 'try'), done = todo.filter((n) => n.done).length
  // Who reviews may be the slower one: said by their best there, not hidden.
  useEffect(() => { void (import.meta.env.VITE_ONLINE ? reader({ author: v.by.id, track: q.lap.track.id, vehicleClass: q.lap.vehicleClass }) : reader()).then((r) => { const t = r.posts.filter((p) => p.author.id === v.by.id && p.track.id === q.lap.track.id && p.vehicleClass === q.lap.vehicleClass).map((p) => p.lapTimeS); setBest(t.length ? Math.min(...t) : null) }) }, [v.id])
  const tick = (n: ReviewNote) => {
    const c = cornerAt(laps, n.atM / laps.lengthM)
    void noteDone(n.id, !n.done).catch(oops)
    if (c) void api.tryCorner(q.lap.id, c.n, laps.rows.length, !n.done).catch(() => {})
  }
  const play = (n: ReviewNote) => { const c = cornerAt(laps, n.atM / laps.lengthM); if (c) props.stage.current?.play(c.n); else props.stage.current?.seek(n.atM / laps.lengthM) }
  const first = laps.rows.find((r) => r.n === v.first)
  return (
    <article class="ra">
      <header class="ra-by"><a href={to.user(v.by.handle)}><Avatar user={v.by} size={44} /></a><span><b>{v.by.name}</b><span class="k-meta">{v.sample ? 'Sample driver · ' : ''}{best !== null ? <>Best here <LapTime s={best} /> · </> : null}<time title={full(v.at)}>{ago(v.at)}</time></span></span>{props.own ? <button type="button" class="k-icon-btn ra-del" aria-label="Delete your review" title="Delete your review" onClick={() => void removeReview(v.id).then((undo) => toast('Review deleted', { action: { label: 'Undo', run: () => void undo().catch(oops) } }), oops)}><Icon name="trash" size={20} /></button> : null}</header>
      {v.spoken ? <Voice id={v.id} {...v.spoken} /> : null}
      <button type="button" class="ra-first" onClick={() => props.stage.current?.play(v.first)}><span class="ra-first-c">C{v.first}</span><span class="ra-first-w"><b>Work on this first</b>{v.summary ? <span>{v.summary}</span> : null}<Facts row={laps.vs ? first : undefined} who={whoOf(laps)} /></span><Icon name="play" size={24} fill /></button>
      <ol class="rn">
        {v.notes.map((n) => {
          const c = cornerAt(laps, n.atM / laps.lengthM)
          return (
            <li key={n.id} class={`rn-one ${n.done ? 'done' : ''} ${c && c.n === props.lit ? 'lit' : ''}`}>
              <button type="button" class="rn-at" aria-label={`Play ${c ? `C${c.n}` : 'this place'}`} onClick={() => play(n)}>{c ? `C${c.n}` : `${Math.round(n.atM)} m`}<Icon name="play" size={14} fill /></button>
              <div class="rn-what"><Kind of={n.kind} /><p>{n.text}</p><Facts row={laps.vs ? c : undefined} who={whoOf(laps)} /></div>
              {mine && n.kind === 'try' ? <button type="button" class="rn-tick" aria-pressed={!!n.done} onClick={() => tick(n)}><span>{n.done ? <Icon name="check" size={16} /> : null}</span>Tried</button> : null}
            </li>
          )
        })}
      </ol>
      {mine ? <footer class="ra-end">{todo.length ? <span class="k-meta">{done} of {todo.length} tried</span> : <span />}
        <button type="button" class={`k-btn ${v.helped ? 'on' : ''}`} aria-pressed={!!v.helped} onClick={() => void markHelped(v.id, !v.helped).then(() => { if (!v.helped) toast('Marked as helpful') }, oops)}><Icon name="heart" size={20} fill={!!v.helped} />{v.helped ? 'Helped' : 'This helped'}</button>
      </footer> : v.helped ? <p class="ra-helped"><Icon name="heart" size={16} fill />Helped {q.lap.author.name}</p> : null}
    </article>
  )
}

/** The lap that came after the review, against the one it was about: what became of the corners. */
export function After(props: { q: ReviewRequest }) {
  const { q } = props, [got, set] = useState<{ f: Pair; card: Attached } | null>(null), [busy, wait] = useState(false), after = q.after!
  useEffect(() => {
    let on = true
    void (async () => { const l = await lapsOf([q.lap.id, after.id]), was = l.get(q.lap.id), is = l.get(after.id); if (was && is) { const [f, card] = await Promise.all([factsOf(is, was), resolve({ kind: 'compare', a: is.id, b: was.id })]); if (on) set({ f, card }) } })().catch(() => {})
    return () => { on = false }
  }, [after.id])
  if (!got) return null
  const { f, card } = got, spoke = new Set(q.reviews.flatMap((v) => [v.first, ...v.notes.flatMap((n) => { const at = n.atM / q.lap.trace.lengthM; return f.compared.rows.find((r) => at >= r.enter - 0.01 && at <= r.exit + 0.01)?.n ?? [] })])), rows = f.compared.rows.filter((r) => spoke.has(r.n))
  const show = async () => {
    wait(true)
    try { const v = q.reviews[0]!, t = await startThread([v.by.handle]); await send(t.id, { text: 'My next lap, after your review.', attach: { kind: 'compare', a: after.id, b: q.lap.id, ...(rows[0] ? { at: { atM: Math.round(rows[0].apex * q.lap.trace.lengthM) } } : {}) } }); location.hash = to.messages(t.id) } catch (e) { wait(false); oops(e) }
  }
  return (
    <section class="rb" aria-label="Before and after">
      <h2 class="k-head">The next lap</h2>
      <CompareCard of={card} />
      <ul>{rows.map((r) => { const even = Math.abs(r.dMs) < r.levelMs; return <li key={r.n}><b>C{r.n}</b><span class={even ? 'even' : r.dMs < 0 ? 'gain' : 'loss'}>{even ? 'Level' : `${r.dMs < 0 ? '▲ −' : '▼ +'}${(Math.abs(r.dMs) / 1000).toFixed(2)} s`}</span></li> })}</ul>
      {q.mine && q.reviews[0] ? <button type="button" class="k-btn wide" disabled={busy} onClick={() => void show()}><Icon name="paper-plane-tilt" size={20} />Show {q.reviews[0].by.name}</button> : null}
    </section>
  )
}
