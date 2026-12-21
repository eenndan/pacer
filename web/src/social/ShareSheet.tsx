// "Share lap…" (WEB-98): the selected lap of the open session, a picture of what will be shown, and
// the few things a recording cannot say. Every field has an answer already, but for the name of a
// track the app does not know.
// Local only: the post is written to this browser's IndexedDB, and the sheet says so.

import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { store } from '../app/store'
import type { Session } from '../contracts'
import { api } from './api'
import { CAPTION_MAX, CONDITIONS, VEHICLE_CLASSES, type LapPost, type Track, type VehicleClass, type Conditions, type Visibility } from './contracts'
import { refreshFeed } from './kept'
import { traceOfLap } from './fromSession'
import { to } from './routes'
import { LapMap, lineOf } from './ui'

const NEW = ''
const WHO: Record<Visibility, string> = { public: 'Public', followers: 'Followers', private: 'Only me' }
/** The last answers, offered again for the next lap. */
let last: { vehicleClass: VehicleClass; conditions: Conditions; visibility: Visibility } =
  { vehicleClass: 'Rental', conditions: 'Dry', visibility: 'public' }

function Sheet(props: { session: Session; lapN: number; close: () => void }) {
  const { session, close } = props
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
  const [busy, setBusy] = useState(false)
  const [post, setPost] = useState<LapPost | null>(null)
  const done = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    void api.tracks().then((all) => {
      setTracks(all)
      // This circuit was shared from before: its track again, not a second one.
      const same = named && all.find((t) => t.name.toLowerCase() === named.toLowerCase())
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
      const p = await api.share({ track: track === NEW ? { name } : { id: track }, lapTimeS: lap.timeS, trace, caption, ...v })
      refreshFeed()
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
        <p>Lap {lap.n}, <b class="tnum">{lapTime(post.lapTimeS)}</b> at {post.track.name}, is on Home and on your page.</p>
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
      <p class="note">In this version sharing is local: the lap stays in this browser, nothing is uploaded, and nobody else can see it. No video and no GPS position is kept with it.</p>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="soc-acts">
        <button type="submit" class="primary" disabled={busy || !trace}>Share</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  )
}

export function openShareSheet(from: HTMLElement): void {
  const { session, selectedLapN } = store.get()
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
  render(<Sheet session={session} lapN={lapN} close={() => box.close()} />, box)
  box.showModal()
}
