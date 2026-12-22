// "Share lap…" (WEB-98): the selected lap of the open session, a picture of what will be shown, and
// the few things a recording cannot say. Every field has an answer already, but for the name of a
// track the app does not know.
// "Include video" (WEB-100) is on where the recording has a video: the post is there at once, and its
// clip is made behind it.
// Local only: the post is written to this browser's IndexedDB, and the sheet says so.

import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { store } from '../app/store'
import type { ChapterFile, Session } from '../contracts'
import { api } from './api'
import { CAPTION_MAX, CONDITIONS, VEHICLE_CLASSES, type LapPost, type Track, type VehicleClass, type Conditions, type Visibility } from './contracts'
import { refreshFeed } from './kept'
import { release } from './clipState'
import { remember, trackOf } from './mine'
import { to } from './routes'
import { LapMap, lineOf, telemetryOfLap, traceOfLap } from './ui'

const NEW = ''
const WHO: Record<Visibility, string> = { public: 'Public', followers: 'Followers', private: 'Only me' }
/** The last answers, offered again for the next lap. */
let last: { vehicleClass: VehicleClass; conditions: Conditions; visibility: Visibility; video: boolean } =
  { vehicleClass: 'Rental', conditions: 'Dry', visibility: 'public', video: true }

const loadClips = () => import('./clips')
/** The same test as export/index.ts canExport, and somewhere to keep the clip. */
const canClip = (): boolean =>
  typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && !!navigator.storage?.getDirectory

/** What there is to congratulate on (contracts.ts Honour). */
function honour({ honour: h, vehicleClass: cls, track }: LapPost): string {
  if (h!.byS === null) return `The first ${cls} lap at ${track.name}: the one to beat.`
  return `${h!.byS.toFixed(3)} s quicker than ${h!.kind === 'record' ? `any ${cls} lap` : `your best ${cls} lap`} at ${track.name}.`
}

