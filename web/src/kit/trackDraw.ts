// Track art's drawing (TrackArt.tsx) with nothing of the page in it, so that a worker can do it too (SRV-96).

/** A LapTrace is one; so is a line without speeds, drawn in one flame. */
export interface ArtLine { x: readonly number[]; y: readonly number[]; speed?: readonly number[]; t?: readonly number[] }

/** What of the art's properties (TrackArtProps) changes its picture. */
export interface ArtShape { line: ArtLine; width?: number; turn?: number; zoom?: number; foot?: number; head?: number; side?: number; bare?: boolean; piece?: boolean }
export interface Place { px: Float32Array; py: Float32Array; w: number }
/** What the worker is asked, and what it answers; no picture: it cannot. */
export interface ArtAsk { id: number; heat: readonly string[]; p: ArtShape; place: Place; w: number; h: number; dpr: number }
export interface ArtDone { id: number; from: ImageBitmap | null }
/** In a worker by the processor alone: the graphics chip's process may be at work for the stills, and each drawing waited for it. */
const inkIn = (c: HTMLCanvasElement | OffscreenCanvas) => c.getContext('2d', 'document' in globalThis ? undefined : { willReadFrequently: true }) as CanvasRenderingContext2D

/** Where each sample of the line lies in a box of this size: for what a page puts on the art. */
export function placeOf(p: ArtShape, w: number, h: number): Place {
  const { x, y } = p.line, n = x.length, a = ((p.turn ?? 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a)
  const px = new Float32Array(n), py = new Float32Array(n)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < n; i++) {
    const X = (px[i] = x[i]! * ca - y[i]! * sa), Y = (py[i] = -(x[i]! * sa + y[i]! * ca))
    x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y)
  }
  const line = p.width ?? Math.max(1.75, Math.min(7, Math.min(w, h) / 58)), top = h * (p.head ?? 0), H = h * (1 - (p.foot ?? 0)) - top, W = w * (1 - (p.side ?? 0)), pad = p.bare ? line + 2 : line * 2 + Math.min(W, H) * 0.09
  const k = Math.min((W - 2 * pad) / Math.max(1, x1 - x0), (H - 2 * pad) / Math.max(1, y1 - y0)) * (p.zoom ?? 1)
  for (let i = 0; i < n; i++) { px[i] = W / 2 + k * (px[i]! - (x0 + x1) / 2); py[i] = top + H / 2 + k * (py[i]! - (y0 + y1) / 2) }
  return { px, py, w: line }
}

/** On `from`, a canvas of the page or of a worker (art.worker.ts), and `make` gives two more to blur with. */
export function drawArt<C extends HTMLCanvasElement | OffscreenCanvas>(make: (w: number, h: number) => C, heat: readonly string[], p: ArtShape, place: Place, w: number, h: number, dpr: number): C {
  const { px, py } = place, n = px.length, v = p.line.speed, from = make(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)))
  const c = inkIn(from)
  c.scale(dpr, dpr)
  c.lineJoin = c.lineCap = 'round'
  if (!p.bare) {
    c.fillStyle = '#0b0b0d'
    c.fillRect(0, 0, w, h)
    // Two masts of floodlight, the warm one behind the line.
    for (const [x, y, r, ink] of [[w * 0.52, h * 0.4, Math.max(w, h) * 0.72, '#331709'], [w * 0.08, h * 0.02, Math.max(w, h) * 0.6, '#20161499']] as const) {
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, ink)
      g.addColorStop(1, '#0b0b0d00')
      c.fillStyle = g
      c.fillRect(0, 0, w, h)
    }
  }
  const path = new Path2D()
  for (let i = 0; i < n; i++) i ? path.lineTo(px[i]!, py[i]!) : path.moveTo(px[i]!, py[i]!)
  // The asphalt, then the line's pieces, one path to a heat.
  if (!p.bare) { c.strokeStyle = '#ffffff0b'; c.lineWidth = place.w * 4.2; c.stroke(path) }
  const parts: { ink: string; path: Path2D }[] = []
  if (v?.length) {
    let lo = Infinity, hi = -Infinity
    for (const s of v) { lo = Math.min(lo, s); hi = Math.max(hi, s) }
    const by: (Path2D | undefined)[] = []
    let was = -1
    for (let i = 0; i + 1 < n; i++) {
      const b = Math.round((((v[i]! + v[i + 1]!) / 2 - lo) / (hi - lo || 1)) * (heat.length - 1)), q = (by[b] ??= new Path2D())
      if (b !== was) q.moveTo(px[i]!, py[i]!)
      q.lineTo(px[i + 1]!, py[i + 1]!)
      was = b
    }
    by.forEach((q, b) => { if (q) parts.push({ ink: heat[b]!, path: q }) })
  } else parts.push({ ink: '#ff5a1f', path })
  if (p.bare) { c.strokeStyle = '#0009'; c.lineWidth = place.w + 3; c.stroke(path) }
  else {
    // The glow: the line drawn small and laid back large, which blurs it in every browser (WebKit has no ctx.filter).
    const s = 1 / Math.max(4, place.w * 1.4), soft = make(Math.max(2, Math.ceil(w * s)), Math.max(2, Math.ceil(h * s))), g = inkIn(soft)
    g.scale(soft.width / w, soft.height / h)
    g.lineCap = g.lineJoin = 'round'
    g.lineWidth = Math.max(place.w * 2.2, 1.2 / s)
    for (const q of parts) { g.strokeStyle = q.ink; g.stroke(q.path) }
    // Through a size between, or the pixels of the small one show.
    const mid = make(soft.width * 3, soft.height * 3), m = inkIn(mid)
    m.globalAlpha = 0.25
    for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) { m.globalCompositeOperation = 'lighter'; m.drawImage(soft, dx, dy, mid.width, mid.height) }
    c.imageSmoothingQuality = 'high'
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = 0.5
    c.drawImage(mid, 0, 0, w, h)
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 1
  }
  c.lineWidth = place.w
  for (const q of parts) { c.strokeStyle = q.ink; c.stroke(q.path) }
  // The start line, square to the first step.
  if (n > 1 && !p.piece) {
    const dx = px[1]! - px[0]!, dy = py[1]! - py[0]!, l = Math.hypot(dx, dy) || 1, r = place.w * 1.7
    c.lineCap = 'butt'
    c.strokeStyle = '#fff'
    c.lineWidth = Math.max(1.5, place.w * 0.55)
    c.beginPath()
    c.moveTo(px[0]! - (dy / l) * r, py[0]! + (dx / l) * r)
    c.lineTo(px[0]! + (dy / l) * r, py[0]! - (dx / l) * r)
    c.stroke()
  }
  return from
}
