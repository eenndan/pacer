// The track map on Canvas 2D. Static layers (the whole trace faint, the primary lap coloured by a
// channel, the optional secondary lap, the start/finish bar) are drawn once into an offscreen layer
// on setSession / setLaps / setColourer / resize; setMarker only blits that layer and draws the
// dot, so a video loop can call it every frame. At most two laps are ever drawn (studio/README.md
// perf invariant). WEB-59: the primary lap's line is coloured as the desktop's map colours it
// (map_view._RainbowOverlay): Speed by default, 16 buckets on the desktop's ramp, one path each.
// The colouring code is the map-line chunk's (analysis/mapLine.ts, MapLine.tsx), which registers
// it here when it is evaluated — on idle, before a drop, as a rule — so the boot carries only this
// hook; until then the lap is drawn as the plain line.

import type { Lap, Session } from '../contracts'
import { refSampleAt } from '../analysis/compare'
import type { LapLine, LineColour } from '../analysis/mapLine'
import { type Box, type CanvasSize, context2d, makeLayer, observeCanvasSize, Over } from './canvas'
import { type Room, beside, thin } from '../kit/beside'
import { TEXT } from '../kit/textSize'
import { FONT, type Ink, faint, inkOf, onTheme } from './ink'

const PAD = 30 // CSS px around the fitted trace
const BAR_MIN_PX = 14

/** What colours the primary lap's line: null = the plain line (map_render's "none"). */
export type Colourer = (s: Session, lap: Lap, line: LapLine) => LineColour | null
/** The map-line chunk's points, ramp and Speed colourer, once it is in. */
let LINE: { lapLine: (s: Session, lap: Lap) => LapLine | null; ramp: string[]; /** WEB-211: slow to quick, low to high; `ramp` is behind to ahead. */ heat: () => string[]; speed: Colourer } | null = null
const views = new Set<TrackMapView>()
export function registerLine(l: NonNullable<typeof LINE>): void {
  LINE = l
  for (const v of views) v.setColourer(v.colourer, true)
}
/** The colourer a Session opens with: the default, Speed (undefined) — and the plain line (null)
 *  for "off" or a mode the chunk colours, until its control sets it. */
const initial = (s: Session | null): Colourer | null | undefined => ((s?.lineMode ?? 'speed') === 'speed' ? undefined : null)

/** A sector line as the desktop draws it (map_view.SECTOR_COLOR, the dim text grey) over a halo; the start line, white. */
function sectorStroke(ctx: CanvasRenderingContext2D, ink: Ink, l: readonly number[], colour = ink.fg2, w = 2): void {
  ctx.beginPath()
  ctx.moveTo(l[0]!, l[1]!)
  ctx.lineTo(l[2]!, l[3]!)
  ctx.strokeStyle = ink.bg
  ctx.lineWidth = w + 3
  ctx.stroke()
  ctx.strokeStyle = colour
  ctx.lineWidth = w
  ctx.stroke()
}

