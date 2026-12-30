// WEB-209: what of the analysis page is in sight: the tab beside the video, the part of it that is open, the panel that fills the
// window, and how wide each is. The keys (Shortcuts.tsx), ⌘K (Palette.tsx) and the page itself (App.tsx) all go by it; sizes are
// kept in this browser.

import { focusBack } from '../kit/back'
import { useEffect, useState } from 'preact/hooks'

export type Tab = 'track' | 'laps' | 'corners' | 'coach' | 'stats' | 'marks'
export type Area = 'video' | 'map' | 'chart' | 'side'
export const TABS: readonly (readonly [Tab, string])[] = [['track', 'Track'], ['laps', 'Laps'], ['corners', 'Corners'], ['coach', 'Coaching'], ['stats', 'Stats'], ['marks', 'Marks']]
/** Stats' own four groups, each with its sections one under the other. */
export const GROUPS = [
  ['session', 'Session', ['session', 'trust', 'moments']],
  ['pace', 'Pace', ['pace', 'stints', 'ideal', 'perlap']],
  ['driving', 'Driving', ['gmeter', 'braking', 'coasting', 'straights']],
  ['splits', 'Sectors', ['sectors', 'splits']],
] as const
export const CORNER_VIEWS = [['lapcorners', 'This lap'], ['corners', 'All laps'], ['bylap', 'Lap by lap']] as const

export const phone = matchMedia('(max-width: 700px)')

export interface Panels {
  tab: Tab
  /** The open group of Stats, the open view of Corners. */
  open: { stats: string; corners: string }
  max: Area | null
  /** The Compare picker, asked for by the button, ⌘K or another panel. */
  picker: boolean
  /** What few need is in its place too (SRV-82). */
  tools: boolean
}
const TOOLS = 'pacer.tools'
const asked = (): boolean => { try { return localStorage.getItem(TOOLS) === '1' } catch { return false } }
let now: Panels = { tab: phone.matches ? 'track' : 'laps', open: { stats: 'session', corners: 'lapcorners' }, max: null, picker: false, tools: asked() }
const subs = new Set<() => void>()
export const panels = (): Panels => now
export function setPanels(patch: Partial<Panels>): void {
  now = { ...now, ...patch }
  for (const f of [...subs]) f()
}
export function usePanels(): Panels {
  const [v, set] = useState(now)
  useEffect(() => {
    const f = (): void => set(now)
    f()
    subs.add(f)
    return () => void subs.delete(f)
  }, [])
  return v
}

export function showTools(tools: boolean): void {
  setPanels({ tools })
  try { localStorage.setItem(TOOLS, tools ? '1' : '0') } catch { /* until this page closes */ }
}

let rest: [number, number] | null = null
/** WEB-254: the pointer lies where it pressed what opened the tab: the page came under it, nobody pointed at what is there now. */
export function resting(e: Event): boolean {
  const { clientX: x, clientY: y } = e as PointerEvent
  if (e.type !== 'pointerover') return false
  if (rest && Math.hypot(rest[0] - x, rest[1] - y) > 2) rest = null   // a click is told in whole pixels
  return !!rest
}

/** Shows a tab, on one of its parts: a group or any section of Stats, a view of Corners. `focus`: the keyboard goes there too. */
export function showTab(tab: Tab, part?: string, focus = false): void {
  const open = { ...now.open }, by = window.event
  rest = by instanceof MouseEvent ? [by.clientX, by.clientY] : null
  if (tab === 'stats' && part) open.stats = GROUPS.find((g) => g[0] === part || (g[2] as readonly string[]).includes(part))?.[0] ?? open.stats
  if (tab === 'corners' && part) open.corners = part
  setPanels({ tab, open, max: now.max === 'side' ? 'side' : null })
  if (focus) queueMicrotask(() => document.querySelector<HTMLElement>(tab === 'laps' ? 'section.laps > table' : `#side-tab-${tab}`)?.focus({ preventScroll: true }))
  requestAnimationFrame(() => {
    // the first time its chunk is still on its way
    let tries = 40
    const there = (): void => {
      const e = document.getElementById(`stats-sec-${part}`)
      if (e) e.scrollIntoView({ block: 'start' })
      else if (--tries && now.tab === 'stats') setTimeout(there, 50)
    }
    if (tab === 'stats' && part && !GROUPS.some((g) => g[0] === part)) there()
  })
}
export const toggleMax = (area: Area): void => setPanels({ max: now.max === area ? null : area })

// ---- sizes -----------------------------------------------------------------------------------------------------------
/** a: the video's share of the row it has with the map · top: that row's share of the height · side: the tabs' width, px ·
 *  map: the map's share of the height where it stands over the tabs (a narrower window). */
export interface Sizes { a: number; top: number; side: number; map: number }
const START: Sizes = { a: 0.6, top: 0.55, side: 404, map: 0.42 }
const LIMITS: { [K in keyof Sizes]: [number, number] } = { a: [0.3, 0.78], top: [0.35, 0.82], side: [300, 760], map: [0.2, 0.7] }
const KEY = 'pacer.layout'
let sizes: Sizes = { ...START }
const look = (): void => { try {
  const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Sizes>
  for (const k of Object.keys(START) as (keyof Sizes)[]) if (typeof kept[k] === 'number' && Number.isFinite(kept[k])) sizes[k] = held(k, kept[k]!)
} catch { /* the page's own */ } }
look()
function held(k: keyof Sizes, v: number): number { return Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v)) }
export const sizeOf = (k: keyof Sizes): number => sizes[k]
export const limitsOf = (k: keyof Sizes): [number, number] => LIMITS[k]
export function applySizes(el: HTMLElement | null): void {
  if (el) for (const [k, v] of Object.entries(sizes)) el.style.setProperty(`--w-${k}`, k === 'side' ? `${v}px` : v.toFixed(4))
}
/** `v` undefined: its first size again. */
export function setSize(el: HTMLElement | null, k: keyof Sizes, v?: number): void {
  sizes = { ...sizes, [k]: v === undefined ? START[k] : held(k, v) }
  applySizes(el)
  const mine = sizes[k]
  look()   // another tab may have moved another of them since
  sizes = { ...sizes, [k]: mine }
  try { localStorage.setItem(KEY, JSON.stringify(sizes)) } catch { /* until this page closes */ }
}
export function resetSizes(): void {
  sizes = { ...START }
  applySizes(document.querySelector<HTMLElement>('.session > .main'))
  try { localStorage.removeItem(KEY) } catch { /* nothing kept */ }
}

/** SRV-37: to the switch of the steadier times, at the foot of the laps: under all of them on a phone. */
export function toSteadier(): void {
  const from = document.activeElement
  showTab('laps')
  requestAnimationFrame(() => setTimeout(() => { const b = document.querySelector<HTMLElement>('.steadier .switch'); b?.scrollIntoView({ block: 'center' }); focusBack(b, from) }, 120))
}
