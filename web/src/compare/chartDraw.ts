// The comparison's charts (WEB-211), pure painters: rows over one x axis (Δ, speed, g across and along, brake and coast), up to four
// laps in their slots' colours and dashes, corner bands, a cursor on its own layer. x is a fraction of the reference, 0..1; `window`
// is the part shown. Every lap given here is ALIGNED (types.ts Aligned): its sample i is the reference's place i.

import { type CanvasSize, downsampleMinMax, niceStep, strokePolyline } from '../app/canvas'
import { U, gap, kmh, metres } from '../app/format'
import type { LapTelemetry } from '../social/contracts'
import { atFraction, deltaTo } from '../social/maths'
import { type Channel, LEVEL_MS, type Part, SLOTS, type Span, type Spans } from './types'
import { BOLD, FONT, type Ink, faint, figures } from './useCanvas'

export interface ChartLap { lap: LapTelemetry; /** 0..3: colour, dash and number. */ slot: number; name: string; spans?: Spans }
export interface ChartCorner { n: number; enter: number; apex: number; exit: number }
/** A new object for every change: what is worked out of one is kept by it. */
export interface ChartModel {
  /** laps[0] is the reference. */ laps: readonly ChartLap[]
  /** Index into laps: whose Δ and speed gap are filled. */ focus: number
  window: Span; channels: readonly Channel[]; corners: readonly ChartCorner[]
  /** The part chosen, lit. */ lit?: Pick<Part, 'from' | 'to'> | null
  /** The cursor's row says no Δ: it is the question (WEB-217, the puzzle). */ quiet?: boolean
}
export interface ChartRow { ch: Channel; y: number; h: number }
/** Where everything is, CSS px: what a pointer and the cursor need. */
export interface ChartLayout { x0: number; x1: number; top: number; bottom: number; rows: ChartRow[]; window: Span }

export const PLOT = { l: 40, r: 12, t: 48, b: 22, gap: 14 }
const WANT: Record<Channel, number> = { delta: 90, speed: 170, across: 70, along: 70, pedals: 0 }, STRIP = 12, STRIP_GAP = 4
const pedalsH = (laps: number): number => laps * STRIP + (laps - 1) * STRIP_GAP
/** The height at which the rows have their own sizes; a phone's are lower. */
export function chartHeight(channels: readonly Channel[], laps: number, phone = false): number {
  const rows = channels.reduce((a, c) => a + (c === 'pedals' ? pedalsH(laps) : WANT[c] * (phone ? 0.88 : 1)), 0)
  return Math.round(PLOT.t + PLOT.b + rows + PLOT.gap * Math.max(0, channels.length - 1))
}
export function layoutChart({ w, h }: Pick<CanvasSize, 'w' | 'h'>, m: Pick<ChartModel, 'channels' | 'laps' | 'window'>): ChartLayout {
  const top = PLOT.t, bottom = h - PLOT.b, fixed = m.channels.includes('pedals') ? pedalsH(m.laps.length) : 0
  const free = bottom - top - PLOT.gap * Math.max(0, m.channels.length - 1) - fixed, want = m.channels.reduce((a, c) => a + WANT[c], 0) || 1
  let y = top
  const rows = m.channels.map((ch) => { const rh = ch === 'pedals' ? fixed : Math.max(10, (free * WANT[ch]) / want), row = { ch, y, h: rh }; y += rh + PLOT.gap; return row })
  return { x0: PLOT.l, x1: w - PLOT.r, top, bottom, rows, window: m.window }
}
export const xOf = (l: ChartLayout, f: number): number => l.x0 + ((f - l.window[0]) / (l.window[1] - l.window[0])) * (l.x1 - l.x0)
export const fracAt = (l: ChartLayout, px: number): number => l.window[0] + Math.min(1, Math.max(0, (px - l.x0) / (l.x1 - l.x0))) * (l.window[1] - l.window[0])

