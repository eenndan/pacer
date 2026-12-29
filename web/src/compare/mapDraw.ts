// The comparison's map (WEB-211), pure painters: who is quicker in which part of the track, what the focus lap loses at each corner,
// the laps' dots, and the way to a window of the lap. North is up; a view is a scale and a centre, so two of them can be glided between.

import { U, hundredths } from '../app/format'
import { type Room, beside, thin } from '../kit/beside'
import { TEXT } from '../kit/textSize'
import type { CanvasSize } from '../app/canvas'
import type { LapTelemetry } from '../social/contracts'
import { atFraction } from '../social/maths'
import { plate } from '../app/ink'
import { type Part, SLOTS, type Span } from './types'
import { gainRate, lossIn, mix, winners } from './mapSums'
import { BOLD, FONT, type Ink, badge, faint, figures, still } from './useCanvas'

type Size = Pick<CanvasSize, 'w' | 'h'>
type Line = Pick<LapTelemetry, 'x' | 'y' | 'lengthM'>
/** px a metre, and the metres in the middle. */
export interface MapAt { k: number; cx: number; cy: number }
export const toPx = ({ w, h }: Size, v: MapAt, x: number, y: number): [number, number] => [w / 2 + v.k * (x - v.cx), h / 2 - v.k * (y - v.cy)]

