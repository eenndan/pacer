// Canvas helpers shared by the track map and the speed chart: devicePixelRatio-aware sizing and
// a min/max downsample, so a 20-minute session at 18 Hz draws as ~2 points per pixel column.

import { TEXT } from '../kit/textSize'

export interface CanvasSize {
  /** CSS pixels: what every drawing coordinate is in (the context is pre-scaled by dpr). */
  w: number
  h: number
  dpr: number
}

/**
 * Keep `canvas`'s backing store at its CSS size × devicePixelRatio and call `onResize` after each
 * change (and once at start, synchronously, if the canvas already has a size). Returns the
 * disconnect function. A change of dpr alone (the window dragged to another screen) is caught by
 * the matchMedia listener, which ResizeObserver does not report.
 */
export function observeCanvasSize(
  canvas: HTMLCanvasElement,
  onResize: (size: CanvasSize) => void,
): () => void {
  let last = { w: -1, h: -1, dpr: -1 }
  const apply = () => {
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(0, Math.round(rect.width))
    const h = Math.max(0, Math.round(rect.height))
    const dpr = window.devicePixelRatio || 1
    if (w === last.w && h === last.h && dpr === last.dpr) return
    last = { w, h, dpr }
    canvas.width = Math.max(1, Math.round(w * dpr))
    canvas.height = Math.max(1, Math.round(h * dpr))
    onResize({ w, h, dpr })
  }
  const ro = new ResizeObserver(apply)
  ro.observe(canvas)
  let mq: MediaQueryList | null = null
  const watchDpr = () => {
    mq?.removeEventListener('change', onDpr)
    mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    mq.addEventListener('change', onDpr)
  }
  const onDpr = () => {
    watchDpr()
    apply()
  }
  watchDpr()
  apply()
  return () => {
    ro.disconnect()
    mq?.removeEventListener('change', onDpr)
  }
}

/** A 2D context with the dpr scale applied, so callers draw in CSS pixels. */
export function context2d(canvas: HTMLCanvasElement, dpr: number): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d unavailable')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}

/** A same-sized offscreen layer for the static drawing, blitted under every marker frame. */
export function makeLayer(size: CanvasSize): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(size.w * size.dpr))
  c.height = Math.max(1, Math.round(size.h * size.dpr))
  return c
}

/** CSS px: left, top, right, bottom. */
export type Box = [number, number, number, number]
/** What moves over a still layer (SRV-100). The layer was copied whole for every picture of a playing film, to move a dot: on a slow phone the page lost
 *  six frames of ten as it scrolled. Now only the part that was drawn over is put back. */
export class Over {
  /** Device px, whole ones: a copy from between two would blur. null: nobody knows what is drawn there, so all of it. */
  private at: Box | null = null
  private layer: HTMLCanvasElement | null = null
  back(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement | null): void {
    const { width: w, height: h } = ctx.canvas, at = layer && layer === this.layer ? this.at : null, [x0, y0, x1, y1] = at ?? [0, 0, w, h]
    this.layer = layer
    this.at = [0, 0, 0, 0]
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (x1 <= x0 || y1 <= y0) return
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0)
    if (layer) ctx.drawImage(layer, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0)
  }
  /** Drawn over since: everything inside these. */
  drew(boxes: readonly Box[], { w, h, dpr }: CanvasSize): void {
    if (!boxes.length) return
    const out = (k: 0 | 1 | 2 | 3): number => (k < 2 ? Math.min : Math.max)(...boxes.map((b) => b[k]))
    this.at = [Math.max(0, Math.floor(out(0) * dpr) - 1), Math.max(0, Math.floor(out(1) * dpr) - 1), Math.min(Math.round(w * dpr), Math.ceil(out(2) * dpr) + 1), Math.min(Math.round(h * dpr), Math.ceil(out(3) * dpr) + 1)]
  }
  /** Something else was drawn there too. */
  lose(): void { this.at = null }
}

/**
 * Min/max downsample of a polyline whose x (screen px) is non-decreasing: per pixel column keep
 * the column's lowest and highest y, in the order they occur, so spikes survive and the line looks
 * identical at ~2 points per column. Input: interleaved [x0, y0, x1, y1, …]; output the same.
 */
export function downsampleMinMax(xy: Float32Array): Float32Array {
  const n = xy.length >> 1
  if (n <= 2) return xy
  const out = new Float32Array(xy.length)
  let o = 0
  let col = Math.floor(xy[0]!)
  let minI = 0
  let maxI = 0
  const flush = () => {
    const a = Math.min(minI, maxI)
    const b = Math.max(minI, maxI)
    out[o++] = xy[2 * a]!
    out[o++] = xy[2 * a + 1]!
    if (b !== a) {
      out[o++] = xy[2 * b]!
      out[o++] = xy[2 * b + 1]!
    }
  }
  for (let i = 1; i < n; i++) {
    const c = Math.floor(xy[2 * i]!)
    if (c !== col) {
      flush()
      col = c
      minI = maxI = i
      continue
    }
    const y = xy[2 * i + 1]!
    if (y < xy[2 * minI + 1]!) minI = i
    if (y > xy[2 * maxI + 1]!) maxI = i
  }
  flush()
  return out.subarray(0, o)
}

/** Stroke an interleaved [x, y, …] polyline as one path. */
export function strokePolyline(ctx: CanvasRenderingContext2D, xy: Float32Array): void {
  if (xy.length < 4) return
  ctx.beginPath()
  ctx.moveTo(xy[0]!, xy[1]!)
  for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i]!, xy[i + 1]!)
  ctx.stroke()
}

/** "Nice" tick step (1, 2 or 5 × 10^k) giving about `target` ticks over `span`. */
export function niceStep(span: number, target: number): number {
  if (!(span > 0)) return 1
  const raw = span / Math.max(1, target)
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}

export const THEME = {
  // index.html's :root tokens (WEB-27): canvases can't read CSS variables cheaply per frame.
  bg: '#141417',
  fg: '#f5f5f7',
  dim: '#b4b4bd',
  line: '#28282e',
  accent: '#ff7a1a',
  marker: '#ff5a1f',
  secondary: 'rgba(200, 205, 212, 0.75)',
  // ahead and behind (Δ below and above zero) are the user's choice: ./format.ts HUE
  font: `${12 * TEXT}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
  fontBold: `600 ${12 * TEXT}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
} as const

const shown = new WeakMap<Element, string>()
/** WEB-225: another lap drawn comes in, not in one jump: only when `what` it shows has changed, and not where motion is not wanted. */
export function arrive(el: HTMLElement | null, what: string): void {
  const was = el && shown.get(el)
  if (!el || was === what) return
  shown.set(el, what)
  if (was !== undefined && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate?.({ opacity: [0.25, 1] }, { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' })
}