// ---- the window ---------------------------------------------------------------------------------------------------------
export const WHOLE: Span = [0, 1]
/** `w` kept inside the lap and at least `least` wide. */
export function held([a, b]: Span, least = 0.02): Span {
  const span = Math.min(1, Math.max(least, b - a)), mid = (a + b) / 2, lo = Math.min(1 - span, Math.max(0, b - a === span ? a : mid - span / 2))
  return span >= 0.999 ? WHOLE : [lo, lo + span]
}
/** `k` < 1 is closer, about the place `at`. */
export const zoomed = ([a, b]: Span, k: number, at: number, least?: number): Span => {
  const span = Math.min(1, Math.max(least ?? 0.02, (b - a) * k)), u = (at - a) / (b - a || 1)
  return held([at - u * span, at + (1 - u) * span], least)
}
/** `by`: a share of the lap. */
export const panned = ([a, b]: Span, by: number): Span => { const d = Math.min(1 - b, Math.max(-a, by)); return [a + d, b + d] }

// ---- the figures --------------------------------------------------------------------------------------------------------
const series = (l: LapTelemetry, ch: Channel): readonly number[] | null => (ch === 'speed' ? l.speed : ch === 'across' ? l.g?.across ?? null : ch === 'along' ? l.g?.along ?? null : null)
const memo = new WeakMap<LapTelemetry, WeakMap<LapTelemetry, number[]>>()
/** A lap's Δ to the reference, worked out once. */
export function deltaOf(lap: LapTelemetry, ref: LapTelemetry): number[] {
  let of = memo.get(ref)
  if (!of) memo.set(ref, (of = new WeakMap()))
  let d = of.get(lap)
  if (!d) of.set(lap, (d = deltaTo(lap, ref)))
  return d
}
function extent(v: readonly number[], [a, b]: Span): [number, number] {
  const n = v.length - 1
  let lo = Infinity, hi = -Infinity
  for (let i = Math.max(0, Math.floor(a * n)); i <= Math.min(n, Math.ceil(b * n)); i++) { const x = v[i]!; if (x < lo) lo = x; if (x > hi) hi = x }
  return [lo, hi]
}
interface Axis { lo: number; hi: number; step: number; k: number }
/** Each row's scale. Δ is symmetric, on what is shown; speed and g are the whole lap's, so a move along the lap keeps them still. */
const axes = new WeakMap<ChartModel, Map<Channel, Axis | null>>()
function axisOf(m: ChartModel, ch: Channel): Axis | null {
  let of = axes.get(m)
  if (!of) axes.set(m, (of = new Map()))
  if (!of.has(ch)) of.set(ch, axisFor(m, ch))
  return of.get(ch)!
}
function axisFor(m: ChartModel, ch: Channel): Axis | null {
  if (ch === 'pedals') return null
  if (ch === 'delta') {
    // A lap far off the others leaves the plot: it must not press the focus lap's Δ flat.
    const reach = m.laps.map((l, k) => (k ? Math.max(...extent(deltaOf(l.lap, m.laps[0]!.lap), m.window).map(Math.abs)) : 0)), own = m.focus ? reach[m.focus]! : Infinity
    const top = Math.max(0.05, Math.min(Math.max(...reach), Math.max(0.5, 3 * own)))
    const hi = Math.ceil(top * 10 - 1e-6) / 10
    return { lo: -hi, hi, step: hi, k: 1 }
  }
  const all = m.laps.flatMap((l) => { const v = series(l.lap, ch); return v ? extent(v, WHOLE) : [] })
  if (!all.length) return null
  if (ch === 'speed') {
    const lo = Math.min(...all) * U.kmh, hi = Math.max(...all) * U.kmh, step = Math.max(10, niceStep(hi - lo, 4)), a = Math.floor(lo / step) * step
    return { lo: a, hi: Math.max(a + step, Math.ceil(hi / step) * step), step, k: U.kmh }
  }
  const hi = Math.max(0.5, Math.ceil(Math.max(...all.map(Math.abs)) * 2) / 2)
  return { lo: -hi, hi, step: hi, k: 1 }
}
const yOf = (r: ChartRow, a: Axis, v: number): number => r.y + r.h - ((v * a.k - a.lo) / (a.hi - a.lo)) * r.h

