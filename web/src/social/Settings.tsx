// Me > Settings (WEB-216): how it looks and counts, who sees what (Privacy.tsx), what is kept here and how to take it along, and the one
// place that says in full that everything stays in this browser and that the others are samples.
import { useEffect, useState } from 'preact/hooks'
import { hasMph } from '../analysis/mph'
import { Cues, SmallVideo } from '../app/Cues'
import { U, setUnits } from '../app/format'
import { store } from '../app/store'
import { Segmented } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { setTheme, themeChoice, type ThemeChoice } from '../kit/theme'
import { toast } from '../kit/toast'
import { api } from './api'
import { ago } from '../kit/time'
import type { User } from './contracts'
import { InstallEntry } from './Install'
import { refreshFeed } from './kept'
import './settings.css'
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
  Promise.all(files.map((f) => f.file.slice(0, 1).arrayBuffer())).then(() => import('../app/boot')).then((m) => { if (U.mph && store.get().session === s && !busy()) void m.reboot(files) })
    .catch((e) => console.warn('[units] not read again:', e))
}
/** km/h or mph (WEB-105): this browser's, whoever is signed in. */
function Units() {
  const [mph, set] = useState(U.mph)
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
function Theme() {
  const [t, set] = useState<ThemeChoice>(themeChoice)
  return <Segmented label="Theme" options={[{ value: 'dark', label: 'Dark', icon: 'moon' }, { value: 'light', label: 'Light', icon: 'sun' }, { value: 'system', label: 'System' }]} value={t} onChange={(v) => { setTheme(v); set(v) }} />
}

const size = (b: number): string => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`)
function Kept() {
  const [has, set] = useState<{ used: number; of: number } | null>(null), [last, setLast] = useState(0)
  const look = () => {
    void navigator.storage?.estimate?.().then((e) => set({ used: e.usage ?? 0, of: e.quota ?? 0 })).catch(() => {})
    void import('./backup').then((m) => setLast(m.lastBackup())).catch(() => {})
  }
  useEffect(look, [])
  const press = (what: 'openBackup' | 'openRestore') => (e: MouseEvent) => { const b = e.currentTarget as HTMLElement; void import('./BackupSheets').then((m) => m[what](b, look)).catch(() => toast("That didn't load. Try again.", { bad: true })) }
  return (
    <section class="set-group" aria-labelledby="set-kept"><h2 id="set-kept">Backup and storage</h2>
      <div class="set-row"><span>Backup<small>{last ? `Last ${ago(last)}` : 'None yet'}</small></span><span class="set-two"><button type="button" class="k-btn small" onClick={press('openBackup')}><Icon name="download-simple" size={18} />Back up</button><button type="button" class="k-btn small" onClick={press('openRestore')}>Restore</button></span></div>
      {has ? <div class="set-row"><span>Used in this browser<small>{size(has.used)}{has.of ? ` of ${size(has.of)} it may use` : ''}</small></span><a class="k-btn small" href="#/library">Library</a></div> : null}
    </section>
  )
}

export default function Settings(props: { me: User | null; onOut: () => void }) {
  const { me, onOut } = props
  return (
    <div class="set">
      <header class="set-head"><a class="k-icon-btn" href="#/me" aria-label="Back to my page"><Icon name="arrow-left" size={22} /></a><Heading title="Settings" class="k-title" /></header>
      <section class="set-group" aria-labelledby="set-look"><h2 id="set-look">Appearance</h2>
        <div class="set-row"><span>Theme</span><Theme /></div>
        <div class="set-row"><span>Units</span><Units /></div>
        <div class="set-tick"><Cues /></div><div class="set-tick"><SmallVideo /></div>
      </section>
      {me ? <Later key="privacy" load={privacy} with={{ onGone: refreshFeed }} /> : null}
      <Kept />
      <section class="set-group" aria-labelledby="set-app"><h2 id="set-app">About</h2>
        <InstallEntry />
        <p class="set-about"><Icon name="lock-simple" size={20} /><span><b>Everything stays in this browser.</b> Pacer has no server yet: your videos, laps, messages and profile are never uploaded, and nobody else sees them. The other drivers are samples, invented so that there is somebody to compare with. Their laps are simulated.</span></p>
        {me ? <div class="set-row"><span>@{me.handle}<small>Your profile and laps stay here</small></span><button type="button" class="k-btn small" onClick={() => void api.signOut().then(() => { refreshFeed(); onOut(); location.hash = '#/me' }, () => {})}><Icon name="sign-out" size={18} />Sign out</button></div> : null}
      </section>
    </div>
  )
}
