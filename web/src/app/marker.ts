// The one marker of the session view: a sample index of Session.x/y/speed shown on the map
// and the chart at once. The views register their setters here (Views.tsx); the video package
// calls setMarker from its frame callback, and registers a scrub handler to seek when the
// chart is scrubbed. No framework, no re-render: each call goes straight to the canvases.

import type { MarkerRef } from './TrackMap'
import type { TrackMapView } from './trackMapView'

/** The views' setters; Views.tsx hands these refs to TrackMap and SpeedChart. */
export const mapMarker: MarkerRef = { current: null }
/** WEB-54: the map view, for a sector redraw straight from a store change (Views.tsx); WEB-55: and
 *  for the line handles' drag (Sectors.tsx). */
export const mapSectors: { current: TrackMapView | null } = { current: null }
export const chartMarker: MarkerRef = { current: null }
/** WEB-36: the g-meter's setter, set only while its panel is open (GMeter.tsx). */
export const gMarker: MarkerRef = { current: null }

let scrubHandler: ((sampleIdx: number) => void) | null = null
let lastIdx: number | null = null, media: number | null = null

// SRV-100: while the page is being scrolled nobody follows the marker, and each place of it has the map and the chart shown anew: there it goes ten times a second, and to
// where it belongs as the page rests.
const STEP_MS = 100, MOVING_MS = 150
let scrolled = -Infinity, shownAt = -Infinity, due: ReturnType<typeof setTimeout> | undefined
if (typeof document !== 'undefined') addEventListener('scroll', () => { scrolled = performance.now() }, { capture: true, passive: true })
function show(): void {
  clearTimeout(due)
  due = undefined
  shownAt = performance.now()
  mapMarker.current?.(lastIdx)
  chartMarker.current?.(lastIdx)
  gMarker.current?.(lastIdx)
}

/** Puts the marker at `sampleIdx` (null hides it) on the map and the chart. `mediaT`: the media second of the picture that is up, where one is. */
export function setMarker(sampleIdx: number | null, mediaT: number | null = null): void {
  lastIdx = sampleIdx
  media = mediaT
  const now = performance.now()
  if (sampleIdx !== null && now - scrolled < MOVING_MS && now - shownAt < STEP_MS) due ??= setTimeout(show, STEP_MS)
  else show()
}

/** WEB-254: the moment the marker was last put at: between two fixes as a rule. */
export const markerMedia = (): number | null => media

/** The marker's last position (null = hidden). */
export function markerIdx(): number | null {
  return lastIdx
}

declare global {
  interface Window {
    /** markerIdx() for scripts/journey.mjs: proves the marker follows the playing video. */
    __pacerMarkerIdx?: () => number | null
  }
}
window.__pacerMarkerIdx = markerIdx

/** WEB-16 registers its seek here; called when the user scrubs the chart. Null clears it. */
export function setScrubHandler(fn: ((sampleIdx: number) => void) | null): void {
  scrubHandler = fn
}

/** The chart's onScrub: move the marker, then let the video follow. */
export function scrubTo(sampleIdx: number): void {
  setMarker(sampleIdx)
  scrubHandler?.(sampleIdx)
}
