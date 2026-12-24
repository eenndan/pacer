// WEB-168: where time is won and lost, drawn on the session view's chart and map — a lazy chunk, fetched by the
// map line's (MapLine.tsx) and put over the two views' prototypes, so the boot carries two small hooks.
//   * ▼ at every brake onset of the lap on the chart, on its curve, and on the map, sized by the hardest braking; in a
//     comparison the reference's too (★, or ▼ for the fastest lap; hollow on the map);
//   * between the two speed curves, the ahead hue where the lap is quicker and the behind hue where it is slower
//     (format.ts HUE: the palette the driver chose), by the desktop's gate; hover it for what it says;
//   * the fastest lap alone: the strip is its Δ to the ideal lap, which N walks (pass.ts reads the view's `delta`);
//   * "Ideal lap": the ideal's own line under another lap's Δ to the fastest.
// The models and the words are analysis/chartInk.ts's. A redraw (a pan, a zoom, a resize) computes nothing: a lap's
// marks are kept until the Session's laps, corners, threshold or ideal change.

import type { Lap, Session } from '../contracts'
import { type BrakePoint, brakePoints, GAIN_ALPHA, GAIN_ON_TIME, type Gain, gainSigns, gainToRef, gainTip, gainWords, GLYPHS, type Glyph, glyphShape, glyphSize, IDEAL_WHY,
  idealLine, type IdealState, idealState, lapName, MAP_BRAKE, MAP_PLATE, ownDelta, RIM, runsOf, SHAPES } from '../analysis/chartInk'
import { bestLap, cols } from '../analysis/compare'
import type { LapDelta } from '../analysis/delta'
import { type CanvasSize, THEME, context2d } from './canvas'
import { gap, HUE, U } from './format'
import { store } from './store'
import './chartInk.css'

const M = { l: 38, r: 10, t: 22 }, STRIP_GAP = 8 // speedChartView's own: exported, they would cost the boot
const REF_INK = '#c8cdd4' // THEME.secondary, opaque: a glyph lies over its curve
const IDEAL_TIP = "Ideal lap: overlay the SYNTHETIC ideal lap's Δ — your quickest time through each corner and each straight, stitched together (dashed; it " +
  'drops below the y=0 best-lap line and finishes there, by the whole gap). Not a single drivable lap; it shows WHERE your achievable lap is faster than ' +
  'your best, and by how much.'

/** What the views keep to themselves and this draws with. */
interface Chart {
  canvas: HTMLCanvasElement; layer: HTMLCanvasElement | null; size: CanvasSize; session: Session | null; primary: Lap | null; secondary: Lap | null
  compare: boolean; delta: LapDelta | null; floor: number; strip: number; vMin: number; marker: number | null; more: Lap[]; inks?: readonly string[] // WEB-169: the laps laid over it (chartHands.ts)
  unit?: unknown // WEB-193: there while the axis is the time into the lap
  xPx(d: number, l?: Lap): number; yPx(v: number): number; dPx(v: number): number
  rebuild(): void; setMarker(i: number | null): void; describe(): string
}
interface Track { canvas: HTMLCanvasElement; size: CanvasSize; session: Session | null; primary: Lap | null; secondary: Lap | null; ghost: boolean
  toPx(x: number, y: number): [number, number]; rebuild(): void; marks(ctx: CanvasRenderingContext2D): void }

const chartNow = (): Chart | undefined => document.querySelector<HTMLCanvasElement & { __view?: unknown }>('.slot-chart canvas')?.__view as Chart | undefined
const mapNow = (): Track | undefined => document.querySelector<HTMLCanvasElement & { __map?: unknown }>('.slot-map canvas')?.__map as Track | undefined
/** The session view's own; a shared lap's page (social/Study.tsx) keeps its charts as they were. */
const ours = (v: { canvas: HTMLCanvasElement }): boolean => !!v.canvas.closest('.slot')

