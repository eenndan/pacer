// "Send to a friend" (WEB-229, after WEB-115's lap file): one file with my lap, whatever stands beside it, a note, and an analysis if there is one.
// What is in it and what is not is on the sheet before anything is made; its size is the real one, of the file as it stands. The app sends
// nothing: the system's own share sheet, or a file to be sent any way one likes.
import { lapLevel } from '../compare/level'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { asNamed } from '../community/asMe'
import { analyses, analysis } from '../community/api/analyses'
import type { Analysis, Attach } from '../community/types'
import type { Slot } from '../compare/store'
import { slotOf, sourceOf } from '../compare/storeLaps'
import { keep } from '../export/saveTo'
import { Avatar } from '../kit/Avatar'
import { Icon, type IconName } from '../kit/Icon'
import { Chip } from '../kit/controls'
import { DeltaPill, LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { openSheet } from '../kit/Sheet'
import { TrackArt } from '../kit/TrackArt'
import { api } from '../social/api'
import { CONDITIONS, VEHICLE_CLASSES, type Conditions, type LapPost, type SharedLap, type User, VISIBILITIES, type VehicleClass, type Visibility } from '../social/contracts'
import { fileName, idOf, writeLapFile } from '../social/lapFile'
import { sourcesOf } from '../social/mine'
import { WHO, lineOf, preparing, useMedia } from '../social/ui'
import { keepLap, postOf } from './keepLap'
import { NOTE_MAX, OTHERS_MAX, renamed, type Letter } from './letter'
import { letterOf, noteSent } from './letters'
import { type MyLap, moreLaps, plain } from './more'
import { clockOf, type Talk } from '../talk/clock'
import { soundOf } from '../talk/keep'
import './sendFriend.css'

export interface ToSend {
  /** Mine: its video can go too. */
  post: LapPost
  vs?: LapPost | null
  analysis?: Analysis | null
  /** The friend's lap this one answers. */
  reply?: LapPost | null
}
const DAY_MS = 864e5, TYPE = 'application/x-pacerlap'
const mb = (n: number): string => (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`)
/** A lap that may be handed on: my own, or one that came in a file. A sample driver's stays here. */
const mayGo = (p?: LapPost | null): boolean => !!p && (!!p.mine || p.source === 'file')
/** The day the recording's own clock says, where it has one. */
async function dayOf(id: string): Promise<string | null> {
  const token = (await sourcesOf([id])).get(id), { kept, pbOf } = await import('../social/libraryWork'), k = token && (await kept()).find((x) => x.token === token)
  return k ? pbOf(k.rec).date : null
}

function Switch(props: { icon: IconName; title: string; line?: string; on: boolean; off?: boolean; set: (v: boolean) => void }) {
  return <button type="button" class="save-row" role="switch" aria-checked={props.on} disabled={props.off} onClick={() => props.set(!props.on)}><Icon name={props.icon} size={22} /><span><b>{props.title}</b>{props.line ? <span class="k-meta">{props.line}</span> : null}</span><i /></button>
}

function Send(props: ToSend & { me: User; close: () => void }) {
  const { post, vs, reply, me, close } = props, { media, fraction } = useMedia(post), film = media?.state === 'ready'
  // A friend's lap goes back to that friend; to anybody else only where the user says so (WEB-235).
  const x = props.analysis, notes = !!x && mayGo(vs), other = mayGo(vs) && vs!.id !== reply?.id, back = !!vs?.mine || (!!reply && vs?.author.id === reply.author.id)
  const [note, write] = useState(''), [video, setVideo] = useState(true), [both, setBoth] = useState(!!vs?.mine || (notes && back)), [said, setSaid] = useState(notes && back), [dated, setDated] = useState(false), [weight, setWeight] = useState(false), beside_ = (both && other) || said
  const { media: its, fraction: part2 } = useMedia(vs ?? post), film2 = !!vs?.mine && its?.state === 'ready', [video2, setVideo2] = useState(true)
  // A voice is somebody's own: it goes along only while its switch is on.
  const [spoken, setSpoken] = useState(true), [voice, setVoice] = useState<Blob | null>(null), talks = !!x?.talk && (!x.talk.sound || !!voice)
  useEffect(() => { if (x?.talk?.sound) void soundOf(x.id).then(setVoice, console.error) }, [])
  const [day, setDay] = useState<string | null>(null), [file, setFile] = useState<File | null>(null), [error, say] = useState<string | null>(null), [saved, setSaved] = useState<string | null>(null), [busy, hold] = useState(false)
  const ref = useRef(''), turn = useRef(0), name = useMemo(() => fileName(post, `${lapTime(post.lapTimeS)} ${me.name}`), [])
  useEffect(() => { void dayOf(post.id).then(setDay, () => {}) }, [])
  // More of my laps (WEB-284): with several a friend sees what I always do.
  const [laps, setLaps] = useState<MyLap[]>([]), [picked, pick] = useState<readonly MyLap[]>([]), room = OTHERS_MAX - ((both && other) || said ? 1 : 0), more = picked.slice(0, room)
  // A weight is personal (WEB-283): in the file only while its switch is on, and nobody else's ever.
  const kgs = [...[post, ...(beside_ && vs?.mine ? [vs] : [])].map((p) => p.setup?.weightKg), ...more.map((l) => l.setup?.weightKg)].filter((x) => x !== undefined)
  useEffect(() => { void moreLaps(post, vs?.mine ? [vs] : []).then(setLaps, console.warn) }, [])
  // The file as it stands, so that its size is true and a share opens at the press. Before the page is painted: no press is of the file before.
  useLayoutEffect(() => {
    const now = ++turn.current
    setFile(null)
    const t = setTimeout(() => void (async () => {
      try {
        const sharedAt = Math.floor(Date.now() / DAY_MS) * DAY_MS, { lap: { clip, ...bare }, ...got } = await api.exportPost(post.id, weight), lap: SharedLap = { ...bare, sharedAt, visibility: 'private' }   // who may see it here is nobody else's to know
        const beside = (both && other) || said ? [await plain(vs!, sharedAt, weight)] : [], itsFilm = beside.length && film2 && video2 ? await api.exportPost(vs!.id) : null, answers = reply ? (await letterOf(reply.id))?.ref : undefined
        const ids = [post.id, ...(beside.length ? [vs!.id] : [])], at = (id: string) => { const i = ids.indexOf(id); return i < 0 ? undefined : String(i) }
        const letter: Letter = { note: note.trim(), ...(dated && day ? { drivenOn: day } : {}), ...(answers ? { answers } : {}), others: [...beside, ...(await Promise.all(more.map((l) => l.make(sharedAt, weight))))], ...(itsFilm?.clip && itsFilm.lap.clip ? { clip: itsFilm.lap.clip } : {}),
          ...(said && x ? { analysis: { title: x.title, text: x.text, a: Number(at(x.a.id)), b: Number(at(x.b.id)), notes: x.notes.map(({ id: _, drawing, ...n }) => { const d = drawing && renamed(drawing, at); return { ...n, ...(d ? { drawing: d } : {}) } }) } } : {}) }
        const talk: Talk | undefined = said && talks && spoken ? x!.talk : undefined, ink = talk?.ink && renamed(talk.ink, at)
        if (talk && letter.analysis) letter.analysis.talk = { ...talk, ...(ink ? { ink } : {}) }
        const sound = talk?.sound && voice ? { sound: voice } : {}
        const other_ = letter.clip ? { other: { clip: itsFilm!.clip, poster: itsFilm!.poster } } : {}
        const blob = await writeLapFile(video && clip && got.clip ? { lap: { ...lap, clip }, letter, ...got, ...other_, ...sound } : { lap, letter, ...other_, ...sound })
        ref.current = await idOf(lap)
        if (now === turn.current) { setFile(new File([blob], name, { type: TYPE })); say(null) }
      } catch (e) { if (now === turn.current) say(lineOf(e)) }
    })(), note ? 350 : 0)
    return () => clearTimeout(t)
  }, [note, video, video2, weight, both, said, spoken, voice, dated, day, film, film2, more.map((l) => l.ms).join()])
  const can = useMemo(() => { try { return !!file && !!navigator.canShare?.({ files: [file] }) } catch { return false } }, [file])
  const out = async (how: () => Promise<string | null>) => {
    if (!file || busy) return
    hold(true)
    say(null)
    try { const f = file, done = await how(); await noteSent(ref.current, post.id); setSaved(done ? `${done}, ${mb(f.size)}` : 'Handed over') } catch (e) {
      if ((e as Error).name !== 'AbortError') say(e instanceof DOMException ? `The file couldn't be saved: ${e.message}` : lineOf(e))
    }
    hold(false)
  }
  // First of all, while the click still counts as one; 'documents', never where the footage is.
  const save = () => out(async () => { const f = file!, to = await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'documents', types: [{ description: 'Pacer lap', accept: { [TYPE]: ['.pacerlap'] } }] }); await keep(f, name, to ?? null); return to?.name ?? name })
  const share = () => out(async () => { await navigator.share({ files: [file!], title: name }); return null })
  if (saved) return (
    <div class="save">
      <span class="save-ok"><Icon name="check" size={32} /></span>
      <p class="save-name"><b>{saved}</b></p>
      <p role="status">{saved === 'Handed over' ? 'Your friend opens it in Pacer.' : 'Send it any way you like. Your friend drops it on Pacer, or opens it from Create.'}</p>
      <button type="button" class="k-btn primary big wide" ref={(b) => b?.focus()} onClick={close}>Done</button>
    </div>
  )
  const withOther = beside_, whose = vs?.mine ? 'my other lap' : `${vs?.author.name}'s lap`
  const inside = ['your name, handle and face', 'the track, class and conditions', [post, ...(beside_ && vs ? [vs] : []), ...more].some((p) => p.setup?.kartType || p.setup?.tyres) ? 'the kart type and tyre age you typed' : '', kgs.length && weight ? 'your weight with the kart' : '', 'lap time, line, speeds and g-forces', post.session ? 'the times of all laps that day' : '', post.caption ? 'the caption' : '', film && video ? 'the video with its sound' : '', withOther ? (vs?.mine ? `your other lap${film2 && video2 ? ', and its video with its sound' : ''}` : whose) : '', more.length ? `${more.length} more of your laps, without video` : '', said ? 'your notes and drawings' : '', said && talks && spoken ? (voice ? 'your talk, with your voice' : 'your talk') : '', note.trim() ? 'your note' : '', dated && day ? 'the day you drove it' : '', 'the day you send it'].filter(Boolean)
  return (
    <form class="save" onSubmit={(e) => { e.preventDefault(); void (can ? share() : save()) }}>
      <div class="save-lap"><span class="save-art" data-theme="dark"><TrackArt line={post.trace} foot={0} /></span>
        <div><span class="save-who"><Avatar user={me} size={28} /><b>{me.name}</b></span><LapTime s={post.lapTimeS} size="l" /><p class="k-meta">{post.track.name}</p>
          {vs ? <p class="save-vs"><DeltaPill s={post.lapTimeS - vs.lapTimeS} level={vs.mine ? undefined : lapLevel(post, vs)} size="s" /><span class="k-meta">{vs.mine ? 'to your other lap' : `to ${vs.author.name}`}</span></p> : null}</div></div>
      <label class="save-note"><span class="soc-sr">A note</span><textarea rows={2} maxLength={NOTE_MAX} placeholder={reply ? `Say something to ${reply.author.name}` : 'Say something'} value={note} onInput={(e) => write(e.currentTarget.value)} /></label>
      <div class="save-rows">
        {media && media.state !== 'still' ? <Switch icon="film-slate" title="Video" line={film ? mb(media.video?.bytes ?? 0) : media.state === 'preparing' ? preparing(fraction) : 'There is none on this lap'} on={film && video} off={!film} set={setVideo} /> : null}
        {notes ? <Switch icon="pencil-simple" title="Notes and drawings" line={x!.title} on={said} set={setSaid} /> : null}
        {notes && talks && said ? <Switch icon={voice ? 'microphone' : 'play'} title={voice ? 'Your voice' : 'Your talk'} line={`${clockOf(x!.talk!.ms)}${voice ? `, ${mb(voice.size)}` : ''}`} on={spoken} set={setSpoken} /> : null}
        {other ? <Switch icon="square-split-horizontal" title={vs!.mine ? 'My other lap' : `${vs!.author.name}'s lap`} line={said ? 'The notes are about it' : vs!.mine ? lapTime(vs!.lapTimeS) : back ? 'They sent it to you' : `Only ${vs!.author.name}, or who has it, can open it`} on={withOther} off={said} set={setBoth} /> : null}
        {withOther && vs?.mine && its && its.state !== 'still' ? <Switch icon="film-slate" title="Video of my other lap" line={film2 ? mb(its.video?.bytes ?? 0) : its.state === 'preparing' ? preparing(part2) : 'There is none on this lap'} on={film2 && video2} off={!film2} set={setVideo2} /> : null}
        {kgs.length ? <Switch icon="lock-simple" title="My weight" line={`${[...new Set(kgs)].join(' and ')} kg with the kart`} on={weight} set={setWeight} /> : null}
        {day ? <Switch icon="clock" title="The day I drove it" on={dated} set={setDated} /> : null}
      </div>
      {laps.length ? <div><h3 class="save-h">More of my laps <span class="k-meta">{more.length} of {room}</span></h3><div class="k-chips">{laps.map((l) => {
        const on = more.includes(l)
        return <Chip key={l.ms} on={on} onClick={() => (on || more.length < room ? pick(on ? more.filter((x) => x !== l) : [...more, l]) : toast(`${OTHERS_MAX + 1} laps is the most in one file`))}>{lapTime(l.timeS)}</Chip>
      })}</div></div> : null}
      <div class="save-says"><p><Icon name="file-arrow-up" size={18} /><span><b>In it</b> {inside.join(', ')}.</span></p>
        <p><Icon name="lock-simple" size={18} /><span><b>Stays here</b> GPS positions, the recording and its name{kgs.length && !weight ? ', your weight' : ''}{day && !dated ? ', the day you drove it' : ''}.</span></p></div>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="save-go">
        {can ? <button type="submit" class="k-btn primary big" disabled={busy}><Icon name="share-network" size={20} />Share</button> : null}
        <button type="button" class={`k-btn big ${can ? '' : 'primary'}`} disabled={!file || busy} onClick={() => void save()}><Icon name="download-simple" size={20} />Save file<span class="save-size tnum">{file ? mb(file.size) : '…'}</span></button>
      </div>
    </form>
  )
}

