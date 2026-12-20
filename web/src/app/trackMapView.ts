// The track map on Canvas 2D. Static layers (the whole trace faint, the primary lap coloured by
// speed, the optional secondary lap, the start/finish bar) are drawn once into an offscreen layer
// on setSession / setLaps / resize; setMarker only blits that layer and draws the dot, so a video
// loop can call it every frame. At most two laps are ever drawn (studio/README.md perf invariant).

import type { Lap, Session } from '../contracts'
import { refSampleAt } from '../analysis/compare'
import { type CanvasSize, THEME, context2d, makeLayer, observeCanvasSize } from './canvas'

const PAD = 14 // CSS px around the fitted trace
const BUCKETS = 24 // speed colour steps: one path per bucket instead of one per segment
const BAR_MIN_PX = 14

/** Blue → amber → red over t ∈ [0, 1]. */
function ramp(t: number): string {
  const stops: [number, number, number][] = [
    [62, 166, 255], // #3ea6ff
    [255, 178, 30], // #FFB21E
    [255, 59, 48], // #ff3b30
  ]
  const u = Math.min(1, Math.max(0, t)) * 2
  const i = Math.min(1, Math.floor(u))
  const f = u - i
  const a = stops[i]!
  const b = stops[i + 1]!
  const c = (k: 0 | 1 | 2) => Math.round(a[k] + (b[k] - a[k]) * f)
  return `rgb(${c(0)},${c(1)},${c(2)})`
}
const RAMP = Array.from({ length: BUCKETS }, (_, k) => ramp(k / (BUCKETS - 1)))

/** A sector line as the desktop draws it (map_view.SECTOR_COLOR, the dim text grey) over a halo. */
function sectorStroke(ctx: CanvasRenderingContext2D, l: readonly number[]): void {
  ctx.beginPath()
  ctx.moveTo(l[0]!, l[1]!)
  ctx.lineTo(l[2]!, l[3]!)
  ctx.strokeStyle = 'rgba(8, 10, 12, 0.8)'
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.strokeStyle = '#9AA1AD'
  ctx.lineWidth = 2
  ctx.stroke()
}