// ---- what is known of the open Session's laps, until something it rests on changes -------------------------------------
let of: unknown[] = []
const kept = new Map<string, unknown>()
function keep<T>(s: Session, key: string, make: () => T): T {
  const now = [s.laps, s.corners, s.thetaB, s.stats?.idealSegs, s.lapEdges]
  if (now.some((v, i) => v !== of[i])) { of = now; kept.clear() }
  if (!kept.has(key)) kept.set(key, make())
  return kept.get(key) as T
}
/** The Session itself: a loaded reference (reference.tsx) puts a stand-in with its lap appended on the chart. */
const real = (v: { session: Session | null }): Session | null => (v.session && store.get().session?.laps === v.session.laps ? store.get().session : null)
const brakesOf = (s: Session, l: Lap): BrakePoint[] => keep(s, `b${l.n}`, () => brakePoints(s, l.n))
const gainOf = (s: Session, a: Lap, b: Lap): Gain | null => keep(s, `g${a.n} ${b.n}`, () => gainSigns(s, a.n, b.n))
/** WEB-171: the lap of another recording on the chart (reference.tsx's `ref lap N`), shaded against as the desktop does. The desktop
 *  marks no brake points of it: its rule asks only this recording's laps. */
let refGain: { r: unknown; n: number; g: Gain | null } | null = null
function gainToOther(a: Lap): Gain | null {
  const r = store.get().reference
  if (!r) return null
  if (refGain?.r !== r || refGain.n !== a.n) { const c = r.curves(a.n); refGain = { r, n: a.n, g: c && gainToRef(c) } }
  return refGain.g
}
const pairGain = (s: Session, a: Lap, b: Lap | null): Gain | null => (!b ? null : b.n > 0 ? gainOf(s, a, b) : gainToOther(a))
const isBest = (s: Session, l: Lap): boolean => bestLap(s)?.n === l.n
/** Where the chart puts metre `d` of a lap's odometer: its curve starts at the lap's first fix, not at the line. */
const zero = (s: Session, l: Lap): number => colsOf(s, l)?.dist[1] ?? 0
/** By number: after the late message a view may still hold the Lap it was given before. */
const colsOf = (s: Session, l: Lap): ReturnType<typeof cols> => { const own = s.laps.find((x) => x.n === l.n); return own ? cols(s, own) : null }

/** The laps whose brake points show: the one selected, and the reference of a comparison (CentralView._refresh_driving_channels). */
function marked(v: { primary: Lap | null; secondary: Lap | null }, pair: boolean): Lap[] {
  return [v.primary, pair ? v.secondary : null].filter((l): l is Lap => !!l && l.n > 0)
}

/** The chart's: the laps laid over the selected one too, each in its curve's colour and the shape of its place (the desktop's SERIES_SYMBOL). */
interface Who { l: Lap; shape: Glyph; ink: string }
const whose = (v: Chart, s: Session): Who[] => [
  ...marked(v, v.compare).map((l, k) => ({ l, shape: glyphShape(isBest(s, l), k), ink: k ? REF_INK : THEME.accent })),
  ...v.more.map((l, k) => ({ l, shape: SHAPES[k + 1]!, ink: v.inks?.[k] ?? REF_INK }))]
/** The lap the selected one is shaded against (PlotsView.gain_pair): the one laid over it, else the line beside it; none of several. */
const other = (v: Chart): Lap | null => (v.more.length ? (v.more.length > 1 ? null : v.more[0]!) : v.secondary)
/** The fastest lap with others laid over it is the level line of their Δ, so the ideal has its place there. */
const idealOn = (v: Chart, s: Session): IdealState => { const w = idealState(s, v.primary!.n); return w === 'baseline' && v.more.length ? 'ok' : w }

function glyph(shape: Glyph, x: number, y: number, size: number): Path2D {
  const p = new Path2D()
  for (const [gx, gy] of GLYPHS[shape]) p.lineTo(x + gx * size, y + gy * size)
  p.closePath()
  return p
}
/** For the hover, and for scripts/edge-cases.mjs: what lies where, CSS px. */
interface Spot { x: number; y: number; r: number; text: string }
const spots = new WeakMap<HTMLCanvasElement, { at: Spot[]; gain: Path2D[] }>()
const spotText = (s: Session, l: Lap, p: BrakePoint): string => `Brake point, ${lapName(s, l.n)}: ${p.decel.toFixed(2)} g at the hardest`