function Sheet(props: { session: Session; files: ChapterFile[]; lapN: number; close: () => void }) {
  const { session, files, close } = props
  const film = files.length > 0 && canClip()
  const laps = session.laps.filter((l) => l.valid)
  const [n, setN] = useState(props.lapN)
  const lap = laps.find((l) => l.n === n)!
  const [trace, setTrace] = useState(() => traceOfLap(session, lap))
  const [tracks, setTracks] = useState<Track[]>([])
  const named = session.track.name ?? ''
  const [track, setTrack] = useState(NEW)
  const [name, setName] = useState(named)
  const [caption, setCaption] = useState('')
  const [v, setV] = useState(last)
  const [error, say] = useState<string | null>(null)
  const [size, setSize] = useState<((l: typeof lap) => number) | null>(null)
  const [busy, setBusy] = useState(false)
  const [post, setPost] = useState<LapPost | null>(null)
  const done = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (film) void loadClips().then((m) => setSize(() => m.clipBytes), () => {})
    void Promise.all([api.tracks(), trackOf(session)]).then(([all, before]) => {
      setTracks(all)
      // This recording, or this circuit, was shared from before: its track again, not a second one.
      const same = all.find((t) => t.id === before) ?? (named && all.find((t) => t.name.toLowerCase() === named.toLowerCase()))
      if (same) setTrack(same.id)
    }, (e) => say(lineOf(e)))
  }, [])
  useEffect(() => done.current?.focus(), [post])

  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy || !trace) return
    setBusy(true)
    say(null)
    try {
      last = v
      const { video, ...rest } = v
      const p = await api.share({ track: track === NEW ? { name } : { id: track }, lapTimeS: lap.timeS, trace, telemetry: telemetryOfLap(session, lap) ?? undefined, caption, ...rest, video: film && video })
      refreshFeed()
      await remember(session, lap.n, p.id, p.track.id)
      if (p.media) loadClips().then((m) => m.makeClip(p.id, session, files, lap)).catch((e) => { console.error(e); release(p.id) })
      setPost(p)
    } catch (err) {
      say(lineOf(err))
    }
    setBusy(false)
  }
  if (post) {
    return (
      <div class="soc-sheet">
        <h2>Shared on this browser</h2>
        <p>Lap {lap.n}, <b class="tnum">{lapTime(post.lapTimeS)}</b> at {post.track.name}, is on Home and on your page.{post.media ? ' Its video is being prepared: keep this tab open until it is done.' : ''}</p>
        {post.honour ? <p class="soc-honour"><b class="soc-tag own">{post.honour.kind === 'record' ? 'New record' : 'Personal best'}</b> {honour(post)}</p> : null}
        <p><a class="soc-link" href={to.track(post.track.id)} onClick={close}>See others on this track</a></p>
        <div class="soc-acts">
          <a class="soc-btn primary" ref={done} href={to.lap(post.id)} onClick={close}>See it</a>
          <button type="button" onClick={close}>Done</button>
        </div>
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
    <form class="soc-sheet" onSubmit={submit}>
      <h2 id="soc-share">Share a lap</h2>
      <div class="soc-sheet-lap">
        {trace ? <LapMap trace={trace} class="soc-map" width={3} /> : <p class="note">No line to show for this lap.</p>}
        <div>
          <span class="soc-time tnum">{lapTime(lap.timeS)}</span>
          <label>Lap
            <select value={n} onChange={(e) => {
              const k = Number(e.currentTarget.value)
              setN(k)
              setTrace(traceOfLap(session, laps.find((l) => l.n === k)!))
            }}>
              {laps.map((l) => <option key={l.n} value={l.n}>{l.n} · {lapTime(l.timeS)}{l.n === session.summary.fastestN ? ' ★' : ''}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div class="soc-fields">
        <label>Track
          <select value={track} onChange={(e) => setTrack(e.currentTarget.value)}>
            <option value={NEW}>New track…</option>
            {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        {track === NEW ? <label>Track name<input value={name} maxLength={60} required onInput={(e) => setName(e.currentTarget.value)} /></label> : null}
        {pick('Class', v.vehicleClass, VEHICLE_CLASSES, (vehicleClass) => setV({ ...v, vehicleClass }))}
        {pick('Conditions', v.conditions, CONDITIONS, (conditions) => setV({ ...v, conditions }))}
        {pick('Who can see it', v.visibility, ['public', 'followers', 'private'], (visibility) => setV({ ...v, visibility }), WHO)}
        <label class="full">Caption<input value={caption} maxLength={CAPTION_MAX} onInput={(e) => setCaption(e.currentTarget.value)} /></label>
      </div>
      {film ? (
        <label class="soc-check"><input type="checkbox" checked={v.video} onChange={(e) => setV({ ...v, video: e.currentTarget.checked })} />
          <span>Include video <span class="note">the lap's picture and sound, 720p{size ? `, about ${Math.max(1, Math.round(size(lap) / 1e6))} MB` : ''}</span></span></label>
      ) : null}
      <p class="note">In this version sharing is local: the lap stays in this browser, nothing is uploaded, and nobody else can see it. No GPS position is kept with it.</p>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="soc-acts">
        <button type="submit" class="primary" disabled={busy || !trace}>Share</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  )
}

export function openShareSheet(from: HTMLElement): void {
  const { session, files, selectedLapN } = store.get()
  const valid = session?.laps.filter((l) => l.valid) ?? []
  if (!session || !valid.length || document.querySelector('.soc-dialog')) return
  const lapN = (valid.find((l) => l.n === selectedLapN) ?? valid.find((l) => l.n === session.summary.fastestN) ?? valid[0]!).n
  const box = document.createElement('dialog')
  box.className = 'soc-dialog'
  box.setAttribute('aria-label', 'Share a lap')
  // The session view's keys (Space, F, C, ↑/↓) stay out of the sheet.
  box.addEventListener('keydown', (e) => e.stopPropagation())
  box.addEventListener('click', (e) => { if (e.target === box) box.close() })
  box.addEventListener('close', () => {
    render(null, box)
    box.remove()
    if (from.isConnected) from.focus()
  })
  document.body.append(box)
  render(<Sheet session={session} files={files} lapN={lapN} close={() => box.close()} />, box)
  box.showModal()
}