/** The view on which `window` of the line fills the canvas, never closer than `least` metres across: under that is only GPS noise. */
export function viewOf({ w, h }: Size, l: Line, window: Span = [0, 1], pad = 34, least = 40): MapAt {
  const n = l.x.length - 1, i0 = Math.max(0, Math.floor(window[0] * n)), i1 = Math.min(n, Math.ceil(window[1] * n)), xs = l.x.slice(i0, i1 + 1), ys = l.y.slice(i0, i1 + 1)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const p = Math.min(pad, w / 6, h / 6)
  return { k: Math.max(1e-6, Math.min((w - 2 * p) / Math.max(least, x1 - x0), (h - 2 * p) / Math.max(least * 0.6, y1 - y0))), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
}
/** From one view to another; `each` is given every step. Returns the way to stop. With reduced motion: at once. */
export function glide(from: MapAt, to: MapAt, each: (v: MapAt) => void, ms = 380): () => void {
  if (still() || !(from.k > 0)) { each(to); return () => {} }
  const t0 = performance.now()
  let id = requestAnimationFrame(function step(t: number) {
    const u = Math.min(1, Math.max(0, (t - t0) / ms)), e = 1 - (1 - u) ** 3, k = from.k * (to.k / from.k) ** e
    // The centre goes with the scale, so the place gone to does not swing past.
    const p = to.k === from.k ? e : (1 / from.k - 1 / k) / (1 / from.k - 1 / to.k)
    each(u >= 1 ? to : { k, cx: from.cx + (to.cx - from.cx) * p, cy: from.cy + (to.cy - from.cy) * p })
    if (u < 1) id = requestAnimationFrame(step)
  })
  return () => cancelAnimationFrame(id)
}


export type MapMode = 'quicker' | 'speed' | 'gain'
export interface MapModel {
  /** laps[0] is the reference, whose line is drawn. ALIGNED. */ laps: readonly { lap: LapTelemetry; slot: number }[]
  focus: number; parts: readonly Part[]; mode: MapMode
  /** Index into parts. */ selected?: number | null
  /** Parts that tell only together (spread.ts), of two laps. */ runs?: readonly { from: number; to: number; ms: number }[]
  /** Corners that are told with the way out of them (spread.ts outsOn): their figure is that of both. */ outs?: readonly { from: number; ms: number }[]
  window?: Span
}
const pathOf = (size: Size, v: MapAt, l: Line, a: number, b: number): Path2D => {
  const p = new Path2D(), n = l.x.length - 1, i0 = Math.ceil(a * n), i1 = Math.floor(b * n)
  p.moveTo(...toPx(size, v, atFraction(l.x, a), atFraction(l.y, a)))
  for (let i = i0; i <= i1; i++) p.lineTo(...toPx(size, v, l.x[i]!, l.y[i]!))
  p.lineTo(...toPx(size, v, atFraction(l.x, b), atFraction(l.y, b)))
  return p
}
const WIDTH = 7

/** Everything but the dots. */
export function drawQuickMap(ctx: CanvasRenderingContext2D, size: Size, ink: Ink, m: MapModel, v: MapAt): void {
  const ref = m.laps[0]?.lap
  if (!ref) return
  const all = pathOf(size, v, ref, 0, 1)
  ctx.strokeStyle = ink.sf3
  ctx.lineWidth = WIDTH + 8
  ctx.stroke(all)
  ctx.strokeStyle = ink.bg
  ctx.lineWidth = WIDTH + 3
  ctx.stroke(all)
  const sel = m.selected === null || m.selected === undefined ? null : m.parts[m.selected]
  if (sel) { ctx.strokeStyle = ink.fg; ctx.lineWidth = WIDTH + 9; faint(ctx, 0.3, () => ctx.stroke(pathOf(size, v, ref, sel.from, sel.to))) }
  ctx.lineCap = 'butt'
  if (m.mode === 'quicker' && m.parts.length) {
    const who = winners(m.parts, m.runs)
    m.parts.forEach((p, i) => {
      const w = who[i]!, slot = w === null ? null : m.laps[w]!.slot, line = pathOf(size, v, ref, p.from, p.to)
      ctx.lineWidth = slot === null ? WIDTH - 3 : WIDTH   // nor is that nobody was quicker told by a grey alone
      ctx.strokeStyle = slot === null ? ink.fg3 : ink.slots[slot]!
      if (slot !== null) { ctx.save(); ctx.shadowColor = ink.slots[slot]!; ctx.shadowBlur = ink.dark ? 14 : 0; faint(ctx, 0.35, () => ctx.stroke(line)); ctx.restore() }
      ctx.setLineDash(slot === null ? [] : SLOTS[slot]!.dash.map((d) => 2 * d))
      faint(ctx, slot === null ? 0.7 : 1, () => ctx.stroke(line))
      ctx.setLineDash([])
    })
    // A cut between parts, so two of one colour are still two.
    ctx.strokeStyle = ink.bg
    ctx.lineWidth = 2
    for (const p of m.parts) { const [x, y, nx, ny] = across(size, v, ref, p.from); ctx.beginPath(); ctx.moveTo(x - 7 * nx, y - 7 * ny); ctx.lineTo(x + 7 * nx, y + 7 * ny); ctx.stroke() }
  } else {
    const own = m.laps[m.focus]?.lap ?? ref, gain = m.mode === 'gain' && own !== ref, val = gain ? gainRate(own, ref) : m.mode === 'speed' ? own.speed : null, n = ref.x.length - 1
    if (!val) { ctx.strokeStyle = ink.fg3; ctx.lineWidth = WIDTH; ctx.stroke(all) } else {
      const lo = gain ? -0.01 : own.minSpeed, hi = gain ? 0.01 : own.maxSpeed, ramp = gain ? [ink.gain, ink.fg3, ink.loss] : ink.speed, runs = new Map<string, Path2D>(), wide = new Map<string, number>()
      for (let i = 0; i < n; i++) {
        const f = (val[i]! - lo) / (hi - lo || 1), c = mix(ramp, f), p = runs.get(c) ?? new Path2D()
        runs.set(c, p)
        wide.set(c, Math.max(0, Math.min(1, f)))
        p.moveTo(...toPx(size, v, ref.x[i]!, ref.y[i]!))
        p.lineTo(...toPx(size, v, ref.x[i + 1]!, ref.y[i + 1]!))
      }
      ctx.lineCap = 'round'
      // Lost is wide and won is thin: red and green are one colour to one man in twelve, and to all in the sun (SRV-105).
      for (const [c, p] of runs) { ctx.strokeStyle = c; ctx.lineWidth = gain ? WIDTH + ((g) => 5 * Math.sign(g) * Math.sqrt(Math.abs(g)))(2 * wide.get(c)! - 1) /* what is lost in most corners is little for each metre, and is to be seen */ : WIDTH; ctx.stroke(p) }
      ctx.lineCap = 'butt'
    }
  }
  // What is outside the window steps back.
  if (m.window && m.window[1] - m.window[0] < 0.999) for (const [a, b] of [[0, m.window[0]], [m.window[1], 1]] as const) if (b > a) { ctx.strokeStyle = ink.bg; ctx.lineWidth = m.mode === 'gain' ? WIDTH + 6 : WIDTH + 1; faint(ctx, 0.65, () => ctx.stroke(pathOf(size, v, ref, a, b))) }
  // The line.
  const [sx, sy, nx, ny] = across(size, v, ref, 0)
  for (const [c, w] of [[ink.bg, 7], [ink.fg, 3]] as const) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(sx - 11 * nx, sy - 11 * ny); ctx.lineTo(sx + 11 * nx, sy + 11 * ny); ctx.stroke() }
  labels(ctx, size, ink, m, v, ref)
  ctx.lineCap = 'round'
}
/** Where `f` is on the canvas, and the unit across the line there. */
export function across(size: Size, v: MapAt, l: Line, f: number, d = 0.004): [number, number, number, number] {
  const p = (g: number): [number, number] => toPx(size, v, atFraction(l.x, g), atFraction(l.y, g)), [x, y] = p(f), [ax, ay] = p(Math.max(0, f - d)), [bx, by] = p(Math.min(1, f + d)), len = Math.hypot(bx - ax, by - ay) || 1
  return [x, y, -(by - ay) / len, (bx - ax) / len]
}
/** Each corner's name on the outside of the turn, with the focus lap's loss where it is not level; the largest first, clear of the road and of one another
 *  (kit/beside.ts). Where the figure has no room, the name alone. */
