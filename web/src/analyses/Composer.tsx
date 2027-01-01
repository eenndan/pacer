// Writing a comparison post (WEB-222): the two laps on the left, one's notes on the right. What was measured is filled in and cannot be
// typed over. The draft stays in this tab until it is posted.
import { learned } from '../social/meanwhile'
import { hundredths } from '../app/format'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { analysis, editAnalysis, postAnalysis } from '../community/api/analyses'
import { mayReach, widest, withTies } from '../community/reader'
import { and, friendsIn, mayGo, sendWord } from '../friends/names'
import { NOTES_MAX, type Analysis, type AnalysisNote, type Stood, type AnalysisEdit } from '../community/types'
import ComparePlayer, { type Mark, type Pin } from '../compare/ComparePlayer'
import type { Drawing } from '../compare/drawing'
import { rowsOf } from '../compare/walk'
import type { CompareEngine } from '../compare/types'
import { Chip, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { alone, onWent } from '../kit/tabs'
import { SocialError, VISIBILITIES, type Visibility } from '../social/contracts'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { Failed, WHO, lineOf, useAsync } from '../social/ui'
import { carried, speakAnswer } from './compose'
import { LAP, inOrder, noteAt, placeName, spanOf, standOf, titleOf, letterOf } from './model'
import { Clock, Drivers, Facts } from './parts'
import { Seat, useNumbers } from './seat'
import { StoryMap, type MarkTool } from './StoryMap'
import { compared } from './compared'
import { notesAt, turned, turns } from './turned'
import { usePair, type Pair } from './usePair'
import { useSides } from './useSides'
import { Later } from '../social/ui'
import { NoRoom, draftOf, dropDraft, keepDraft as putBack, mute, soundOf, type Draft as Waits } from '../talk/keep'
import type { Talk } from '../talk/clock'
import './composer.css'

const asked = () => import('../friends/Asked')
const talkBox = () => import('../talk/Kept')
/** The preview is what readers get, and is fetched once somebody asks for it. */
const story = () => import('./Story').then((m) => ({ default: m.Story }))

const TEXT_MAX = 280, TITLE_MAX = 80
/** Nearer than this, metres, two notes are of one place. */
const NEAR_M = 1
interface Draft { title: string | null; notes: AnalysisNote[]; visibility: Visibility | null; text: string; /** Of the talk. */ words?: string; /** What the one that is changed was as this was begun: a draft may be older than what another device saved since. */ was?: NonNullable<AnalysisEdit['was']> }
/** The tab's one draft, with whose it is: of which laps, and what it changes or answers. */
const DRAFT = 'pacer.analysis-draft'
const draftKey = (a: string, b: string, more: string) => `${a} ${b} ${more}`
const readDraft = (key: string): Draft | null => { try { const k = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null') as { key: string; d: Draft } | null; return k?.key === key ? k.d : null } catch { return null } }
const keepDraft = (key: string, d: Draft | null) => { try { if (d) sessionStorage.setItem(DRAFT, JSON.stringify({ key, d })); else sessionStorage.removeItem(DRAFT) } catch { /* no storage: the draft is on the page alone */ } }

const sendIt = (id: string): Promise<unknown> => import('../friends/SendFriend').then((m) => m.sendWhat(null, { kind: 'analysis', id })).catch((e) => toast(lineOf(e), { bad: true }))
export default function Composer(props: { q: string }) {
  const q = useMemo(() => new URLSearchParams(props.q), [props.q]), edit = q.get('edit'), answers = q.get('answers')
  // What is changed, or answered.
  // One that was turned for whoever answers it gives its places in the metres of the lap that is first now (turned.ts).
  const was = useAsync(async () => { const x = edit ?? answers ? await analysis((edit ?? answers)!) : null; return x && !edit && turns(x) ? { ...turned(x), notes: notesAt(x, (await compared(x.b, x.a, x.id)).cmp, true) } : x }, [edit, answers])
  const a = edit ? was.data?.a.id ?? null : q.get('a'), b = edit ? was.data?.b.id ?? null : q.get('b'), { pair, error, retry } = usePair(a, b)
  if (was.error) return <Failed line={was.error} retry={was.retry} />
  if (error) return <Failed line={error} retry={retry} />
  if (!edit && (!a || !b)) return <Failed line="Choose two laps first." />
  if (!pair || ((edit || answers) && !was.data)) return <div class="an-page" aria-busy="true"><Skeleton h={28} w={220} /><Skeleton ratio="32 / 9" radius={18} /><Skeleton h={200} /></div>
  if (pair.a.track.id !== pair.b.track.id) return <Failed line="Two laps of one track can be compared." />
  const seat = edit ? was.data!.seat : Number(q.get('seat')) || undefined
  return <Seat.Provider value={seat ?? 1}><Write key={`${a} ${b} ${edit} ${answers}`} pair={pair} edit={edit ? was.data! : null} answers={answers ? was.data! : null} atM={Number(q.get('atM')) || null} toM={Number(q.get('toM')) || null} talkId={q.get('talk')} table={{ ...(q.get('more') ? { more: q.get('more')!.split(',') } : {}), ...(Number(q.get('standsM')) > 0 ? { standsM: Number(q.get('standsM')) } : {}), ...(Number(q.get('seat')) > 1 ? { seat: Number(q.get('seat')) } : {}), ...(q.get('look') ? { look: q.get('look')! } : {}) }} seat={seat} /></Seat.Provider>
}

let made = 0
const fresh = (n: Omit<AnalysisNote, 'id'>): AnalysisNote => ({ ...n, id: `new-${++made}-${Date.now() % 1e6}` })

function Write(props: { pair: Pair; edit: Analysis | null; answers: Analysis | null; atM: number | null; toM: number | null; talkId: string | null; /** What else was on the table: it opens there again. */ table: Stood; seat?: number }) {
  const { pair, edit, answers } = props, numbers = useNumbers(), { a, b, cmp } = pair, { sides, moved, level } = useSides(pair)
  const key = draftKey(a.id, b.id, edit?.id ?? answers?.id ?? ''), again = useMemo(() => requestKey(`analysis ${key}`), [key]), first = useMemo(() => titleOf(cmp, b.track.name), [cmp])
  // Where it was come from (SRV-104): the place at which the films stood, in the corner that was chosen, else that corner. A draft of the same two laps from another place gets it as one note more,
  // once: `placed` stays with this entry of the history, so that one taken away does not come back as the page is loaded again.
  const { standsM } = props.table, from = standsM ?? props.atM, [came] = useState((): AnalysisNote | null => (edit || answers || props.atM === null ? null
    : fresh({ ...(standsM !== undefined ? noteAt(cmp, standsM / b.trace.lengthM) : props.toM ? { atM: props.atM, toM: props.toM } : noteAt(cmp, props.atM / b.trace.lengthM)), text: '' })))
  const began = useRef<NonNullable<AnalysisEdit['was']>>(edit ? { title: edit.title, text: edit.text, notes: edit.notes, visibility: edit.visibility, words: edit.talk?.words ?? '', ...readDraft(key)?.was } : {})   // only what is changed here is written (social/meanwhile.ts)
  const [d, setD] = useState<Draft>(() => {
    const was = readDraft(key)
    if (was) return came && !(history.state as { placed?: boolean } | null)?.placed && was.notes.length < NOTES_MAX && !was.notes.some((n) => Math.abs(n.atM - came.atM) < NEAR_M) ? { ...was, notes: inOrder([...was.notes, came]) } : was
    return { title: edit?.title ?? null, text: edit?.text ?? '', visibility: edit?.visibility ?? null, notes: edit ? edit.notes : answers ? answers.notes.map(({ drawing: _, text: __, ...n }) => fresh({ ...n, text: '' })) : came ? [came] : [] }
  })
  const change = (c: Partial<Draft>) => setD((x) => { const y = { ...x, ...c, ...(edit ? { was: began.current } : {}) }; keepDraft(key, y); return y })
  const [on, pick] = useState(() => Math.max(0, d.notes.findIndex((n) => came && Math.abs(n.atM - came.atM) < NEAR_M))), [tool, setTool] = useState<MarkTool | null>(null), [preview, setPreview] = useState(false), [busy, setBusy] = useState(false), [error, say] = useState<string | null>(null)
  const sync = useRef<CompareEngine | null>(null), move = useRef<((f: number) => void) | null>(null), [begins] = useState(() => (from ? Math.min(1, from / b.trace.lengthM) : 0))   /* the player is made there: sent there once all was drawn, it stood at the line for a second or three on a slow machine, and then jumped (SRV-104) */, place = useRef(begins), list = useRef<HTMLOListElement>(null)
  const note = d.notes[on], wide = widest([a, b]), can = VISIBILITIES.slice(VISIBILITIES.indexOf(wide)), visibility = d.visibility && can.includes(d.visibility) ? d.visibility : wide
  // Recorded in the studio, or posted with this one.
  const [talk, setTalk] = useState<Talk | null>(edit?.talk ? { ...edit.talk, words: d.words ?? edit.talk.words } : null), sound = useRef<() => Promise<Blob | null>>(async () => (edit ? soundOf(edit.id) : null))
  const [packed, noRoom] = useState(false), waits = useRef<Waits | null>(null)
  useEffect(() => { if (props.talkId) void draftOf(props.talkId).then((k) => { if (!k) return; waits.current = k; sound.current = async () => k.bytes ?? null; setTalk({ ...k.talk, words: d.words ?? k.talk.words }) }, console.error) }, [])
  const filed = friendsIn([a, b]).length > 0, only = filed || visibility === 'private' /* nobody here sees it: it is kept, and may go in a file (WEB-345) */, title = d.title ?? first, full = d.notes.length >= NOTES_MAX
  // Whether the other driver lets their laps be used so; refused before anything is written, not after.
  const refused = useAsync(async () => { const r = await withTies(); return [a, b].find((p) => !mayReach(r, p.author.id, r.sample(p.author.id) ? 'everyone' : r.privacy.compare))?.author.name ?? null }, [a.id, b.id])

  const put = (notes: AnalysisNote[], select?: string) => { const all = inOrder(notes); change({ notes: all }); if (select) pick(Math.max(0, all.findIndex((n) => n.id === select))) }
  const set = (c: Partial<AnalysisNote>) => { if (note) put(d.notes.map((n) => (n.id === note.id ? { ...n, ...c } : n)), note.id) }
  const focusNote = (id: string) => queueMicrotask(() => list.current?.querySelector<HTMLTextAreaElement>(`[data-id="${id}"] textarea`)?.focus())
  const add = (n: Omit<AnalysisNote, 'id'>, focus = true) => {
    if (full) return void toast(`${NOTES_MAX} notes at most.`)
    const x = fresh(n)
    put([...d.notes, x], x.id)
    if (focus) focusNote(x.id)
  }
  /** The films, both karts and "Note here" go there: the player tells of its place only as it plays or is dragged. */
  const stand = (f: number) => { sync.current?.seek(f); place.current = f; move.current?.(f); moved(f) }
  const show = (i: number) => { pick(i); const n = d.notes[i]; if (n && !preview) { if (sync.current?.playing) sync.current.toggle(); stand(standOf(cmp, n)) } }
  const here = () => {
    const at = noteAt(cmp, place.current), had = d.notes.findIndex((n) => n.toM === undefined && Math.abs(n.atM - at.atM) < NEAR_M)
    if (sync.current?.playing) sync.current.toggle()
    if (had < 0) return add({ ...at, text: '' })
    pick(had)
    focusNote(d.notes[had]!.id)
  }
  const drew = (drawing: Drawing, text: string) => {
    // Words alone: they go to the note that is of that place already, or, where there is no room for one more, to the one that is chosen.
    if (!drawing.layers.length) {
      const at = noteAt(cmp, drawing.at), had = d.notes.find((n) => n.toM === undefined && Math.abs(n.atM - at.atM) < NEAR_M) ?? (full ? note : undefined)
      place.current = drawing.at
      if (!had) return add({ ...at, text: text.slice(0, TEXT_MAX) }, false)
      put(d.notes.map((n) => (n.id === had.id ? { ...n, text: [n.text, text].filter(Boolean).join(' ').slice(0, TEXT_MAX) } : n)), had.id)
      if (Math.abs(had.atM - at.atM) >= NEAR_M) toast(`${NOTES_MAX} notes at most: it is in note ${letterOf(on)}.`)
      return
    }
    const here = note && spanOf(cmp, note), of = b.trace.lengthM
    // Its own note wherever the one that is chosen has a drawing of another moment, or words of its own that these would push out: the second drawing took the first one's place, and its words were gone.
    const fits = here && drawing.at >= here[0] - 0.01 && drawing.at <= here[1] + 0.01 && !(note.drawing && Math.abs(note.drawing.at - drawing.at) * of > NEAR_M) && !(text && note.text)
    // No room for one more: it goes to the note that is chosen, words and all, and is not lost.
    if (fits || (full && note)) { set({ drawing, ...(text ? { text: [note!.text, text].filter(Boolean).join(' ').slice(0, TEXT_MAX) } : {}) }); if (!fits) toast(`${NOTES_MAX} notes at most: it is in note ${letterOf(on)}.`) }
    else add({ ...noteAt(cmp, drawing.at), text: text.slice(0, TEXT_MAX), drawing }, !text)
  }
  useEffect(() => { const c = carried(); if (c) { drew(c.drawing, c.text); stand(c.drawing.at) } else if (begins) stand(begins); if (came) { history.replaceState({ ...(history.state as object | null), placed: true }, ''); if (readDraft(key)) keepDraft(key, d) } }, [])     // drawn in the studio, or stood there
  // The places of the list in Compare, each time lost in one of them alone.
  const losses = useMemo(() => rowsOf(cmp, LAP).lose.map((x) => ({ name: x.name, lossMs: x.ms, from: cmp.parts[x.from]!.from, to: cmp.parts[x.to]!.to })).slice(0, 4), [cmp])
  const free = losses.filter((l) => !d.notes.some((n) => { const [x, y] = spanOf(cmp, n), m = (x + y) / 2; return m >= l.from && m <= l.to }))
  const marks = useMemo((): Mark[] => cmp.corners.map((c) => ({ name: `C${c.n}`, at: c.apex, from: c.enter, to: c.exit })), [cmp])
  const pins = useMemo((): Pin[] => d.notes.map((n, k) => ({ id: String(k), at: standOf(cmp, n), label: `Note ${letterOf(k)}, ${placeName(cmp, n)}` })), [d.notes])
  const drawings = useMemo(() => d.notes.flatMap((n) => n.drawing ?? []), [d.notes])
  useEffect(() => { if (!preview && place.current) stand(place.current) }, [preview])     // back from the preview the player is a new one, at the line
  useEffect(() => { document.title = `${edit ? 'Edit' : 'New'} comparison — Pacer` }, [])

  /** What would go, as the other tabs have it. */
  const stands = [title.trim() || first, d.text, d.notes, visibility]
  const elsewhere = (at: string) => { keepDraft(key, null); toast('Posted in another tab'); location.replace(at) }
  useEffect(() => onWent((what, said, at) => { if (edit || busy || what !== `analysis ${key}` || said !== JSON.stringify(stands)) return; elsewhere(at!) }))
  const post = async (e: Event) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    say(null)
    try {
      const notes = d.notes.map(({ id: _, ...n }) => n), body = { title: title.trim() || first, text: d.text, notes, visibility }, bytes = !edit && talk ? await sound.current() : null
      // From here on it is kept as sent (online/due.ts), and comes back below if it does not get there: a page closed meanwhile showed the draft of what was posted (SRV-94). A voice goes up first.
      if (!bytes) keepDraft(key, null)
      const x = edit ? await editAnalysis(edit.id, { ...body, was: began.current, ...(edit.talk ? { talk } : {}) }) : await alone(`analysis ${key}`, stands, () => postAnalysis({ key: again.of([body, talk]), ...body, ...props.table, a: a.id, b: b.id, ...(answers ? { answers: answers.id } : {}), ...(talk ? { talk } : {}), ...(bytes ? { sound: bytes } : {}) }), (y) => to.analysis(y.id))
      if (typeof x === 'string') return elsewhere(x)
      if (props.talkId) await dropDraft(props.talkId).catch(() => {})
      keepDraft(key, null)
      again.forget()
      toast(edit ? 'Saved' : only ? 'Kept. Only you see it.' : 'Posted', !edit && only && [a, b].some(mayGo) ? { ms: 8000, action: { label: sendWord([a, b]), run: () => void sendIt(x.id) } } : {})
      location.replace(to.analysis(x.id))
    } catch (err) {
      began.current = learned(began.current, err)
      keepDraft(key, edit ? { ...d, was: began.current } : d)
      setBusy(false)
      if (err instanceof NoRoom) noRoom(true)
      if (err instanceof SocialError && err.code === 'signed-out') {
        const back = location.hash
        toast('Make a profile first. Your draft is kept.', { action: { label: 'Back to it', run: () => { location.hash = back } }, ms: 60_000 })
        location.hash = '#/me'
      } else say(lineOf(err))
    }
  }
  const drawTool = (t: MarkTool, label: string, icon: 'arrow-right' | 'map-pin') => <Chip icon={icon} on={tool === t} onClick={() => setTool(tool === t ? null : t)}>{label}</Chip>

  return (
    <form class="an-page an-compose" data-seat={props.seat} onSubmit={post}>
      <header class="k-top">
        <h1 class="k-title">{edit ? 'Edit comparison' : answers ? 'Answer with your lap' : 'New comparison'}</h1>
        <Segmented label="Show" options={[{ value: 'edit', label: 'Edit', icon: 'pencil-simple' }, { value: 'preview', label: 'Preview', icon: 'eye' }]} value={preview ? 'preview' : 'edit'} onChange={(v) => { setTool(null); setPreview(v === 'preview') }} />
      </header>
      {filed ? <Later load={asked} with={{ laps: [b, a] }} quiet /> : null}
      <div class="an-cols">
        <div class="an-left">
          {preview ? <Later load={story} with={{ pair, notes: d.notes }} hold={<Skeleton ratio="16 / 9" radius={18} />} /> : (
            <>
              <ComparePlayer numbers={numbers} a={sides[0]} b={sides[1]} level={level} sync={sync} at={begins} focus={1} onPlace={(f) => { place.current = f; move.current?.(f); moved(f) }} marks={marks} pins={pins} onPin={(p) => pick(Number(p.id))} drawings={drawings} onSave={drew} hotkeys />
              <div class="an-mapbox">
                <StoryMap cmp={cmp} notes={d.notes} on={d.notes.length ? on : null} close={!!note} move={move} onPick={show} tool={note ? tool : null} onMark={(mark) => { set({ mark }); setTool(null) }} label="Map: who is quicker where, and your notes" />
                {note ? <div class="an-tools k-chips">{drawTool('arrow', 'Arrow', 'arrow-right')}{drawTool('ring', 'Ring', 'map-pin')}{note.mark ? <Chip icon="trash" onClick={() => set({ mark: undefined })}>Clear</Chip> : null}</div> : null}
                {tool ? <p class="an-hint" role="status">{tool === 'arrow' ? 'Tap where it begins, then where it points, or drag' : 'Tap the place, or drag its size'}</p> : null}
              </div>
            </>
          )}
        </div>
        <div class="an-right">
          <Drivers a={a} b={b} />
          <label class="an-field"><span>Title</span><input type="text" value={title} maxLength={TITLE_MAX} placeholder={first} onInput={(e) => change({ title: e.currentTarget.value })} /></label>
          {talk ? <Later load={talkBox} with={{ a: a.id, b: b.id, talk, sound: () => sound.current(), onWords: (words: string) => { setTalk({ ...talk, words }); change({ words }) }, onRemove: () => { const was = talk, k = waits.current; setTalk(null); if (k) void dropDraft(k.id).catch(() => {}); toast('Talk removed', { action: { label: 'Undo', run: () => { setTalk(was); if (k) void putBack(k).catch(() => {}) } } }) },
            ...(packed ? { onMute: () => { sound.current = async () => null; setTalk(mute(talk)); noRoom(false); say(null) } } : {}) }} />
            : edit ? null : <a class="k-btn" href={`${to.compare(b.id, a.id)}?talk`} onClick={() => speakAnswer(answers && { a: a.id, b: b.id, id: answers.id })}><Icon name="microphone" size={20} />Record your voice</a>}
          <div class="an-notes-head"><h2 class="k-head">Notes <span class="k-meta">{d.notes.length} of {NOTES_MAX}</span></h2>
            <button type="button" class="k-btn small" disabled={full || preview} onClick={here}><Icon name="plus" size={18} />Note here</button></div>
          {free.length && !full ? <div class="k-chips" role="group" aria-label="Where the time goes">{free.map((l) => <Chip key={l.name} icon="plus" label={`Note at ${l.name}, ${hundredths(l.lossMs)} s lost`} onClick={() => { const inIt = cmp.corners.filter((c) => c.apex >= l.from && c.apex <= l.to), c = inIt.length === 1 ? inIt[0] : undefined /* several together stay a stretch */, at = c?.apex ?? l.from   /* one place for the films, the pin and the story: it began at the entry, was pinned in the middle and held at the exit */; add({ ...(c ? noteAt(cmp, at) : { atM: l.from * b.trace.lengthM, toM: l.to * b.trace.lengthM }), text: '' }); if (!preview) stand(at) }}>{l.name} <span class="an-lost">+{hundredths(l.lossMs)}</span></Chip>)}</div> : null}
          <ol class="an-notes" ref={list}>
            {d.notes.map((n, i) => (
              <li key={n.id} data-id={n.id} class={i === on ? 'on' : ''} onFocusIn={() => { if (i !== on) show(i) }}>
                <div class="an-note-head">
                  <button type="button" class="an-note-place" aria-label={`Note ${letterOf(i)}, ${placeName(cmp, n)}: show it`} onClick={() => show(i)}><b class="an-num">{letterOf(i)}</b><span class="k-head">{placeName(cmp, n)}</span><Clock cmp={cmp} note={n} /></button>
                  {n.drawing ? <Chip icon="pencil-simple" label="Remove the drawing on the video" onClick={() => put(d.notes.map((x) => (x.id === n.id ? { ...x, drawing: undefined } : x)), n.id)}>Drawing <Icon name="x" size={14} /></Chip> : null}
                  <button type="button" class="k-icon-btn" aria-label={`Remove note ${letterOf(i)}`} onClick={() => { const gone = d.notes; put(d.notes.filter((x) => x.id !== n.id)); pick(Math.max(0, i - 1)); toast('Note removed', { action: { label: 'Undo', run: () => change({ notes: gone }) } }) }}><Icon name="trash" size={20} /></button>
                </div>
                <Facts cmp={cmp} note={n} laps={[b, a]} />
                {answers?.notes.find((o) => o.atM === n.atM)?.text ? <p class="an-quote"><b>{answers.author.name}</b> {answers.notes.find((o) => o.atM === n.atM)!.text}</p> : null}
                <textarea rows={2} maxLength={TEXT_MAX} value={n.text} aria-label={`Note ${letterOf(i)}, ${placeName(cmp, n)}`} placeholder={answers ? 'And on your lap?' : 'What do you see here?'} onInput={(e) => { const { value } = e.currentTarget; change({ notes: d.notes.map((x) => (x.id === n.id ? { ...x, text: value } : x)) }) }} />
              </li>
            ))}
          </ol>
          <div class="an-field"><span>Who sees it</span>
            {can.length > 1 ? <Segmented label="Who sees it" options={can.map((v) => ({ value: v, label: WHO[v] }))} value={visibility} onChange={(v) => change({ visibility: v })} /> : <p class="k-meta"><Icon name="lock-simple" size={18} />{filed ? `Only you, until you send ${and(friendsIn([a, b]).map((u) => u.name))} the file.` : a.mine && b.mine ? 'Only you, until you send it in a file.' : "Only you: one of the laps isn't shown to others."}</p>}
            {can.length === 2 ? <p class="k-meta">One of the laps is for followers.</p> : null}</div>
          {refused.data ? <p class="an-refused" role="alert">{refused.data} doesn't take comparisons with their laps.</p> : null}
          {error ? <p class="an-refused" role="alert">{error}</p> : null}
          <button type="submit" class="k-btn primary big wide" disabled={busy || !!refused.data}>{edit || only ? 'Save' : 'Post'}</button>
        </div>
      </div>
    </form>
  )
}
