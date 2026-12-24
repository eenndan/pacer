// Who reviews (WEB-220): the corners with what each costs, notes at places, what to work on first; sent as a whole, once.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { RefObject } from 'preact'
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { toast } from '../kit/toast'
import { asMe } from '../community/asMe'
import { sendReview } from '../community/api/reviews'
import type { NoteKind, ReviewRequest } from '../community/types'
import { lineOf } from '../social/ui'
import { forget, useDraft, type Draft } from './drafts'
import { starters } from './facts'
import { Facts, KINDS, Kind, Losses } from './Notes'
import type { StageHandle } from './Stage'
import { cornerAt, type Laps } from './useLaps'

export function Workspace(props: { q: ReviewRequest; laps: Laps; lit: number | null; stage: RefObject<StageHandle>; onLit: (n: number | null) => void; onDraft: (d: Draft) => void; onSent: () => void }) {
  const { q, laps, lit } = props, [d, change] = useDraft(q.id), [kind, setKind] = useState<NoteKind>('try'), [here, setHere] = useState<number | null>(null), [all, showAll] = useState(false), [busy, set] = useState(false), field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => props.onDraft(d), [d])
  const text = d.writing ?? '', row = here !== null ? cornerAt(laps, here) : laps.rows.find((r) => r.n === lit), corner = row?.n ?? null
  const place = here !== null ? here : row?.apex ?? 0, said = corner !== null ? `C${corner}` : `${Math.round(place * laps.lengthM)} m`
  const hints = useMemo(() => (row ? starters(row, kind) : []), [row, kind])
  const pick = (n: number) => { setHere(null); props.stage.current?.play(n) }
  const add = () => {
    if (!text.trim()) return field.current?.focus()
    const notes = [...d.notes, { key: crypto.randomUUID(), kind, atM: Math.round(place * laps.lengthM), corner, text: text.trim() }].sort((a, b) => a.atM - b.atM)
    change({ notes, writing: '', first: d.first ?? (kind === 'try' ? corner : null) })
    setHere(null)
  }
  // The words not added yet go with it: nobody loses them by pressing Send.
  const loose = !!text.trim(), count = d.notes.length + (loose ? 1 : 0), first = d.first ?? (loose && kind === 'try' ? corner : null), firsts = [...new Set([...(first !== null ? [first] : []), ...d.notes.flatMap((n) => n.corner ?? []), ...[...laps.rows].sort((a, b) => b.dMs - a.dMs).slice(0, 3).map((r) => r.n)])].sort((a, b) => a - b)
  const go = async () => {
    if (!count || first === null) return
    set(true)
    const notes = [...d.notes, ...(loose ? [{ kind, atM: Math.round(place * laps.lengthM), text: text.trim() }] : [])].sort((a, b) => a.atM - b.atM).map(({ kind, atM, text }) => ({ kind, atM, text }))
    try { await sendReview(q.id, { notes, first, summary: d.summary.trim() }); await forget(q.id); toast(`Review sent to ${q.lap.author.name}`); props.onSent() } catch (e) { set(false); toast(lineOf(e), { bad: true }) }
  }
  return (
    <div class="rw">
      <section>
        <h2 class="k-head">{laps.vs ? 'Where the time goes' : 'Corners'}</h2>
        <Losses rows={laps.rows} lit={lit} asked={q.corners} alone={!laps.vs} all={all} onPick={pick} />
        {laps.rows.length > 4 ? <button type="button" class="rw-more" onClick={() => showAll(!all)}>{all ? 'Fewer corners' : 'All corners'}</button> : null}
      </section>
      <section class="rw-new" aria-label="New note">
        <Segmented label="Kind of note" value={kind} onChange={setKind} options={(['try', 'keep', 'question'] as const).map((k) => ({ value: k, label: KINDS[k].label, icon: KINDS[k].icon }))} />
        <div class="rw-place"><span class="rw-chip"><Icon name="map-pin" size={16} fill />{said}</span><button type="button" class="rw-here" onClick={() => { const f = props.stage.current?.at() ?? 0; setHere(f); props.onLit(cornerAt(laps, f)?.n ?? null) }}>Use the cursor's place</button></div>
        <Facts row={laps.vs ? row : undefined} />
        <textarea ref={field} rows={2} maxLength={280} placeholder={kind === 'keep' ? 'What is good here?' : kind === 'question' ? 'What do you want to know?' : 'What should they try?'} aria-label={`Note at ${said}`} value={text} onInput={(e) => change({ writing: e.currentTarget.value })} />
        {text ? null : <div class="rw-hints">{hints.map((h) => <button key={h} type="button" class="k-chip" onClick={() => { change({ writing: h }); field.current?.focus() }}>{h}</button>)}</div>}
        <button type="button" class="k-btn wide" disabled={!loose} onClick={add}><Icon name="plus" size={18} />Add note at {said}</button>
      </section>
      {d.notes.length ? <ol class="rn">{d.notes.map((n) => (
        <li key={n.key} class="rn-one">
          <button type="button" class="rn-at" aria-label={`Play ${n.corner ? `C${n.corner}` : 'this place'}`} onClick={() => (n.corner ? pick(n.corner) : props.stage.current?.seek(n.atM / laps.lengthM))}>{n.corner ? `C${n.corner}` : `${n.atM} m`}<Icon name="play" size={14} fill /></button>
          <div class="rn-what"><Kind of={n.kind} /><p>{n.text}</p></div>
          <button type="button" class="k-icon-btn" aria-label="Take the note out" onClick={() => change({ notes: d.notes.filter((x) => x !== n) })}><Icon name="x" size={18} /></button>
        </li>
      ))}</ol> : null}
      <section class="rw-end">
        <h2 class="k-head" id="rw-first">First thing to work on</h2>
        <div class="k-chips" role="radiogroup" aria-labelledby="rw-first">{firsts.map((n) => <button key={n} type="button" role="radio" aria-checked={first === n} class={`k-chip ${first === n ? 'on' : ''}`} onClick={() => change({ first: n })}>C{n}</button>)}</div>
        <input type="text" class="rw-sum" maxLength={280} placeholder="In one line (optional)" aria-label="The review in one line" value={d.summary} onInput={(e) => change({ summary: e.currentTarget.value })} />
        <button type="button" class="k-btn primary big wide" disabled={!count || first === null || busy} onClick={(e) => void asMe(e.currentTarget, go)}>{count ? `Send review, ${count} ${count === 1 ? 'note' : 'notes'}` : 'Send review'}</button>
      </section>
    </div>
  )
}
