// Speed against distance along the lap, on Canvas 2D: the primary lap in the accent colour, an
// optional secondary lap thin. Axes, ticks and curves are drawn once into an offscreen layer on
// setSession / setLaps / resize; setMarker blits it and draws the cursor and readout. Pointer
// drags (mouse or touch, captured) scrub along the primary lap through onScrub.

import { scrubs } from '../kit/scrub'
import { TEXT } from '../kit/textSize'
import type { Lap, Session } from '../contracts'
import { type LapDelta, lapDelta, type Placed, placed } from '../analysis/delta'
import { interpAt } from '../analysis/lag'
import { deltaBetween, pairDelta, pairFlagged } from '../analysis/compare'
import { U, gap } from './format'
import { BOLD, FONT, type Ink, faint, figures, fillDelta, glow, inkOf, onTheme, plate } from './ink'
import {
  type CanvasSize,
  context2d,
  downsampleMinMax,
  makeLayer,
  niceStep,
  observeCanvasSize,
  Over,
  strokePolyline,
} from './canvas'

const M = { l: 38 * TEXT, r: 10, t: 22 * TEXT, b: 22 * TEXT } // plot margins, CSS px
const LABEL_GAP = 6 // plots_view.CORNER_LABEL_GAP_PX: the air kept between two corner labels
const STRIP_GAP = 8 // between the speed plot and the Δ strip, CSS px

export class SpeedChartView {
  /** Called with the primary lap's sample nearest the pointer while the user drags. */
  onScrub: ((sampleIdx: number) => void) | null = null