/** A lap nobody shared yet: what a lap says of its kart and the day is asked first, then it is mine and only mine. */
function About(props: { slot: Slot; /** Others are to see it (WEB-268). */ others?: boolean; done: (is: { vehicleClass: VehicleClass; conditions: Conditions; visibility: Visibility }) => Promise<void> }) {
  const [who, setWho] = useState<Visibility>(props.others ? 'public' : 'private'), [cls, setCls] = useState<VehicleClass>(props.slot.post.vehicleClass), [sky, setSky] = useState<Conditions>('Dry'), [busy, hold] = useState(false), [error, say] = useState<string | null>(null)
  useEffect(() => { const id = props.slot.post.track.id; if (id) void api.myLaps(id).then((l) => { if (l[0]) setCls(l[0].vehicleClass) }, () => {}) }, [])
  return (
    <form class="save" onSubmit={(e) => { e.preventDefault(); hold(true); props.done({ vehicleClass: cls, conditions: sky, visibility: who }).catch((x: Error) => { say(x instanceof DOMException ? 'That did not work. Try again.' : x.message); hold(false) }) }}>
      <div class="save-lap"><span class="save-art" data-theme="dark"><TrackArt line={props.slot.post.trace} foot={0} /></span><div><LapTime s={props.slot.post.lapTimeS} size="l" /><p class="k-meta">{props.slot.post.track.name}</p></div></div>
      <div><h3 class="save-h">Class</h3><div class="k-chips">{VEHICLE_CLASSES.map((c) => <Chip key={c} on={c === cls} onClick={() => setCls(c)}>{c}</Chip>)}</div></div>
      <div><h3 class="save-h">Track was</h3><div class="k-chips">{CONDITIONS.map((c) => <Chip key={c} on={c === sky} onClick={() => setSky(c)}>{c}</Chip>)}</div></div>
      {props.others ? <div><h3 class="save-h">Who sees your laps</h3><div class="k-chips">{VISIBILITIES.filter((v) => v !== 'private').map((v) => <Chip key={v} on={v === who} onClick={() => setWho(v)}>{WHO[v]}</Chip>)}</div></div> : null}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      {props.others ? null : <p class="k-meta save-in"><Icon name="lock-simple" size={18} />Kept with your laps. Only you see it here.</p>}
      <button type="submit" class="k-btn primary big wide" disabled={busy}>{busy ? 'One moment…' : 'Next'}</button>
    </form>
  )
}