export class TrackMapView {
  private readonly canvas: HTMLCanvasElement
  private readonly stopObserving: () => void
  private size: CanvasSize = { w: 0, h: 0, dpr: 1 }
  private layer: HTMLCanvasElement | null = null
  private session: Session | null = null
  private primary: Lap | null = null
  private secondary: Lap | null = null
  private marker: number | null = null
  private ghost = false   // WEB-35: draw the secondary lap's place beside the marker
  private sectors: readonly (readonly number[])[] = []   // WEB-54: Session.sectorLines
  /** WEB-55: the sector line being dragged (Sectors.tsx): left out of the static layer and drawn
   *  over it on every move, so a drag frame costs one blit and one line, never a layer rebuild. */
  private drag: { i: number; l: readonly number[] } | null = null
  /** WEB-55: told after every rebuild (a resize, a new session), so the line handles follow. */
  onFit: (() => void) | null = null
  // local metres → CSS px: sx = ox + k·x, sy = oy − k·y (y up in metres, down on screen)
  private k = 1
  private ox = 0
  private oy = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.stopObserving = observeCanvasSize(canvas, (size) => {
      this.size = size
      this.rebuild()
    })
  }

  setSession(session: Session | null): void {
    this.session = session
    this.sectors = []
    this.primary = null
    this.secondary = null
    this.marker = null
    this.rebuild()
  }

  setLaps(primaryN: number | null, secondaryN: number | null = null, ghost = false): void {
    const laps = this.session?.laps ?? []
    this.primary = laps.find((l) => l.n === primaryN) ?? null
    this.secondary = secondaryN === primaryN ? null : (laps.find((l) => l.n === secondaryN) ?? null)
    this.ghost = ghost
    this.rebuild()
  }

  /** WEB-54: the sector lines, local metres [x1, y1, x2, y2]; none for null or []. */
  setSectors(lines: readonly (readonly number[])[] | null): void {
    const next = lines ?? []
    if (next === this.sectors || (!next.length && !this.sectors.length)) return
    this.sectors = next
    this.rebuild()
  }

  /** WEB-55: local metres → CSS px on this canvas, and back. */
  toPx(x: number, y: number): [number, number] {
    return [this.ox + this.k * x, this.oy - this.k * y]
  }
  toLocal(px: number, py: number): [number, number] {
    return [(px - this.ox) / this.k, (this.oy - py) / this.k]
  }

  /** WEB-55: start (index) or end (null) dragging sector line i: one layer rebuild either way. */
  setDrag(i: number | null): void {
    this.drag = i === null ? null : { i, l: this.sectors[i] ?? [0, 0, 0, 0] }
    this.rebuild()
  }

  /** WEB-55: the dragged line's new place, local metres: one blit, the line, the dot. */
  moveDrag(l: readonly number[]): void {
    if (!this.drag) return
    this.drag.l = l
    this.setMarker(this.marker)
  }

  /** Cheap: one blit plus a dot. Safe at 60 calls a second. */
  setMarker(sampleIdx: number | null): void {
    this.marker = sampleIdx
    const { dpr } = this.size
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    if (this.layer) ctx.drawImage(this.layer, 0, 0)
    if (this.drag && this.layer) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const [x1, y1, x2, y2] = this.drag.l
      sectorStroke(ctx, [...this.toPx(x1!, y1!), ...this.toPx(x2!, y2!)])
    }
    const s = this.session
    if (!s || sampleIdx === null || sampleIdx < 0 || sampleIdx >= s.x.length) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const px = this.ox + this.k * s.x[sampleIdx]!
    const py = this.oy - this.k * s.y[sampleIdx]!
    ctx.beginPath()
    ctx.arc(px, py, 8, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(8, 10, 12, 0.7)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(px, py, 5, 0, Math.PI * 2)
    ctx.fillStyle = THEME.marker
    ctx.fill()
    // WEB-35: the reference lap at the same place on track (the desktop's compare ghost, through
    // both laps' warps): a hollow ring over the marker — never hiding it, read without its colour.
    const g = this.ghost && this.primary && this.secondary
      ? refSampleAt(s, this.primary.n, this.secondary.n, sampleIdx) : null
    if (g !== null) {
      const gx = this.ox + this.k * s.x[g]!, gy = this.oy - this.k * s.y[g]!
      ctx.beginPath()
      ctx.arc(gx, gy, 7, 0, Math.PI * 2)
      ctx.lineWidth = 4
      ctx.strokeStyle = 'rgba(8, 10, 12, 0.7)'
      ctx.stroke()
      ctx.lineWidth = 2
      ctx.strokeStyle = THEME.secondary
      ctx.stroke()
    }
  }

  destroy(): void {
    this.stopObserving()
    this.layer = null
    this.session = null
  }

  private fit(s: Session): void {
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (let i = 0; i < s.x.length; i++) {
      const x = s.x[i]!
      const y = s.y[i]!
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
    const { w, h } = this.size
    const dx = Math.max(1, x1 - x0)
    const dy = Math.max(1, y1 - y0)
    this.k = Math.max(1e-6, Math.min((w - 2 * PAD) / dx, (h - 2 * PAD) / dy))
    this.ox = w / 2 - this.k * (x0 + x1) / 2
    this.oy = h / 2 + this.k * (y0 + y1) / 2
  }

  private rebuild(): void {
    const s = this.session
    const { w, h, dpr } = this.size
    if (!s || w === 0 || h === 0 || s.x.length === 0) {
      this.layer = null
      this.setMarker(this.marker)
      return
    }
    this.fit(s)
    const layer = makeLayer(this.size)
    const ctx = context2d(layer, dpr)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    const k = this.k
    const ox = this.ox
    const oy = this.oy

    // The whole session, faint: the track outline. Skip points closer than half a pixel.
    ctx.strokeStyle = 'rgba(138, 144, 153, 0.28)'
    ctx.lineWidth = 5
    ctx.beginPath()
    let lx = ox + k * s.x[0]!
    let ly = oy - k * s.y[0]!
    ctx.moveTo(lx, ly)
    for (let i = 1; i < s.x.length; i++) {
      const px = ox + k * s.x[i]!
      const py = oy - k * s.y[i]!
      if (Math.abs(px - lx) + Math.abs(py - ly) < 0.5) continue
      ctx.lineTo(px, py)
      lx = px
      ly = py
    }
    ctx.stroke()

    if (this.secondary) {
      const l = this.secondary
      ctx.strokeStyle = THEME.secondary
      ctx.lineWidth = 1.5
      ctx.setLineDash(this.ghost ? [5, 4] : [])
      ctx.beginPath()
      ctx.moveTo(ox + k * s.x[l.startIdx]!, oy - k * s.y[l.startIdx]!)
      for (let i = l.startIdx + 1; i <= l.endIdx; i++) ctx.lineTo(ox + k * s.x[i]!, oy - k * s.y[i]!)
      ctx.stroke()
      ctx.setLineDash([])
    }

    if (this.primary) {
      const l = this.primary
      let v0 = Infinity
      let v1 = -Infinity
      for (let i = l.startIdx; i <= l.endIdx; i++) {
        const v = s.speed[i]!
        if (v < v0) v0 = v
        if (v > v1) v1 = v
      }
      const span = v1 - v0 > 1e-6 ? v1 - v0 : 1
      // One path per colour bucket; each segment takes the bucket of its mean speed.
      const paths = Array.from({ length: BUCKETS }, () => new Path2D())
      for (let i = l.startIdx; i < l.endIdx; i++) {
        const v = (s.speed[i]! + s.speed[i + 1]!) / 2
        const b = Math.min(BUCKETS - 1, Math.max(0, Math.floor(((v - v0) / span) * BUCKETS)))
        const p = paths[b]!
        p.moveTo(ox + k * s.x[i]!, oy - k * s.y[i]!)
        p.lineTo(ox + k * s.x[i + 1]!, oy - k * s.y[i + 1]!)
      }
      ctx.lineWidth = 3.5
      for (let b = 0; b < BUCKETS; b++) {
        ctx.strokeStyle = RAMP[b]!
        ctx.stroke(paths[b]!)
      }
    }

    // Start/finish: the line's own segment, stretched to a visible minimum about its centre.
    const [ax, ay, bx, by] = s.track.line
    let sx0 = ox + k * ax
    let sy0 = oy - k * ay
    let sx1 = ox + k * bx
    let sy1 = oy - k * by
    const len = Math.hypot(sx1 - sx0, sy1 - sy0)
    if (len < BAR_MIN_PX) {
      const cx = (sx0 + sx1) / 2
      const cy = (sy0 + sy1) / 2
      const ux = len > 1e-6 ? (sx1 - sx0) / len : 0
      const uy = len > 1e-6 ? (sy1 - sy0) / len : 1
      sx0 = cx - (ux * BAR_MIN_PX) / 2
      sy0 = cy - (uy * BAR_MIN_PX) / 2
      sx1 = cx + (ux * BAR_MIN_PX) / 2
      sy1 = cy + (uy * BAR_MIN_PX) / 2
    }
    ctx.strokeStyle = 'rgba(8, 10, 12, 0.8)'
    ctx.lineWidth = 5
    ctx.lineCap = 'butt'
    ctx.beginPath()
    ctx.moveTo(sx0, sy0)
    ctx.lineTo(sx1, sy1)
    ctx.stroke()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3
    ctx.stroke()

    // WEB-54: the sector lines, as the desktop draws them (quieter than the start line), at their
    // true ±15 m. The canvas says where they landed (data-sector-lines, CSS px) for the edge run;
    // WEB-55: the one being dragged is drawn by setMarker instead (and listed where it was).
    const drawn: string[] = []
    this.sectors.forEach(([ax1, ay1, ax2, ay2], i) => {
      const p = [ox + k * ax1!, oy - k * ay1!, ox + k * ax2!, oy - k * ay2!]
      if (this.drag?.i !== i) sectorStroke(ctx, p)
      drawn.push(p.map((v) => v.toFixed(1)).join(','))
    })
    if (drawn.length) this.canvas.dataset.sectorLines = drawn.join(' ')
    else delete this.canvas.dataset.sectorLines

    // Corner labels (WEB-30) at their apexes on the best lap, small, with a dark halo.
    if (s.corners) {
      ctx.font = THEME.font
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(8, 10, 12, 0.85)'
      ctx.fillStyle = THEME.dim
      for (const c of s.corners.list) {
        const px = ox + k * c.x
        const py = oy - k * c.y
        ctx.strokeText(`C${c.n}`, px, py)
        ctx.fillText(`C${c.n}`, px, py)
      }
    }

    this.layer = layer
    this.setMarker(this.marker)
    this.onFit?.()
  }
}
