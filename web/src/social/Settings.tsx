// Me > Settings (WEB-216): how it looks and counts, who sees what (Privacy.tsx), what is kept here and how to take it along, and the one
// place that says in full that everything stays in this browser and that the others are samples.
import { Phone } from './phone'
import { wholeOf } from '../store/sessions'
import { useEffect, useState } from 'preact/hooks'
import { hasMph } from '../analysis/mph'
import { Cues, LetterKeys, SmallVideo } from '../app/Cues'
import { U, setUnits } from '../app/format'
import { appKept, keepApp } from '../store/ownApp'
import { store } from '../app/store'
import { Avatar } from '../kit/Avatar'
import { Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { gently, setTheme, themeChoice, type ThemeChoice } from '../kit/theme'
import { toast } from '../kit/toast'
import { api } from './api'
import { ago } from '../kit/time'
import type { User } from './contracts'
import { Away, Parts } from './Quiet'
import { InstallEntry } from './Install'
import { refreshFeed } from './kept'
import { Group, Line } from './settingsParts'
import { sweepTemp } from '../export/tempFile'
import { Busy, sweepFilms, takeOutFilms } from '../store/ownFilm'
import { Heading, Later } from './ui'

const privacy = () => import('./Privacy')

/** A session an older build cached has its speeds in km/h only (WEB-106.4): read again from its files (WEB-121), once
 *  an export has ended (read off its button: importing exporting.ts here costs the entry chunk bytes). With the files
 *  out of reach it stays as it is. */
function reread(): void {
  const { session: s, files } = store.get()
  if (!U.mph || !s?.stats?.perLap?.[0] || hasMph(s) || !files?.length) return
  const busy = () => !!document.querySelector('[data-export=running]')
  if (busy()) return void setTimeout(reread, 1000)
  Promise.all(files.map((f) => f.file.slice(0, 1).arrayBuffer())).then(() => import('../app/boot')).then((m) => { if (U.mph && store.get().session === s && !busy()) void m.reboot(wholeOf(files)) })
    .catch((e) => console.warn('[units] not read again:', e))
}
/** Chosen on another device of theirs (SRV-18, online/mine.ts). */
const heard = (f: () => void): (() => void) => { addEventListener('pacer-mine', f); return () => removeEventListener('pacer-mine', f) }
/** km/h or mph (WEB-105): this browser's, whoever is signed in. */
function Units() {
  const [mph, set] = useState(U.mph)
  if (import.meta.env.VITE_ONLINE) useEffect(() => heard(() => set(U.mph)), [])
  const pick = (v: 'kmh' | 'mph') => {
    setUnits(v === 'mph')
    set(v === 'mph')
    try { localStorage.setItem('pacer.units', v) } catch { /* not kept: until this page closes */ }
    dispatchEvent(new Event('pacer-units'))
    store.set({ late: (store.get().late ?? 0) + 1 })   // WEB-106: the open session's panels are drawn again
    reread()
  }
  return <Segmented label="Units" options={[{ value: 'kmh', label: 'km/h, metres' }, { value: 'mph', label: 'mph, feet' }]} value={mph ? 'mph' : 'kmh'} onChange={pick} />
}
const THEMES: [ThemeChoice, string][] = [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']]
/** Each as a small page in its own colours. */
function Theme() {
  const [t, set] = useState<ThemeChoice>(themeChoice), pick = (v: ThemeChoice) => { setTheme(v); set(v) }
  if (import.meta.env.VITE_ONLINE) useEffect(() => heard(() => set(themeChoice())), [])
  const key = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const n = (THEMES.findIndex(([v]) => v === t) + step + 3) % 3
    pick(THEMES[n]![0])
    ;(e.currentTarget as HTMLElement).querySelectorAll('button')[n]?.focus()
  }
  const page = (of: string) => <span class="set-page" data-look={of}><i /><i /><i /></span>
  return (
    <div class="st-themes" role="radiogroup" aria-label="Theme" onKeyDown={key}>
      {THEMES.map(([v, said]) => <button key={v} type="button" role="radio" aria-checked={v === t} tabIndex={v === t ? 0 : -1} onClick={() => pick(v)}><span class="st-shot" aria-hidden="true">{v === 'system' ? <>{page('light')}{page('dark')}</> : page(v)}</span><b>{said}</b></button>)}
    </div>
  )
}

const size = (b: number): string => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`)
/** What takes the room, as the browser itself counts it; one that does not say more has a single part. */
interface Room { used: number; of: number; parts: { key: string; name: string; bytes: number }[]; /** Kept until the person clears it; null: the browser has no such promise. */ safe: boolean | null; /** Of the videos made here, what may go: a post's own stay. */ made: number }
const ROOM_FILMS = 'Lap videos'
async function roomOf(): Promise<Room | null> {
  const made = await sweepTemp()   // what a saved film left behind stood here for good: nothing took it away before the next one was made
  const own = await sweepFilms().catch(() => 0), e = await navigator.storage?.estimate?.().catch(() => null) as (StorageEstimate & { usageDetails?: Record<string, number> }) | null | undefined
  if (!e) return null
  const d = e.usageDetails ?? {}, used = e.usage ?? 0, films = Math.max(0, (d.fileSystem ?? own) - own), data = d.indexedDB ?? 0, app = (d.caches ?? 0) + (d.serviceWorkerRegistrations ?? 0), rest = used - own - films - data - app
  const parts = [{ key: 'own', name: 'Films of recordings', bytes: own }, { key: 'films', name: ROOM_FILMS, bytes: films }, { key: 'data', name: 'Laps, telemetry and messages', bytes: data }, { key: 'app', name: 'Pacer itself, to work offline', bytes: app }, { key: 'rest', name: films + data + app ? 'Other' : 'Laps, videos and Pacer itself', bytes: rest }]
  return { used, of: e.quota ?? 0, parts: parts.filter((p) => p.bytes >= 1000), safe: 'persist' in navigator.storage ? await navigator.storage.persisted().catch(() => false) : null, made }
}
/** The lighter copy that the open recording plays from stays. */
const takeCopies = async (): Promise<number> => { const { files } = store.get(); return sweepTemp(true, files.length ? (await import('../video/proxy')).proxyKey(files) : '') }
/** Whether Pacer opens here without a line. On a slow one it is not put by unasked (later.ts), and who is told so can have it all the same (SRV-99). */
function Offline() {
  const [is, set] = useState<Awaited<ReturnType<typeof appKept>>>(null)
  const look = () => void appKept().then(set, () => {})
  useEffect(() => { look(); const t = setInterval(look, 2000); return () => clearInterval(t) }, [])
  if (!is) return null
  const get = () => void keepApp().then(look, () => toast("That didn't load. Try again.", { bad: true }))
  return <Line icon="wifi-slash" title="Works offline" line={is === 'yes' ? undefined : is === 'coming' ? 'On its way to this browser' : 'Not yet. On a good line Pacer keeps itself here; it is 5 MB'}>{is === 'yes' ? <Icon name="check" size={20} class="st-yes" label="On" /> : is === 'no' ? <button type="button" class="k-btn small" onClick={get}>Get it now</button> : null}</Line>
}
function Kept() {
  const [room, set] = useState<Room | null | undefined>(undefined), [last, setLast] = useState(0)
  const look = () => {
    void roomOf().then(set, () => set(null))
    void import('./backup').then((m) => setLast(m.lastBackup())).catch(() => {})
  }
  useEffect(look, [])
  const press = (what: 'openBackup' | 'openRestore') => (e: MouseEvent) => { const b = e.currentTarget as HTMLElement; void import('./BackupSheets').then((m) => m[what](b, look)).catch(() => toast("That didn't load. Try again.", { bad: true })) }
  const no = () => toast("This browser won't promise that. A backup does the job", { bad: true })
  const hold = () => void navigator.storage.persist().then((ok) => { if (ok) toast('Kept until you clear it'); else no(); look() }, no)
  return (
    <Group id="st-kept" title="Storage and backup">
      {room === null ? null : (
        <div class="st-room" aria-busy={!room}>
          {room ? <>
            <p><b class="tnum">{size(room.used)}</b><span>{room.of ? `of ${size(room.of)} this browser allows` : 'used in this browser'}</span></p>
            <div class="st-bar" aria-hidden="true">{room.parts.map((p) => <i key={p.key} class={p.key} style={{ flexGrow: p.bytes }} />)}</div>
            <ul>{room.parts.map((p) => <li key={p.key}><i class={p.key} aria-hidden="true" /><span>{p.name}</span><b class="tnum">{size(p.bytes)}</b></li>)}</ul>
          </> : <><Skeleton w={150} h={34} /><Skeleton h={14} radius={7} /><Skeleton w="70%" h={16} /><Skeleton w="60%" h={16} /></>}
        </div>
      )}
      {room && room.safe !== null ? <Line icon="lock-simple" title={room.safe ? 'Kept until you clear it' : 'Keep it when space runs low'} line={room.safe ? undefined : 'A full browser may clear it by itself'}>{room.safe ? <Icon name="check" size={20} class="st-yes" label="On" /> : <button type="button" class="k-btn small" onClick={hold}>Keep</button>}</Line> : null}
      <Offline />
      {room?.parts.some((p) => p.key === 'own') ? <Line icon="video-camera" title="Films of recordings" line="Laps and times stay. To see a film again you choose its file. A backup has no films"><button type="button" class="k-btn small" onClick={() => void takeOutFilms().then(() => toast('The films are out of this browser'), (e) => toast(e instanceof Busy ? 'A film is being kept just now. Try again after it' : "Not all of them went. Close the recording that is open, and try again", { bad: true })).finally(look)}>Take out</button></Line> : null}
      {room && room.made >= 1000 ? <Line icon="video-camera" title={ROOM_FILMS} line={`${size(room.made)} are copies. The files you saved, your posts and your lap times stay`}><button type="button" class="k-btn small" onClick={() => void takeCopies().then((left) => { look(); toast(left < 1000 ? 'The copies are out of this browser' : `${size(left)} stay for now: made in the last minute, or of the recording that is open`) })}>Take out</button></Line> : null}
      <Line icon="download-simple" title="Back up" line={last ? `Last ${ago(last)}` : import.meta.env.VITE_ONLINE ? 'None yet. Your recordings here, with marks and notes, in one file' : 'None yet. One file, on your disk'}><button type="button" class="k-btn small" onClick={press('openBackup')}>Back up</button></Line>
      <Line icon="upload-simple" title="Restore" line="From a .pacerbackup file"><button type="button" class="k-btn small" onClick={press('openRestore')}>Restore</button></Line>
      <a class="st-line" href="#/library"><Icon name="folder-open" size={22} /><span><b>Library</b><small>The 60 recordings opened last keep their laps, fewer when the browser is full; older ones keep their times. Remove what you no longer need</small></span><Icon name="caret-right" size={18} class="st-go" /></a>
    </Group>
  )
}

const SECTIONS = [['st-look', 'Appearance'], ...(import.meta.env.VITE_ONLINE ? [['st-acc', 'Account'] as const] : []), ['st-news', 'Activity'], ['st-priv', 'Privacy'], ['st-kept', 'Storage and backup'], ['st-app', 'About']] as const
export default function Settings(props: { me: User | null; onOut: () => void }) {
  const { me, onOut } = props
  const jump = (id: string) => () => { const h = document.getElementById(id); h?.scrollIntoView({ block: 'start', behavior: gently() }); h?.focus({ preventScroll: true }) }
  return (
    <div class="set">
      <header class="k-top"><a class="k-icon-btn" href="#/me" aria-label="Back to my page"><Icon name="arrow-left" size={22} /></a><Heading title="Settings" class="k-title" /></header>
      <nav class="st-nav" aria-label="Settings">{SECTIONS.filter(([id]) => me || (id !== 'st-priv' && id !== 'st-news' && !(import.meta.env.VITE_ONLINE && (id as string) === 'st-acc'))).map(([id, name]) => <button key={id} type="button" onClick={jump(id)}>{name}</button>)}</nav>
      <div class="st-all">
        {me ? <a class="st-me" href="#/me"><Avatar user={me} size={56} /><span><b>{me.name}</b><small>@{me.handle}</small></span><Icon name="caret-right" size={18} class="st-go" /></a> : null}
        {me ? <div class="st-box st-out"><button type="button" class="st-line" onClick={() => void api.signOut().then(() => { refreshFeed(); onOut(); location.hash = '#/me'; toast('You are signed out') }, () => toast("You weren't signed out. Try again", { bad: true }))}><Icon name="sign-out" size={22} /><span><b>Sign out</b><small>Your profile and laps stay here</small></span></button></div> : null}
        <Group id="st-look" title="Appearance">
          <Theme />
          <Line icon="gauge" title="Units" wide><Units /></Line>
          <div class="st-tick"><Icon name="eye" size={22} /><Cues /></div>
          <div class="st-tick wide-only"><Icon name="video-camera" size={22} /><SmallVideo /></div>
          {/* A phone has none (SRV-101). */}{matchMedia('(any-hover: hover)').matches ? <div class="st-tick"><Icon name="keyboard" size={22} /><LetterKeys /></div> : null}
        </Group>
        {me ? <Group id="st-news" title="Activity"><Away /><Parts /><Phone bare /></Group> : null}
        {me ? <Later key="privacy" load={privacy} with={{ onGone: refreshFeed }} /> : null}
        <Kept />
        <Group id="st-app" title="About">
          <Line icon="lock-simple" title="Everything stays in this browser" line="No server and no upload. The other drivers are invented, their laps simulated" />
          <InstallEntry />
          <a class="st-line" href="#/about"><Icon name="info" size={22} /><span><b>About Pacer and your data</b></span><Icon name="caret-right" size={18} class="st-go" /></a>
        </Group>
      </div>
    </div>
  )
}
