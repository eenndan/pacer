// The two pictures of a step of "Learn this lap" (WEB-120) that the lap page's canvases do not have: the lines through one
// corner, close up, and the marks behind its speeds.

import { TEXT } from '../kit/textSize'
import { type CanvasSize, THEME } from '../app/canvas'
import { inkOf } from '../app/ink'
import type { Stretch } from './clipSync'
import type { LapTrace } from './contracts'
import { M } from './draw'
import type { CornerRow } from './learn'
import { atFraction } from './maths'

const PAD = 44
export interface Shown { a: LapTrace; b: LapTrace | null; offset: [number, number]; part: Stretch; row: CornerRow; at: number; notes: number[] }

/** This lap solid, the reader's dashed, as on the chart; the lap before and after the stretch faint. */
export function drawStretch(ctx: CanvasRenderingContext2D, { w, h }: CanvasSize, { a, b, offset, part: [from, to], row, at, notes }: Shown): void {
  const place = (l: LapTrace, f: number): [number, number] => {
    const [ox, oy] = l === b ? offset : [0, 0]
    return [atFraction(l.x, f) + ox, atFraction(l.y, f) + oy]
  }
  const along = (l: LapTrace, p: number, q: number) => { const n = Math.max(2, Math.ceil((q - p) * (l.t.length - 1)) + 1); return Array.from({ length: n }, (_, i) => place(l, p + ((q - p) * i) / (n - 1))) }
  const laps = [a, ...(b ? [b] : [])], all = laps.flatMap((l) => along(l, from, to)), xs = all.map((p) => p[0]), ys = all.map((p) => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const k = Math.min((w - 2 * PAD) / Math.max(1, x1 - x0), (h - 2 * PAD) / Math.max(1, y1 - y0))
  if (!(k > 0)) return
  const px = ([x, y]: [number, number]): [number, number] => [w / 2 + k * (x - (x0 + x1) / 2), h / 2 - k * (y - (y0 + y1) / 2)]
  const line = (l: LapTrace, p: number, q: number) => { ctx.beginPath(); along(l, p, q).forEach((v, i) => { const [x, y] = px(v); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y) }); ctx.stroke() }
  ctx.strokeStyle = 'rgba(138, 144, 153, 0.28)'
  ctx.lineWidth = 2
  for (const l of laps) line(l, 0, 1)
  // The corner itself, under its two lines.
  ctx.lineWidth = 34
  ctx.strokeStyle = 'rgba(138, 144, 153, 0.16)'
  line(a, row.enter, row.exit)
  const colour = (l: LapTrace) => (l === a ? '#ff7a1a' : '#35c8ff')   // --me and --rival, on the picture's own dark
  for (const l of [...laps].reverse()) {
    ctx.strokeStyle = colour(l)
    ctx.lineWidth = l === a ? 5 : 3.5
    ctx.setLineDash(l === a ? [] : [7, 6])
    line(l, from, to)
  }
  ctx.setLineDash([])
  const across = (l: LapTrace, f: number): [number, number, number, number] => {
    const [x, y] = px(place(l, f)), [p, q] = px(place(l, Math.max(0, f - 0.004))), [r, s] = px(place(l, Math.min(1, f + 0.004))), d = Math.hypot(r - p, s - q) || 1
    return [x, y, -(s - q) / d, (r - p) / d]
  }
  ctx.lineCap = 'butt'
  for (const [l, p] of [[a, row.a], [b, row.b]] as const) if (l && p.brakeM !== null) {
    const [x, y, nx, ny] = across(l, row.apex - p.brakeM / l.lengthM)
    ctx.strokeStyle = colour(l)
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x - 10 * nx, y - 10 * ny)
    ctx.lineTo(x + 10 * nx, y + 10 * ny)
    ctx.stroke()
  }
  const [cx, cy, nx, ny] = across(a, row.apex), side = row.left ? 1 : -1
  ctx.font = THEME.fontBold
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = THEME.fg
  ctx.fillText(`C${row.n}`, cx - side * 24 * TEXT * nx, cy - side * 24 * TEXT * ny)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2.5
  for (const f of notes) { ctx.beginPath(); ctx.arc(...px(place(a, f)), 6, 0, 2 * Math.PI); ctx.stroke() }
  // Where each lap is at the cursor: the same part of its own distance.
  for (const l of [...laps].reverse()) {
    const [x, y] = px(place(l, at))
    ctx.fillStyle = 'rgba(8, 10, 12, 0.7)'
    ctx.beginPath(); ctx.arc(x, y, l === a ? 11 : 10, 0, 2 * Math.PI); ctx.fill()
    ctx.fillStyle = colour(l)
    ctx.beginPath(); ctx.arc(x, y, l === a ? 8 : 7, 0, 2 * Math.PI); ctx.fill()
  }
}

/** Behind the speeds (draw.ts drawChart, on the same margins): the corner shaded, a tick on the floor where each lap starts to brake. */
export function drawBrakes(ctx: CanvasRenderingContext2D, { w, h }: CanvasSize, enter: number, exit: number, brakes: readonly (number | null)[]): void {
  const X = (f: number) => M.l + f * (w - M.l - M.r), bottom = h - M.b
  ctx.fillStyle = 'rgba(138, 144, 153, 0.12)'
  ctx.fillRect(X(enter), M.t, X(exit) - X(enter), bottom - M.t)
  const ink = inkOf(ctx.canvas)
  brakes.forEach((f, i) => {
    if (f === null) return
    ctx.strokeStyle = ink.slots[i ? 1 : 0]!
    ctx.lineWidth = 2.5
    ctx.setLineDash(i ? [4, 3] : [])
    ctx.beginPath()
    ctx.moveTo(X(f), bottom - 12)
    ctx.lineTo(X(f), bottom + 4)
    ctx.stroke()
  })
  ctx.setLineDash([])
}
