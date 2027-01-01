// "Post a lap" (WEB-98, made anew in WEB-218): three steps over what will be posted. The lap, from tiles; its cover, a frame of the
// video, the glowing line or a picture; the words, with the track, the class, the day and who sees it filled in (WEB-131, prefill.ts).
// Every field has an answer already, so Post may be pressed on any step. It never refuses: pressed before the list of tracks is in, it waits.
// A new lap of the whole session goes with it if wished (WEB-109). The clip (WEB-100) is made behind the post, which is there at once.
// Local only: the post is written to this browser's IndexedDB. From the open recording, or one of the library with no video asked for.

import { asYours } from './asYours'
import { straightsOf } from '../app/finish'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { store } from '../app/store'
import { summaryLine, type Diary } from '../analysis/diary'
import type { ChapterFile, Session } from '../contracts'
import { chaptersOf } from '../export/run'
import { cropped } from '../export/vertical'
import type { Film } from '../cards/reel'
import { coverAt } from '../cards/cover'
import { Screen } from '../cards/screen'
import { Strip } from '../cards/Strip'
import { Chip, Segmented } from '../kit/controls'
import { Icon, type IconName } from '../kit/Icon'
import { LapTime, RankChip } from '../kit/marks'
import { openSheet, SheetRow } from '../kit/Sheet'
import { TrackArt, artCanvas } from '../kit/TrackArt'
import { getAll } from '../store/db'
import { bind, covers, filmless } from '../analysis/beside'
import { reacquire } from '../store/recent'
import { hasHandles, homeOf, refsOf, type SessionRecord } from '../store/sessions'
import { api } from './api'
import { release } from './clipState'
import { CAPTION_MAX, CONDITIONS, VEHICLE_CLASSES, type Conditions, type LapPost, type LapSetup, type ShareDraft, type Track, type VehicleClass, type Visibility } from './contracts'
import { refreshFeed, requestKey } from './kept'
import { driven, matches } from './maths'
import { MentionInput } from './MentionInput'
import { remember, sourcesOf, tokenOf, trackOf } from './mine'
import { audience, captionOf, newest, trackOfLine } from './prefill'
import { to } from './routes'
import { toast } from '../kit/toast'
import { said } from './setup'
import { SetupFields } from './SetupFields'
import { ghostOf } from './shareFly'
import { telemetryOfLap, traceOfLap } from './fromSession'
import { lapsOfSession } from './sessionLaps'
import { alone, onWent } from '../kit/tabs'
import { Counts, Later, WHO, lineOf, plural } from './ui'
import { SIGN, WhoSees } from './WhoSees'
import { toldOf } from './win'
import { celebrate } from './Won'
import './shareSheet.css'

const NEW = ''
interface Answers { vehicleClass: VehicleClass; conditions: Conditions; visibility: Visibility; video: boolean }
/** The last answers here, for a track with no lap of mine yet. */
let last: Answers = { vehicleClass: 'Rental', conditions: 'Dry', visibility: 'public', video: true }
/** The class was chosen here before, so the profile's does not replace it. */
let chosen = false

/** What a track nobody named is called until it is renamed on its page: never the name of one that is there, or two
 *  circuits would become one. */
function unnamed(tracks: readonly Track[]): string {
  const taken = new Set(tracks.map((t) => t.name.toLowerCase()))
  for (let i = 1; ; i++) {
    const name = i > 1 ? `My track ${i}` : 'My track'
    if (!taken.has(name.toLowerCase())) return name
  }
}
interface Known {
  tracks: Track[]; track: string; name: string
  mine: Mine
  /** What a track without a lap of mine starts from. */
  start: Answers
}
/** WEB-172: what the recording's session record says of the day, where a lap can say the same: "Mixed" is none of the three. */
const DAY: Record<string, Conditions | undefined> = { dry: 'Dry', damp: 'Damp', wet: 'Wet' }
/** My laps at a track, and the recording each came from. */
interface Mine { track: string; laps: LapPost[]; from: Map<string, string> }
const mineAt = async (track: string): Promise<Mine> => {
  const laps = track === NEW ? [] : (await api.myLaps(track)).filter(driven)
  return { track, laps, from: await sourcesOf(laps.map((p) => p.id)) }
}
/** The class as it was at the last lap shared there; and the conditions, of the same day: a week after the rain a dry lap was about to go up as wet (SRV-97.24). */
const SAME_DAY_MS = 12 * 36e5
const startAt = (m: Mine, start: Answers, day?: Conditions): Answers => {
  const p = newest(m.laps)
  return { ...start, conditions: 'Dry', ...(p ? { vehicleClass: p.vehicleClass, ...(Date.now() - p.createdAt < SAME_DAY_MS ? { conditions: p.conditions } : {}) } : {}), ...(day ? { conditions: day } : {}) }
}

