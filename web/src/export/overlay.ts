// The burned-in overlay of an exported lap: the desktop's Classic look (studio/export_video.py,
// studio/export_palette.py) cut to what the fastest lap needs — lap strip with a running clock
// and ★ BEST, speed, a mini-map inset with marker and comet tail, and a small honesty stamp. Any
// other lap prints its Δ to the fastest where ★ BEST sits (WEB-31). The Δ bar and the g-meter are options (WEB-170,
// overlayMore.ts).
//
// Every size is a fraction of the frame's SHORT side u (k = u / 1080), so a portrait or 4K frame
// reads the same. Legibility comes from a dark halo under every glyph, not from boxes. Runs in a
// worker on an OffscreenCanvas and on the main thread alike: no DOM.

import { HUE, U } from '../app/format'
import type { Extras } from './looks'
import { paintMore } from './overlayMore'

export const HALO = '#0A0C10'
export const TEXT = '#FFFFFF'
export const ACCENT = '#FFB21E'
export const MARKER = '#FF5A36'
/** The other lap, everywhere in the app: the compare cyan (theme.CHART_SERIES[1]). */
const GHOST = '#5BC8E0'
/** export_video.export_semantic_pair: [ahead, behind], vivid over footage, in the chosen palette. */
export const burnt = (): [string, string] => (HUE.cb ? ['#2E90FF', '#FF9A1F'] : ['#26E07A', '#FF4D4D'])
/** library.PB_PRECISION_S: a printed Δ closer to zero than this is level, drawn white. */
const LEVEL_S = 0.07

// The system stack: no web font to fetch, and the platform's own bold tabular-capable face.
const STACK = '-apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'

