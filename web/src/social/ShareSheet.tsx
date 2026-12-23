// "Share lap…" (WEB-98): the selected lap of the open session, a picture of what will be shown, and
// the few things a recording cannot say. Or the whole session (WEB-109): its best lap with the times of them all.
// Every field has an answer already (WEB-131: the class, the conditions and who sees it as they were last, prefill.ts), so one press is
// enough, and Share never refuses: pressed before the list of tracks is in, it waits for
// it, and says so if that takes long enough to be seen; a track the app does not know has a name to be changed later.
// "Include video" (WEB-100) is on where the recording has a video: the post is there at once, and its
// clip is made behind it.
// Local only: the post is written to this browser's IndexedDB, and the sheet says so.

import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { store } from '../app/store'
import type { ChapterFile, Session } from '../contracts'
import { api } from './api'
import { summaryLine, type Diary } from '../analysis/diary'
import { getAll } from '../store/db'
import { homeOf, refsOf, type SessionRecord } from '../store/sessions'
import { CAPTION_MAX, CONDITIONS, VEHICLE_CLASSES, type LapPost, type LapStanding, type ShareDraft, type Track, type VehicleClass, type Conditions, type Visibility } from './contracts'
import { refreshFeed, requestKey } from './kept'
import { driven } from './maths'
import { MentionInput } from './MentionInput'
import { release } from './clipState'
import { remember, sourcesOf, tokenOf, trackOf } from './mine'
import { audience, captionOf, newest, trackOfLine } from './prefill'
import { to } from './routes'
import { Counts, Later, LapMap, WHO, lapsOfSession, lineOf, plural, telemetryOfLap, traceOfLap } from './ui'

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
  /** The track was told by the lap's line alone. */
  byLine: boolean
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
/** The class and the conditions as they were at the last lap shared there. */
const startAt = (m: Mine, start: Answers, day?: Conditions): Answers => {
  const p = newest(m.laps)
  return { ...start, ...(p ? { vehicleClass: p.vehicleClass, conditions: p.conditions } : {}), ...(day ? { conditions: day } : {}) }
}
/** Waited for less than this, nothing is said of the waiting. */
const QUIET_MS = 250

const loadClips = () => import('./clips')
const says = () => import('./SharedSays')
/** The same test as export/index.ts canExport; whether there is somewhere to keep the clip is asked for (clipStore.ts). */
const canClip = (): boolean =>
  typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

/** What there is to congratulate on (contracts.ts Honour). */
function honour({ honour: h, vehicleClass: cls, track }: LapPost): string {
  if (h!.byS === null) return `The first ${cls} lap at ${track.name}: the one to beat.`
  return `${h!.byS.toFixed(3)} s quicker than ${h!.kind === 'record' ? `any ${cls} lap` : `your best ${cls} lap`} at ${track.name}.`
}

