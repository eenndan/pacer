// The video and export slots as lazy chunks (WEB-PLAN §3.1): the session view mounts with a
// same-sized stand-in, and each panel replaces it once its chunk has arrived. Both are fetched on
// idle by main.ts and again as soon as a session is shown, so a user's first click almost always
// finds them loaded.
//
// Export's stand-in is the real-looking primary button; pressed before the chunk is in, the dialog opens as it arrives.

import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { loadExport, loadMapLine, loadSectors, loadVideo } from './slotChunks'
import { store, useStore } from './store'

// WEB-209: the figures behind the tabs (Corners, Stats, Marks), fetched as the first of them is opened and on idle after that.
type PanelMod = { default: ComponentType<{ session: Session }> }
type StatsMod = typeof import('./Stats')
let statsP: Promise<StatsMod> | null = null
export const loadStats = (): Promise<StatsMod> => (statsP ??= import('./Stats'))
export function LazyStats(props: { session: Session; part: 'corners' | 'stats' | 'marks'; shown: boolean }) {
  const mod = useLoaded(loadStats)
  if (!mod) return null
  const P = mod.default
  return <P {...props} />
}
/** The g-meter's circles: under Stats ▸ Driving, and on a shared lap's page (social/Study.tsx). */
let gmeterP: Promise<PanelMod> | null = null
export const loadGMeter = (): Promise<PanelMod> => (gmeterP ??= import('./GMeter'))
export function LazyGMeter(props: { session: Session }) {
  const mod = useLoaded(loadGMeter)
  return mod && props.session.g ? <mod.default session={props.session} /> : null
}
// The keys, the shortcut card, the commands and the lap race.
let keysP: Promise<typeof import('./Shortcuts')> | null = null
const loadKeys = (): Promise<typeof import('./Shortcuts')> => (keysP ??= import('./Shortcuts'))
export function LazyShortcuts() {
  const mod = useLoaded(loadKeys)
  return mod ? <mod.Shortcuts /> : null
}
let newerP: Promise<typeof import('./Newer')> | null = null
const loadNewer = () => (newerP ??= import('./Newer'))
function NewerNow(props: { class: string; act?: string; close?: (then?: () => void) => void }) {
  const mod = useLoaded(loadNewer)
  return mod ? <mod.default {...props} /> : null
}
function PutInNow(props: { close?: (then?: () => void) => void }) {
  const mod = useLoaded(loadNewer)
  return mod ? <mod.PutIn {...props} /> : null
}
export const LazyPutIn = (props: { close?: (then?: () => void) => void }) => (useStore((s) => (s.beside?.rows.length ?? 0) > 1) ? <PutInNow {...props} /> : null)
/** SRV-100: nothing of it is fetched but for a recording that has such a line. */
export const LazyNewer = (props: { class: string; act?: string; close?: (then?: () => void) => void }) => (useStore((s) => !!s.older || !!s.stale) ? <NewerNow {...props} /> : null)
let condP: Promise<PanelMod> | null = null
const loadCond = (): Promise<PanelMod> => (condP ??= import('./Conditions'))
export function LazyConditions(props: { session: Session }) {
  const mod = useLoaded(loadCond)
  return mod ? <mod.default session={props.session} /> : null
}
// WEB-150: what "Where the time is" holds when open.
let whereP: Promise<PanelMod> | null = null
const loadWhere = (): Promise<PanelMod> => (whereP ??= import('./WhereBody'))
export function LazyWhere(props: { session: Session }) {
  const mod = useLoaded(loadWhere)
  if (!mod) return null
  const P = mod.default
  return <P session={props.session} />
}

// WEB-54: the map's Add sector / Reset sectors, a chunk of its own; only on a session with a lap.
export function LazySectors(props: { session: Session }) {
  const mod = useLoaded(loadSectors)
  if (!mod) return null
  const P = mod.default
  return <P session={props.session} />
}

// WEB-59: the map line's mode control and legend, a chunk of its own; only on a session with a lap.
export function LazyMapLine(props: { session: Session }) {
  const mod = useLoaded(loadMapLine)
  if (!mod) return null
  const P = mod.default
  return <P session={props.session} />
}

// WEB-211: the chips over the chart.
let toolsP: Promise<PanelMod> | null = null
const loadTools = (): Promise<PanelMod> => (toolsP ??= import('./ChartTools'))
export function LazyChartTools(props: { session: Session }) {
  const mod = useLoaded(loadTools)
  if (!mod) return null
  const P = mod.default
  return <P session={props.session} />
}

// WEB-161: what the Laps table does beyond its cells (its sort, the Δbest bars, the hovers, the laps left out), a chunk of its own.
let lapPlusP: Promise<PanelMod> | null = null
const loadLapPlus = (): Promise<PanelMod> => (lapPlusP ??= import('./LapPlus'))
export function LazyLapPlus(props: { session: Session }) {
  const mod = useLoaded(loadLapPlus)
  if (!mod) return null
  const P = mod.default
  return <P session={props.session} />
}

export function useLoaded<M>(load: () => Promise<M>): M | null {
  const [mod, setMod] = useState<M | null>(null)
  useEffect(() => {
    let live = true
    load().then((m) => { if (live) setMod(() => m) }, (e) => { console.error(e); store.set({ error: "A part of this page didn't load — reload it." }) })
    return () => void (live = false)
  }, [])
  return mod
}

/** SRV-103: what is said of a day that changed, or of laps that were left out: few recordings have either. */
export function LazyDay(p: { s: Session; class: string }) {
  return p.s.days || p.s.wrongClock || p.s.laps.some((l) => l.back || l.hand) ? <Day {...p} /> : null
}
function Day(p: { s: Session; class: string }) {
  const mod = useLoaded(() => import('./DayLine'))
  return mod ? <mod.DayLine {...p} /> : null
}

export function LazyVideo() {
  const mod = useLoaded(loadVideo)
  if (!mod) return <div class="player" />
  const P = mod.default
  return <P />
}

// The same markup as ExportButton's idle state (export/ExportButton.tsx), styled by app.css's
// `.export`: the stand-in must not shift the strip when the real one replaces it.

/** The demo before its video is there, or without it (WEB-176): why not, at a press. A line under it lay over the names of the tabs until the film was there (SRV-105). */
function DemoExport() {
  return (
    <div class="export">
      <button type="button" class="primary" aria-disabled="true" onClick={() => void import('../kit/toast').then(({ toast }) => toast("Export needs a video, and the sample's is not here yet. Drop a GoPro file to try your own"))}>
        Export
      </button>
    </div>
  )
}

export function LazyExport() {
  return useStore((s) => s.demo && !s.files[0]) ? <DemoExport /> : <RealExport />
}

function RealExport() {
  const mod = useLoaded(loadExport)
  const [pressed, setPressed] = useState(false)
  if (mod) {
    const P = mod.default
    return <P autoStart={pressed} />
  }
  return (
    <div class="export" onPointerDown={() => void loadExport()}>
      <button type="button" class="primary" onClick={() => setPressed(true)}>
        Export
      </button>
      <div class="export-foot" />
    </div>
  )
}