export interface OverlayFrame {
  /** null (WEB-170): the recording is between laps, so no lap is named. */
  lapN: number | null
  lapElapsedS: number
  lapTimeS: number
  isBest: boolean
  /** Δ to the fastest lap here (s, + = behind); null/absent prints none. */
  deltaS?: number | null
  /** WEB-192: that Δ is to a lap of another recording: Δref (export_video.delta_name). */
  ref?: boolean
  speedMs: number
  trackX: Float32Array
  trackY: Float32Array
  markerX: number
  markerY: number
  tailX?: Float32Array
  tailY?: Float32Array
  /** WEB-170: a pass in place of the clock and the Δ: "C3", from its exit on "C3 · 2.32 s". */
  pass?: { text: string; done: boolean }
  /** WEB-170: a lap kept out of the bests: its Δ is white; `tag`: and it says so. */
  flagged?: boolean
  tag?: boolean
  /** WEB-170: the Δ bar's half-range, s; absent draws none. */
  bar?: number
  /** WEB-170: the g-meter (analysis/readout.ts Dial), felt g; absent draws none. */
  dial?: { x: number; y: number; have: boolean; trail: [number, number][]; hull: [number, number][]; text: string }
  /** WEB-208: the media time; and that it is before the start line (a lead-in), or on or past the finish. */
  at?: number
  pending?: boolean
  over?: boolean
  /** WEB-208: of the whole recording, the lap that has just ended (the Broadcast look's LAST line). */
  last?: { timeS: number; gapS: number | null; best: boolean; flagged: boolean }
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export function fmtLapTime(s: number): string {
  if (!Number.isFinite(s)) return '—'
  const ms = Math.max(0, Math.round(s * 1000))
  const m = Math.floor(ms / 60000)
  const r = ms - m * 60000
  const sec = Math.floor(r / 1000)
  return `${m}:${String(sec).padStart(2, '0')}.${String(r % 1000).padStart(3, '0')}`
}

/** theme.format_delta_value: signed 2 dp, U+2212 for a negative Δ (ahead), unsigned "0.00". */
export function fmtDelta(d: number): string {
  const v = Math.round(d * 100) / 100
  return v === 0 ? '0.00' : `${v < 0 ? '\u2212' : '+'}${Math.abs(v).toFixed(2)}`
}

export const font = (px: number, weight = 700) => `${weight} ${Math.max(1, Math.round(px))}px ${STACK}`

// Canvas has no font-variant-numeric, so tabular figures are drawn by hand: every digit sits
// centred in a cell as wide as the widest digit, so a running clock does not jitter.
function tabularWidths(ctx: Ctx, text: string): { cell: number; widths: number[] } {
  let cell = 0
  for (let d = 0; d <= 9; d++) cell = Math.max(cell, ctx.measureText(String(d)).width)
  const widths = [...text].map((ch) => (ch >= '0' && ch <= '9' ? cell : ctx.measureText(ch).width))
  return { cell, widths }
}

/** Draws `text` with its left (or right, `align`) edge at x on the baseline y, haloed. */
export function drawTabular(ctx: Ctx, text: string, x: number, y: number, color: string, halo: number,
  align: 'left' | 'right' | 'center' = 'left'): number {
  const { widths } = tabularWidths(ctx, text)
  const total = widths.reduce((a, b) => a + b, 0)
  let x0 = align === 'left' ? x : align === 'right' ? x - total : x - total / 2
  const chars = [...text]
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  ctx.lineWidth = halo * 2
  ctx.strokeStyle = HALO
  // halo pass first, then the ink, so a glyph's halo never covers its neighbour's ink
  for (let pass = 0; pass < 2; pass++) {
    let cx = x0
    for (let i = 0; i < chars.length; i++) {
      const mid = cx + widths[i] / 2
      if (pass === 0) ctx.strokeText(chars[i], mid, y)
      else ctx.fillText(chars[i], mid, y)
      cx += widths[i]
    }
    ctx.fillStyle = color
  }
  return total
}

/** How wide drawTabular makes it, in the context's font. */
export const tabularWidth = (ctx: Ctx, text: string): number => tabularWidths(ctx, text).widths.reduce((a, b) => a + b, 0)

/** Where the best lap was as long into itself, parked on the line once it has finished (overlay/ghost.py); null outside the lap. */
export function ghostAt({ ghost }: Extras, f: OverlayFrame): [number, number] | null {
  if (!ghost || f.pending || f.over || f.pass || f.lapN === null) return null
  const { t, x, y } = ghost, s = Math.min(f.lapElapsedS, t[t.length - 1]!)
  let lo = 0, hi = t.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m]! <= s) lo = m; else hi = m }
  const u = t[hi]! > t[lo]! ? Math.max(0, Math.min(1, (s - t[lo]!) / (t[hi]! - t[lo]!))) : 0
  return [x[lo]! + (x[hi]! - x[lo]!) * u, y[lo]! + (y[hi]! - y[lo]!) * u]
}

interface MapCache {
  key: string
  img: OffscreenCanvas
  // track metres -> inset pixels (relative to the inset's top-left)
  sx: number
  ox: number
  oy: number
  size: number
}

// The static map path is rendered once per (track arrays, frame size), then blitted each frame.
const mapCaches = new WeakMap<Float32Array, MapCache>()

