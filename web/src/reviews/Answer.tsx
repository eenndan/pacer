// A review as the driver reads it (WEB-220, SRV-97.8): what to work on first, in the words of whoever wrote it, then the rest, each note a moment that plays.
import { useEffect, useState } from 'preact/hooks'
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
import { Later, lineOf } from '../social/ui'
import { ago, full } from '../messages/when'
import { Facts, Kind, placed } from './Notes'
import { changing, forget } from './drafts'
import { useQuickest, whomSaid } from './quickest'
import { cornerAt, whoOf, type Laps } from './useLaps'

const oops = (e: unknown) => void toast(lineOf(e), { bad: true }), keep = () => import('./Keep'), voice = () => import('../talk/Voice').then((m) => ({ default: m.Voice }))
export interface AnswerProps { q: ReviewRequest; v: Review; laps: Laps; /** The laps are not there yet: the words do not wait for them. */ late?: boolean; lit: number | null; /** A corner on the films, or a place on the lap that is in none. */ onPlay: (at: { corner: number } | { f: number; id: string }) => void; /** One's own: it can be taken back. */ own?: boolean; /** To put it right. */ onChange?: () => void }
const cornerOf = (n: ReviewNote, laps: Laps) => cornerAt(laps, n.atM / laps.lengthM)
/** What to do at the corner to begin with stands with it; a question asked there, or a word of praise, does not. */
const isFirst = (n: ReviewNote, v: Review, laps: Laps): boolean => n.kind === 'try' && cornerOf(n, laps)?.n === v.first