/** Laps of a recording as posts of mine, for a talk over them (WEB-268); asked about once. Null: closed without an answer. */
export async function keepSlots(slots: readonly Slot[], others: boolean): Promise<LapPost[] | null> {
  let out: LapPost[] | null = null
  const had = await Promise.all(slots.map(async (x) => { if (!x.local) return api.post(x.key); const from = await sourceOf(x.key); return from && postOf(from.s, from.lap) }))
  if (had.every((p) => p)) return had as LapPost[]
  await asNamed(null, async () => {
    const about = slots.find((x) => x.local)!
    await openSheet({ title: slots.filter((x) => x.local).length > 1 ? 'About these laps' : 'About this lap' }, (close) => <About slot={about} others={others} done={async (is) => { const all: LapPost[] = []; for (const x of slots) all.push(await keepLap(x, is)); out = all; close() }} />)
  })
  return out
}
/** The analysis I wrote of these two, the last one. */
const writtenOf = async (a: string, b: string): Promise<Analysis | null> => (await analyses({ lapId: a }).catch(() => ({ items: [] as Analysis[] }))).items.find((x) => x.mine && [x.a.id, x.b.id].includes(b)) ?? null

export async function openSendFriend(from: HTMLElement | null, what: ToSend): Promise<void> {
  await asNamed(from, async () => {
    const me = (await api.me())!, vs = what.vs ?? null, x = what.analysis === undefined && vs ? await writtenOf(what.post.id, vs.id) : what.analysis
    await openSheet({ title: what.reply ? `Answer ${what.reply.author.name}` : 'Send to a friend' }, (close) => <Send {...what} analysis={x} me={me} close={close} />)
    if (from?.isConnected) from.focus({ preventScroll: true })
  })
}
/** Out of the studio: the lap in focus if it is mine, else another of mine, and the one it is compared with. */
export async function sendSlots(from: HTMLElement | null, slots: readonly Slot[], focus: number, reply?: LapPost | null): Promise<void> {
  const own = slots[focus]?.post.mine ? slots[focus]! : slots.find((x) => x.post.mine)
  if (!own) return
  const other = slots.find((x) => x !== own && x === slots[0]) ?? slots.find((x) => x !== own)
  const go = async (post: LapPost, beside: LapPost | null) => openSendFriend(from, { post, vs: beside, reply })
  if (!own.local) return go(await api.post(own.key), other && !other.local ? other.post : null)
  let post: LapPost | null = null, beside = other && !other.local ? other.post : null
  await openSheet({ title: 'About this lap' }, (close) => <About slot={own} done={async (is) => { post = await keepLap(own, is); if (other?.local) beside = await keepLap(other, is); close() }} />)
  if (post) setTimeout(() => void go(post!, beside), 220)
}
/** From the send sheet, on a lap, a comparison or an analysis. */
export async function sendWhat(from: HTMLElement | null, w: Attach): Promise<void> {
  const x = w.kind === 'analysis' ? await analysis(w.id) : undefined, ids = x ? [x.a.id, x.b.id] : w.kind === 'lap' ? [w.postId] : w.kind === 'compare' ? [w.a, w.b] : []
  const laps = await Promise.all(ids.map((id) => api.post(id))), post = laps.find((p) => p.mine)
  if (post) await openSendFriend(from, { post, vs: laps.find((p) => p !== post) ?? null, ...(x ? { analysis: x.mine ? x : null } : {}) })
}
/** One by its name in an address: a post, a lap of the open recording or of the library. */
export async function sendKey(from: HTMLElement | null, key: string): Promise<void> { const x = await slotOf(key); if (x) await sendSlots(from, [x], 0) }