function mapFor(trackX: Float32Array, trackY: Float32Array, size: number, k: number): MapCache {
  const key = `${size}|${trackX.length}`
  const hit = mapCaches.get(trackX)
  if (hit && hit.key === key) return hit
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < trackX.length; i++) {
    const x = trackX[i], y = trackY[i]
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  const pad = size * 0.08
  const span = Math.max(x1 - x0, y1 - y0, 1e-6)
  const sx = (size - 2 * pad) / span
  // centre the shorter axis; y is north-up, so it is flipped on screen
  const ox = pad + ((size - 2 * pad) - (x1 - x0) * sx) / 2 - x0 * sx
  const oy = pad + ((size - 2 * pad) - (y1 - y0) * sx) / 2 + y1 * sx
  const img = new OffscreenCanvas(Math.ceil(size), Math.ceil(size))
  const c = img.getContext('2d')!
  c.lineJoin = 'round'
  c.lineCap = 'round'
  const path = new Path2D()
  let started = false
  for (let i = 0; i < trackX.length; i++) {
    const x = trackX[i], y = trackY[i]
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    const px = ox + x * sx, py = oy - y * sx
    if (!started) { path.moveTo(px, py); started = true } else path.lineTo(px, py)
  }
  c.strokeStyle = HALO
  c.globalAlpha = 0.85
  c.lineWidth = 9 * k
  c.stroke(path)
  c.globalAlpha = 1
  c.strokeStyle = TEXT
  c.lineWidth = 4 * k
  c.stroke(path)
  const out: MapCache = { key, img, sx, ox, oy, size }
  mapCaches.set(trackX, out)
  return out
}

