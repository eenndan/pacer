// The lines through one corner, close up (WEB-211): 2 to 4 laps, where each starts to brake, where each is slowest, and their dots.
// The shapes can be compared; the distance between them cannot (GPS is 1-3 m), so none is ever printed.

import { TEXT } from '../kit/textSize'
import type { CanvasSize } from '../app/canvas'
import type { LapTelemetry } from '../social/contracts'
import { atFraction } from '../social/maths'
import { type Dot, type MapAt, across, drawDots, scaleBar, toPx, viewOf } from './mapDraw'
import { type CornerCard, SLOTS, type Span } from './types'
import { BOLD, type Ink, faint } from './useCanvas'

type Size = Pick<CanvasSize, 'w' | 'h'>
export interface LineLap { lap: LapTelemetry; slot: number; /** Two recordings differ by a shift: offsetTo(). */ offset: readonly [number, number] }
export interface LineModel { /** laps[0] is the reference. ALIGNED. */ laps: readonly LineLap[]; focus: number; window: Span; corner?: CornerCard | null }

/** One shift for the whole lap, never one a corner: that would hide the difference looked for. */
export function offsetTo(lap: LapTelemetry, ref: LapTelemetry): [number, number] {
  const n = 200
  let dx = 0, dy = 0
  for (let i = 0; i < n; i++) { dx += atFraction(ref.x, i / n) - atFraction(lap.x, i / n); dy += atFraction(ref.y, i / n) - atFraction(lap.y, i / n) }
  return [dx / n, dy / n]
}
/** Moved onto the reference: what the painters draw. */
const moved = new WeakMap<LineLap, LapTelemetry>()
function put(l: LineLap): LapTelemetry {
  let m = moved.get(l)
  if (!m) moved.set(l, (m = l.offset[0] || l.offset[1] ? { ...l.lap, x: l.lap.x.map((v) => v + l.offset[0]), y: l.lap.y.map((v) => v + l.offset[1]) } : l.lap))
  return m
}
export const lineView = (size: Size, m: LineModel): MapAt | null => (m.laps[0] ? viewOf(size, m.laps[0].lap, m.window, 0.1 * Math.min(size.w, size.h) + 14) : null)

function trace(ctx: CanvasRenderingContext2D, size: Size, v: MapAt, l: LapTelemetry, [a, b]: Span): void {
  const n = l.x.length - 1
  ctx.beginPath()
  ctx.moveTo(...toPx(size, v, atFraction(l.x, a), atFraction(l.y, a)))
  for (let i = Math.ceil(a * n); i <= Math.floor(b * n); i++) ctx.lineTo(...toPx(size, v, l.x[i]!, l.y[i]!))
  ctx.lineTo(...toPx(size, v, atFraction(l.x, b), atFraction(l.y, b)))
  ctx.stroke()
}
/** Everything but the dots. */
export function drawLines(ctx: CanvasRenderingContext2D, size: Size, ink: Ink, m: LineModel, v: MapAt): void {
  const ref = m.laps[0]?.lap, c = m.corner
  if (!ref) return
  // The way there and on, and the corner itself, under the lines.
  ctx.strokeStyle = ink.hair
  ctx.lineWidth = 40
  trace(ctx, size, v, ref, [0, 1])
  if (c) { ctx.strokeStyle = ink.hair; trace(ctx, size, v, ref, [c.enter, c.exit]) }
  const list = m.laps.map((l, i) => ({ l, i, lap: put(l) })).sort((a, b) => Number(a.i === m.focus) - Number(b.i === m.focus))
  for (const { l, i, lap } of list) {
    const dash: readonly number[] = SLOTS[l.slot]!.dash
    ctx.strokeStyle = ink.slots[l.slot]!
    ctx.lineCap = dash.length ? 'butt' : 'round'
    ctx.lineWidth = 2
    faint(ctx, 0.25, () => { trace(ctx, size, v, lap, [0, m.window[0]]); trace(ctx, size, v, lap, [m.window[1], 1]) })
    ctx.lineWidth = i === m.focus ? 3.25 : 2.5
    ctx.setLineDash([...dash])
    trace(ctx, size, v, lap, m.window)
    ctx.setLineDash([])
  }
  if (c) {
    list.forEach(({ l, i, lap }) => {
      const t = c.laps[i]
      if (t && t.brakeM !== null) {
        // The brake point: a bar across the line, its number at the end, each lap's a little further out.
        const [x, y, nx, ny] = across(size, v, lap, Math.max(0, c.apex - t.brakeM / ref.lengthM)), out = 10 + 3 * i, s = c.left ? 1 : -1
        ctx.lineCap = 'round'
        for (const [ci, w] of [[ink.bg, 6.5], [ink.slots[l.slot]!, 3.5]] as const) { ctx.strokeStyle = ci; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x - out * nx, y - out * ny); ctx.lineTo(x + out * nx, y + out * ny); ctx.stroke() }
        ctx.font = BOLD
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = ink.slots[l.slot]!
        ctx.fillText(String(l.slot + 1), x + s * (out + 10) * nx, y + s * (out + 10) * ny)
      }
      // The slowest place: a ring.
      const n = lap.speed.length - 1
      let at = Math.round(c.enter * n)
      for (let k = at; k <= Math.round(c.exit * n); k++) if (lap.speed[k]! < lap.speed[at]!) at = k
      const [x, y] = toPx(size, v, lap.x[at]!, lap.y[at]!)
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 2 * Math.PI)
      ctx.fillStyle = ink.bg
      ctx.fill()
      ctx.strokeStyle = ink.slots[l.slot]!
      ctx.lineWidth = 2.5
      ctx.stroke()
    })
    const [x, y, nx, ny] = across(size, v, ref, c.apex), s = c.left ? 1 : -1, at = (q: number): number => 34 * q
    ctx.font = BOLD.replace(/[\d.]+px/, `${15 * TEXT}px`)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = ink.fg
    ctx.fillText(`C${c.n}`, x - at(s) * nx, y - at(s) * ny)
  }
  ctx.lineCap = 'round'
  scaleBar(ctx, size, ink, v)
}
/** Each lap at its own place: `ats[i]` for laps[i], one number for all (the same place on the track). */
export function drawLineDots(ctx: CanvasRenderingContext2D, size: Size, ink: Ink, m: LineModel, v: MapAt, ats: number | readonly number[], faces: readonly (CanvasImageSource | null)[] = []): void {
  const dots: Dot[] = m.laps.map((l, i) => { const lap = put(l), at = typeof ats === 'number' ? ats : ats[i]!; return { x: atFraction(lap.x, at), y: atFraction(lap.y, at), slot: l.slot, face: faces[i] ?? null } })
  drawDots(ctx, size, ink, v, dots, 8)
}
