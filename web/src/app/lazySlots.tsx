// The video and export slots as lazy chunks (WEB-PLAN §3.1): the session view mounts with a
// same-sized stand-in, and each panel replaces it once its chunk has arrived. Both are fetched on
// idle by main.ts and again as soon as a session is shown, so a user's first click almost always
// finds them loaded.
//
// Export's stand-in is the real-looking primary button, enabled. If it is clicked before the
// chunk is in, the chunk is loaded then and the export starts on mount: Chrome's transient user
// activation lasts ~5 s from the click, so showSaveFilePicker still counts as user-initiated
// (pointerdown already started the fetch, so the wait is the chunk's parse, not a round trip).

import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import type { ExportMode } from '../export/index'
import { setExporting } from '../exporting'
import { store, useStore } from './store'

type VideoMod = { default: ComponentType }
type ExportMod = { default: ComponentType<{ autoStart?: ExportMode }> }

let videoP: Promise<VideoMod> | null = null
let exportP: Promise<ExportMod> | null = null
export const loadVideo = (): Promise<VideoMod> => (videoP ??= import('./VideoPanel'))
export const loadExport = (): Promise<ExportMod> => (exportP ??= import('./ExportPanel'))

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
let condP: Promise<PanelMod> | null = null
const loadCond = (): Promise<PanelMod> => (condP ??= import('./Conditions'))
export function LazyConditions(props: { session: Session }) {
  const mod = useLoaded(loadCond)
  return mod ? <mod.default session={props.session} /> : null
}
/** The first look at a new recording: Debrief.tsx (WEB-210), a component that says itself whether it is wanted. None until it is there. */
const debrief = import.meta.glob<PanelMod>('./Debrief.tsx')['./Debrief.tsx']
const loadDebrief = (): Promise<PanelMod | null> => (debrief ? debrief() : Promise.resolve(null))
export function LazyDebrief(props: { session: Session }) {
  const mod = useLoaded(loadDebrief)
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
type SectorsMod = typeof import('./Sectors')
let sectorsP: Promise<SectorsMod> | null = null
export const loadSectors = (): Promise<SectorsMod> => (sectorsP ??= import('./Sectors'))
export function LazySectors(props: { session: Session }) {
  const mod = useLoaded(loadSectors)
  if (!mod) return null
  const P = mod.default
  return <P session={props.session} />
}

// WEB-59: the map line's mode control and legend, a chunk of its own; only on a session with a lap.
type MapLineMod = typeof import('./MapLine')
let mapLineP: Promise<MapLineMod> | null = null
export const loadMapLine = (): Promise<MapLineMod> => (mapLineP ??= import('./MapLine'))
export function LazyMapLine(props: { session: Session }) {
  const mod = useLoaded(loadMapLine)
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

export function LazyVideo() {
  const mod = useLoaded(loadVideo)
  if (!mod) return <div class="player" />
  const P = mod.default
  return <P />
}

// The same markup as ExportButton's idle state (export/ExportButton.tsx), styled by app.css's
// `.export`: the stand-in must not shift the strip when the real one replaces it.

/** The demo before its video is there, or without it (WEB-176): one line instead of "More". */
function DemoExport() {
  return (
    <div class="export">
      <button type="button" class="primary" disabled>
        Export fastest lap
      </button>
      <div class="export-line wrap">
        Export needs a video. Drop a GoPro file to try your own.
      </div>
    </div>
  )
}

export function LazyExport() {
  return useStore((s) => s.demo && !s.files[0]) ? <DemoExport /> : <RealExport />
}

function RealExport() {
  const mod = useLoaded(loadExport)
  const [pending, setPending] = useState<ExportMode | undefined>(undefined)
  if (mod) {
    const P = mod.default
    return <P autoStart={pending} />
  }
  // The export is in progress from this click, though only the chunk's mount starts it.
  const click = (m: ExportMode) => () => {
    setExporting(true)
    setPending(m)
  }
  return (
    <div class="export" onPointerDown={() => void loadExport()}>
      <button type="button" class="primary" onClick={click('overlay')}>
        Export fastest lap
      </button>
      <div class="export-foot">
        <details class="more">
          <summary>More</summary>
          <div class="more-body">
            <button type="button" onClick={click('quick')}>
              Quick clip (no overlay, may start early and end late)
            </button>
          </div>
        </details>
      </div>
    </div>
  )
}
