// Speed against distance along the lap, on Canvas 2D: the primary lap in the accent colour, an
// optional secondary lap thin. Axes, ticks and curves are drawn once into an offscreen layer on
// setSession / setLaps / resize; setMarker blits it and draws the cursor and readout. Pointer
// drags (mouse or touch, captured) scrub along the primary lap through onScrub.

import type { Lap, Session } from '../contracts'
import {
  type CanvasSize,
  THEME,
  context2d,
  downsampleMinMax,
  makeLayer,
  niceStep,
  observeCanvasSize,
  strokePolyline,
} from './canvas'

const KMH = 3.6
const M = { l: 38, r: 10, t: 22, b: 22 } // plot margins, CSS px

export class SpeedChartView {
  /** Called with the primary lap's sample nearest the pointer while the user drags. */
  onScrub: ((sampleIdx: number) => void) | null = null

  private readonly canvas: HTMLCanvasElement
  private readonly stopObserving: () => void
  private size: CanvasSize = { w: 0, h: 0, dpr: 1 }
  private layer: HTMLCanvasElement | null = null
  private session: Session | null = null
  private primary: Lap | null = null
  private secondary: Lap | null = null
  private marker: number | null = null
  // data → CSS px
  private xMax = 1
  private vMin = 0
  private vMax = 1

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    canvas.style.touchAction = 'none'
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointercancel', this.onPointerUp)
    this.stopObserving = observeCanvasSize(canvas, (size) => {
      this.size = size
      this.rebuild()
    })
  }

  setSession(session: Session | null): void {
    this.session = session
    this.primary = null
    this.secondary = null
    this.marker = null
    this.rebuild()
  }

  setLaps(primaryN: number | null, secondaryN: number | null = null): void {
    const laps = this.session?.laps ?? []
    this.primary = laps.find((l) => l.n === primaryN) ?? null
    this.secondary = secondaryN === primaryN ? null : (laps.find((l) => l.n === secondaryN) ?? null)
    this.rebuild()
  }

  /** Cheap: one blit, a cursor line, a dot and a readout. Safe at 60 calls a second. */
  setMarker(sampleIdx: number | null): void {
    this.marker = sampleIdx
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    if (this.layer) ctx.drawImage(this.layer, 0, 0)
    const s = this.session
    if (!s || sampleIdx === null || !this.layer) return
    // The marker sits on whichever drawn lap holds the sample; elsewhere there is nothing to show.
    const lap = inLap(this.primary, sampleIdx)
      ? this.primary!
      : inLap(this.secondary, sampleIdx)
        ? this.secondary!
        : null
    if (!lap) return
    ctx.setTransform(this.size.dpr, 0, 0, this.size.dpr, 0, 0)
    const d = s.dist[sampleIdx]! - s.dist[lap.startIdx]!
    const v = s.speed[sampleIdx]! * KMH
    const px = this.xPx(d)
    const py = this.yPx(v)
    const top = M.t
    const bottom = this.size.h - M.b
    ctx.strokeStyle = 'rgba(255, 90, 54, 0.8)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(Math.round(px) + 0.5, top)
    ctx.lineTo(Math.round(px) + 0.5, bottom)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(px, py, 6, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(8, 10, 12, 0.7)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(px, py, 3.5, 0, Math.PI * 2)
    ctx.fillStyle = THEME.marker
    ctx.fill()
    const label = `${Math.round(v)} km/h`
    ctx.font = THEME.fontBold
    const tw = ctx.measureText(label).width
    const right = this.size.w - M.r
    const lx = px + 8 + tw > right ? px - 8 - tw : px + 8
    ctx.fillStyle = 'rgba(14, 16, 19, 0.85)'
    ctx.fillRect(lx - 4, top, tw + 8, 18)
    ctx.fillStyle = THEME.fg
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillText(label, lx, top + 9)
  }

  destroy(): void {
    this.stopObserving()
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointercancel', this.onPointerUp)
    this.onScrub = null
    this.layer = null
    this.session = null
  }

  private xPx(d: number): number {
    return M.l + (d / this.xMax) * (this.size.w - M.l - M.r)
  }

  private yPx(v: number): number {
    return this.size.h - M.b - ((v - this.vMin) / (this.vMax - this.vMin)) * (this.size.h - M.t - M.b)
  }

  private rebuild(): void {
    const s = this.session
    const { w, h, dpr } = this.size
    const laps = [this.primary, this.secondary].filter((l): l is Lap => l !== null)
    if (!s || laps.length === 0 || w <= M.l + M.r || h <= M.t + M.b) {
      this.layer = null
      this.setMarker(this.marker)
      return
    }

    let dMax = 0
    let v0 = Infinity
    let v1 = -Infinity
    for (const l of laps) {
      dMax = Math.max(dMax, s.dist[l.endIdx]! - s.dist[l.startIdx]!)
      for (let i = l.startIdx; i <= l.endIdx; i++) {
        const v = s.speed[i]! * KMH
        if (v < v0) v0 = v
        if (v > v1) v1 = v
      }
    }
    const vStep = niceStep(Math.max(1, v1 - v0), 4)
    this.vMin = Math.max(0, Math.floor(v0 / vStep) * vStep)
    this.vMax = Math.ceil(v1 / vStep) * vStep
    if (this.vMax <= this.vMin) this.vMax = this.vMin + vStep
    this.xMax = Math.max(1, dMax)

    const layer = makeLayer(this.size)
    const ctx = context2d(layer, dpr)
    const x0 = M.l
    const x1 = w - M.r
    const y0 = M.t
    const y1 = h - M.b

    // Grid and ticks: horizontal lines at speed ticks, short marks at distance ticks.
    ctx.font = THEME.font
    ctx.fillStyle = THEME.dim
    ctx.strokeStyle = THEME.line
    ctx.lineWidth = 1
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    for (let v = this.vMin; v <= this.vMax + 1e-9; v += vStep) {
      const y = Math.round(this.yPx(v)) + 0.5
      ctx.beginPath()
      ctx.moveTo(x0, y)
      ctx.lineTo(x1, y)
      ctx.stroke()
      ctx.fillText(String(Math.round(v)), x0 - 6, y)
    }
    const dStep = niceStep(this.xMax, Math.max(2, Math.floor((x1 - x0) / 90)))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    for (let d = 0; d <= this.xMax + 1e-9; d += dStep) {
      const x = Math.round(this.xPx(d)) + 0.5
      ctx.beginPath()
      ctx.moveTo(x, y1)
      ctx.lineTo(x, y1 + 4)
      ctx.stroke()
      ctx.fillText(d === 0 ? '0 m' : String(Math.round(d)), x, y1 + 6)
    }
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText('km/h', 4, 2)

    // Corner ticks (WEB-30): each corner's apex, scaled from the best lap's odometer onto the
    // primary lap's (the normalized projection), a faint line under a small label.
    const ref = this.primary ?? laps[0]!
    if (s.corners && s.corners.refDistM > 0) {
      const f = (s.dist[ref.endIdx]! - s.dist[ref.startIdx]!) / s.corners.refDistM
      ctx.strokeStyle = 'rgba(138, 144, 153, 0.18)'
      ctx.textAlign = 'center'
      for (const c of s.corners.list) {
        const x = Math.round(this.xPx(c.apexDist * f)) + 0.5
        ctx.beginPath()
        ctx.moveTo(x, y0 + 12)
        ctx.lineTo(x, y1)
        ctx.stroke()
        ctx.fillText(`C${c.n}`, x, y0 - 2)
      }
    }

    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, y0 - 4, x1 - x0, y1 - y0 + 8)
    ctx.clip()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    if (this.secondary) {
      ctx.strokeStyle = THEME.secondary
      ctx.lineWidth = 1.25
      strokePolyline(ctx, this.polyline(s, this.secondary))
    }
    if (this.primary) {
      ctx.strokeStyle = THEME.accent
      ctx.lineWidth = 2
      strokePolyline(ctx, this.polyline(s, this.primary))
    }
    ctx.restore()

    this.layer = layer
    this.setMarker(this.marker)
  }

  private polyline(s: Session, l: Lap): Float32Array {
    const n = l.endIdx - l.startIdx + 1
    const xy = new Float32Array(2 * n)
    const d0 = s.dist[l.startIdx]!
    for (let j = 0; j < n; j++) {
      const i = l.startIdx + j
      xy[2 * j] = this.xPx(s.dist[i]! - d0)
      xy[2 * j + 1] = this.yPx(s.speed[i]! * KMH)
    }
    return downsampleMinMax(xy)
  }

  /** The primary lap's sample nearest a pointer's x, by binary search on distance. */
  private sampleAt(clientX: number): number | null {
    const s = this.session
    const l = this.primary
    if (!s || !l) return null
    const rect = this.canvas.getBoundingClientRect()
    const fx = (clientX - rect.left - M.l) / Math.max(1, this.size.w - M.l - M.r)
    const target = s.dist[l.startIdx]! + Math.min(1, Math.max(0, fx)) * this.xMax
    let lo = l.startIdx
    let hi = l.endIdx
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (s.dist[mid]! < target) lo = mid + 1
      else hi = mid
    }
    if (lo > l.startIdx && target - s.dist[lo - 1]! < s.dist[lo]! - target) lo--
    return lo
  }

  private scrub(e: PointerEvent): void {
    const i = this.sampleAt(e.clientX)
    if (i === null) return
    this.setMarker(i)
    this.onScrub?.(i)
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.primary) return
    this.canvas.setPointerCapture(e.pointerId)
    e.preventDefault()
    this.scrub(e)
  }

  private readonly onPointerMove = (e: PointerEvent) => {
    if (this.canvas.hasPointerCapture(e.pointerId)) this.scrub(e)
  }

  private readonly onPointerUp = (e: PointerEvent) => {
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId)
  }
}

function inLap(l: Lap | null, i: number): boolean {
  return l !== null && i >= l.startIdx && i <= l.endIdx
}
