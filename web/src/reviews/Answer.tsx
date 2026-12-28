// A review as the driver reads it (WEB-220): what to work on first, then a list to tick off, each note a moment that plays.
import { useEffect, useState } from 'preact/hooks'
import type { RefObject } from 'preact'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { asMe } from '../community/asMe'
import { reader } from '../community/reader'
import { byFile } from '../friends/names'
import { markHelped, noteDone, removeReview } from '../community/api/reviews'
import type { Review, ReviewNote, ReviewRequest } from '../community/types'
import { api } from '../social/api'
import { Dots } from '../social/Dots'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { Voice } from '../talk/Voice'
import { ago, full } from '../messages/when'
import { Facts, Kind, placed } from './Notes'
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
      <header class="ra-by"><a href={to.user(v.by.handle)} aria-label={v.by.name}><Avatar user={v.by} size={44} /></a><span><b>{v.by.name}</b><span class="k-meta">{v.sample ? 'Sample driver · ' : ''}{best !== null ? <>Best here <LapTime s={best} /> · </> : null}<time title={full(v.at)}>{ago(v.at)}</time></span></span>{props.own ? <button type="button" class="k-icon-btn ra-del" aria-label="Delete your review" title="Delete your review" onClick={() => void removeReview(v.id).then((undo) => toast('Review deleted', { action: { label: 'Undo', run: () => void undo().catch(oops) } }), oops)}><Icon name="trash" size={20} /></button> : <Dots user={v.by} thing={{ kind: 'review', id: v.id }} />}</header>
      {v.spoken ? <Voice id={v.id} {...v.spoken} /> : null}
      <button type="button" class="ra-first" onClick={() => props.stage.current?.play(v.first)}><span class="ra-first-c">C{v.first}</span><span class="ra-first-w"><b>Work on this first</b>{v.summary ? <span>{v.summary}</span> : null}<Facts row={q.vs ? first : undefined} who={whoOf(laps)} /></span><Icon name="play" size={24} fill /></button>
      <ol class="rn">
        {v.notes.map((n) => {
          const c = cornerAt(laps, n.atM / laps.lengthM)
          return (
            <li key={n.id} class={`rn-one ${n.done ? 'done' : ''} ${c && c.n === props.lit ? 'lit' : ''}`}>
              <button type="button" class="rn-at" aria-label={`Play ${c ? `C${c.n}` : 'this place'}`} onClick={() => play(n)}>{placed(n.atM, c, laps.lengthM)}<Icon name="play" size={14} fill /></button>
              <div class="rn-what"><Kind of={n.kind} /><p>{n.text}</p><Facts row={q.vs ? c : undefined} who={whoOf(laps)} /></div>
              {mine && n.kind === 'try' ? <button type="button" class="rn-tick" aria-pressed={!!n.done} onClick={() => tick(n)}><span>{n.done ? <Icon name="check" size={16} /> : null}</span>Tried</button> : null}
            </li>
          )
        })}
      </ol>
      {mine && !byFile(v.by) ? <button type="button" class="k-btn wide" onClick={(e) => void asMe(e.currentTarget, () => import('../community/api/messages').then((m) => m.startThread([v.by.handle])).then((t) => { location.hash = to.messages(t.id) }, oops))}><Icon name="paper-plane-tilt" size={20} />Write to {v.by.name.split(' ')[0]}</button> : null}
      {mine ? <footer class="ra-end">{todo.length ? <span class="k-meta">{done} of {todo.length} tried</span> : <span />}
        <button type="button" class={`k-btn ${v.helped ? 'on' : ''}`} aria-pressed={!!v.helped} onClick={() => void markHelped(v.id, !v.helped).then(() => { if (!v.helped) toast('Marked as helpful') }, oops)}><Icon name="heart" size={20} fill={!!v.helped} />{v.helped ? 'Helped' : 'This helped'}</button>
      </footer> : v.helped ? <p class="ra-helped"><Icon name="heart" size={16} fill />Helped {q.lap.author.name}</p> : null}
    </article>
  )
}