/** Before the corners are known the only tip is the one to begin with. */
const firstOf = ({ v, laps, late }: Pick<AnswerProps, 'v' | 'laps' | 'late'>): ReviewNote[] => { const tips = v.notes.filter((n) => n.kind === 'try'); return late ? (tips.length === 1 ? tips : []) : v.notes.filter((n) => isFirst(n, v, laps)) }
/** Whether it was done is the asker's to say; whoever wrote it reads it in words. */
function Tick({ n, q, v: by, laps, own }: { n: ReviewNote; q: ReviewRequest; v: Review; laps: Laps; own?: boolean }) {
  if (n.kind === 'keep') return null
  const asks = n.kind === 'question'
  if (!q.mine) return n.done && own ? <span class="k-meta rn-did"><Icon name="check" size={16} />{q.lap.author.name} {asks ? 'answered' : 'tried it'}</span> : null
  const tick = () => {
    const c = cornerOf(n, laps)
    // Who sees it was asked by two of two: nothing said so.
    void noteDone(n.id, !n.done).then(() => { if (!n.done && !by.sample && !byFile(by.by)) toast(q.lap.visibility === 'public' ? `${by.by.name} sees that you ${asks ? 'answered' : 'tried it'}` : asks ? 'Marked as answered' : 'Marked as tried') }, oops)
    if (c && !asks) void api.tryCorner(q.lap.id, c.n, laps.rows.length, !n.done).catch(() => {})
  }
  // Where a question stood there was nothing to answer it with: pressed, it did nothing. Its words go along, and what was asked is settled by the answer.
  const answer = () => void import('./tell').then((m) => m.tellThem(n, by.by)).catch(oops)
  return <>{asks && !n.done && !by.sample && !byFile(by.by) ? <button type="button" class="k-btn small" aria-haspopup="dialog" onClick={(e) => void asMe(e.currentTarget, answer)}>Answer</button> : null}
    <button type="button" class="rn-tick" aria-pressed={!!n.done} aria-label={((c) => `${asks ? 'Answered already' : 'I have tried it'}${c ? `: C${c.n}` : ''}`)(cornerOf(n, laps))} onClick={tick}><span>{n.done ? <Icon name="check" size={16} /> : null}</span>{asks ? (n.done ? 'Answered' : 'Answered already') : n.done ? 'Tried it' : 'I have tried it'}</button></>
}
const became = (q: ReviewRequest, v: Review): string => { const who = q.lap.author.name, tried = v.notes.filter((n) => n.kind === 'try' && n.done).length, all = v.notes.filter((n) => n.kind === 'try').length; return [...(v.helped ? [`${who} says it helped.`] : []), ...(tried ? [`${who} has tried ${tried === all ? 'it' : `${tried} of ${all}`}.`] : all && !v.helped ? [`${who} has not said whether it was tried.`] : [])].join(' ') }
export function First(props: AnswerProps) {
  const { q, v, laps } = props, [best, setBest] = useState<number | null>(null), row = laps.rows.find((r) => r.n === v.first), said = firstOf(props), quick = useQuickest(laps.lap, laps.vs, props.late)
  // Who reviews may be the slower one: said by their best there, not hidden.
  useEffect(() => { void (import.meta.env.VITE_ONLINE ? reader({ author: v.by.id, track: q.lap.track.id, vehicleClass: q.lap.vehicleClass }) : reader()).then((r) => { const t = r.posts.filter((p) => p.author.id === v.by.id && p.track.id === q.lap.track.id && p.vehicleClass === q.lap.vehicleClass).map((p) => p.lapTimeS); setBest(t.length ? Math.min(...t) : null) }, () => {}) }, [v.id])
  return (
    <article class="ra">
      <header class="ra-by"><a href={to.user(v.by.handle)} aria-label={v.by.name}><Avatar user={v.by} size={44} /></a><span><b>{v.by.name}</b><span class="k-meta">{v.sample ? 'Sample driver · ' : ''}{best !== null ? <>Best here <LapTime s={best} /> · </> : null}<time title={full(v.at)}>{ago(v.at)}</time>{v.changed ? <> · <time title={full(v.changed)}>changed {ago(v.changed) === 'now' ? 'just now' : ago(v.changed)}</time></> : null}</span></span>{props.own && props.onChange ? <button type="button" class="k-btn small" onClick={props.onChange}>Change it</button> : null}{props.own ? <button type="button" class="k-icon-btn ra-del" aria-label="Delete your review" title="Delete your review" onClick={() => void removeReview(v.id).then((undo) => (void forget(changing(v)), toast('Review deleted', { action: { label: 'Undo', run: () => void undo().catch(oops) } })), oops)}><Icon name="trash" size={20} /></button> : <Dots user={v.by} thing={{ kind: 'review', id: v.id }} />}</header>
      {/* What became of it, for whoever wrote it: looked for right here, and found at the very end or nowhere. */}
      {props.own && became(q, v) ? <p class="k-meta ra-became">{became(q, v)}</p> : v.helped && !q.mine ? <p class="ra-helped"><Icon name="heart" size={16} fill />{q.lap.author.name} says it helped</p> : null}
      {v.summary ? <p class="ra-sum">{v.summary}</p> : null}
      {v.spoken ? <Later load={voice} with={{ id: v.id, ...v.spoken }} /> : null}
      <div class="ra-first" data-late={props.late || quick === undefined ? (q.mine ? 'own' : 'other') : undefined}>
        <button type="button" class="ra-first-go" aria-label={`Play C${v.first} on the film`} disabled={props.late} onClick={() => props.onPlay({ corner: v.first })}><span class="ra-first-c">C{v.first}</span><b>Work on this first</b><Icon name="play" size={24} fill /></button>
        {said.map((n) => <div key={n.id} class="ra-first-w"><p>{n.text}</p><Tick n={n} q={q} v={v} laps={laps} own={props.own} /></div>)}
        <Facts row={q.vs ? row : undefined} who={`${whoOf(laps)}${q.after ? ', on the lap asked about' : ''}`} />
        <Facts row={quick?.rows.find((r) => r.n === v.first)} who={quick ? `${q.mine ? 'You' : q.lap.author.name}, against ${whomSaid(quick)}` : ''} />
        {q.mine && row ? <Later load={keep} quiet with={{ laps, n: v.first, by: v.by, at: v.changed ?? v.at, words: [...said.map((n) => n.text), v.summary].find(Boolean) ?? '', since: !!q.after && q.after.createdAt > v.at }} /> : null}
      </div>
      {q.mine ? <div class="ra-end">
        <button type="button" class={`k-btn ${v.helped ? 'on' : ''}`} aria-pressed={!!v.helped} onClick={() => void markHelped(v.id, !v.helped).then(() => { if (!v.helped) toast(v.sample || byFile(v.by) ? 'Marked as helpful' : `${v.by.name} sees that it helped`) }, oops)}><Icon name="heart" size={20} fill={!!v.helped} />{v.helped ? 'Helped' : 'This helped'}</button>
        {byFile(v.by) ? null : <button type="button" class="k-btn" onClick={(e) => void asMe(e.currentTarget, () => import('../community/api/messages').then((m) => m.startThread([v.by.handle])).then((t) => { location.hash = to.messages(t.id) }, oops))}><Icon name="paper-plane-tilt" size={20} />Write to {v.by.name}</button>}
      </div> : null}
    </article>
  )
}
/** The rest of it. */
export function More(props: AnswerProps) {
  const { q, v, laps } = props, firsts = firstOf(props), rest = v.notes.filter((n) => !firsts.includes(n))
  const play = (n: ReviewNote) => { const c = cornerOf(n, laps); props.onPlay(c ? { corner: c.n } : { f: n.atM / laps.lengthM, id: n.id }) }
  if (!rest.length) return null
  return (
    <section class="ra" aria-label={`More from ${v.by.name}`}>
      <h2 class="k-head">Also from {v.by.name}</h2><ol class="rn">
        {rest.map((n) => {
          const c = cornerOf(n, laps)
          return (
            <li key={n.id} class={`rn-one ${n.done && (q.mine || props.own) ? 'done' : ''} ${c && c.n === props.lit ? 'lit' : ''}`}>
              <button type="button" class="rn-at" aria-label={`Play ${c ? `C${c.n}` : 'this place'}`} onClick={() => play(n)}>{placed(n.atM, c, laps.lengthM)}<Icon name="play" size={14} fill /></button>
              <div class="rn-what"><Kind of={n.kind} /><p>{n.text}</p><Facts row={q.vs ? c : undefined} who={whoOf(laps)} />{props.late && n.kind === 'try' ? null /* it may yet go up to the corner to begin with */ : <Tick n={n} q={q} v={v} laps={laps} own={props.own} />}</div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
/** Several answers: who says which corner first, the newest first, one of them open. They were one under the other, the oldest on top, and the newest was not found (SRV-97.8). */
export function Choose(props: { all: readonly Review[]; on: string; pick: (id: string) => void }) {
  return (
    <div class="ra-all" role="group" aria-label="Answers, the newest first">
      {props.all.map((v, i) => <button key={v.id} type="button" aria-pressed={v.id === props.on} onClick={() => props.pick(v.id)}>
        <Avatar user={v.by} size={32} /><span><b>{v.by.name}</b><span class="k-meta">{i ? '' : 'Newest · '}{ago(v.at)}{props.all.findIndex((x) => x.by.id === v.by.id) < i ? ', before their newer one' : ''}</span></span><em>C{v.first} first</em>
      </button>)}
    </div>
  )
}