export class TrackMapView {
  private readonly canvas: HTMLCanvasElement
  private readonly stopObserving: () => void
  private readonly stopTheme: () => void
  ink!: Ink
  size: CanvasSize = { w: 0, h: 0, dpr: 1 }
  private layer: HTMLCanvasElement | null = null
  /** SRV-100: the whole session's trace, by itself: an hour of it took half a second to draw on a slow phone, and it was drawn with every lap, colour and line. */
  private road: { key: string; s: Session; of: HTMLCanvasElement } | null = null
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
  /** WEB-59: what colours the primary lap, and its last answer (kept until the lap, the Session
   *  or the colourer changes, so a resize or a sector drag never recomputes a channel). */
  /** undefined = the default, Speed (the chunk's, when it is in). */
  colourer: Colourer | null | undefined = undefined
  private paint: { key: [Session, Lap, Colourer | null]; line: LapLine | null; colour: LineColour | null } | null = null
  /** WEB-211: the channel has no better end (speed, elevation): painted by heat. */
  heat = true
  /** WEB-59: told when the primary lap's colouring changes (the legend). */
  onPaint: ((c: LineColour | null) => void) | null = null
  // local metres → CSS px: sx = ox + k·x, sy = oy − k·y (y up in metres, down on screen)
  /** WEB-186: the view by hand (app/mapHands.ts), which a pass puts back when it lets the map go. */
  declare hand?: () => void
  /** WEB-254: draws the tail behind the marker and says where that is, between two fixes (app/corners.ts); without it, on the fix. */
  declare comet?: (ctx: CanvasRenderingContext2D, i: number) => [x: number, y: number, tail?: Box | null]
  /** SRV-100: what the marker drew last. Who draws over the canvas besides it says so (`lose`). */
  readonly over = new Over()
  /** WEB-254: where the marker was drawn, and each corner's name, CSS px. */
  dot: [number, number] | null = null
  readonly names = new Map<number, [number, number]>()
  k = 1
  ox = 0
  oy = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    views.add(this)
    ;(canvas as { __map?: TrackMapView }).__map = this // the edge run's redraw timings (WEB-59)
    this.ink = inkOf(canvas)
    this.stopTheme = onTheme(() => this.rebuild())
    this.stopObserving = observeCanvasSize(canvas, (size) => {
      this.size = size
      this.rebuild()
    })
  }

  /** `more`: its laps are set in the same breath, and it is drawn then: opening a recording drew the map five times (SRV-100). */
  setSession(session: Session | null, more = false): void {
    this.session = session
    this.colourer = initial(session)
    this.sectors = []
    this.primary = null
    this.secondary = null
    this.marker = null
    if (!more) this.rebuild()
  }

  setLaps(primaryN: number | null, secondaryN: number | null = null, ghost = false): void {
    const laps = this.session?.laps ?? []
    this.primary = laps.find((l) => l.n === primaryN) ?? null
    this.secondary = secondaryN === primaryN ? null : (laps.find((l) => l.n === secondaryN) ?? null)
    this.ghost = ghost
    this.rebuild()
  }

  /** WEB-59: colour the primary lap with `c` (null: the plain line, undefined: Speed); a new
   *  function recolours. */
  setColourer(c: Colourer | null | undefined, force = false): void {
    const was = this.colourer ?? (this.colourer === undefined ? LINE?.speed : null), same = (c === undefined ? LINE?.speed : c) === was
    this.colourer = c
    if (same && !force) return
    this.rebuild()
  }

  /** WEB-59: the primary lap's current colouring (the legend reads it on mount). */
  get colour(): LineColour | null {
    return this.paint?.colour ?? null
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
    this.drag = i === null ? null : { i, l: this.sectors[i] ?? this.session!.track.line }
    this.rebuild()
  }

  /** WEB-55: the dragged line's new place, local metres: one blit, the line, the dot. */
  moveDrag(l: readonly number[]): void {
    if (!this.drag) return
    this.drag.l = l
    this.setMarker(this.marker)
  }

  /** Cheap: the marker's last place put back, and a dot. Safe at 60 calls a second. */
  setMarker(sampleIdx: number | null): void {
    this.marker = sampleIdx
    this.dot = null
    const { dpr } = this.size
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    this.over.back(ctx, this.layer)
    if (this.drag && this.layer) {
      this.over.lose()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const [x1, y1, x2, y2] = this.drag.l
      sectorStroke(ctx, this.ink, [...this.toPx(x1!, y1!), ...this.toPx(x2!, y2!)])
    }
    const s = this.session
    if (!s || sampleIdx === null || sampleIdx < 0 || sampleIdx >= s.x.length) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const [mx, my, tail] = this.comet?.(ctx, sampleIdx) ?? [s.x[sampleIdx]!, s.y[sampleIdx]!], [px, py] = (this.dot = this.toPx(mx, my))
    const drew: Box[] = [[px - 10, py - 10, px + 10, py + 10], ...(tail ? [tail] : [])]
    const ink = this.ink
    for (const [rad, colour] of [[9, ink.bg], [6.5, ink.fg], [4.5, ink.slots[0]!]] as const) {
      ctx.beginPath()
      ctx.arc(px, py, rad, 0, Math.PI * 2)
      ctx.fillStyle = colour
      ctx.fill()
    }
    // WEB-35: the reference lap at the same place on track (the desktop's compare ghost, through
    // both laps' warps): a hollow ring over the marker — never hiding it, read without its colour.
    const g = this.ghost && this.primary && this.secondary
      ? refSampleAt(s, this.primary.n, this.secondary.n, sampleIdx) : null
    if (g !== null) {
      const gx = this.ox + this.k * s.x[g]!, gy = this.oy - this.k * s.y[g]!
      ctx.beginPath()
      ctx.arc(gx, gy, 8, 0, Math.PI * 2)
      ctx.lineWidth = 5
      ctx.strokeStyle = ink.bg
      ctx.stroke()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = ink.slots[1]!
      ctx.stroke()
      drew.push([gx - 11, gy - 11, gx + 11, gy + 11])
    }
    if (!this.drag) this.over.drew(drew, this.size)
  }

  destroy(): void {
    this.stopTheme()
    this.stopObserving()
    views.delete(this)
    this.layer = this.road = null
    this.session = null
  }

  /** The primary lap's points and colouring, recomputed only when the lap, Session or colourer
   *  changed; the legend is told when it did. */
  private painted(s: Session, l: Lap): { line: LapLine | null; colour: LineColour | null } {
    const c = this.colourer === undefined ? (LINE?.speed ?? null) : this.colourer
    const p = this.paint
    if (p && p.key[0] === s && p.key[1] === l && p.key[2] === c && (p.line || !LINE)) return p
    const line = LINE ? LINE.lapLine(s, l) : null
    const colour = line && c ? c(s, l, line) : null
    this.paint = { key: [s, l, c], line, colour }
    queueMicrotask(() => this.onPaint?.(colour))
    return this.paint
  }

  /** The whole trace in the canvas; WEB-113: app/pass.ts puts its own in while a pass is framed. */
  fit(s: Session): void {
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
    this.k = Math.max(1e-6, Math.min((w - 2 * PAD) / dx, (h - 2 * Math.min(PAD, Math.max(16, h * 0.13))) / dy))
    this.ox = w / 2 - this.k * (x0 + x1) / 2
    this.oy = h / 2 + this.k * (y0 + y1) / 2
  }

  /** WEB-211: the way out of a corner's turn at its apex, a unit in local metres: its name stands there, off the line. */
  private outside(s: Session, c: { x: number; y: number; direction: 'left' | 'right' }): [number, number] {
    const l = s.laps.find((q) => q.n === s.corners?.refLapN) ?? this.primary
    if (!l) return [0, 0]
    let at = l.startIdx, best = Infinity
    for (let i = l.startIdx; i <= l.endIdx; i++) { const d = (s.x[i]! - c.x) ** 2 + (s.y[i]! - c.y) ** 2; if (d < best) { best = d; at = i } }
    const a = Math.max(l.startIdx, at - 3), b = Math.min(l.endIdx, at + 3), dx = s.x[b]! - s.x[a]!, dy = s.y[b]! - s.y[a]!, len = (Math.hypot(dx, dy) || 1) * (c.direction === 'left' ? 1 : -1)
    return [dy / len, -dx / len]
  }

  /** WEB-168: what lies over the laps' lines, under the timing lines and the labels: app/chartInk.ts's, once it is in. */
  marks(_ctx: CanvasRenderingContext2D): void {}

  /** The whole trace of the session where the map is now. */
  private outline(s: Session): HTMLCanvasElement {
    const of = makeLayer(this.size), ctx = context2d(of, this.size.dpr), { w, h } = this.size, { k, ox, oy } = this
    ctx.lineJoin = ctx.lineCap = 'round'
    // The whole session, faint: the track outline. Skip points closer than half a pixel.
    // WEB-197: drawn solid, then thinned: WebKit strokes a long path in pieces, and where a see-through one's
    // meet or cross they add up: a road twice as bright, the laps laid under it washed out.
    ctx.strokeStyle = '#8a9099'
    ctx.lineWidth = 9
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
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = '#00000047'
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'source-over'
    return of
  }

  rebuild(): void {
    const s = this.session
    const { w, h, dpr } = this.size
    if (!s || w === 0 || h === 0 || s.x.length === 0) {
      this.layer = null
      this.setMarker(this.marker)
      return
    }
    this.fit(s)
    const layer = makeLayer(this.size), ink = (this.ink = inkOf(this.canvas))
    const ctx = context2d(layer, dpr)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    const k = this.k
    const ox = this.ox
    const oy = this.oy
    /** Samples i to `last` in one stroke. */
    const trace = (x: ArrayLike<number>, y: ArrayLike<number>, i: number, last: number): void => {
      ctx.beginPath()
      for (; i <= last; i++) ctx.lineTo(ox + k * x[i]!, oy - k * y[i]!)
      ctx.stroke()
    }

    const key = [w, h, dpr, k, ox, oy].join()
    if (this.road?.key !== key || this.road.s !== s) this.road = { key, s, of: this.outline(s) }
    ctx.drawImage(this.road.of, 0, 0, w, h)

    if (this.secondary) {
      const l = this.secondary
      ctx.strokeStyle = this.ghost ? ink.slots[1]! : ink.fg3
      ctx.lineWidth = this.ghost ? 2 : 1.5
      ctx.setLineDash(this.ghost ? [5, 4] : [])
      trace(s.x, s.y, l.startIdx, l.endIdx)
      ctx.setLineDash([])
    }

    if (this.primary) {
      const l = this.primary
      const p = this.painted(s, l)
      // A dark bed under the lap's line, and its soft light.
      ctx.strokeStyle = ink.bg
      ctx.lineWidth = p.colour?.kind === 'painted' && !this.heat ? 10 : 7
      if (p.line) trace(p.line.x, p.line.y, 0, p.line.x.length - 1)
      else trace(s.x, s.y, l.startIdx, l.endIdx)
      ctx.lineWidth = 4.5
      if (p.line && p.colour?.kind === 'painted') {
        // One path per colour bucket (map_render.bucket_polylines); a -1 segment is not drawn.
        const { x, y } = p.line, ids = p.colour.ids
        const ramp = this.heat ? LINE!.heat() : LINE!.ramp
        const paths = ramp.map(() => new Path2D())
        for (let i = 0; i < ids.length; i++) {
          const b = ids[i]!
          if (b < 0) continue
          const q = paths[b]!
          q.moveTo(ox + k * x[i]!, oy - k * y[i]!)
          q.lineTo(ox + k * x[i + 1]!, oy - k * y[i + 1]!)
        }
        if (ink.dark) { ctx.lineWidth = 16; ramp.forEach((c, b) => { ctx.strokeStyle = c; faint(ctx, 0.05, () => ctx.stroke(paths[b]!)) }); ctx.lineWidth = 4.5 }
        // What has a better end is wide at the other one: losing and gaining were one tan to who sees no green (SRV-105).
        ramp.forEach((c, b) => { ctx.strokeStyle = c; if (!this.heat) ctx.lineWidth = 7.5 - (4.5 * b) / (ramp.length - 1); ctx.stroke(paths[b]!) })
      } else {
        // The plain line (map_view.CURRENT_COLOR, the accent): "off", a hint, or nothing to colour.
        ctx.strokeStyle = ink.slots[0]!
        if (p.line) trace(p.line.x, p.line.y, 0, p.line.x.length - 1)
        else trace(s.x, s.y, l.startIdx, l.endIdx)
      }
      this.canvas.dataset.lineBuckets = p.colour?.kind === 'painted' ? String(new Set(p.colour.ids).size - (p.colour.ids.includes(-1) ? 1 : 0)) : '0'
    } else {
      delete this.canvas.dataset.lineBuckets
      if (this.paint) { this.paint = null; queueMicrotask(() => this.onPaint?.(null)) }
    }

    this.marks(ctx)

    // Start/finish: the line's own segment, stretched to a visible minimum about its centre.
    const [ax, ay, bx, by] = (this.drag?.i === -1 ? [] : s.track.line) as number[]   // WEB-154: in hand, it is setMarker's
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
    ctx.lineCap = 'butt'
    sectorStroke(ctx, ink, [sx0, sy0, sx1, sy1], ink.fg, 3)

    // WEB-54: the sector lines, as the desktop draws them (quieter than the start line), at their
    // true ±15 m. The canvas says where they landed (data-sector-lines, CSS px) for the edge run;
    // WEB-55: the one being dragged is drawn by setMarker instead (and listed where it was).
    const drawn: string[] = []
    this.sectors.forEach(([ax1, ay1, ax2, ay2], i) => {
      const p = [ox + k * ax1!, oy - k * ay1!, ox + k * ax2!, oy - k * ay2!]
      if (this.drag?.i !== i) sectorStroke(ctx, ink, p)
      drawn.push(p.map((v) => v.toFixed(1)).join(','))
    })
    if (drawn.length) this.canvas.dataset.sectorLines = drawn.join(' ')
    else delete this.canvas.dataset.sectorLines

    this.names.clear()
    // Corner labels (WEB-30) at their apexes on the best lap, small, with a dark halo.
    if (s.corners) {
      ctx.font = FONT.replace('500', '650')
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 3
      ctx.strokeStyle = ink.sf1
      ctx.fillStyle = ink.fg2
      const road = this.primary ?? s.laps.find((l) => l.n === s.corners!.refLapN), room: Room = { w, h, line: road ? thin((i) => this.toPx(s.x[road.startIdx + i]!, s.y[road.startIdx + i]!), road.endIdx - road.startIdx + 1, w, h) : [], clear: 9, taken: [] }
      for (const c of s.corners.list) {
        const [ax, ay] = this.toPx(c.x, c.y)
        if (ax < 0 || ax > w || ay < 0 || ay > h) continue   // WEB-254: zoomed, one out of sight is not named at the edge
        // SRV-36: clear of the road, of each other and of the edges; on a map too small for that, where they hide least of it.
        const text = `C${c.n}`, [ux, uy] = this.outside(s, c), box = beside(room, [ax, ay], [ux, -uy], ctx.measureText(text).width + 2, 13 * TEXT, true)
        if (!box) continue
        room.taken.push(box)
        const px = (box[0] + box[2]) / 2, py = (box[1] + box[3]) / 2
        this.names.set(c.n, [px, py])
        ctx.strokeText(text, px, py)
        ctx.fillText(text, px, py)
      }
    }

    this.layer = layer
    this.setMarker(this.marker)
    this.onFit?.()
  }
}