// ---- the chart ---------------------------------------------------------------------------------------------------------
let ideal = false
let button: HTMLButtonElement | null = null

/** Whether the strip is the lap's Δ to the fastest (no comparison, no loaded reference): where the ideal has a place. */
const plain = (v: Chart, s: Session): boolean => !v.compare && !!v.primary && (!v.secondary || isBest(s, v.secondary))
const line = (v: Chart, s: Session): Float64Array | null =>
  ideal && plain(v, s) && (v.secondary || v.more.length) && v.delta && idealOn(v, s) === 'ok' ? keep(s, 'ideal', () => idealLine(s)) : null

/** Before the view draws: the fastest lap's own Δ, and how far down the strip has to reach. */
function before(v: Chart): void {
  const s = real(v), p = v.primary
  v.floor = 0
  if (!s || !p) return
  if (!v.secondary && !v.delta) {
    const own = keep(s, `o${p.n}`, () => ownDelta(s, p.n))
    if (own) v.delta = { dist: own, deltaS: own, speed: own }
  }
  v.floor = Math.min(0, ...(line(v, s) ?? []))
}

/** After it: into its layer. */
function after(v: Chart): void {
  const s = real(v), p = v.primary, cv = v.canvas
  sync(v, s)
  for (const k of ['brakes', 'gain', 'ideal', 'inkKey']) delete cv.dataset[k]
  spots.delete(cv)
  if (!s || !p || !v.layer) return
  const ctx = context2d(v.layer, v.size.dpr), x0 = M.l, x1 = v.size.w - M.r, foot = v.yPx(v.vMin)
  const seen: { at: Spot[]; gain: Path2D[] } = { at: [], gain: [] }
  ctx.save()
  ctx.beginPath()
  ctx.rect(x0, M.t - 4, x1 - x0, foot - M.t + 4)
  ctx.clip()
  // The shading, under the curves already there.
  const q = other(v), g = pairGain(s, p, q)
  const ways: number[] = []
  // On the time axis the two laps are at different places at one x, so nothing is shaded and the key says so (GAIN_TIME_MODE_NOTE).
  const mute = !!v.unit && !!g?.sign.some((k) => k)
  if (g && q && !v.unit) {
    const za = zero(s, p), zb = q.n > 0 ? zero(s, q) : 0 // the other recording's curve starts at its line
    ctx.globalCompositeOperation = 'destination-over'
    ctx.globalAlpha = GAIN_ALPHA
    for (const way of [1, -1]) {
      const runs = runsOf(g.sign, way), path = new Path2D()
      if (!runs.length) continue
      ways.push(way)
      for (const [i, j] of runs) {
        // Along one curve and back along the other: each point is where its own lap's curve has it.
        for (let k = i; k <= j; k++) path[k === i ? 'moveTo' : 'lineTo'](v.xPx(g.a.d[k]! - za, p), v.yPx(g.a.v[k]! * U.kmh))
        for (let k = j; k >= i; k--) path.lineTo(v.xPx(g.b.d[k]! - zb, q), v.yPx(g.b.v[k]! * U.kmh))
        path.closePath()
      }
      ctx.fillStyle = way > 0 ? HUE.ahead : HUE.behind
      ctx.fill(path)
      seen.gain.push(path)
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    cv.dataset.gain = ways.map((w) => `${w}:${runsOf(g.sign, w).map(([i, j]) => `${i}-${j}`).join(',')}`).join(' ')
  }
  ctx.restore()
  // The ▼, over everything but the cursor.
  const drawn: string[] = [], shown: Who[] = []
  ctx.save()
  ctx.beginPath()
  ctx.rect(x0, 0, x1 - x0, foot) // a mark at the edge of a zoomed chart ends there
  ctx.clip()
  // the selected lap's last, so on top
  for (const who of whose(v, s).reverse()) {
    const { l, shape, ink } = who, z = zero(s, l), mine: string[] = []
    ctx.fillStyle = ink
    ctx.strokeStyle = RIM
    ctx.lineWidth = 1
    for (const b of brakesOf(s, l)) {
      const x = v.xPx(b.dist - z, l), y = v.yPx(b.speed * U.kmh), size = glyphSize(b.decel)
      if (x < x0 || x > x1) continue
      const path = glyph(shape, x, y, size)
      ctx.fill(path)
      ctx.stroke(path)
      seen.at.push({ x, y, r: size / 2, text: spotText(s, l, b) })
      mine.push([l.n, shape, x.toFixed(1), y.toFixed(1), size.toFixed(1)].join(','))
    }
    drawn.unshift(...mine)
    if (mine.length) shown.unshift(who)
  }
  ctx.restore()
  seen.at.reverse() // and the first a hover finds
  if (drawn.length) cv.dataset.brakes = drawn.join(' ')
  const low = line(v, s)
  if (low) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, foot + STRIP_GAP, x1 - x0, v.strip)
    ctx.clip()
    ctx.strokeStyle = HUE.best
    ctx.lineWidth = 1.5
    ctx.setLineDash([5, 3])
    ctx.beginPath()
    const own = v.unit ? bestLap(s)! : p // on the time axis the ideal lies along the fastest lap's clock (Session.ideal_delta_to_best)
    low.forEach((d, i) => ctx.lineTo(v.xPx((i / (low.length - 1)) * own.distanceM, own), v.dPx(d)))
    ctx.stroke()
    ctx.restore()
    cv.dataset.ideal = low[low.length - 1]!.toFixed(3)
  }
  legend(v, s, p, ways, shown, ctx, mute)
  spots.set(cv, seen)
}