function Sheet(props: { session: Session; files: ChapterFile[]; lapN: number; bestN: number; whole: boolean; demo: boolean; close: () => void }) {
  const { session, files, close, demo } = props
  const [noFiles, setNoFiles] = useState<string | null>(null), film = files.length > 0 && canClip() && !noFiles
  const [lasts, setLasts] = useState(true)
  const laps = session.laps.filter((l) => l.valid)
  const [picked, setN] = useState(props.lapN), [whole, setWhole] = useState(props.whole)
  const n = whole ? props.bestN : picked, lap = laps.find((l) => l.n === n)!
  const trace = useMemo(() => traceOfLap(session, lap), [n])
  const [tracks, setTracks] = useState<Track[] | null>(null)
  const named = session.track.name ?? ''
  const [track, setTrack] = useState(NEW)
  const [name, setName] = useState('')
  const [caption, setCaption] = useState('')
  const [start, setStart] = useState(last), [own, setOwn] = useState<Partial<Answers>>({}), v = { ...start, ...own }   // `own`: picked by hand here
  const [mine, setMine] = useState<Mine | null>(null), [byLine, told] = useState(false), [diary, setDiary] = useState<Diary | undefined>(undefined)
  const [error, say] = useState<string | null>(null)
  const [size, setSize] = useState<((l: typeof lap) => number) | null>(null)
  const [busy, setBusy] = useState(false), [waiting, wait] = useState(false)
  const [post, setPost] = useState<LapPost | null>(null)
  const [counts, setCounts] = useState<LapStanding[]>([])
  const done = useRef<HTMLAnchorElement>(null)
  const key = useRef(requestKey()).current   // a retry makes no second lap
  /** The tracks, and which this recording is of; asked again after it failed. */
  const known = useRef<Promise<Known> | null>(null)
  const look = () => (known.current ??= Promise.all([api.tracks(), trackOf(session), api.me(), api.privacy(), getAll<SessionRecord>('sessions').then((l) => homeOf(l, session.key, refsOf(files))?.diary, () => undefined)]).then(async ([all, before, me, { visibility: who }, written]) => {
    // This recording, or this circuit, was shared from before: its track again, not a second one. Known by its name, or by its line.
    const best = traceOfLap(session, laps.find((l) => l.n === props.bestN)!)
    const same = all.find((t) => t.id === before) ?? (named ? all.find((t) => t.name.toLowerCase() === named.toLowerCase()) : undefined), like = same ?? (best ? trackOfLine(best, all) : undefined)
    const [there, latest] = await Promise.all([mineAt(like?.id ?? NEW), me ? api.userLaps(me.handle) : null])
    const is: Known = { tracks: all, track: there.track, name: named || unnamed(all), byLine: !same && !!like, mine: there,
      start: { ...last, vehicleClass: chosen ? last.vehicleClass : me?.vehicleClass ?? last.vehicleClass, visibility: audience(who, latest?.items.find(driven)?.visibility) } }
    setTracks(all)
    setTrack(is.track)
    setName(is.name)
    told(is.byLine)
    setMine(there)
    setDiary(written)
    setStart(startAt(there, is.start, DAY[written?.conditions ?? '']))
    return is
  }).catch((e) => { known.current = null; throw e }))
  /** Another track, by hand: its last class and conditions. */
  const move = (to: string) => {
    setTrack(to)
    told(false)
    aim.current = to
    void Promise.all([look(), mineAt(to)]).then(([is, m]) => { if (aim.current === to) { setMine(m); setStart(startAt(m, is.start, noted)) } }).catch(() => {})   // Share asks again, and says it
  }
  const aim = useRef<string | null>(null), noted = DAY[diary?.conditions ?? '']   // nothing until it is on the sheet: what is shared was there to be seen
  useEffect(() => {
    if (film) void loadClips().then((m) => { setSize(() => m.clipBytes); return m.whyNoFiles().then(setNoFiles) }).catch(() => {})
    look().catch((e) => say(lineOf(e)))
  }, [])
  useEffect(() => done.current?.focus(), [post])
  const offer = useMemo(() => (trace && mine?.track === track && tracks
    ? captionOf({ ...v, lapTimeS: lap.timeS, maxSpeed: trace.maxSpeed, laps: whole ? laps.length : 0 }, mine.laps, mine.from, tokenOf(session)) : ''), [trace, mine, track, tracks, whole, v.vehicleClass, v.conditions, v.visibility])
  // Taken, it was true of what the sheet said then: when that changes it goes, and what is true now is offered.
  const taken = useRef('')
  useEffect(() => {
    const was = taken.current
    if (!was || was === offer) return
    taken.current = ''
    setCaption((c) => c.replace(was, '').trim())
  }, [offer])
  // WEB-172: the tyres and the note are the driver's own: they go with a lap only by his press, into the caption, where they can be read.
  const wrote = [summaryLine(diary && { ...diary, conditions: undefined }), diary?.notes?.replace(/\s+/g, ' ')].filter(Boolean).join(' · ').replace(/\s+/g, ' '), withIt = [caption.trim(), wrote].filter(Boolean).join(' ')
  const kept = !!offer && caption.includes(offer), room = [caption.trim(), offer].filter(Boolean).join(' ')

  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy || !trace) return
    setBusy(true)
    say(null)
    // Safari deletes what a site kept once it has not been opened for a week, others when the disk is short (WEB-123).
    const lasting = navigator.storage?.persist?.().catch(() => false)
    const slow = setTimeout(() => wait(true), QUIET_MS)
    try {
      // What the fields say; or, pressed before the tracks were in, what they are about to.
      const is = await look()
      clearTimeout(slow)
      wait(false)
      const [at, called] = tracks ? [track, name.trim() || is.name] : [is.track, is.name]
      const all = { ...startAt(mine && mine.track === at ? mine : at === is.track ? is.mine : await mineAt(at), is.start, noted), ...own }
      if (!demo) { last = all; chosen = true }
      const { video, ...rest } = all, day = whole ? lapsOfSession(session, lap) : null
      const draft: ShareDraft = { track: at === NEW ? { name: called } : { id: at }, lapTimeS: lap.timeS, trace, telemetry: telemetryOfLap(session, lap) ?? undefined, caption, ...rest, video: film && video, ...(demo ? { demo } : {}), ...(day ? { session: day } : {}) }
      const p = await api.share({ ...draft, key: key.of([n, whole, at, called, caption, all]) })
      refreshFeed()
      await remember(session, lap.n, p.id, p.track.id)
      if (p.media) loadClips().then((m) => m.makeClip(p.id, session, files, lap)).catch((e) => { console.error(e); release(p.id) })
      setLasts(!!await Promise.race([lasting, new Promise((ok) => setTimeout(ok, 100, true))]))
      setCounts(await api.challengesOf(p.id).catch(() => []))
      setPost(p)
    } catch (err) {
      say(lineOf(err))
    }
    clearTimeout(slow)
    wait(false)
    setBusy(false)
  }
  if (post) {
    return (
      <div class="soc-sheet">
        <h2>Shared on this browser</h2>
        <p>{post.session ? `${plural(post.session.laps.length, 'lap')}, the best ` : `Lap ${lap.n}, `}<b class="tnum">{lapTime(post.lapTimeS)}</b> at {post.track.name}, {post.session ? 'are' : 'is'} on Home and on your page.{post.media ? ' Its video is being prepared: keep this tab open until it is done.' : ''}</p>
        {post.honour ? <p class="soc-honour"><b class="soc-tag own">{post.honour.kind === 'record' ? 'New record' : 'Personal best'}</b> {honour(post)}</p> : null}
        {demo ? <p class="soc-demo"><b class="soc-tag own">Demo</b> Nobody drove it, and its page says so: it is no record or best of yours.</p> : null}
        <Counts in={counts} onGo={close} />
        {demo ? null : <p><a class="soc-link" href={to.track(post.track.id)} onClick={close}>See others on this track</a></p>}
        {post.author.handle === 'you' ? <p class="note">It says “You” for now. <a class="soc-link" href="#/me" onClick={close}>Choose a name and a colour</a> whenever you like.</p> : null}
        {lasts ? null : <p class="note soc-may-go">This browser may delete it if you don't open Pacer for a while. “Save as file…” on its page keeps a copy.</p>}
        <div class="soc-acts">
          <a class="soc-btn primary" ref={done} href={post.session ? to.session(post.id) : to.lap(post.id)} onClick={close}>See it</a>
          <button type="button" onClick={close}>Done</button>
        </div>
        {demo ? null : <div class="soc-room"><Later load={says} with={{ post, close }} /></div>}
      </div>
    )
  }
  const pick = <T extends string>(label: string, value: T, all: readonly T[], on: (x: T) => void, say?: Record<T, string>) => (
    <label>{label}
      <select value={value} onChange={(e) => on(e.currentTarget.value as T)}>
        {all.map((o) => <option key={o} value={o}>{say?.[o] ?? o}</option>)}
      </select>
    </label>
  )
  return (
    <form class="soc-sheet soc-share" onSubmit={submit}>
      <h2 id="soc-share">{whole ? 'Share the session' : 'Share a lap'}</h2>
      {laps.length > 1 ? (
        <div class="soc-filter" role="group" aria-label="What to share">
          {([[false, 'One lap'], [true, 'The whole session']] as const).map(([w, t]) => <button key={t} type="button" aria-pressed={whole === w} onClick={() => setWhole(w)}>{t}</button>)}
        </div>
      ) : null}
      <div class="soc-sheet-lap">
        {trace ? <LapMap trace={trace} class="soc-map" width={3} /> : <p class="note">No line to show for this lap.</p>}
        <div>
          <span class="soc-time tnum">{lapTime(lap.timeS)}</span>
          {whole ? <span class="soc-whole"><b>{plural(laps.length, 'lap')}</b><span class="note">The best is lap {n}. The times of all go with it.</span></span> : <label>Lap
            <select value={n} onChange={(e) => setN(Number(e.currentTarget.value))}>
              {laps.map((l) => <option key={l.n} value={l.n}>{l.n} · {lapTime(l.timeS)}{l.n === session.summary.fastestN && !session.track.provisional ? ' ★' : ''}</option>)}
            </select>
          </label>}
          {session.track.provisional ? <span class="note">Provisional timing: the start/finish line isn't confirmed. Drag it into place under Analyse first.</span> : null}
        </div>
      </div>
      <div class="soc-fields">
        <div class="soc-where">
          <label>Track
            <select value={track} aria-busy={!tracks} onChange={(e) => move(e.currentTarget.value)}>
              <option value={NEW}>{tracks ? 'New track…' : named || 'Your tracks…'}</option>
              {tracks?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          {tracks && track === NEW ? <label>Track name<input value={name} maxLength={60} onInput={(e) => setName(e.currentTarget.value)} /></label> : byLine ? <span class="note">Known by the line of the lap.</span> : null}
        </div>
        {pick('Class', v.vehicleClass, VEHICLE_CLASSES, (vehicleClass) => setOwn({ ...own, vehicleClass }))}
        {pick('Conditions', v.conditions, CONDITIONS, (conditions) => setOwn({ ...own, conditions }))}
        {pick('Who can see it', v.visibility, ['public', 'followers', 'private'], (visibility) => setOwn({ ...own, visibility }), WHO)}
        <label class="full">Caption<MentionInput label="Caption" value={caption} max={CAPTION_MAX} onValue={setCaption} /></label>
        <div class="full soc-offer"><span class="note" aria-live="polite">{offer ? (kept ? 'The suggestion is in the caption.' : <>Suggested: <span class="tnum">{offer}</span></>) : ''}</span>
          <button type="button" disabled={!offer || kept || room.length > CAPTION_MAX} aria-label="Use the suggested caption" onClick={() => { taken.current = offer; setCaption(room) }}>Use it</button></div>
        {wrote && !caption.includes(wrote) ? <div class="full soc-offer soc-wrote"><span class="note">From your session record, not shared: {wrote}</span>
          <button type="button" disabled={withIt.length > CAPTION_MAX} title={withIt.length > CAPTION_MAX ? 'Too long for the caption' : undefined} aria-label="Add the session record to the caption" onClick={() => setCaption(withIt)}>Add it</button></div> : null}
      </div>
      {film ? (
        <label class="soc-check"><input type="checkbox" checked={v.video} onChange={(e) => setOwn({ ...own, video: e.currentTarget.checked })} />
          <span>Include video <span class="note">the {whole ? 'best lap' : 'lap'}'s picture{demo ? '' : ' and sound'}, 720p, about {size ? Math.max(1, Math.round(size(lap) / 1e6)) : '…'} MB</span></span></label>
      ) : noFiles || files.length ? <p class="note">Without its video: {noFiles ?? 'this browser cannot make one'}.</p> : null}
      <p class="note">In this version sharing is local: {whole ? 'the session' : 'the lap'} stays in this browser, nothing is uploaded, and nobody else can see it. No GPS position is kept with it. {demo ? 'A lap of the demo says so on its page, and counts for no record.' : 'Only public laps count for records and leaderboards.'}</p>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="soc-acts">
        <button type="submit" class="primary" disabled={busy || !trace}>Share</button>
        <button type="button" onClick={close}>Cancel</button>
        <span class="note" role="status">{waiting ? 'Waiting for the list of tracks…' : ''}</span>
      </div>
    </form>
  )
}

export function openShareSheet(from: HTMLElement, whole = false): void {
  const { session, files, selectedLapN, demo } = store.get()
  const valid = session?.laps.filter((l) => l.valid) ?? []
  // Its chunk may come late: a button no longer in sight was pressed on a page that was left meanwhile (WEB-185).
  if (!session || !valid.length || document.querySelector('.soc-dialog') || !from.getClientRects().length) return
  const best = valid.find((l) => l.n === session.summary.fastestN) ?? valid.reduce((a, b) => (b.timeS < a.timeS ? b : a))
  const box = document.createElement('dialog')
  box.className = 'soc-dialog'
  box.setAttribute('aria-label', 'Share')
  // The session view's keys (Space, F, C, ↑/↓) stay out of the sheet.
  box.addEventListener('keydown', (e) => e.stopPropagation())
  box.addEventListener('click', (e) => { if (e.target === box) box.close() })
  box.addEventListener('close', () => {
    render(null, box)
    box.remove()
    if (from.isConnected) from.focus()
  })
  document.body.append(box)
  // As its laps are cut now: a start line still being put back would change them under the sheet (WEB-162).
  render(<Sheet session={{ ...session }} files={files} lapN={(valid.find((l) => l.n === selectedLapN) ?? best).n} bestN={best.n} whole={whole && valid.length > 1} demo={!!demo} close={() => box.close()} />, box)
  box.showModal()
}