/** The samples in sight, and one either side, as a line. */
function lineOf(l: ChartLayout, v: readonly number[], Y: (v: number) => number): Float32Array {
  const n = v.length - 1, i0 = Math.max(0, Math.floor(l.window[0] * n) - 1), i1 = Math.min(n, Math.ceil(l.window[1] * n) + 1), xy = new Float32Array(2 * (i1 - i0 + 1))
  for (let i = i0; i <= i1; i++) { xy[2 * (i - i0)] = xOf(l, i / n); xy[2 * (i - i0) + 1] = Y(v[i]!) }
  return downsampleMinMax(xy)
}
const TITLE: Record<Channel, () => string> = { delta: () => 'Δ s', speed: () => U.speed, across: () => 'Across g', along: () => 'Along g', pedals: () => '' }

/** Everything but the cursor. Returns the layout, for the pointer and for drawCursor. */
export function drawCharts(ctx: CanvasRenderingContext2D, size: Pick<CanvasSize, 'w' | 'h'>, ink: Ink, m: ChartModel): ChartLayout {
  const l = layoutChart(size, m), { x0, x1, top, bottom } = l, ref = m.laps[0]
  if (!ref || x1 - x0 < 40) return l
  const own = m.focus > 0 ? m.laps[m.focus] : undefined
  ctx.textBaseline = 'middle'
  // The corners: a band through every row, its name over them where it has room.
  ctx.save()
  ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, size.h); ctx.clip()
  if (m.lit) { const a = xOf(l, m.lit.from), b = xOf(l, m.lit.to); ctx.fillStyle = ink.hair2; ctx.fillRect(a, top - 18, b - a, bottom - top + 18) }
  ctx.fillStyle = ink.hair
  for (const c of m.corners) { const a = xOf(l, c.enter), b = xOf(l, c.exit); if (b > x0 && a < x1) faint(ctx, 0.75, () => ctx.fillRect(a, top, b - a, bottom - top)) }
  ctx.restore()
  ctx.font = BOLD
  ctx.textAlign = 'center'
  let free = x0 - 4
  for (const c of m.corners) {
    const text = `C${c.n}`, half = ctx.measureText(text).width / 2, a = Math.max(x0, xOf(l, c.enter)), b = Math.min(x1, xOf(l, c.exit)), x = Math.min(x1 - half, Math.max(x0 + half, (a + b) / 2))
    if (b < a + 2 || x - half < free + 5) continue
    ctx.fillStyle = m.lit && m.lit.from < c.apex && m.lit.to > c.apex ? ink.fg : ink.fg3
    ctx.fillText(text, x, top - 9)
    free = x + half
  }
  // Distance along the reference.
  const len = ref.lap.lengthM * U.m, step = niceStep((m.window[1] - m.window[0]) * len, Math.max(2, (x1 - x0) / 110))
  ctx.font = FONT
  ctx.fillStyle = ink.fg3
  for (let d = Math.ceil((m.window[0] * len) / step) * step, first = true; d <= m.window[1] * len + 1e-6; d += step) {
    const text = first ? `${+d.toFixed(1)} ${U.dist}` : String(+d.toFixed(1)), half = ctx.measureText(text).width / 2, x = Math.min(x1 - half, xOf(l, d / len))
    ctx.fillText(text, Math.max(half, x), bottom + 12)
    first = false
  }
  for (const r of l.rows) {
    const a = axisOf(m, r.ch)
    ctx.font = FONT
    if (r.ch === 'pedals') { pedals(ctx, l, r, ink, m); continue }
    if (!a) { ctx.textAlign = 'left'; ctx.fillStyle = ink.fg3; ctx.fillText(r.ch === 'speed' ? '' : `No g in ${m.laps.length > 1 ? 'these laps' : 'this lap'}`, x0 + 8, r.y + r.h / 2); continue }
    const Y = (v: number): number => yOf(r, a, v)
    // The grid: hairlines, the figures outside the plot.
    ctx.lineWidth = 1
    for (let v = a.lo; v <= a.hi + 1e-6; v += a.step) {
      const zero = r.ch !== 'speed' && Math.abs(v) < 1e-6, y = Math.round(Y(v / a.k)) + 0.5
      ctx.strokeStyle = zero ? ink.hair2 : ink.hair
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke()
      ctx.fillStyle = ink.fg3
      const text = r.ch === 'speed' ? String(Math.round(v)) : zero ? '0' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`
      figures(ctx, text, x0 - 7, Math.min(r.y + r.h - 4, Math.max(r.y + 5, y)), 'right')
    }
    ctx.save()
    ctx.beginPath(); ctx.rect(x0, r.y - 3, x1 - x0, r.h + 6); ctx.clip()
    if (r.ch === 'delta') {
      if (own) fillDelta(ctx, l, r, ink, lineOf(l, deltaOf(own.lap, ref.lap), Y), Y(0))
      line(ctx, ink, ref.slot, new Float32Array([x0, Y(0), x1, Y(0)]), 1.5)
      for (const k of order(m, false)) { const p = m.laps[k]!; line(ctx, ink, p.slot, lineOf(l, deltaOf(p.lap, ref.lap), Y), k === m.focus ? 2.5 : 1.75) }
    } else {
      if (r.ch === 'speed' && own) fillSpeed(ctx, l, ink, own.lap.speed, ref.lap.speed, Y)
      if (r.ch === 'speed') glow(ctx, r, ink.slots[(own ?? ref).slot]!, lineOf(l, (own ?? ref).lap.speed, Y))
      for (const k of order(m, true)) { const p = m.laps[k]!, v = series(p.lap, r.ch); if (v) line(ctx, ink, p.slot, lineOf(l, v, Y), k === m.focus || (!own && !k) ? 2.5 : 1.75) }
    }
    ctx.restore()
    // The row's name, on a plate of its own so that a line never runs through it.
    const text = TITLE[r.ch]()
    ctx.textAlign = 'left'
    const tw = ctx.measureText(text).width
    plate(ctx, ink, x0 + 4, r.y + 1, tw + 10, 16)
    ctx.fillStyle = ink.fg2
    ctx.fillText(text, x0 + 9, r.y + 9.5)
  }
  return l
}
/** The focus lap last, so on top. */
function order(m: ChartModel, all: boolean): number[] {
  return m.laps.map((_, i) => i).filter((i) => all || i).sort((a, b) => Number(a === m.focus) - Number(b === m.focus))
}
function line(ctx: CanvasRenderingContext2D, ink: Ink, slot: number, xy: Float32Array, width: number): void {
  ctx.strokeStyle = ink.slots[slot] ?? ink.fg
  ctx.lineWidth = width
  const dash: readonly number[] = SLOTS[slot]?.dash ?? []
  ctx.lineCap = dash.length ? 'butt' : 'round'
  ctx.setLineDash([...dash])
  strokePolyline(ctx, xy)
  ctx.setLineDash([])
}
export function plate(ctx: CanvasRenderingContext2D, ink: Ink, x: number, y: number, w: number, h: number, r = h / 2, alpha = 0.86): void {
  ctx.fillStyle = ink.sf1
  faint(ctx, alpha, () => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill() })
}
const under = (xy: Float32Array, y: number): Path2D => {
  const p = new Path2D(), n = xy.length
  p.moveTo(xy[0]!, y)
  for (let i = 0; i < n; i += 2) p.lineTo(xy[i]!, xy[i + 1]!)
  p.lineTo(xy[n - 2]!, y)
  p.closePath()
  return p
}
function shade(ctx: CanvasRenderingContext2D, colour: string, y0: number, y1: number, a0: number, a1: number, area: Path2D): void {
  // A gradient whose colour is the token's: painted through its own alpha, since a token may be written any way.
  const g = ctx.createLinearGradient(0, y0, 0, y1), with_ = (a: number): string => `color-mix(in srgb, ${colour} ${Math.round(a * 100)}%, transparent)`
  try { g.addColorStop(0, with_(a0)); g.addColorStop(1, with_(a1)); ctx.fillStyle = g; ctx.fill(area) } catch { ctx.fillStyle = colour; faint(ctx, (a0 + a1) / 2, () => ctx.fill(area)) }
}
/** The soft light under the lap that matters. */
export function glow(ctx: CanvasRenderingContext2D, r: Pick<ChartRow, 'y' | 'h'>, colour: string, xy: Float32Array): void {
  if (xy.length >= 4) shade(ctx, colour, r.y, r.y + r.h, 0.2, 0, under(xy, r.y + r.h))
}
/** Over the zero line the lap is slower, under it quicker. */
export function fillDelta(ctx: CanvasRenderingContext2D, l: Pick<ChartLayout, 'x0' | 'x1'>, r: Pick<ChartRow, 'y' | 'h'>, ink: Pick<Ink, 'gain' | 'loss'>, xy: Float32Array, zero: number): void {
  if (xy.length < 4) return
  const area = under(xy, zero)
  for (const [c, y0, y1] of [[ink.loss, r.y - 3, zero], [ink.gain, r.y + r.h + 3, zero]] as const) {
    ctx.save()
    ctx.beginPath(); ctx.rect(l.x0, Math.min(y0, y1), l.x1 - l.x0, Math.abs(y1 - y0)); ctx.clip()
    shade(ctx, c, y0, y1, 0.5, 0.12, area)
    ctx.restore()
  }
}
/** Between two speeds, where they are further apart than GPS can tell. */
function fillSpeed(ctx: CanvasRenderingContext2D, l: ChartLayout, ink: Ink, a: readonly number[], b: readonly number[], Y: (v: number) => number): void {
  const n = a.length - 1, ways = [new Path2D(), new Path2D()], i0 = Math.max(0, Math.floor(l.window[0] * n) - 1), i1 = Math.min(n, Math.ceil(l.window[1] * n) + 1)
  const B = b.length === a.length ? (i: number) => b[i]! : (i: number) => atFraction(b, i / n), way = (i: number): number => { const d = a[i]! - B(i); return d > LEVEL_MS ? 0 : d < -LEVEL_MS ? 1 : -1 }
  for (let i = i0; i <= i1; i++) {
    const w = way(i)
    if (w < 0) continue
    let j = i
    while (j < i1 && way(j + 1) === w) j++
    const p = ways[w]!
    if (j > i) {
      for (let k = i; k <= j; k++) p[k === i ? 'moveTo' : 'lineTo'](xOf(l, k / n), Y(a[k]!))
      for (let k = j; k >= i; k--) p.lineTo(xOf(l, k / n), Y(B(k)))
      p.closePath()
    }
    i = j
  }
  ways.forEach((p, w) => { ctx.fillStyle = w ? ink.loss : ink.gain; faint(ctx, 0.3, () => ctx.fill(p)) })
}
/** One strip a lap: full where it brakes, hatched where it coasts, a hairline where it drives, nothing where there was no GPS. */
function pedals(ctx: CanvasRenderingContext2D, l: ChartLayout, r: ChartRow, ink: Ink, m: ChartModel): void {
  m.laps.forEach((p, k) => {
    const y = r.y + k * (STRIP + STRIP_GAP), colour = ink.slots[p.slot]!
    ctx.fillStyle = ink.fg3
    ctx.textAlign = 'right'
    ctx.font = BOLD
    ctx.fillStyle = colour
    ctx.fillText(String(p.slot + 1), l.x0 - 7, y + STRIP / 2 + 0.5)
    ctx.save()
    ctx.beginPath(); ctx.rect(l.x0, y - 1, l.x1 - l.x0, STRIP + 2); ctx.clip()
    ctx.fillStyle = ink.hair
    ctx.fillRect(l.x0, y, l.x1 - l.x0, STRIP)
    for (const [a, b] of p.spans?.coast ?? []) {
      const xa = xOf(l, a), xb = xOf(l, b)
      if (xb < l.x0 || xa > l.x1) continue
      ctx.save()
      ctx.beginPath(); ctx.rect(xa, y, Math.max(1, xb - xa), STRIP); ctx.clip()
      ctx.strokeStyle = colour
      ctx.lineWidth = 1.25
      faint(ctx, 0.65, () => { ctx.beginPath(); for (let x = Math.floor(xa / 5) * 5 - STRIP; x < xb; x += 5) { ctx.moveTo(x, y + STRIP); ctx.lineTo(x + STRIP, y) } ctx.stroke() })
      ctx.restore()
    }
    ctx.fillStyle = colour
    for (const [a, b] of p.spans?.brake ?? []) { const xa = xOf(l, a); ctx.beginPath(); ctx.roundRect(xa, y, Math.max(2, xOf(l, b) - xa), STRIP, 2); ctx.fill() }
    for (const [a, b] of p.spans?.holes ?? []) ctx.clearRect(xOf(l, a), y, xOf(l, b) - xOf(l, a), STRIP)
    ctx.restore()
  })
}

// ---- the cursor: its own layer --------------------------------------------------------------------------------------------
/** What the reading row says at `at`. */
export interface Reading { place: string; corner: string | null; laps: { slot: number; name: string; speed: string; delta: number | null }[] }
export function readingAt(m: ChartModel, at: number): Reading {
  const ref = m.laps[0]!, c = m.corners.find((x) => at >= x.enter && at <= x.exit)
  return { place: metres(at * ref.lap.lengthM), corner: c ? `C${c.n}` : null,
    laps: m.laps.map((l, k) => ({ slot: l.slot, name: l.name, speed: kmh(atFraction(l.lap.speed, at)), delta: k && !m.quiet ? atFraction(deltaOf(l.lap, ref.lap), at) : null })) }
}
/** The same in words: a slider's aria-valuetext. */
export function spoken(m: ChartModel, at: number): string {
  const r = readingAt(m, at)
  return [r.corner ? `${r.place}, ${r.corner}` : r.place, ...r.laps.map((l) => `${l.name} ${l.speed} ${U.speed}${l.delta === null ? '' : `, ${gap(l.delta)} s`}`)].join('; ')
}
/** `hover`: a second, thin line where the pointer is while the lap plays. */
export function drawCursor(ctx: CanvasRenderingContext2D, ink: Ink, m: ChartModel, l: ChartLayout, at: number, hover: number | null = null): void {
  const ref = m.laps[0]
  if (!ref || l.x1 - l.x0 < 40) return
  const post = (f: number, a: number, w: number): void => {
    const x = xOf(l, f)
    if (x < l.x0 - 1 || x > l.x1 + 1) return
    ctx.strokeStyle = ink.fg
    ctx.lineWidth = w
    faint(ctx, a, () => { ctx.beginPath(); ctx.moveTo(x, l.top - 2); ctx.lineTo(x, l.bottom); ctx.stroke() })
  }
  if (hover !== null) post(hover, 0.35, 1)
  post(at, 0.9, 1.5)
  const x = xOf(l, at)
  if (x >= l.x0 - 1 && x <= l.x1 + 1) for (const r of l.rows) {
    const a = axisOf(m, r.ch)
    if (!a) continue
    for (const k of order(m, r.ch !== 'delta')) {
      const p = m.laps[k]!, v = r.ch === 'delta' ? deltaOf(p.lap, ref.lap) : series(p.lap, r.ch)
      if (!v) continue
      const y = yOf(r, a, atFraction(v, at))
      if (y < r.y - 3 || y > r.y + r.h + 3) continue
      ctx.beginPath(); ctx.arc(x, y, 4, 0, 2 * Math.PI)
      ctx.fillStyle = ink.slots[p.slot]!
      ctx.fill()
      ctx.strokeStyle = ink.bg
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }
  reading(ctx, ink, m, l, readingAt(m, hover ?? at))
}
/** The top row: the place, then a column a lap, each with its number, its speed and its Δ. */
function reading(ctx: CanvasRenderingContext2D, ink: Ink, m: ChartModel, l: ChartLayout, r: Reading): void {
  const y = 13, room = l.x1 - 8, tight = room < 130 + m.laps.length * 118
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.font = BOLD
  ctx.fillStyle = ink.fg
  figures(ctx, r.place, 8, y)
  if (r.corner && !tight) { ctx.fillStyle = ink.fg3; ctx.fillText(r.corner, 58, y) }
  const x0 = tight ? 52 : 92, each = Math.min(150, (l.x1 - x0) / r.laps.length)
  r.laps.forEach((p, k) => {
    const x = x0 + k * each
    badge(ctx, ink, x + 7, y, p.slot, 7)
    ctx.font = BOLD
    ctx.textAlign = 'left'
    ctx.fillStyle = ink.fg
    let at = x + 18 + figures(ctx, p.speed, x + 18, y)
    if (!tight) { ctx.font = FONT; ctx.fillStyle = ink.fg3; ctx.fillText(U.speed, at + 3, y); at += 3 + ctx.measureText(U.speed).width }
    if (p.delta === null || (tight && r.laps.length > 3)) return
    const v = Math.abs(p.delta) < 0.0005 ? 0 : p.delta
    ctx.font = BOLD
    ctx.fillStyle = !v ? ink.fg2 : v > 0 ? ink.loss : ink.gain
    figures(ctx, tight ? `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}` : gap(v), at + 6, y)
  })
}
/** A slot's number on its colour. */
export function badge(ctx: CanvasRenderingContext2D, ink: Ink, x: number, y: number, slot: number, r = 9): void {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI)
  ctx.fillStyle = ink.slots[slot] ?? ink.fg
  ctx.fill()
  ctx.fillStyle = ink.dark ? '#0b0b0d' : '#ffffff'
  ctx.font = `800 ${Math.round(r * 1.35)}px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(slot + 1), x, y + 0.5)
}