function labels(ctx: CanvasRenderingContext2D, size: Size, ink: Ink, m: MapModel, v: MapAt, ref: Line): void {
  const small = size.w < 520, room: Room = { ...size, line: thin((i) => toPx(size, v, ref.x[i]!, ref.y[i]!), ref.x.length, size.w, size.h), clear: WIDTH / 2 + 7, taken: [] }
  const list = m.parts.filter((p) => p.corner !== undefined).map((p) => { const out = m.outs?.find((o) => m.parts[o.from] === p); return { p, out, d: out ? out.ms / 1000 : lossIn(p, m.focus) } }).sort((a, b) => Math.abs(b.d ?? 0) - Math.abs(a.d ?? 0))
  ctx.textBaseline = 'middle'
  list.forEach(({ p, d, out }, rank) => {
    const mid = (p.from + p.to) / 2, [x, y, nx, ny] = across(size, v, ref, mid), [ax, ay] = toPx(size, v, atFraction(ref.x, p.from), atFraction(ref.y, p.from)), [bx, by] = toPx(size, v, atFraction(ref.x, p.to), atFraction(ref.y, p.to))
    if (x < 0 || y < 0 || x > size.w || y > size.h) return
    const side = ((ax + bx) / 2 - x) * nx + ((ay + by) / 2 - y) * ny > 0 ? -1 : 1 // away from the chord: the outside
    ctx.font = BOLD
    for (const text of d !== null && (!small || rank < 3) ? [`${d > 0 ? '+' : '−'}${hundredths(Math.round(1000 * d))}`, ''] : ['']) {
      // "C6 and out": by itself the corner is another figure, on its card.
      const name = `C${p.corner}${text && out ? ' and out' : ''}`, h = 20 * TEXT, nw = ctx.measureText(name).width
      const w = nw + (text ? 21 + ctx.measureText(text).width : 6), box = beside(room, [x, y], [side * nx, side * ny], w, h)
      if (!box) continue
      const at = box[0] + (text ? 7 : 3), cy = (box[1] + box[3]) / 2 + 0.5
      room.taken.push(box)
      if (text) plate(ctx, ink, box[0], box[1], w, h, h / 2, 0.92)
      ctx.textAlign = 'left'
      ctx.fillStyle = text ? ink.fg : ink.fg3
      ctx.fillText(name, at, cy)
      if (text) { ctx.fillStyle = d! > 0 ? ink.loss : ink.gain; figures(ctx, text, at + nw + 6, cy) }
      break
    }
  })
}
/** The part under (px, py), or null when the line is further than `reach`. */
export function partAt(size: Size, v: MapAt, ref: Line, parts: readonly Part[], px: number, py: number, reach = 22): { part: number; at: number } | null {
  let best = reach * reach, at = -1
  const n = ref.x.length - 1
  for (let i = 0; i <= n; i++) { const [x, y] = toPx(size, v, ref.x[i]!, ref.y[i]!), d = (x - px) ** 2 + (y - py) ** 2; if (d < best) { best = d; at = i / n } }
  if (at < 0) return null
  const part = parts.findIndex((p) => at >= p.from && at <= p.to)
  return part < 0 ? null : { part, at }
}

/** A lap's place now. `face`: a picture, drawn round; without one, the slot's number. `tail`: where it was the second before, oldest first. */
export interface Dot { x: number; y: number; slot: number; face?: CanvasImageSource | null; tail?: readonly (readonly [number, number])[] }
/** The last is on top. Two close together stand side by side along the canvas, so both are seen. */
export function drawDots(ctx: CanvasRenderingContext2D, size: Size, ink: Ink, v: MapAt, dots: readonly Dot[], r = 11): void {
  for (const d of dots) if (d.tail && d.tail.length > 1) {
    ctx.strokeStyle = ink.slots[d.slot]!
    ctx.lineWidth = 4
    for (let i = 1; i < d.tail.length; i++) faint(ctx, (0.7 * i) / d.tail.length, () => { ctx.beginPath(); ctx.moveTo(...toPx(size, v, ...d.tail![i - 1]!)); ctx.lineTo(...toPx(size, v, ...d.tail![i]!)); ctx.stroke() })
  }
  for (const d of dots) {
    const [x, y] = toPx(size, v, d.x, d.y)
    ctx.fillStyle = ink.bg
    ctx.beginPath(); ctx.arc(x, y, r + 2, 0, 2 * Math.PI); ctx.fill()
    badge(ctx, ink, x, y, d.slot, r)
    if (!d.face) continue
    ctx.save()
    ctx.beginPath(); ctx.arc(x, y, r - 2.5, 0, 2 * Math.PI); ctx.clip()
    ctx.drawImage(d.face, x - r, y - r, 2 * r, 2 * r)
    ctx.restore()
  }
}
/** A bar of a round length, in metres or feet as one reads, bottom left. */
export function scaleBar(ctx: CanvasRenderingContext2D, size: Size, ink: Ink, v: MapAt): void {
  const m = [5, 10, 20, 50, 100, 200, 500].find((d) => (d / U.m) * v.k >= 44) ?? 1000, x = 14, y = size.h - 14, w = (m / U.m) * v.k
  ctx.strokeStyle = ink.fg2
  ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y - 4); ctx.stroke()
  ctx.font = FONT
  ctx.fillStyle = ink.fg2
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${m} ${U.dist}`, x + w + 7, y - 2)
}
export { lossIn, winners }
