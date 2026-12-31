// Who reviews (WEB-220): the corners with what each costs, notes at places, what to work on first; sent as a whole, once.
import { learned } from '../social/meanwhile'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { RefObject } from 'preact'
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { toast } from '../kit/toast'
import { went } from '../social/went'
import { asMe } from '../community/asMe'
import { whoReads } from '../community/reader'
import { changeReview, reviewLap, sendReview } from '../community/api/reviews'
import { NOTE_MAX, type NoteKind, type Review, type ReviewRequest, type ReviewChange } from '../community/types'
import type { LapPost } from '../social/contracts'
import { requestKey } from '../social/kept'
import { Later, lineOf, plural } from '../social/ui'
import { NoRoom, dropDraft } from '../talk/keep'
import { useWaiting } from '../talk/useWaiting'
import { changing, forget, useDraft, type Draft } from './drafts'
import { beginsAt, namedAll, starters } from './facts'
import { Facts, KINDS, Kind, Losses, placed } from './Notes'
import type { StageHandle } from './Stage'
import { readAsked } from './mine'
import { useQuickest, whomSaid } from './quickest'
import { cornerAt, myBest, nearest, whoOf, type Laps } from './useLaps'

/** Only where something is recorded: most write. */
const recorded = () => import('../talk/Kept')
export interface WorkspaceProps { q: ReviewRequest; laps: Laps; lit: number | null; stage: RefObject<StageHandle>; /** The corner that is lit was chosen, here or under the films, and is not the one the page began at. */ chosen: boolean; onLit: (n: number | null, itself?: boolean) => void; onDraft: (d: Draft) => void; onSent: (q?: ReviewRequest) => void; /** One's own that was sent: it is put right. */ was?: Review; onLeave?: () => void }
export default function Workspace(props: WorkspaceProps) {
  const { q, laps, lit } = props, [d, change, ready] = useDraft(props.was ? changing(props.was) : q.id, props.was && (() => ({ notes: props.was!.notes.map((n) => ({ key: n.id, kind: n.kind, atM: n.atM, ...(n.toM === undefined ? {} : { toM: n.toM }), corner: cornerAt(laps, n.atM / laps.lengthM)?.n ?? null, text: n.text, said: true as const })), chosen: props.was!.first, summary: props.was!.summary }))), [kind, setKind] = useState<NoteKind>('try'), [put, setHere] = useState<{ f: number; lit: number | null } | null>(null), here = put && put.lit === lit ? put.f : null /* until another corner is chosen, here or under the films */, [all, showAll] = useState(false), [busy, set] = useState(false), key = useMemo(() => requestKey(`review ${q.id}`), [q.id]), field = useRef<HTMLTextAreaElement>(null), [told, tell] = useState('')
  const quick = useQuickest(laps.lap, laps.vs), top = quick && whomSaid(quick), askedOf = [...new Set([...q.corners, ...namedAll(q.ask, laps.rows)])], theirs = quick?.rows.find((r) => r.n === lit)
  useEffect(() => props.onDraft(d), [d])
  // The corner one coaches stands there, however little it costs today: on the one evening it was asked after, in the rain, it lay behind "All corners" (SRV-97.26).
  const [named, know] = useState<readonly number[]>([])
  useEffect(() => { let on = true; void Promise.all([readAsked(), whoReads()]).then(([all, me]) => { if (on) know([...new Set(all.filter((x) => x.lap.author.id === q.lap.author.id && x.lap.track.id === q.lap.track.id && x.lap.vehicleClass === q.lap.vehicleClass && x.id !== q.id).flatMap((x) => x.reviews.filter((v) => v.by.id === me.id).map((v) => ({ at: v.at, first: v.first }))).sort((a, b) => b.at - a.at).map((v) => v.first))].slice(0, 2)) }, () => {}); return () => { on = false } }, [q.id])
  const waits = useWaiting(`review:${q.id}`, () => {}), spoken = waits.d, [full, noRoom] = useState(false), [mine, own] = useState<LapPost | null>(null)
  useEffect(() => { if (!!spoken !== !!d.talk) change({ talk: spoken ? true : undefined }) }, [spoken, d.talk])
  // The answerer's own quickest lap there that others may see, of the class asked about first.
  useEffect(() => { void myBest(q.lap).then(own, () => {}) }, [])
  const talk = () => void import('./voice').then((m) => m.talkOver(q, mine), (e) => toast(lineOf(e), { bad: true }))
  const text = d.writing ?? '', row = here !== null ? cornerAt(laps, here) : laps.rows.find((r) => r.n === lit), corner = row?.n ?? null
  const place = here !== null ? here : row?.apex ?? 0, said = corner !== null ? `C${corner}${here !== null ? `, ${Math.round(place * laps.lengthM)} m` : ''}` : `${Math.round(place * laps.lengthM)} m`
  /** The corner the words are about, where that is another one than they stand at. */
  const says = namedAll(text, laps.rows), here_ = corner !== null && says.includes(corner), other = here_ ? null : says[0] ?? null
  /** Whether they said themselves that it is about this corner: chose it, moved the note to the film, or name it. */
  const meant = !other && (props.chosen || here !== null || here_)
  const hints = useMemo(() => (row ? starters(row, kind).filter((s) => q.vs || !/^Watch both/.test(s)) : []), [row, kind])   // both are there only for who asked with a second one
  const pick = (n: number) => { setHere(null); props.stage.current?.play(n) }
  const add = () => {
    if (!text.trim()) return field.current?.focus()
    const notes = [...d.notes, { key: crypto.randomUUID(), kind, atM: Math.round(place * laps.lengthM), corner, text: text.trim(), ...(meant ? { said: true as const } : {}) }].sort((a, b) => a.atM - b.atM)
    change({ notes, writing: '' })
    mend('')
    setHere(null)
    // The button is off with that, and a suggestion had the focus: by keys the next note is begun where this one was.
    tell(`Added at ${said}: ${plural(notes.length, 'note')}`)
    if (document.activeElement?.matches('button:focus-visible')) field.current?.focus()
    if (corner === null) props.onLit(nearest(laps, place)?.n ?? null, true)   // the next one began at "0 m"
  }
  // Another corner is chosen: what was put at a metre before is not come back to.
  useEffect(() => { if (put && put.lit !== lit) setHere(null) }, [lit])
  // The words not added yet go with it: nobody loses them by pressing Send.
  const loose = !!text.trim(), count = d.notes.length + (loose ? 1 : 0), tips = [...d.notes, ...(loose ? [{ kind, corner, said: meant }] : [])].flatMap((n) => (n.kind === 'try' && n.corner !== null ? { corner: n.corner, said: n.said } : [])),
    // What they said themselves: a corner pressed, one they name in their line, or the only one they gave a tip for. One that chose itself went out in their name (SRV-97.10).
    first = beginsAt({ chosen: d.chosen, summary: d.summary, tips }, laps.rows), some = [...new Set([...(first !== null ? [first] : []), ...q.corners, ...d.notes.flatMap((n) => n.corner ?? []), ...[...laps.rows].sort((a, b) => b.dMs - a.dMs).slice(0, 3).filter((r) => !laps.vs || r.dMs >= r.levelMs).map((r) => r.n), ...(quick ? [...quick.rows].sort((a, b) => b.dMs - a.dMs).slice(0, 2).filter((r) => r.dMs >= r.levelMs).map((r) => r.n) : [])])].sort((a, b) => a - b), firsts = some.length ? some : laps.rows.map((r) => r.n)
  const [ask, asks] = useState(false), [mending, mend] = useState(''), chips = useRef<HTMLDivElement>(null)
  const began = useRef<NonNullable<ReviewChange['was']>>(props.was ? { notes: props.was.notes.map((n) => ({ kind: n.kind, atM: n.atM, text: n.text, ...(n.toM === undefined ? {} : { toM: n.toM }) })), first: props.was.first, summary: props.was.summary } : {})   // only what is changed here is written (social/meanwhile.ts)
  const go = async () => {
    if (!count && !spoken && !props.was?.spoken) return
    // Asked for, and not a grey button without a word. The keys are on the corner the tip stands at, which is pressed and not taken: the page may only have begun there (SRV-97.10).
    const at = `C${tips[0]?.corner ?? ''}`
    if (first === null) { asks(true); chips.current?.scrollIntoView({ block: 'center' }); return [...chips.current?.querySelectorAll('button') ?? []].sort((x, y) => +(y.textContent === at) - +(x.textContent === at))[0]?.focus({ preventScroll: true }) }
    set(true)
    noRoom(false)
    const notes = [...d.notes, ...(loose ? [{ kind, atM: Math.round(place * laps.lengthM), text: text.trim() }] : [])].sort((a, b) => a.atM - b.atM).map((n) => ({ kind: n.kind, atM: n.atM, text: n.text, ...('toM' in n && n.toM !== undefined ? { toM: n.toM } : {}) }))
    if (props.was || q.offered) {
      try { const d_ = { notes, first, summary: d.summary.trim() }, now = props.was ? await changeReview(props.was.id, { ...d_, was: began.current }) : await reviewLap(q.lap.id, { key: key.of([notes, first, d_.summary]), ...d_ }); await forget(props.was ? changing(props.was) : q.id); key.forget(); if (props.was) toast('Changed'); else went([q.lap.author.name]); props.onSent(now) } catch (e) { began.current = learned(began.current, e); set(false); toast(lineOf(e), { bad: true }) }
      return
    }
    try { await sendReview(q.id, { key: key.of([notes, first, d.summary.trim(), spoken?.id]), notes, first, summary: d.summary.trim(), ...(spoken ? { spoken: { a: spoken.a!, b: spoken.b!, talk: spoken.talk } } : {}), ...(spoken?.bytes ? { sound: spoken.bytes } : {}) }); if (spoken) { await waits.rest(); await dropDraft(spoken.id).catch(() => {}) } await forget(q.id); key.forget(); went([q.lap.author.name]); props.onSent() } catch (e) { set(false); if (e instanceof NoRoom) noRoom(true); else toast(lineOf(e), { bad: true }) }
  }
  /** Back into the field, with its kind and its place; what was being written there is a note first. */
  const again = (n: Draft['notes'][number]) => {
    mend(n.key)
    const rest = d.notes.filter((x) => x !== n), now = text.trim() ? [...rest, { key: crypto.randomUUID(), kind, atM: Math.round(place * laps.lengthM), corner, text: text.trim() }].sort((a, b) => a.atM - b.atM) : rest, r = laps.rows.find((x) => x.n === n.corner)
    change({ notes: now, writing: n.text }); setKind(n.kind); props.onLit(n.corner)
    setHere(r && Math.abs(n.atM - r.apex * laps.lengthM) <= 1.5 ? null : { f: n.atM / laps.lengthM, lit: n.corner })
    queueMicrotask(() => field.current?.focus())
  }
  const list = d.notes.length ? <ol class="rn">{d.notes.map((n) => (
        <li key={n.key} class="rn-one">
          <button type="button" class="rn-at" aria-label={`Play ${n.corner ? `C${n.corner}` : 'this place'}`} onClick={() => (n.corner ? pick(n.corner) : props.stage.current?.seek(n.atM / laps.lengthM))}>{placed(n.atM, laps.rows.find((r) => r.n === n.corner), laps.lengthM)}<Icon name="play" size={14} fill /></button>
          <div class="rn-what"><Kind of={n.kind} /><p>{n.text}</p></div>
          <button type="button" class="k-icon-btn" aria-label={`Change this note${n.corner ? ` at C${n.corner}` : ''}`} title="Change this note" onClick={() => again(n)}><Icon name="pencil-simple" size={18} /></button>
          <button type="button" class="k-icon-btn" aria-label={`Take the note out: ${n.corner ? `C${n.corner}` : `${Math.round(n.atM)} m`}`} onClick={() => { change({ notes: d.notes.filter((x) => x !== n) }); tell(`Taken out: ${d.notes.length > 1 ? plural(d.notes.length - 1, 'note') : 'none'} left`) }}><Icon name="x" size={18} /></button>
        </li>
      ))}</ol> : null
  return (
    <div class="rw">
      {props.was ? list : null}
      {spoken ? <Later load={recorded} with={{ a: spoken.a!, b: spoken.b!, talk: spoken.talk, sound: async () => spoken.bytes ?? null, onWords: waits.words, onRemove: () => waits.remove(), onMute: full ? () => { waits.muted(); noRoom(false) } : undefined }} />
        : props.was || q.offered ? null : <button type="button" class="k-btn wide" onClick={talk}><Icon name="microphone" size={20} />Answer by voice</button>}
      <section>
        <h2 class="k-head">{laps.vs ? 'Where the time goes' : 'Corners'}</h2>
        {laps.vs ? <p class="k-meta rw-of">{whoOf(laps)}: + is time lost in that corner alone, − is time won.{top ? ` Beside it against ${top}, as ${q.lap.author.name.split(' ')[0]}’s own page has it.` : ''}</p> : top ? <p class="k-meta rw-of">Against {top}: + is time lost in that corner alone, − is time won.</p> : null}
        <Losses rows={laps.rows} lit={lit} asked={askedOf} told={named} alone={!laps.vs} all={all} onPick={pick} quick={quick} who={laps.vs ? (laps.vs.mine ? 'You' : laps.vs.author.id === laps.lap.author.id ? 'Theirs' : laps.vs.author.name.split(' ')[0]) : undefined} />
        {laps.rows.length > 4 ? <button type="button" class="rw-more" onClick={() => showAll(!all)}>{all ? 'Fewer corners' : 'All corners'}</button> : null}
      </section>
      <section class="rw-new" aria-label="New note">
        <Segmented label="Kind of note" value={kind} onChange={setKind} options={(['try', 'keep', 'question'] as const).map((k) => ({ value: k, label: KINDS[k].label, icon: KINDS[k].icon }))} />
        <div class="rw-place"><label class="rw-chip"><Icon name="map-pin" size={16} fill /><select aria-label="Where this note stands" value={here !== null ? '' : corner ?? ''} onChange={(e) => pick(Number(e.currentTarget.value))}>{here !== null || corner === null ? <option value="">{said}</option> : null}{laps.rows.map((r) => <option key={r.n} value={r.n}>C{r.n}</option>)}</select><Icon name="caret-down" size={16} /></label><button type="button" class="k-chip rw-here" onClick={() => { const f = props.stage.current?.at() ?? 0; const n = cornerAt(laps, f)?.n ?? null; setHere({ f, lit: n }); props.onLit(n); tell(`The note is at ${n === null ? '' : `C${n}, `}${Math.round(f * laps.lengthM)} m`) }}>{laps.a.clip || laps.b?.clip ? 'Move to where the film is' : 'Move to where the dot is'}</button></div>
        <Facts row={laps.vs ? row : undefined} who={whoOf(laps)} />
        <Facts row={corner === lit ? theirs : undefined} who={`${q.lap.author.name}, against ${top}`} />
        <textarea ref={field} rows={3} maxLength={NOTE_MAX} placeholder={kind === 'keep' ? 'What is good here?' : kind === 'question' ? 'What do you want to know?' : 'What should they try?'} aria-label={`Note at ${said}`} value={text} onInput={(e) => change({ writing: e.currentTarget.value })} />
        {other ? <button type="button" class="k-chip rw-other" onClick={() => { setHere(null); props.onLit(other) }}>You write of C{other}: put it there</button> : null}
        {text ? null : <div class="rw-hints">{hints.map((h) => <button key={h} type="button" class="k-chip" onClick={() => { change({ writing: h }); field.current?.focus() }}>{h}</button>)}</div>}
        <button type="button" class="k-btn wide" disabled={!loose} onClick={add}><Icon name={mending ? 'check' : 'plus'} size={18} />{mending ? 'Put back' : 'Add note'} at {said}</button>
        <p class="rw-kept" role="status">{told}</p>{/* The field emptied, and two of two looked whether the note was lost: in sight now, in room that is there before. */}
      </section>
      <section class="rw-end">
        <input type="text" class="rw-sum" maxLength={NOTE_MAX} placeholder="One sentence over it all (optional)" aria-label="The review in one sentence" value={d.summary} onInput={(e) => change({ summary: e.currentTarget.value })} />
        <h2 class="k-head" id="rw-first">First thing to work on</h2>
        {!laps.rows.length ? <p class="k-meta">No corner was found on this lap, and a review says where to begin: this one can only be answered in a message.</p> : first !== null ? <p class="k-meta rw-of" role={ask ? 'status' : undefined}>{q.lap.author.name} reads “C{first}: work on this first” above your notes{d.chosen !== undefined ? '' : namedAll(d.summary, laps.rows).length ? ', as your line says' : ', where your tip is'}.{ask && d.chosen !== undefined ? ' Press Send again, or choose another.' : ''}</p> : ask && (count || spoken) ? <p class="rw-ask" role="alert">Where should {q.lap.author.name} begin? Choose a corner, then send.</p> : null}
        <div ref={chips} class="k-chips" role="radiogroup" aria-labelledby="rw-first">{firsts.map((n) => <button key={n} type="button" role="radio" aria-checked={first === n} class={`k-chip ${first === n ? 'on' : ''}`} onClick={() => change({ chosen: n })}>C{n}</button>)}</div>
      </section>
      {/* The button alone stays in sight. With what to begin with it was 200 points high, came with the first letter and lay over the field one was typing in: three of three wrote blind (SRV-101 at a desk). */}
      <div class="rw-send"><button type="button" class="k-btn primary big wide" disabled={(!count && !spoken && !props.was?.spoken) || busy || !ready || !laps.rows.length} onClick={(e) => void asMe(e.currentTarget, go)}>{props.was ? 'Save the changes' : count ? `Send review, ${count} ${count === 1 ? 'note' : 'notes'}` : 'Send review'}</button>{props.was ? <button type="button" class="k-btn wide" onClick={() => { void forget(changing(props.was!)); props.onLeave!() }}>Leave it as it was</button> : null}</div>
      {/* After all that is still to be pressed: from the last note to Send were 11 stops by the keyboard, past each note's buttons. */}
      {props.was ? null : list}
    </div>
  )
}