const loadClips = () => import('./clips')
const says = () => import('./SharedSays')
/** The same test as export/index.ts canExport; whether there is somewhere to keep the clip is asked for (clipStore.ts). */
const canClip = (): boolean =>
  typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

type Cover = 'video' | 'art' | 'picture'
type Panel = 'track' | 'class' | 'sky' | 'setup' | 'who' | null
const STEPS = ['Lap', 'Cover', 'Words'] as const
const COVERS: Record<Cover, [string, IconName]> = { video: ['Video', 'video-camera'], art: ['Track art', 'path'], picture: ['Picture', 'images'] }
const jpeg = (c: HTMLCanvasElement) => new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.86))
/** A picture as it is to be kept: no larger than it can be shown, and nothing of the file but what is seen (no place, no camera). */
function still(src: CanvasImageSource, w: number, h: number, most = 1600): HTMLCanvasElement {
  const k = Math.min(1, most / Math.max(w, h)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  c.getContext('2d', { alpha: false })!.drawImage(src, 0, 0, c.width, c.height)
  return c
}

export interface PostOf {
  /** What was pressed said which lap, or all of them: the sheet opens on its words, and the lap and the cover are a tap away (SRV-79). */
  named?: boolean
  session: Session; files: ChapterFile[]
  /** Kept in the library, and not open. */
  rec?: SessionRecord
  lapN?: number | null; whole?: boolean; demo?: boolean
  /** Its page has other times than were measured, which are what is posted (SRV-48.1): shown now, or put back as Share was pressed (SRV-56), said by a line that this sheet lies over. */
  shows?: 'film' | 'steady' | false
}

const NONE: ChapterFile[] = []
function Composer(props: PostOf & { lapN: number; bestN: number; whole: boolean; named?: boolean; close: () => void }) {
  const { session, close, demo, rec } = props
  const [given, setFiles] = useState(filmless(session) ? NONE : props.files), [noFiles, setNoFiles] = useState<string | null>(null)
  const laps = useMemo(() => session.laps.filter((l) => l.valid), [session])
  const [step, go] = useState(props.named ? 2 : 0), [all, unfold] = useState(false), [panel, show] = useState<Panel>(null)
  const [picked, setN] = useState(props.lapN), [whole, setWhole] = useState(props.whole)
  const n = whole ? props.bestN : picked, lap = laps.find((l) => l.n === n)!
  const files = covers(session, lap) ? given : NONE, film = files.length > 0 && canClip() && !noFiles   // SRV-41: a film beside a log may not have every lap
  const traces = useMemo(() => new Map(laps.map((l) => [l.n, traceOfLap(session, l)])), [session]), trace = traces.get(n) ?? null
  const [tracks, setTracks] = useState<Track[] | null>(null), named = session.track.name ?? ''
  const [fits, setFits] = useState<string | null>(null), [track, setTrack] = useState(NEW), [name, setName] = useState(''), [caption, setCaption] = useState('')
  const [start, setStart] = useState(last), [own, setOwn] = useState<Partial<Answers>>({}), v: Answers = { ...start, ...own, ...(demo ? { visibility: 'private' } : {}) }   // `own`: picked by hand here. A lap of the demo is nobody's: only the reader sees it (WEB-310)
  const [mine, setMine] = useState<Mine | null>(null), [diary, setDiary] = useState<Diary | undefined>(undefined)
  const [error, say] = useState<string | null>(null), [busy, setBusy] = useState(false), [ownSetup, setSetup] = useState<LapSetup | null>(null)
  const key = useRef(requestKey()).current   // a retry makes no second lap
  // Before anything is filled in; and again at the press, if it was said only then.
  const drove = useRef(''), [his, theirs] = useState(!demo), yours = async () => { const who = await asYours(session, drove.current); if (who !== null) { drove.current = who; theirs(!!who) } return who }   // `his`: no best of mine, nor anything said of it as one
  useEffect(() => { if (!demo) void yours().then((who) => { if (who === null) close() }) }, [])

  // ---- the cover
  const [cover, setCover] = useState<Cover>(files.length ? 'video' : 'art'), [frame, setFrame] = useState(0.35), [photo, setPhoto] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => { if (!files.length && cover === 'video') setCover('art') }, [files, cover])
  const reel = useMemo(() => {
    const pieces = files.length ? chaptersOf(session, files, lap.startMediaT, lap.endMediaT).map((c) => ({ url: URL.createObjectURL(c.file), startS: c.mediaStartS })) : []
    return pieces.length ? { pieces, close: () => pieces.forEach((p) => URL.revokeObjectURL(p.url)), chapters: async () => [] } satisfies Film : null
  }, [files, lap])
  const [screen, setScreen] = useState<Screen | null>(null), [, redraw] = useState(0), canvas = useRef<HTMLCanvasElement>(null), view = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!reel) return
    const s = new Screen(reel, () => redraw((x) => x + 1))
    setScreen(s)
    return () => { s.close(); reel.close(); setScreen(null) }
  }, [reel])
  const held = useRef(false)   // picked by hand, or posted: the cover is not changed after that
  useEffect(() => {
    if (!reel) return
    let off = false
    held.current = false
    void coverAt(reel, lap.startMediaT, lap.endMediaT, () => off || held.current).then((x) => { if (x !== null) setFrame(x) }, console.error)
    return () => { off = true }
  }, [reel])
  const at = lap.startMediaT + frame * (lap.endMediaT - lap.startMediaT)
  useEffect(() => { if (cover === 'video') screen?.at(at) }, [screen, at, cover])
  const blind = cover === 'video' && !!screen?.bad
  useEffect(() => { if (blind) setCover('art') }, [blind])
  useEffect(() => {
    const c = canvas.current, p = cover === 'video' ? screen?.picture : photo && { src: photo, w: photo.width, h: photo.height }
    if (!c || !p?.w) return
    const r = cropped(p.w, p.h, c.width, c.height, { x: 0.5, y: 0.5, zoom: 1 })
    c.getContext('2d')!.drawImage(p.src, r.x, r.y, p.w * r.k, p.h * r.k)
  })
  const pick = useRef<HTMLInputElement>(null)
  const chooseCover = (c: Cover) => (c === 'picture' && !photo ? pick.current?.click() : setCover(c))
  const taken = async (f?: File) => {
    if (!f) return
    say(null)
    try {
      const b = await createImageBitmap(f)
      setPhoto(still(b, b.width, b.height))
      b.close()
      setCover('picture')
    } catch { say("That picture can't be read here. A JPEG or PNG can.") }
  }
  const addVideo = async () => {
    say(null)
    try {
      setFiles(bind(await reacquire(rec!), session))
      setCover('video')
    } catch (e) { say((e as Error).message) }
  }

  // ---- what is known of the track, asked again after it failed
  const known = useRef<Promise<Known> | null>(null)
  const look = () => (known.current ??= Promise.all([api.tracks(), trackOf(session), api.me(), api.privacy(), rec ? rec.diary : getAll<SessionRecord>('sessions').then((l) => homeOf(l, session.key, refsOf(props.files))?.diary, () => undefined)]).then(async ([all, before, me, { visibility: who }, written]) => {
    // This recording, or this circuit, was shared from before: its track again, not a second one. Known by its name, or by its line.
    const best = traces.get(props.bestN)
    const same = all.find((t) => t.id === before) ?? (named ? all.find((t) => t.name.toLowerCase() === named.toLowerCase()) : undefined), like = same ?? (best ? trackOfLine(best, all) : undefined)
    const [there, latest] = await Promise.all([mineAt(like?.id ?? NEW), me ? api.userLaps(me.handle) : null])
    const is: Known = { tracks: all, track: there.track, name: named || unnamed(all), mine: there,
      start: { ...last, vehicleClass: chosen ? last.vehicleClass : me?.vehicleClass ?? last.vehicleClass, visibility: audience(who, latest?.items.find(driven)?.visibility) } }
    setTracks(all)
    setFits((best && trackOfLine(best, all))?.id ?? null)
    setTrack(is.track)
    setName(is.name)
    setMine(there)
    setDiary(written)
    setStart(startAt(there, is.start, DAY[written?.conditions ?? '']))
    return is
  }).catch((e) => { known.current = null; throw e }))
  const aim = useRef<string | null>(null), noted = DAY[diary?.conditions ?? '']   // nothing until it is on the sheet: what is shared was there to be seen
  /** Another track, by hand: its last class and conditions. */
  const move = (to: string) => {
    setTrack(to)
    aim.current = to
    void Promise.all([look(), mineAt(to)]).then(([is, m]) => { if (aim.current === to) { setMine(m); setStart(startAt(m, is.start, noted)) } }).catch(() => {})   // Post asks again, and says it
  }
  useEffect(() => { void loadClips().then((m) => m.whyNoFiles().then(setNoFiles)).catch(() => {}) }, [files])
  useEffect(() => { look().catch((e) => say(lineOf(e))) }, [])

  // ---- what it was driven with (WEB-283): the kart type of the last lap here, and the tyres of my private session record, go along only once they stood
  // on the sheet and were left there. The weight is never filled in.
  const before = mine?.track === track ? newest(mine.laps)?.setup : undefined, aged = !demo && diary?.tyre_laps !== undefined
  const offered: LapSetup = { ...(before?.kartType ? { kartType: before.kartType } : {}), ...(aged ? { tyres: { n: diary!.tyre_laps!, of: 'laps' as const } } : {}) }, setup = ownSetup ?? offered, stood = useRef(''), [off, setOff] = useState(false)   // `off`: my weight went from every lap (WEB-292)
  useEffect(() => { if (step === 2 && !panel) stood.current = JSON.stringify(offered) })

  // ---- the words
  const offer = useMemo(() => (trace && !his && mine?.track === track && tracks
    ? captionOf({ ...v, lapTimeS: lap.timeS, maxSpeed: trace.maxSpeed, laps: whole ? laps.length : 0 }, mine.laps, mine.from, tokenOf(session)) : ''), [trace, mine, track, tracks, whole, v.vehicleClass, v.conditions, v.visibility, his])
  // Taken, it was true of what the sheet said then: when that changes it goes, and what is true now is offered.
  const used = useRef('')
  useEffect(() => {
    const was = used.current
    if (!was || was === offer) return
    used.current = ''
    setCaption((c) => c.replace(was, '').trim())
  }, [offer])
  // WEB-172: the tyres and the note are the driver's own: they go with a lap only by his press, into the caption, where they can be read.
  const wrote = [summaryLine(diary && { ...diary, conditions: undefined }), diary?.notes?.replace(/\s+/g, ' ')].filter(Boolean).join(' · ').replace(/\s+/g, ' ')
  const add = (more: string) => [caption.trim(), more].filter(Boolean).join(' ')
  const pb = !demo && !his && mine?.track === track && !!mine.laps.length && mine.laps.every((p) => p.vehicleClass !== v.vehicleClass || p.lapTimeS > lap.timeS) && mine.laps.some((p) => p.vehicleClass === v.vehicleClass)

  // Post was pressed, and only then a name was asked for (SRV-101): it says why, and once there is one the lap goes up by itself.
  const [due, owe] = useState(false), [ready, once] = useState(0)
  useEffect(() => { if (ready) void submit() }, [ready])
  // The same lap stood ready in another tab too, and was posted there (SRV-101): not a second time from here.
  const it = `lap ${session.key} ${n} ${whole}`
  const elsewhere = (at: string) => toast('Posted in another tab', { action: { label: 'See it', run: () => { location.hash = at } } })
  useEffect(() => onWent((what, said, at) => { if (what !== it || busy) return; if (said === JSON.stringify(caption)) close() /* with other words it is told, and they stay */; elsewhere(at!) }), [it, busy, caption])
  const submit = async () => {
    if (busy || !trace) return
    const with_ = ownSetup ?? (stood.current === JSON.stringify(offered) ? offered : {})
    setBusy(true)
    held.current = true
    say(null)
    if (!demo && (await yours()) === null) return setBusy(false)
    // Safari deletes what a site kept once it has not been opened for a week, others when the disk is short (WEB-123).
    const lasting = navigator.storage?.persist?.().catch(() => false)
    try {
      // What the fields say; or, pressed before the tracks were in, what they are about to.
      const is = await look()
      const [there, called] = tracks ? [track, name.trim() || is.name] : [is.track, is.name]
      const all = { ...startAt(mine && mine.track === there ? mine : there === is.track ? is.mine : await mineAt(there), is.start, noted), ...own, ...(demo ? { visibility: 'private' as const } : {}) }
      const { video, ...rest } = all, clip = film && video, day = whole ? lapsOfSession(session, lap) : null
      const p0 = screen?.picture
      const poster = noFiles ? null : cover === 'video' && p0?.w ? await jpeg(still(p0.src, p0.w, p0.h, 1280)) : cover === 'picture' && photo ? await jpeg(photo) : clip ? await jpeg(artCanvas({ line: trace, foot: 0.27 }, 864, 1080)) : null   // drawn anew: beside the words it stood 130 px high, and went up so (WEB-332)
      if (!demo) { last = all; chosen = true }
      const draft: ShareDraft = { track: there === NEW ? { name: called } : { id: there }, lapTimeS: lap.timeS, trace, telemetry: telemetryOfLap(session, lap) ?? undefined, caption, ...rest, ...(Object.keys(with_).length ? { setup: with_ } : {}), video: clip || !!poster, ...(demo ? { demo } : {}), ...(day ? { session: day } : {}) }
      const p = await alone(it, caption, () => api.share({ ...draft, key: key.of([n, whole, there, called, caption, all, with_, cover, frame]) }), (x) => to.lap(x.id))
      if (typeof p === 'string') { close(); return void elsewhere(p) }
      await remember(session, lap.n, p.id, p.track.id)
      // Chosen, and not only left as it stood: the next recording is held against a day of the same weather.
      if (own.conditions && !demo) void import('../store/weather').then((m) => m.weatherWas(session, own.conditions!.toLowerCase() as 'dry')).catch((e) => console.warn('[share] the weather is not in the record:', e))
      void import('../app/findPlace').then((m) => m.placed(session, p.track.name)).catch((e) => console.warn('[share] the recording keeps its old name:', e))
      if (clip) loadClips().then(async (m) => { if (poster) await api.setMedia(p.id, { state: 'preparing', poster }).catch(() => {}); return m.makeClip(p.id, session, files, lap, !!poster) }).catch((e) => { console.error(e); release(p.id) })
      else if (poster) await api.setMedia(p.id, { state: 'still', poster }).catch((e) => { console.error(e); return api.setMedia(p.id, { state: 'failed', line: "This browser didn't keep the picture." }) })   // the lap itself is posted by now
      refreshFeed()
      const [safe, at] = await Promise.all([Promise.race([lasting, new Promise((ok) => setTimeout(ok, 100, true))]), demo ? null : api.standing(p.id).catch(() => null)]), unsafe = !demo && safe === false, ghost = ghostOf(view.current)
      close()
      void celebrate(ghost, { post: p, told: toldOf(p, at), unsafe, more: demo ? { label: 'See it', run: () => { location.hash = to.lap(p.id) } } : { label: 'More', run: () => void openSheet({ title: 'Your lap' }, (shut) => <Posted post={p} unsafe={unsafe} close={shut} />) } })
      return
    } catch (err) {
      say(lineOf(err))
    }
    setBusy(false)
  }

  // ---- drawn
  const where = track === NEW ? name || named || (tracks ? 'Name the track' : '…') : tracks?.find((t) => t.id === track)?.name ?? '…'
  const row = (icon: IconName, title: string, value: string, to: Exclude<Panel, null>) => (
    <button type="button" class={`mk-row ${to === 'setup' ? 'whole' : ''}`} onClick={() => show(to)}><Icon name={icon} size={20} /><span>{title}</span><b>{value}</b><Icon name="caret-right" size={16} /></button>
  )
  const choices = <T extends string>(icon: IconName, all: readonly T[], on: T, set: (x: T) => void, said?: Record<T, string>): ComponentChildren =>
    all.map((x) => <SheetRow key={x} icon={<Icon name={icon} size={20} />} title={said?.[x] ?? x} on={x === on} onClick={() => { set(x); show(null) }} />)
  const PANELS: Record<Exclude<Panel, null>, [string, () => ComponentChildren]> = {
    track: [due ? 'Which track is it?' : 'Track', () => <TrackPanel tracks={tracks ?? []} fits={fits} on={track} name={name} due={due} pick={(id, called) => { move(id); if (called) setName(called); show(null); if (due) { owe(false); once((n) => n + 1) } }} />],
    class: ['Class', () => choices('steering-wheel', VEHICLE_CLASSES, v.vehicleClass, (vehicleClass) => setOwn({ ...own, vehicleClass }))],
    sky: ['Conditions', () => choices('sun', CONDITIONS, v.conditions, (conditions) => setOwn({ ...own, conditions }))],
    setup: ['Kart and weight', () => <SetupFields value={setup} set={setSetup} last={off ? undefined : before?.weightKg} onOff={() => setOff(true)} />],
    who: ['Who can see it', () => <WhoSees now={v.visibility} pick={(visibility) => { setOwn({ ...own, visibility }); show(null) }} />],
  }
  // Folded until it is asked for, or has something in it that would go along (SRV-79): who posts a first lap has a caption to write.
  const more = all || Object.keys(setup).length > 0 || !!noted
  const about = <>
    {session.track.provisional ? <p class="k-meta">{((x) => (x ? `Timed from the straight after corner ${x.from}, where Pacer put the start line. The track’s own clock may say a little else.` : 'Timed from a start line that Pacer chose. The track’s own clock may say a little else.'))(straightsOf(session).find((x) => x.here))}</p> : null}
    {props.shows ? <p class="k-meta">{props.shows === 'film' ? 'Times from the film' : 'The steadier times'} stay on your page: a lap is posted with the time GPS measured.</p> : null}
  </>
  const back = () => (panel ? (owe(false), show(null)) : step && !(props.named && step === 2) ? go(step - 1) : close()), first = !panel && (!step || (props.named && step === 2)), title = panel ? PANELS[panel][0] : whole ? 'Post a session' : 'Post a lap'
  const body = panel ? <div class="mk-panel">{PANELS[panel][1]()}</div> : step === 0 ? (
    <>
      {laps.length > 1 ? <Segmented label="What to post" options={[{ value: 'lap', label: 'One lap' }, { value: 'all', label: `Whole session` }]} value={whole ? 'all' : 'lap'} onChange={(x) => setWhole(x === 'all')} /> : null}
      <div class="mk-tiles" role="radiogroup" aria-label="Lap">
        {laps.map((l) => { const t = traces.get(l.n), best = l.n === props.bestN && !session.track.provisional; return (
          <button key={l.n} type="button" role="radio" aria-checked={l.n === n} class="mk-tile" disabled={whole && l.n !== n} onClick={() => setN(l.n)} ref={(b) => { if (b && l.n === props.lapN && !b.dataset.on) { b.dataset.on = '1'; requestAnimationFrame(() => b.scrollIntoView({ block: 'center', inline: 'center' })) /* once the sheet is up: of 49 laps the chosen one was far below (WEB-262) */ } }}>
            {t ? <TrackArt line={t} foot={0.3} /> : null}
            <span class="mk-tile-n">Lap {l.n}{best ? <Icon name="star" fill size={14} label="Best" /> : l.clean ? null : <small> · not clean</small>}</span><LapTime s={l.timeS} />
          </button>) })}
      </div>
      {props.named ? null : about}
    </>
  ) : step === 1 ? (
    <>
      <div class="k-chips" role="group" aria-label="Cover">
        {(Object.keys(COVERS) as Cover[]).filter((c) => c !== 'video' || reel).map((c) => <Chip key={c} icon={COVERS[c][1]} on={cover === c} onClick={() => chooseCover(c)}>{COVERS[c][0]}</Chip>)}
        {!given.length && rec && !filmless(session) && hasHandles(rec) ? <Chip icon="video-camera" onClick={() => void addVideo()}>Add its video</Chip> : null}
      </div>
      {cover === 'video' && reel && trace ? <Strip film={reel} from={lap.startMediaT} to={lap.endMediaT} trace={trace} at={frame} onAt={(x) => { held.current = true; setFrame(x) }} say={(x) => `${(x * lap.timeS).toFixed(1)} s`} /> : null}
      {cover === 'picture' ? <button type="button" class="k-btn" onClick={() => pick.current?.click()}><Icon name="images" size={20} />Another picture</button> : null}
      {film ? <button type="button" class="mk-row" role="switch" aria-checked={v.video} onClick={() => setOwn({ ...own, video: !v.video })}><Icon name="film-slate" size={20} /><span>Post the video with it</span><i class="mk-switch" /></button>
        : noFiles ? <p class="k-meta">{noFiles[0]!.toUpperCase() + noFiles.slice(1)}. The lap goes up as its track art.</p> : null}
    </>
  ) : (
    <>
      <div class="mk-say">
        <MentionInput long label="Caption" placeholder="Say something about it" value={caption} max={CAPTION_MAX} onValue={setCaption} />
        <div class="mk-offers">
          {offer && !caption.includes(offer) && add(offer).length <= CAPTION_MAX ? <button type="button" class="mk-offer" aria-label={`Use the suggested caption: ${offer}`} onClick={() => { used.current = offer; setCaption(add(offer)) }}><span>{offer}</span><b>Use</b></button> : null}
          {wrote && !caption.includes(wrote) && add(wrote).length <= CAPTION_MAX ? <button type="button" class="mk-offer" aria-label={`Add from your session record: ${wrote}`} onClick={() => setCaption(add(wrote))}><Icon name="lock-simple" size={16} /><span>{wrote}</span><b>Add</b></button> : null}
        </div>
      </div>
      <div class="mk-rows">
        {row('map-pin', 'Track', where, 'track')}
        {row('steering-wheel', 'Class', v.vehicleClass, 'class')}
        {demo ? null : row(SIGN[v.visibility], 'Who can see it', WHO[v.visibility], 'who')}
        {/* A first lap has nothing to be held against (SRV-79). */}
        {more || mine?.laps.length ? row('sun', 'Conditions', v.conditions, 'sky') : null}
        {more ? <>{row('gauge', 'Kart and weight', said(setup).join(' · ') + (setup.weightKg === undefined ? '' : ` (${WHO[setup.weightFor ?? 'private'].toLowerCase()})`) || 'Add', 'setup')}</>
          : <button type="button" class="mk-row" aria-expanded="false" onClick={() => unfold(true)}><Icon name="dots-three" size={20} /><span>More details</span><Icon name="caret-down" size={16} /></button>}
      </div>
      {aged && !ownSetup ? <p class="k-meta mk-from"><span>Tyre age from your session record</span><button type="button" class="k-btn small" onClick={() => { const { tyres: _, ...rest } = offered; setSetup(rest) }}>Leave it out</button></p> : null}
      {props.named ? about : null}
    </>
  )
  // A track nobody has named is asked for next, and Post did not post (SRV-101).
  const unnamedYet = import.meta.env.VITE_ONLINE && track === NEW && !(name || named) && !!tracks
  const post = <button key="post" type="button" class={`k-btn big ${step === 2 ? 'primary wide' : ''}`} disabled={busy || !trace} onClick={() => void submit()}>{busy ? 'Posting…' : unnamedYet ? (step === 2 ? 'Next' : 'Name the track') /* beside the one that leads to the next step */ : 'Post'}</button>
  return (
    <div class="mk" data-step={step} onKeyDown={(e) => { if (e.key === 'Escape' && panel) { e.preventDefault(); e.stopPropagation(); back() } }}>
      <header class="mk-top">
        <button type="button" class="k-icon-btn" aria-label={first ? 'Close' : 'Back'} onClick={back}><Icon name={first ? 'x' : 'arrow-left'} size={22} /></button>
        <h2 class="k-head">{title}</h2>{demo ? <span class="k-chip tag">Demo</span> : null}
        {first ? null : <button type="button" class="k-icon-btn mk-x" aria-label="Close" onClick={close}><Icon name="x" size={20} /></button>}
      </header>
      <div class="mk-view" ref={view} data-theme="dark">
        {cover === 'art' || !(cover === 'video' ? screen?.picture : photo) ? trace ? <TrackArt line={trace} foot={0.2} run={cover === 'art'} /> : null : null}
        <canvas ref={canvas} width={864} height={1080} hidden={cover === 'art' || !(cover === 'video' ? screen?.picture : photo)} role="img" aria-label="Cover" />
        <div class="mk-over">{pb ? <RankChip rank="pb" /> : null}<LapTime s={lap.timeS} size="l" /><span>{[where, demo ? 'Synthetic demo' : v.vehicleClass, ...(whole ? [plural(laps.length, 'lap')] : [])].join(' · ')}</span></div>
      </div>
      <div class="mk-side">
        {panel ? null : <ol class="mk-steps">{STEPS.map((s, i) => <li key={s}><button type="button" aria-current={i === step ? 'step' : undefined} class={i < step ? 'done' : undefined} onClick={() => go(i)}>{s}</button></li>)}</ol>}
        <div class="mk-body">{body}</div>
        {error ? <p class="mk-err" role="alert">{error}</p> : null}
        {panel ? null : <div class="mk-foot">{step < 2 ? <>{post}<button key="next" type="button" class="k-btn big primary" onClick={() => go(step + 1)}>Next</button></> : post}</div>}
      </div>
      <input ref={pick} type="file" accept="image/*" hidden aria-label="Cover picture" onChange={(e) => { void taken(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
    </div>
  )
}

/** One field: what is typed finds a track, or names a new one. */
function TrackPanel(props: { tracks: Track[]; /** The one that has the lap's line. */ fits: string | null; on: string; name: string; due: boolean; pick: (id: string, called?: string) => void }) {
  const [text, find] = useState(''), words = text.trim(), called = words || (props.on === NEW ? props.name.trim() : ''), form = useRef<HTMLFormElement>(null), since = useRef(performance.now())
  // The button pressed is gone: the keyboard goes on here, and Escape leads back, not out of the sheet.
  useLayoutEffect(() => { (props.due ? form.current!.querySelector('input')! : form.current!).focus({ preventScroll: true }) }, [])
  // The second of two quick presses on Post is no answer.
  const pick = (id: string, called?: string) => { if (performance.now() - since.current > 350) props.pick(id, called) }
  const list = props.tracks.filter((t) => matches(`${t.name} ${t.country}`, text)).sort((a, b) => Number(b.id === props.fits) - Number(a.id === props.fits)), same = props.tracks.find((t) => t.name.toLowerCase() === called.toLowerCase())
  const fresh = called && !same ? <SheetRow key="new" icon={<Icon name="plus" size={20} />} title={called} line="A new track" on={props.on === NEW && called === props.name} onClick={() => pick(NEW, called)} /> : null
  /** Enter takes what is meant beyond doubt: that name, the only track found, or a new one where none was. At once: what was typed first is no second press on Post. */
  const enter = (e: Event) => { e.preventDefault(); const one = words ? same ?? (list.length === 1 ? list[0] : undefined) : undefined; if (one) props.pick(one.id); else if (words && !list.length) props.pick(NEW, called) }
  return (
    <form ref={form} tabIndex={-1} class="mk-tracks" aria-label="Which track" onSubmit={enter}>
      {props.due ? <p class="k-meta mk-due" id="mk-due">Choose it, or type its name. Then your lap is posted.</p> : null}
      <label class="mk-find"><Icon name="magnifying-glass" size={18} /><input type="text" aria-label="Track's name" aria-describedby={props.due ? 'mk-due' : undefined} placeholder="Find a track, or name a new one" maxLength={60} autocomplete="off" enterkeyhint="done" value={text} onInput={(e) => find(e.currentTarget.value)} /></label>
      {/* SRV-100: ten names, and not a word which of them the lap fits (two of two). */}
      {props.fits ? null : words ? null : <p class="k-meta mk-due">{props.tracks.length ? 'Your lap has the shape of none of these. Type the name of your track.' : 'Type the name of your track.'}</p>}
      {/* Nobody found a place to say "the long one" (two of two). */}
      {fresh && words ? <p class="k-meta mk-due">More than one layout there? Put yours in the name, such as “long”.</p> : null}
      {list.length && words ? null : fresh}
      {list.map((t) => <SheetRow key={t.id} icon={<TrackArt line={{ x: t.outline.map((p) => p[0]), y: t.outline.map((p) => p[1]) }} bare width={2} />} title={t.name} line={[t.id === props.fits ? 'Your lap fits it' : '', t.country, `${Math.round(t.lengthM)} m`].filter(Boolean).join(' · ')} on={t.id === props.on} onClick={() => pick(t.id)} />)}
      {list.length && words ? fresh : null}
    </form>
  )
}

/** After it: its place, what it lost, the challenges it counts in. */
function Posted({ post, unsafe, close }: { post: LapPost; unsafe: boolean; close: () => void }) {
  const [counts, set] = useState<Awaited<ReturnType<typeof api.challengesOf>>>([])
  useEffect(() => { api.challengesOf(post.id).then(set, () => {}) }, [])
  return (
    <div class="mk-posted">
      <Counts in={counts} onGo={close} />
      <Later load={says} with={{ post, close }} />
      {unsafe ? <p class="k-meta">This browser may delete it: save a copy as a file</p> : null}
      {post.author.handle === 'you' ? <a class="k-btn wide" href="#/me" onClick={close}>Choose your name</a> : null}
      <a class="k-btn primary wide big" href={post.session ? to.session(post.id) : to.lap(post.id)} onClick={close}>See it</a>
    </div>
  )
}

/** Whether it opened: a recording with no timed lap has nothing to post. */
export function openComposer(o: PostOf): boolean {
  const valid = o.session.laps.filter((l) => l.valid)
  if (!valid.length || document.querySelector('.mk')) return false
  const best = valid.find((l) => l.n === o.session.summary.fastestN) ?? valid.reduce((a, b) => (b.timeS < a.timeS ? b : a))
  // As its laps are cut now: a start line still being put back would change them under the sheet (WEB-162).
  void openSheet({ title: 'Post a lap', kind: 'wide', bare: true, tall: 1, class: 'mk-dialog' }, (close) => (
    <Composer {...o} session={{ ...o.session }} lapN={(valid.find((l) => l.n === o.lapN) ?? best).n} bestN={best.n} whole={!!o.whole && valid.length > 1} named={o.named} close={close} />
  ))
  return true
}
/** Of the open recording: its best lap or lap `n`, or all of it. The lap that was looked at last was offered, and a slow one went out (SRV-101). */
export function openShareSheet(from: HTMLElement, whole = false, n?: number): void {
  const { session, view, files, demo } = store.get()
  // Its chunk may come late: a button no longer in sight was pressed on a page that was left meanwhile (WEB-185).
  if (session && from.getClientRects().length) openComposer({ session, files, lapN: n ?? session.summary.fastestN, whole, named: true, demo: !!demo, shows: session.film ? 'film' : view || session.steadier !== undefined ? 'steady' : false })
}