/** Within `reach` px of an apex or the start of a braking, that place. */
export function snapped(m: ChartModel, l: ChartLayout, at: number, reach = 6): number {
  const px = xOf(l, at)
  let best = reach, to = at
  for (const f of [...m.corners.map((c) => c.apex), ...m.laps.flatMap((p) => (p.spans?.brake ?? []).map((s) => s[0]))]) { const d = Math.abs(xOf(l, f) - px); if (d < best) { best = d; to = f } }
  return to
}

// ---- the hand ------------------------------------------------------------------------------------------------------------
export interface Hands {
  layout(): ChartLayout | null; window(): Span
  /** The reader moves the cursor. */ cursor(at: number, how: 'hover' | 'press'): void
  /** The pointer has left. */ leave?(): void
  /** The shared window. */ zoom(w: Span): void
  /** The magnet; not asked while Alt is down. */ snap?(at: number): number
}
/** Ctrl or ⌘ with the wheel and two fingers zoom about where they are; a sideways wheel and two fingers move along; Shift+drag moves a
 *  zoomed chart along and marks out a part of a whole one; a double click is the whole lap. A plain wheel is the page's, and one finger
 *  scrubs once it has gone 8 px sideways (CSS touch-action: pan-y). Returns the way to take it off. */
export function chartHands(el: HTMLElement, h: Hands): () => void {
  const at = (x: number): number => { const l = h.layout(); return l ? fracAt(l, x - el.getBoundingClientRect().left) : 0 }
  const share = (px: number): number => { const l = h.layout(), w = h.window(); return l ? (px / (l.x1 - l.x0)) * (w[1] - w[0]) : 0 }
  const say = (e: PointerEvent, how: 'hover' | 'press'): void => { const f = at(e.clientX); h.cursor(e.altKey || !h.snap ? f : h.snap(f), how) }
  const down = new Map<number, number>()
  let mode: 'none' | 'wait' | 'scrub' | 'pan' | 'mark' | 'pinch' = 'none', x0 = 0, start: Span = WHOLE, mark = 0
  const pinch = (): [number, number] => { const [a, b] = [...down.values()] as [number, number]; return [Math.max(24, Math.abs(a - b)), (a + b) / 2] }
  let last: [number, number] = [1, 0]
  const on = {
    wheel(e: WheelEvent): void {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); h.zoom(zoomed(h.window(), Math.exp(Math.max(-40, Math.min(40, e.deltaY)) * 0.012), at(e.clientX))) }
      else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && h.window()[1] - h.window()[0] < 1) { e.preventDefault(); h.zoom(panned(h.window(), share(e.deltaX))) }
    },
    pointerdown(e: PointerEvent): void {
      if (e.button) return
      down.set(e.pointerId, e.clientX)
      x0 = e.clientX
      if (down.size === 2) { mode = 'pinch'; last = pinch(); return }
      start = h.window()
      mode = e.shiftKey ? (start[1] - start[0] < 1 ? 'pan' : 'mark') : e.pointerType === 'touch' ? 'wait' : 'scrub'
      mark = at(e.clientX)
      if (e.pointerType !== 'touch') el.setPointerCapture(e.pointerId)
      if (mode === 'scrub') say(e, 'press')
    },
    pointermove(e: PointerEvent): void {
      if (!down.has(e.pointerId)) { if (e.pointerType === 'mouse') say(e, 'hover'); return }
      down.set(e.pointerId, e.clientX)
      if (mode === 'wait' && Math.abs(e.clientX - x0) > 8) { mode = 'scrub'; el.setPointerCapture(e.pointerId) }
      if (mode === 'scrub') say(e, 'press')
      else if (mode === 'pan') { const l = h.layout(); if (l) h.zoom(panned(start, -((e.clientX - x0) / (l.x1 - l.x0)) * (start[1] - start[0]))) }
      else if (mode === 'pinch' && down.size === 2) {
        const now = pinch()
        h.zoom(panned(zoomed(h.window(), last[0] / now[0], at(now[1])), -share(now[1] - last[1])))
        last = now
      }
    },
    pointerup(e: PointerEvent): void {
      if (mode === 'mark') { const f = at(e.clientX); if (Math.abs(e.clientX - x0) > 12) h.zoom(held([Math.min(mark, f), Math.max(mark, f)])) }
      else if (mode === 'wait') say(e, 'press') // a tap
      done(e)
    },
    pointercancel: done,
    pointerleave(e: PointerEvent): void { if (!down.size && e.pointerType === 'mouse') h.leave?.() },
    dblclick(): void { h.zoom(WHOLE) },
  }
  function done(e: PointerEvent): void { down.delete(e.pointerId); mode = 'none' }
  for (const [k, f] of Object.entries(on)) el.addEventListener(k, f as EventListener, { passive: false })
  return () => { for (const [k, f] of Object.entries(on)) el.removeEventListener(k, f as EventListener) }
}