/** The mini-map, `size` square from (mx, my): static line, comet tail, coral marker. */
export function drawMap(ctx: Ctx, mx: number, my: number, size: number, k: number, frame: OverlayFrame, extras?: Extras): void {
  if (frame.trackX.length < 2) return
  const map = mapFor(frame.trackX, frame.trackY, size, k)
  ctx.drawImage(map.img, mx, my)
  const P = (x: number, y: number): [number, number] => [mx + map.ox + x * map.sx, my + map.oy - y * map.sx]
  // the best lap's place at this lap time (WEB-208): under the dot, or a ring round it where the two are side by side
  const ghost = extras && ghostAt(extras, frame), g = ghost && P(...ghost), dot = P(frame.markerX, frame.markerY)
  const near = !!g && Math.hypot(g[0] - dot[0], g[1] - dot[1]) < 15 * k
  const ring = (r: number): void => {
    for (const [ink, lw] of [[HALO, 8], [GHOST, 4]] as const) {
      ctx.beginPath()
      ctx.arc(g![0], g![1], r, 0, 2 * Math.PI)
      ctx.strokeStyle = ink
      ctx.lineWidth = lw * k
      ctx.stroke()
    }
  }
  if (extras?.corners?.length && extras.look === 'broadcast') nameCorners(ctx, extras.corners, P, [mx + size / 2, my + size / 2], k)
  if (g && !near) ring(10 * k)
  if (frame.tailX && frame.tailY && frame.tailX.length > 1) {
    const n = frame.tailX.length
    ctx.lineCap = 'round'
    ctx.strokeStyle = MARKER
    for (let i = 1; i < n; i++) {
      // fades in from the tail's end to the marker
      const a = i / (n - 1)
      ctx.globalAlpha = 0.35 + 0.65 * a
      ctx.lineWidth = (4 + 6 * a) * k
      const [ax, ay] = P(frame.tailX[i - 1], frame.tailY[i - 1])
      const [bx, by] = P(frame.tailX[i], frame.tailY[i])
      ctx.beginPath()
      ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  if (g && near) ring(18 * k)
  if (Number.isFinite(frame.markerX) && Number.isFinite(frame.markerY)) {
    const [px, py] = P(frame.markerX, frame.markerY)
    ctx.beginPath()
    ctx.arc(px, py, 11 * k, 0, 2 * Math.PI)
    ctx.fillStyle = MARKER
    ctx.fill()
    ctx.lineWidth = 3 * k
    ctx.strokeStyle = HALO
    ctx.stroke()
  }
}

function nameCorners(ctx: Ctx, corners: NonNullable<Extras['corners']>, P: (x: number, y: number) => [number, number], mid: [number, number], k: number): void {
  ctx.font = font(22 * k)
  for (const c of corners) {
    const [x, y] = P(c.x, c.y), dx = x - mid[0], dy = y - mid[1], l = Math.hypot(dx, dy) || 1
    drawTabular(ctx, `C${c.n}`, x + (dx / l) * 24 * k, y + (dy / l) * 24 * k + 8 * k, TEXT, 4.4 * k, 'center')
  }
}

export const deltaName = (f: Pick<OverlayFrame, 'ref'>): string => (f.ref ? 'Δref' : 'Δbest')
/** The Δ's ink: white while level, and on a lap that is out of the bests. */
export function deltaTone({ deltaS, flagged }: Pick<OverlayFrame, 'deltaS' | 'flagged'>): string {
  const v = Math.round(deltaS! * 100) / 100
  return flagged || Math.abs(v) < LEVEL_S ? TEXT : burnt()[v < 0 ? 0 : 1]
}

/** The lap's clock as it is printed: a pass's own text, no figure before the start line, the lap's time at the flag. */
export function clockOf(frame: OverlayFrame): [string, boolean] {
  const done = frame.pass ? frame.pass.done : frame.lapElapsedS >= frame.lapTimeS
  return [frame.pass ? frame.pass.text : frame.pending ? '—' : fmtLapTime(done ? frame.lapTimeS : Math.max(0, frame.lapElapsedS)), done]
}

export function drawOverlay(ctx: Ctx, w: number, h: number, frame: OverlayFrame, extras?: Extras): void {
  const u = Math.min(w, h)
  const k = u / 1080
  const m = 48 * k // the margin every corner keeps
  const halo = 3.2 * k
  ctx.save()

  // ---- lap strip, top-left: "LAP n" then the running clock; ★ BEST under it in amber ----------
  const base = m + 68 * k
  if (frame.lapN !== null) {
    const [clock, done] = clockOf(frame)
    ctx.font = font(44 * k)
    const label = `LAP ${frame.lapN}`
    const lw = drawTabular(ctx, label, m, base, TEXT, halo)
    ctx.font = font(72 * k)
    drawTabular(ctx, clock, m + lw + 26 * k, base, done ? ACCENT : TEXT, halo)
  }
  ctx.font = font(38 * k)
  let x = m
  if (frame.isBest) drawTabular(ctx, '★ BEST', m, base + 56 * k, ACCENT, halo)
  // the desktop's Classic strip tail, "Δbest +0.41": white while level, else ahead/behind
  else if (frame.deltaS != null && Number.isFinite(frame.deltaS))
    x += drawTabular(ctx, `${deltaName(frame)} ${fmtDelta(frame.deltaS)}`, m, base + 56 * k, deltaTone(frame), halo) + 24 * k
  if (frame.tag) drawTabular(ctx, '⚠ not counted', x, base + 56 * k, TEXT, halo)
  if (extras?.title) {
    ctx.font = font(26 * k, 600)
    drawTabular(ctx, extras.title, m, base + 98 * k, TEXT, halo * 0.8)
  }
  if (frame.bar || frame.dial) paintMore(ctx, w, h, frame, extras?.title ? 42 * k : 0)

  // ---- speed, bottom-left: big number, small unit (the choice of unit is the page's) ---------------
  const kmh = Number.isFinite(frame.speedMs) ? Math.round(frame.speedMs * U.kmh) : NaN
  ctx.font = font(150 * k)
  const sw = drawTabular(ctx, Number.isFinite(kmh) ? String(kmh) : '—', m, h - m, TEXT, halo * 1.4)
  ctx.font = font(46 * k)
  drawTabular(ctx, U.speed, m + sw + 14 * k, h - m, TEXT, halo)

  // ---- mini-map, bottom-right: static line + comet tail + coral marker --------------------------
  const size = 0.22 * u
  drawMap(ctx, w - m - size, h - m - size, size, k, frame, extras)

  // ---- honesty stamp, bottom-centre -------------------------------------------------------------
  ctx.font = font(24 * k, 600)
  ctx.globalAlpha = 0.8
  drawTabular(ctx, 'GPS timing · Pacer', w / 2, h - m + 4 * k, TEXT, halo * 0.8, 'center')
  ctx.restore()
}