  private readonly canvas: HTMLCanvasElement
  private readonly stopObserving: () => void
  private readonly stopTheme: () => void
  size: CanvasSize = { w: 0, h: 0, dpr: 1 }
  layer: HTMLCanvasElement | null = null
  session: Session | null = null
  primary: Lap | null = null
  secondary: Lap | null = null
  marker: number | null = null
  /** SRV-100: what the cursor drew last. Who draws on the layer once it is shown says so (`lose`). */
  readonly drawn = new Over()
  /** The corner labels drawn on the layer, CSS px (WEB-38: the readout keeps off them). */
  cornerLabels: { l: number; r: number; t: number; b: number; n?: number }[] = []
  // data → CSS px
  xMax = 1
  xLo = 0
  /** WEB-113 (app/pass.ts): the metres of the primary lap shown, null for the whole lap, and what it
   *  draws over the static layer (the played corner's label). rebuild() after a change. */
  win: [number, number] | null = null
  over: ((ctx: CanvasRenderingContext2D, bottom: number) => void) | null = null
  /** WEB-169 (app/chartHands.ts): the other laps ticked in the lap table and their Δ curves, which it draws on the layer after
   *  rebuild(): the axes are fitted to them here. */
  more: Lap[] = []
  moreD: ArrayLike<number>[] = []
  /** Their colours, for the marks on them (app/chartInk.ts). */
  declare inks?: readonly string[]
  /** WEB-193 (app/chartHands.ts), while the axis is the time into the lap: its unit, and stretches of a lap's metres put on it. `win`,
   *  xLo and xMax are then seconds, and xPx, sampleAt are the instance's own. */
  declare unit?: { m: number; dist: string }
  declare along?: (lapN: number, metres: [number, number]) => [number, number]
  private vMin = 0
  private vMax = 1
  // WEB-31: Δ of the primary lap to the secondary (the fastest, Views.tsx), drawn as a strip under
  // the speed plot on the same x; its height (0 = no strip) and Δ range.
  delta: LapDelta | null = null
  // WEB-35: the secondary is a reference the user picked — drawn dashed, the Δ the pair's
  // (compare.ts, the desktop's delta_between); `neutral`: a flagged lap in the pair, no verdict.
  compare = false
  private neutral = false
  strip = 0
  /** WEB-168 (app/chartInk.ts): the Δ the strip reaches down to at least, for the ideal lap's line. */
  floor = 0
  /** WEB-211 (app/chartInk.ts): the height kept under the speed plot for the Brake/Throttle band, and the theme's colours. */
  band = 0
  ink!: Ink
  private dMin = -1
  private dMax = 1

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    ;(canvas as { __view?: SpeedChartView }).__view = this
    canvas.style.touchAction = 'pan-y'   // up and down is the page's (WEB-258)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.hand.onPointerUp)
    canvas.addEventListener('pointercancel', this.hand.onPointerCancel)
    this.ink = inkOf(canvas)
    this.stopTheme = onTheme(() => this.rebuild())
    this.stopObserving = observeCanvasSize(canvas, (size) => {
      this.size = size
      this.rebuild()
    })
  }

  setSession(session: Session | null): void {
    this.session = session
    this.primary = null
    this.secondary = null
    this.delta = null
    this.marker = null
    this.rebuild()
  }

  setLaps(primaryN: number | null, secondaryN: number | null = null, compare = false): void {
    const laps = this.session?.laps ?? []
    this.primary = laps.find((l) => l.n === primaryN) ?? null
    this.secondary = secondaryN === primaryN ? null : (laps.find((l) => l.n === secondaryN) ?? null)
    this.compare = compare && this.secondary !== null
    const s = this.session, a = this.primary, b = this.secondary
    this.neutral = !!(this.compare && s && a && b && pairFlagged(s, a.n, b.n))
    this.delta = s && a && b ? (this.compare ? pairDelta(s, a.n, b.n) : lapDelta(s, a.n, b.n)) : null
    this.rebuild()
  }

  /** The canvas's text alternative (WEB-42): what the plot, the Δ strip and the corner labels show,
   *  in words — "Speed against distance, lap 5; Δ to best (lap 3) +0.410 s at the line; corners
   *  C1–C9 marked". The Δ is the strip's own end figure, through the same formatter. */
  describe(): string {
    const s = this.session
    if (!s || !s.laps.length) return 'Speed against distance: no lap'
    const parts = [this.primary ? `Speed against distance, ${nameOf(this.primary)}` : 'Speed against distance, all laps']
    const d = this.delta
    if (this.compare && this.primary && this.secondary) {
      parts[0] += ` (solid) against ${nameOf(this.secondary)} (dashed)`
      if (d && d.deltaS.length) parts.push(`gap to ${nameOf(this.secondary)} ${gap(d.deltaS[d.deltaS.length - 1]!)} s at the line`)
    } else if (d && this.secondary && d.deltaS.length) {
      const best = this.secondary.n === s.summary.fastestN ? 'best' : 'lap'
      parts.push(`gap to ${best} (lap ${this.secondary.n}) ${gap(d.deltaS[d.deltaS.length - 1]!)} s at the line`)
    }
    const cs = s.corners?.list ?? []
    const sg = s.stats?.sectorGuides   // WEB-55
    if (sg) parts.push(`sector boundaries S/F${sg.d.length ? `, S1–S${sg.d.length}` : ''} marked`)
    if (cs.length) parts.push(cs.length === 1 ? `corner C${cs[0]!.n} marked` : `corners C${cs[0]!.n}–C${cs[cs.length - 1]!.n} marked`)
    return parts.join('; ')
  }

  /** Cheap: the cursor's last place put back, a cursor line, a dot and a readout. Safe at 60 calls a second. */
  setMarker(sampleIdx: number | null): void {
    this.marker = sampleIdx
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    this.drawn.back(ctx, this.layer)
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
    const v = s.speed[sampleIdx]! * U.kmh
    const px = this.xPx(d, lap)
    if (px < M.l - 1 || px > this.size.w - M.r + 1) return
    const py = this.yPx(v)
    const top = M.t
    const bottom = this.size.h - M.b
    const dv = lap === this.primary ? this.deltaAtSample(s, lap, sampleIdx) : null
    const ink = this.ink, own = ink.slots[lap === this.primary ? 0 : 1]!
    const dot = (y: number): void => {
      ctx.beginPath()
      ctx.arc(px, y, 4.5, 0, Math.PI * 2)
      ctx.fillStyle = own
      ctx.fill()
      ctx.strokeStyle = ink.bg
      ctx.lineWidth = 2
      ctx.stroke()
    }
    ctx.strokeStyle = ink.fg
    ctx.lineWidth = 1.5
    faint(ctx, 0.85, () => {
      ctx.beginPath()
      ctx.moveTo(px, top)
      ctx.lineTo(px, bottom)
      ctx.stroke()
    })
    dot(py)
    const label = `${Math.round(v)} ${U.speed}`
    ctx.font = BOLD
    const tw = ctx.measureText(label).width
    const right = this.size.w - M.r
    const lx = px + 8 + tw > right ? px - 8 - tw : px + 8
    // WEB-38: the readout never covers a corner label — on the label row it drops just below it.
    const hits = (y: number) => this.cornerLabels.some((b) => lx - 4 < b.r && lx + tw + 4 > b.l && y < b.b && y + 18 * TEXT > b.t)
    const ry = hits(top) ? Math.max(top, ...this.cornerLabels.map((b) => b.b)) + 2 : top
    plate(ctx, ink, lx - 6, ry, tw + 14, 18 * TEXT)
    ctx.fillStyle = ink.fg
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    let x0 = Math.min(px - 7, lx - 6), x1 = Math.max(px + 7, lx + tw + 9, lx + figures(ctx, label, lx, ry + 9.5 * TEXT) + 2)
    if (dv !== null) {
      const dy = this.dPx(dv)
      dot(dy)
      const dl = `Δ ${gap(dv)}`
      const dw = ctx.measureText(dl).width
      const dx = px + 8 + dw > right ? px - 8 - dw : px + 8
      const ty = bottom - 18 * TEXT
      plate(ctx, ink, dx - 6, ty, dw + 14, 18 * TEXT)
      ctx.fillStyle = this.neutral || Math.abs(dv) < 0.0005 ? ink.fg : dv > 0 ? ink.loss : ink.gain
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      x0 = Math.min(x0, dx - 6)
      x1 = Math.max(x1, dx + dw + 9, dx + figures(ctx, dl, dx, ty + 9.5 * TEXT) + 2)
    }
    this.drawn.drew([[x0, 0, x1, this.size.h]], this.size)
  }

  /** Δ at a sample of the primary lap: against the lap beside it its own (Session.lap_delta_shown), against the ideal the curve's. */
  deltaAtSample(s: Session, lap: Lap, i: number): number | null {
    const d = this.delta, t = s.t[i]! - lap.startT
    if (!d) return null
    if (this.secondary) return deltaBetween(s, lap.n, this.secondary.n, t)
    return interpAt(s.dist[i]! - s.dist[lap.startIdx]! + firstOf(s, lap), d.own, d.deltaS, { j: 0 })
  }

  dPx(v: number): number {
    const b = this.size.h - M.b
    return b - ((v - this.dMin) / (this.dMax - this.dMin)) * this.strip
  }

  destroy(): void {
    this.stopTheme()
    this.stopObserving()
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.hand.onPointerUp)
    this.canvas.removeEventListener('pointercancel', this.hand.onPointerCancel)
    this.onScrub = null
    this.layer = null
    this.session = null
  }

  /** SRV-100: metre `d` of lap `l` on the axis, which is the selected lap's own metres: where that one has the same place. */
  at(l: Lap, d: number): number {
    const p = this.primary, s = this.session
    if (!s || !p || l.n === p.n) return d
    if (l.n < 0) return this.other?.(d) ?? d
    return this.place(s, p).own(this.place(s, l).best(d))
  }
  private places = new Map<Lap, Placed>()
  place(s: Session, l: Lap): Placed {
    if (this.placesOf !== s.laps) { this.placesOf = s.laps; this.places.clear() }
    // A view may still hold the Lap it was given before (the late message).
    const now = s.laps.find((x) => x.n === l.n) ?? l
    return this.places.get(now) ?? (this.places.set(now, placed(s, now)), this.places.get(now)!)
  }
  private placesOf: unknown = null
  /** The same for a lap of another recording (app/reference.tsx). */
  other: ((d: number) => number) | null = null
  /** `l`: whose metres they are (none: the selected lap's; null: a place on the axis already). */
  xPx(d: number, l?: Lap | null): number {
    if (l) d = this.at(l, d)
    return M.l + ((d - this.xLo) / (this.xMax - this.xLo)) * (this.size.w - M.l - M.r)
  }

  yPx(v: number): number {
    const b = M.b + (this.strip ? this.strip + STRIP_GAP : 0) + (this.band ? this.band + STRIP_GAP : 0)
    return this.size.h - b - ((v - this.vMin) / (this.vMax - this.vMin)) * (this.size.h - M.t - b)
  }

  rebuild(): void {
    const s = this.session
    const { w, h, dpr } = this.size
    const laps = [this.primary, this.secondary, ...this.more].filter((l): l is Lap => l !== null)
    if (!s || laps.length === 0 || w <= M.l + M.r || h <= M.t + M.b) {
      this.layer = null
      this.setMarker(this.marker)
      return
    }

    let dMax = 0
    let v0 = Infinity
    let v1 = -Infinity
    for (const l of laps) {
      dMax = Math.max(dMax, this.at(l, s.dist[l.endIdx]! - s.dist[l.startIdx]!))
      for (let i = l.startIdx; i <= l.endIdx; i++) {
        const v = s.speed[i]! * U.kmh
        if (v < v0) v0 = v
        if (v > v1) v1 = v
      }
    }
    ;[this.xLo, this.xMax] = this.win ?? [0, Math.max(1, dMax)]
    const dl = this.delta
    this.strip = dl ? Math.round(Math.min(120, Math.max(36, (h - M.t - M.b) * 0.3))) : 0
    if (dl) {
      let lo = this.floor, hi = 0
      for (const d of [dl.deltaS, ...this.moreD]) for (let i = 0; i < d.length; i++) { const v = d[i]!; if (v < lo) lo = v; if (v > hi) hi = v }
      const pad = Math.max(0.05, (hi - lo) * 0.1)
      this.dMin = lo - pad
      this.dMax = hi + pad
    }

    // The speeds driven fill the plot (WEB-225): room above for the corner names, below for the two bands, no more; the grid stands on
    // round speeds inside it.
    const room = Math.max(24, h - M.t - M.b - (this.strip ? this.strip + STRIP_GAP : 0) - (this.band ? this.band + STRIP_GAP : 0)), above = Math.min(12, room * 0.12), below = Math.min(18, room * 0.18)
    const span = Math.max(1, v1 - v0), vPx = span / (room - above - below)
    this.vMin = Math.max(0, v0 - below * vPx)
    this.vMax = v1 + above * vPx
    const vStep = niceStep(span, Math.min(5, Math.max(1, room / (30 * TEXT))))

    const layer = makeLayer(this.size), ink = (this.ink = inkOf(this.canvas))
    const ctx = context2d(layer, dpr)
    const x0 = M.l
    const x1 = w - M.r
    const y0 = M.t
    const y1 = h - M.b

    // Grid and ticks: horizontal lines at speed ticks, short marks at distance ticks.
    ctx.font = FONT
    ctx.fillStyle = ink.fg3
    ctx.strokeStyle = ink.hair
    ctx.lineWidth = 1
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    for (let v = Math.ceil(this.vMin / vStep) * vStep; v <= this.vMax + 1e-9; v += vStep) {
      const y = Math.round(this.yPx(v)) + 0.5
      ctx.beginPath()
      ctx.moveTo(x0, y)
      ctx.lineTo(x1, y)
      ctx.stroke()
      figures(ctx, String(Math.round(v)), x0 - 7, y, 'right')
    }
    const u = this.unit ?? U
    const dStep = niceStep((this.xMax - this.xLo) * u.m, Math.max(2, Math.floor((x1 - x0) / (90 * TEXT))))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    const tick0 = Math.max(0, Math.ceil((this.xLo * u.m) / dStep) * dStep)
    for (let d = tick0; d <= this.xMax * u.m + 1e-9; d += dStep) {
      const x = Math.round(this.xPx(d / u.m, null)) + 0.5
      ctx.fillText(+d.toFixed(1) + (d === tick0 ? ` ${u.dist}` : ''), x, y1 + 6)
    }
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(U.speed, 4, 2)

    const ref = this.primary ?? laps[0]!
    // WEB-55: the sector boundary guides (plots_view._draw_sector_lines: a dashed text_muted line
    // through the speed plot and the Δ strip, its caption — S/F, S1… — on the speed plot's top
    // edge in text_dim), at the best lap's boundary odometer (Session.sector_plot_positions)
    // at its place on the primary lap as the corner ticks are. Drawn into the static layer: the
    // per-frame marker blit does not see them. Their captions are kept clear by the corner labels,
    // as the desktop re-declutters the corners against them.
    const kept: { l: number; r: number; n?: number }[] = []
    const sg = s.stats?.sectorGuides
    if (sg && sg.refDistM > 0) {
      const own = this.place(s, ref).own
      ctx.save()
      ctx.strokeStyle = ink.hair2
      ctx.setLineDash([4, 3])
      ctx.fillStyle = ink.fg2
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      const at: string[] = []
      ;[0, ...sg.d].forEach((d, k) => {
        const x = Math.round(this.xPx(own(d))) + 0.5
        if (x < x0 || x > x1 + 1) return
        ctx.beginPath()
        ctx.moveTo(x, y0 + 12 * TEXT)
        ctx.lineTo(x, y1)
        ctx.stroke()
        const text = k ? `S${k}` : 'S/F'
        const half = ctx.measureText(text).width / 2
        const cx = Math.min(x1 - half, Math.max(x0 + half, x))
        ctx.fillText(text, cx, y0 - 2)
        kept.push({ l: cx - half, r: cx + half })
        at.push(x.toFixed(1))
      })
      ctx.restore()
      // For scripts/edge-cases.mjs: where each guide landed, CSS px.
      this.canvas.dataset.sectorGuides = at.join(' ')
    } else delete this.canvas.dataset.sectorGuides

    // Corner ticks (WEB-30): each corner's apex, from the best lap's odometer to the same place on the
    // primary lap (SRV-100), a faint line under a small label.
    if (s.corners && s.corners.refDistM > 0) {
      const own = this.place(s, ref).own
      ctx.fillStyle = ink.fg3
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      // WEB-38: plots_view._declutter_corner_labels' rule — walking in track order, a label is kept
      // only inside the plot and CORNER_LABEL_GAP_PX clear of the labels already kept, by its
      // measured width; the rest are dropped, never overlapped or nudged off their apex ("C6C7" at
      // 360 px). The tick line stays for every corner.
      const guides = kept.length
      for (const c of s.corners.list) {
        // The corner is a band from its start to its end, behind everything; its name stands over the apex.
        const a = Math.max(x0, this.xPx(own(c.startDist))), b = Math.min(x1, this.xPx(own(c.endDist)))
        if (b > a) { ctx.save(); ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = ink.hair; faint(ctx, 0.7, () => ctx.fillRect(a, y0 + 12 * TEXT, b - a, y1 - y0 - 12 * TEXT)); ctx.restore() }
        const x = Math.round(this.xPx(own(c.apexDist))) + 0.5
        if (x < x0 || x > x1 + 1) continue
        const text = `C${c.n}`
        const half = ctx.measureText(text).width / 2
        const box = { l: x - half - LABEL_GAP, r: x + half + LABEL_GAP }
        if (box.l < x0 - LABEL_GAP || box.r > x1 + LABEL_GAP) continue
        if (kept.some((k) => box.l < k.r && box.r > k.l)) continue
        kept.push({ l: x - half, r: x + half, n: c.n })
        ctx.fillText(text, x, y0 - 2)
      }
      this.cornerLabels = kept.map((k) => ({ ...k, t: y0 - 2, b: y0 + 12 * TEXT }))
      // For scripts/edge-cases.mjs: the kept labels' boxes, compared for overlap at 360 px.
      this.canvas.dataset.cornerLabels = this.cornerLabels.slice(guides).map((b) => `${b.l.toFixed(1)},${b.r.toFixed(1)}`).join(' ')
    } else {
      this.cornerLabels = []
    }

    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, y0 - 4, x1 - x0, y1 - y0 + 8)
    ctx.clip()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    if (this.secondary) {
      ctx.strokeStyle = this.compare ? ink.slots[1]! : ink.fg3
      ctx.lineWidth = this.compare ? 2 : 1.5
      ctx.setLineDash(this.compare ? [6, 4] : [])
      strokePolyline(ctx, this.polyline(s, this.secondary))
      ctx.setLineDash([])
    }
    if (this.primary) {
      const xy = this.polyline(s, this.primary)
      ctx.save()
      ctx.globalCompositeOperation = 'destination-over'
      glow(ctx, { y: y0, h: this.yPx(this.vMin) - y0 }, ink.slots[0]!, xy)
      ctx.restore()
      ctx.strokeStyle = ink.slots[0]!
      ctx.lineWidth = 2.5
      strokePolyline(ctx, xy)
    }
    ctx.restore()
    if (this.primary) this.drawPedalBands(ctx, s, this.primary, x0, x1)
    if (dl && this.primary) this.drawStrip(ctx, dl, this.primary, x0, x1)
    this.over?.(ctx, y1)

    this.layer = layer
    this.setMarker(this.marker)
  }

  /** WEB-33: the primary lap's braking and coasting (Session.brake / .coast, studio/driving.py's
   *  brake events and coasting spans) as two thin bands along the bottom of the speed plot, and a
   *  legend whose words say which is which (the colour is not the only cue). */
  private drawPedalBands(ctx: CanvasRenderingContext2D, s: Session, lap: Lap, x0: number, x1: number): void {
    if (!s.brake || !s.coast) return
    const yb = Math.round(this.yPx(this.vMin))
    const d0 = s.dist[lap.startIdx]!
    const bands = [[s.brake, this.ink.slots[0]!, yb - 8] as const, [s.coast, this.ink.fg3, yb - 4] as const]
    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, 0, x1 - x0, this.size.h)
    ctx.clip()
    for (const [on, colour, y] of bands) {
      ctx.fillStyle = colour
      for (let i = lap.startIdx; i < lap.endIdx; i++) {
        if (!on[i]) continue
        let j = i
        while (j + 1 < lap.endIdx && on[j + 1]) j++
        const a = this.xPx(s.dist[i]! - d0), b = this.xPx(s.dist[Math.min(j + 1, lap.endIdx)]! - d0)
        ctx.fillRect(a, y, Math.max(1, b - a), 3.5)
        i = j
      }
    }
    ctx.restore()
    // The legend, top right on the axis-label row: a swatch beside each word.
    ctx.font = FONT
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    let x = x1
    for (const [label, colour] of [['Coasting', this.ink.fg3], ['Braking', this.ink.slots[0]!]] as const) {
      x -= ctx.measureText(label).width
      ctx.fillStyle = this.ink.fg3
      ctx.fillText(label, x, 2)
      x -= 14
      ctx.fillStyle = colour
      ctx.fillRect(x, 1.5 + 5.5 * TEXT, 10, 3)
      x -= 10
    }
  }

  /** The Δ strip: zero line, the trace filled green below zero (ahead) and red above (behind),
   *  the final Δ — the lap table's gap, the same formatter — printed at the right. */
  private drawStrip(ctx: CanvasRenderingContext2D, dl: LapDelta, lap: Lap, x0: number, x1: number): void {
    const yb = this.size.h - M.b
    const yt = yb - this.strip
    const z = Math.round(this.dPx(0)) + 0.5
    const n = dl.deltaS.length
    const ink = this.ink, xy = new Float32Array(2 * n), first = firstOf(this.session!, lap)
    for (let i = 0; i < n; i++) { xy[2 * i] = this.xPx(dl.own[i]! - first); xy[2 * i + 1] = this.dPx(dl.deltaS[i]!) }
    fillDelta(ctx, { x0, x1 }, { y: yt, h: this.strip }, ink, xy, z)
    for (const [y, h, c] of [[yt, z - yt, ink.loss], [z, yb - z, ink.gain]] as const) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x0, y, x1 - x0, h)
      ctx.clip()
      ctx.strokeStyle = c
      ctx.lineWidth = 2
      ctx.lineJoin = 'round'
      strokePolyline(ctx, xy)
      ctx.restore()
    }
    ctx.strokeStyle = ink.hair2
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x0, z)
    ctx.lineTo(x1, z)
    ctx.stroke()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const to = `Gap to ${this.secondary ? nameOf(this.secondary) : this.more.length ? nameOf(lap) : 'ideal lap'}`
    plate(ctx, ink, x0 + 4, yt, ctx.measureText(to).width + 12, 16 * TEXT)
    ctx.fillStyle = ink.fg2
    ctx.fillText(to, x0 + 10, yt + 8.5 * TEXT)
    const end = dl.deltaS[n - 1]!
    ctx.font = BOLD
    ctx.textAlign = 'right'
    const et = gap(end)
    const ew = ctx.measureText(et).width
    plate(ctx, ink, x1 - ew - 16, yt, ew + 14, 16 * TEXT)
    ctx.fillStyle = this.neutral || !end ? ink.fg : end > 0 ? ink.loss : ink.gain
    figures(ctx, et, x1 - 9, yt + 8.5 * TEXT, 'right')
    ctx.font = FONT
  }

  polyline(s: Session, l: Lap): Float32Array {
    const n = l.endIdx - l.startIdx + 1
    const xy = new Float32Array(2 * n)
    const d0 = s.dist[l.startIdx]!
    for (let j = 0; j < n; j++) {
      const i = l.startIdx + j
      xy[2 * j] = this.xPx(s.dist[i]! - d0, l)
      xy[2 * j + 1] = this.yPx(s.speed[i]! * U.kmh)
    }
    return downsampleMinMax(xy)
  }

  /** The primary lap's sample nearest a pointer's x, by binary search on distance. */
  sampleAt(clientX: number): number | null {
    const s = this.session
    const l = this.primary
    if (!s || !l) return null
    const rect = this.canvas.getBoundingClientRect()
    const fx = (clientX - rect.left - M.l) / Math.max(1, this.size.w - M.l - M.r)
    const target = s.dist[l.startIdx]! + this.xLo + Math.min(1, Math.max(0, fx)) * (this.xMax - this.xLo)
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

  scrub(e: PointerEvent): void {
    const i = this.sampleAt(e.clientX)
    if (i === null) return
    this.setMarker(i)
    this.onScrub?.(i)
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.primary) return
    this.hand.onPointerDown(e)
    if (e.pointerType !== 'touch') e.preventDefault()
  }

  private readonly hand = scrubs((e) => this.scrub(e))
  private readonly onPointerMove = this.hand.onPointerMove
}

/** From the line to the lap's first fix, m. */
const firstOf = (s: Session, l: Lap): number => s.lapEdges?.[4 * s.laps.findIndex((x) => x.n === l.n)] ?? 0
const nameOf = (l: Lap): string => l.label ?? `lap ${l.n}`

function inLap(l: Lap | null, i: number): boolean {
  return l !== null && i >= l.startIdx && i <= l.endIdx
}