/** What the marks mean: on the row over the plot where it has room, else in the corner of the plot with the least ink. */
function legend(v: Chart, s: Session, p: Lap, ways: number[], shapes: Who[], ctx: CanvasRenderingContext2D, mute: boolean): void {
  ctx.font = THEME.font
  const w = (t: string): number => ctx.measureText(t).width
  const lead = 12 * Math.max(0, shapes.length - 1) // the key shows the glyph of every lap that has one here
  const row = (long: boolean): [string, string | null][] => [
    ...(shapes.length ? [[long ? 'Brake point' : 'Brake', null] as [string, null]] : []),
    ...ways.map((k): [string, string] => [long ? gainWords(lapName(s, p.n), k) : k > 0 ? 'Quicker' : 'Slower', k > 0 ? HUE.ahead : HUE.behind]),
    ...(mute ? [[GAIN_ON_TIME, 'transparent'] as [string, string]] : [])]
  const wide = (r: [string, string | null][]): number => r.reduce((a, [t, c]) => a + w(t) + 24 + (c ? 0 : lead), -10)
  let items = row(true)
  if (!items.length) return
  const chip = v.canvas.parentElement!.querySelector<HTMLElement>('.vs-chip, .ideal-btn:not([hidden])')
  const right = v.size.w - M.r, left = (chip ? chip.offsetLeft + chip.offsetWidth : 40) + 10
  const room = right - w('Coasting') - w('Braking') - 48 - left   // the pedal bands' own legend is at the right
  let x = left, y = 2
  if (wide(items) > room) items = row(false)
  if (wide(items) > room) {
    const W = wide(items) + 12, H = 18, foot = v.yPx(v.vMin) - 9
    const boxes = [[right - W, M.t + 14], [M.l, M.t + 14], [right - W, foot - H], [M.l, foot - H]] as const
    const ink = [p, v.secondary, ...v.more].flatMap((l) => {
      const c = l && l.n > 0 ? colsOf(s, l) : null, z = c && zero(s, l!)
      return c ? Array.from(c.dist, (d, i) => [v.xPx(d - z!, l!), v.yPx(c.speed[i]! * U.kmh)] as const) : []
    })
    const covers = boxes.map(([bx, by]) => ink.filter(([ix, iy]) => ix > bx - 4 && ix < bx + W + 4 && iy > by - 4 && iy < by + H + 4).length)
    ;[x, y] = boxes[covers.indexOf(Math.min(...covers))]!
    ctx.fillStyle = 'rgba(33, 37, 46, 0.9)'
    ctx.fillRect(x, y, W, H)
    x += 6
    y += 3
  }
  v.canvas.dataset.inkKey = `${x.toFixed(0)},${y.toFixed(0)} ${items.map(([t]) => t).join('|')}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  for (const [text, colour] of items) {
    if (colour) {
      ctx.globalAlpha = GAIN_ALPHA
      ctx.fillStyle = colour
      ctx.fillRect(x, y + 2, 10, 9)
      ctx.globalAlpha = 1
    } else {
      shapes.forEach((g, k) => { ctx.fillStyle = g.ink; ctx.fill(glyph(g.shape, x + 5 + 12 * k, y + 6, 9)) })
      x += lead
    }
    ctx.fillStyle = THEME.dim
    ctx.fillText(text, x + 14, y)
    x += w(text) + 24
  }
}

/** The button over the chart: there while the strip is a lap's Δ to the fastest, dead with its reason where the line would say nothing. */
function sync(v: Chart, s: Session | null): void {
  const host = v.canvas.parentElement!
  if (button?.parentElement !== host) {
    button = document.createElement('button')
    button.type = 'button'
    button.className = 'ideal-btn'
    button.innerHTML = '<i></i>Ideal lap'
    button.onclick = () => {
      const c = chartNow()
      if (button!.getAttribute('aria-disabled') === 'true' || !c) return
      ideal = !ideal
      c.rebuild()
      relabel(c)
    }
    host.append(button)
  }
  button.hidden = !s?.stats || !plain(v, s)
  if (button.hidden) return
  const why = idealOn(v, s!), ok = why === 'ok' && (!!v.secondary || !!v.more.length)
  button.setAttribute('aria-disabled', String(!ok))
  button.setAttribute('aria-pressed', String(ok && ideal))
  button.title = ok ? IDEAL_TIP : `${IDEAL_TIP}\n\n${IDEAL_WHY[why === 'ok' ? 'baseline' : why]}`
}

/** The words for what is drawn, after the chart's own. */
function more(v: Chart): string {
  const s = real(v), p = v.primary
  if (!s || !p) return ''
  const out: string[] = [], end = (d: Float64Array): string => `${gap(d[d.length - 1]!)} s at the line`, low = line(v, s)
  if (!v.secondary && !v.more.length && v.delta) out.push(`Δ to the ideal lap ${end(v.delta.deltaS)}`)
  if (low) out.push(`the ideal lap dashed, ${end(low)}`)
  for (const { l } of whose(v, s)) { const n = brakesOf(s, l).length; if (n) out.push(`${n} brake point${n === 1 ? '' : 's'} of ${lapName(s, l.n)} marked`) }
  const q = other(v)
  if (q && pairGain(s, p, q)?.sign.some((k) => k)) out.push(v.unit ? GAIN_ON_TIME : `shaded where ${lapName(s, p.n)} is quicker or slower than ${q.n > 0 ? lapName(s, q.n) : q.label}`)
  return out.map((t) => `; ${t}`).join('')
}
const relabel = (v: Chart): void => v.canvas.setAttribute('aria-label', v.describe())

function dressChart(C: Chart): void {
  const draw = C.rebuild, words = C.describe
  C.rebuild = function (this: Chart) {
    if (!ours(this)) return draw.call(this)
    before(this)
    draw.call(this)
    after(this)
    if (this.layer) this.setMarker(this.marker)
  }
  C.describe = function (this: Chart) { return words.call(this) + (ours(this) ? more(this) : '') }
}

function redraw(): void {
  const c = chartNow()
  if (c) { c.rebuild(); relabel(c) }
}

// ---- the map -----------------------------------------------------------------------------------------------------------
const KEY = 'Brake point'
function marks(this: Track, ctx: CanvasRenderingContext2D): void {
  const cv = this.canvas
  delete cv.dataset.brakes
  spots.delete(cv)
  const s = ours(this) ? real(this) : null
  if (!s) return
  const at: Spot[] = [], drawn: string[] = []
  ctx.save()
  marked(this, this.ghost).forEach((l, k) => {
    const shape = glyphShape(isBest(s, l), k)
    ctx.fillStyle = k ? MAP_PLATE : MAP_BRAKE
    ctx.strokeStyle = k ? MAP_BRAKE : RIM
    ctx.lineWidth = k ? 2 : 1
    for (const b of brakesOf(s, l)) {
      const [x, y] = this.toPx(b.x, b.y), size = glyphSize(b.decel), path = glyph(shape, x, y, size)
      ctx.fill(path)
      ctx.stroke(path)
      at.push({ x, y, r: size / 2, text: spotText(s, l, b) })
      drawn.push([l.n, shape, x.toFixed(1), y.toFixed(1), size.toFixed(1)].join(','))
    }
  })
  if (drawn.length) {
    cv.dataset.brakes = drawn.join(' ')
    // The key, at the bottom left, unless the track runs there or a pass is framed (its scale bar is there).
    ctx.font = THEME.font
    const y = this.size.h - 14, text = ctx.measureText(KEY).width, w = text + (this.ghost ? 44 : 30)
    if (!Object.hasOwn(this, 'fit') && !s.x.some((v, i) => { const [px, py] = this.toPx(v, s.y[i]!); return px < w && py > y - 14 })) {
      marked(this, this.ghost).forEach((l, k) => {
        ctx.fillStyle = ctx.strokeStyle = MAP_BRAKE
        const g = glyph(glyphShape(isBest(s, l), k), 14 + 14 * k, y, 10)
        if (k) ctx.stroke(g)
        else ctx.fill(g)
      })
      ctx.fillStyle = THEME.dim
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(KEY, w - text - 6, y)
    }
  }
  ctx.restore()
  spots.set(cv, { at, gain: [] })
}

// ---- the hovers, and the views that were drawn before this was in --------------------------------------------------------
function hover(e: PointerEvent): void {
  const cv = e.target as HTMLCanvasElement | null, got = cv && spots.get(cv)
  if (!got || e.buttons) return
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
  const far = (p: Spot): number => Math.hypot(p.x - x, p.y - y)
  const spot = got.at.filter((p) => far(p) <= p.r + 2).sort((p, q) => far(p) - far(q))[0] // laps laid over each other brake close together
  const probe = !spot && got.gain.length ? cv.getContext('2d') : null
  let inside = false
  if (probe) {
    probe.save()
    probe.setTransform(1, 0, 0, 1, 0, 0)
    inside = got.gain.some((p) => probe.isPointInPath(p, x, y))
    probe.restore()
  }
  const text = spot?.text ?? (inside ? gainTip(U.mph, HUE.cb ? ['blue', 'orange'] : ['green', 'red']) : '')
  if (cv.title !== text) cv.title = text
}

let dressed = false
let late: unknown
/** Both views are up (MapLine.tsx's effect): put this over their prototypes, once, and draw what they show again. */
export function dress(): void {
  const c = chartNow(), m = mapNow()
  if (!dressed && c && m) {
    dressed = true
    dressChart(Object.getPrototypeOf(c) as Chart)
    ;(Object.getPrototypeOf(m) as Track).marks = marks
    addEventListener('pointermove', hover, { passive: true })
    addEventListener('pacer-units', redraw) // the unit or the palette, chosen on Me while a session is open
    // The map is not told of the late message, which brings the threshold (the chart is: SpeedChart.tsx).
    late = store.get().late
    store.subscribe((s) => { if (s.late !== late) { late = s.late; mapNow()?.rebuild() } })
    redraw()
    m.rebuild()
  }
}
