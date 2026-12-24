// The social views' canvases (WEB-98), on the session view's helpers and its colours: the lap's line
// by speed on the map's ramp, a sparkline, and the speed chart with its Δ strip.

import { type CanvasSize, THEME, context2d, niceStep, strokePolyline } from '../app/canvas'
import { U, gap, kmh, metres } from '../app/format'
import { BOLD, FONT, fillDelta, figures, glow, inkOf } from '../app/ink'
import { HEAT, HEAT_N } from '../kit/theme'
import { RAINBOW_N, bucketize, segValues } from '../analysis/mapLine'
import type { LapTrace, SessionLaps, Track } from './contracts'
import { atFraction, deltaTo } from './maths'
import { rangeOf } from './sessionLaps'

/** Where local metres land on a w × h canvas: the whole line inside, its proportions kept. */
function fit(xs: readonly number[], ys: readonly number[], { w, h }: Pick<CanvasSize, 'w' | 'h'>, width: number) {
  const pad = width + 8
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const k = Math.max(1e-6, Math.min((w - 2 * pad) / Math.max(1, x1 - x0), (h - 2 * pad) / Math.max(1, y1 - y0)))
  return { X: (x: number) => w / 2 + k * (x - (x0 + x1) / 2), Y: (y: number) => h / 2 - k * (y - (y0 + y1) / 2) }
}

/** The fraction of the lap whose point on the map is nearest to (px, py), or null when none is within
 *  `reach` pixels: what a pointer on the map names. */
export function mapFraction(size: Pick<CanvasSize, 'w' | 'h'>, lap: LapTrace, width: number, px: number, py: number, reach = Infinity): number | null {
  const { X, Y } = fit(lap.x, lap.y, size, width), n = lap.x.length - 1
  let best = reach * reach, at: number | null = null
  for (let i = 0; i < n; i++) {
    const ax = X(lap.x[i]!), ay = Y(lap.y[i]!), dx = X(lap.x[i + 1]!) - ax, dy = Y(lap.y[i + 1]!) - ay
    const u = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
    const d = (ax + u * dx - px) ** 2 + (ay + u * dy - py) ** 2
    if (d < best) { best = d; at = (i + u) / n }
  }
  return at
}

const HALO = 'rgba(8, 10, 12, 0.8)'

export function begin(canvas: HTMLCanvasElement, size: CanvasSize): CanvasRenderingContext2D {
  const ctx = context2d(canvas, size.dpr)
  ctx.clearRect(0, 0, size.w, size.h)
  ctx.lineJoin = ctx.lineCap = 'round'
  return ctx
}

/** What is written on a lap's map and trace (WEB-107): its corners' names, and the places commented on. */
export interface Marks { corners: { n: number; apex: number; left: boolean }[]; pins: number[] }

/** A lap coloured by its speed (or a track's plain outline), the start line, and the marker at the
 *  fraction `at` of the lap. */
export function drawMap(ctx: CanvasRenderingContext2D, size: CanvasSize, what: LapTrace | Track, width = 3.5, at: number | null = null, marks?: Marks): void {
  const lap = 't' in what ? what : null
  const xs = 't' in what ? what.x : what.outline.map((p) => p[0]), ys = 't' in what ? what.y : what.outline.map((p) => p[1])
  const { X, Y } = fit(xs, ys, size, width)
  const ink = inkOf(ctx.canvas), line = new Path2D()
  xs.forEach((x, i) => (i ? line.lineTo(X(x), Y(ys[i]!)) : line.moveTo(X(x), Y(ys[i]!))))
  if (!lap) line.closePath()
  ctx.strokeStyle = lap ? ink.sf3 : ink.fg2
  ctx.lineWidth = lap ? width + 4 : width
  ctx.stroke(line)
  if (lap) {
    const { ids } = bucketize(segValues(lap.t.map(() => 0), lap.speed), RAINBOW_N)
    const ramp = Array.from({ length: RAINBOW_N }, (_, i) => HEAT[Math.round((i / (RAINBOW_N - 1)) * (HEAT_N - 1))]!), paths = ramp.map(() => new Path2D())
    ids.forEach((b, i) => {
      if (b < 0) return
      if (b !== ids[i - 1]) paths[b]!.moveTo(X(xs[i]!), Y(ys[i]!))
      paths[b]!.lineTo(X(xs[i + 1]!), Y(ys[i + 1]!))
    })
    ctx.lineWidth = width
    ramp.forEach((c, b) => { ctx.strokeStyle = c; ctx.stroke(paths[b]!) })
  }
  // The start line, square to the first step.
  const dx = X(xs[1]!) - X(xs[0]!), dy = Y(ys[1]!) - Y(ys[0]!), l = Math.hypot(dx, dy) || 1, r = width + 3
  ctx.lineCap = 'butt'
  for (const [c, lw] of [[ink.bg, 5], [ink.fg, 3]] as const) {
    ctx.strokeStyle = c
    ctx.lineWidth = lw
    ctx.beginPath()
    ctx.moveTo(X(xs[0]!) - (dy / l) * r, Y(ys[0]!) + (dx / l) * r)
    ctx.lineTo(X(xs[0]!) + (dy / l) * r, Y(ys[0]!) - (dx / l) * r)
    ctx.stroke()
  }
  if (marks) {
    ctx.font = BOLD
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 3
    ctx.strokeStyle = ink.bg
    ctx.fillStyle = ink.fg2
    // A track's outline closes on its first point, where its last fraction is.
    const mx = lap ? xs : [...xs, xs[0]!], my = lap ? ys : [...ys, ys[0]!]
    for (const c of marks.corners) {
      // On the inside of the turn, where the map has room.
      const f = 0.004, dx = X(atFraction(mx, c.apex + f)) - X(atFraction(mx, c.apex - f)), dy = Y(atFraction(my, c.apex + f)) - Y(atFraction(my, c.apex - f))
      const l = (Math.hypot(dx, dy) || 1) * (c.left ? 1 : -1), x = Math.min(size.w - 12, Math.max(12, X(atFraction(mx, c.apex)) + (dy / l) * 15)), y = Math.min(size.h - 8, Math.max(8, Y(atFraction(my, c.apex)) - (dx / l) * 15))
      ctx.strokeText(`C${c.n}`, x, y)
      ctx.fillText(`C${c.n}`, x, y)
    }
    for (const f of marks.pins) pin(ctx, X(atFraction(xs, f)), Y(atFraction(ys, f)))
  }
  if (at !== null && lap) dot(ctx, X(atFraction(xs, at)), Y(atFraction(ys, at)))
}

/** Where a place on the lap is on the map `drawMap` draws at this size and width: for a dot that moves over a map drawn once (WEB-118). */
export function placeOn(size: Pick<CanvasSize, 'w' | 'h'>, lap: LapTrace, width: number): (f: number) => [number, number] {
  const { X, Y } = fit(lap.x, lap.y, size, width)
  return (f) => [X(atFraction(lap.x, f)), Y(atFraction(lap.y, f))]
}

/** The lap's cursor. */
export function dot(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  for (const [c, rad] of [['rgba(8, 10, 12, 0.7)', 8], [THEME.marker, 5]] as const) {
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fillStyle = c
    ctx.fill()
  }
}

/** A place commented on: a ring, where the cursor is a dot. */
function pin(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  for (const [c, w] of [[HALO, 6], ['#ffffff', 2.5]] as const) {
    ctx.strokeStyle = c
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.arc(x, y, 5, 0, Math.PI * 2)
    ctx.stroke()
  }
}

const curve = (v: readonly number[], X: (f: number) => number, Y: (v: number) => number): Float32Array => {
  const xy = new Float32Array(2 * v.length)
  v.forEach((s, i) => { xy[2 * i] = X(i / (v.length - 1)); xy[2 * i + 1] = Y(s) })
  return xy
}

export function drawSpark(ctx: CanvasRenderingContext2D, { w, h }: CanvasSize, t: LapTrace): void {
  const span = Math.max(1, t.maxSpeed - t.minSpeed)
  ctx.strokeStyle = THEME.accent
  ctx.lineWidth = 1.5
  strokePolyline(ctx, curve(t.speed, (f) => 1 + f * (w - 2), (v) => h - 3 - ((v - t.minSpeed) / span) * (h - 6)))
}

/** The times of a session's laps in the order they were driven, slower higher up (WEB-109). A lap that does not count
 *  is hollow; one past the range is an arrow at its edge. The box is the plot itself, `r` a dot's radius. */
export function drawDay(ctx: CanvasRenderingContext2D, { w, h }: Pick<CanvasSize, 'w' | 'h'>, s: SessionLaps, r = 2.5, x0 = 0, y0 = 0): void {
  const [lo, hi] = rangeOf(s), n = s.laps.length, pad = r + 3
  const X = (i: number) => x0 + pad + (i * (w - 2 * pad)) / (n - 1), Y = (t: number) => y0 + h - pad - ((Math.min(t, hi) - lo) / (hi - lo)) * (h - 2 * pad)
  const xy = new Float32Array(s.laps.flatMap((l, i) => [X(i), Y(l.timeS)]))
  ctx.strokeStyle = THEME.line
  ctx.lineWidth = 1.5
  strokePolyline(ctx, xy)
  s.laps.forEach((l, i) => {
    const x = X(i), y = Y(l.timeS), best = l.n === s.bestN, k = best ? r + 1.5 : r
    ctx.beginPath()
    if (l.timeS > hi) { ctx.moveTo(x - k, y + k); ctx.lineTo(x + k, y + k); ctx.lineTo(x, y - k); ctx.closePath() }
    else ctx.arc(x, y, k, 0, Math.PI * 2)
    ctx.fillStyle = l.off ? THEME.bg : best ? THEME.accent : THEME.dim
    ctx.strokeStyle = best ? THEME.accent : THEME.dim
    ctx.fill()
    ctx.stroke()
  })
}

/** The chart's plot margins, CSS px: the session view's. */
export const M = { l: 38, r: 10, t: 22, b: 22 }

/** Speed over the lap's distance, the reference dashed on the same fractions of the lap, and under
 *  them the Δ to it; `at` is the cursor. */
export function drawChart(ctx: CanvasRenderingContext2D, { w, h }: CanvasSize, lap: LapTrace, ref: LapTrace | null, at: number | null, pins: readonly number[] = []): void {
  const x0 = M.l, x1 = w - M.r, bottom = h - M.b
  const strip = ref ? Math.round((bottom - M.t) * 0.28) : 0, y1 = bottom - (strip ? strip + 8 : 0)
  if (x1 - x0 < 20 || y1 - M.t < 20) return
  const ink = inkOf(ctx.canvas), KMH = U.kmh, len = lap.lengthM * U.m
  const step = 10 * Math.max(1, Math.round(niceStep((lap.maxSpeed - lap.minSpeed) * KMH, 5) / 10))
  const lo = Math.floor((Math.min(lap.minSpeed, ref?.minSpeed ?? Infinity) * KMH) / step) * step
  const hi = Math.max(lo + step, Math.ceil((Math.max(lap.maxSpeed, ref?.maxSpeed ?? 0) * KMH) / step) * step)
  const X = (f: number) => x0 + f * (x1 - x0), Y = (v: number) => y1 - ((v * KMH - lo) / (hi - lo)) * (y1 - M.t)
  ctx.font = FONT
  ctx.lineWidth = 1
  ctx.strokeStyle = ink.hair
  ctx.fillStyle = ink.fg3
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  for (let v = lo; v <= hi; v += step) {
    const y = Math.round(Y(v / KMH)) + 0.5
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.lineTo(x1, y)
    ctx.stroke()
    figures(ctx, String(v), x0 - 7, y, 'right')
  }
  ctx.textAlign = 'left'
  ctx.fillText(U.speed, 4, 9)
  ctx.textAlign = 'center'
  const ds = niceStep(len, Math.max(3, (x1 - x0) / 110))
  for (let d = 0; d <= len; d += ds) ctx.fillText(d ? String(d) : `0 ${U.dist}`, X(d / len), h - 10)
  if (ref) {
    ctx.strokeStyle = ink.slots[1]!
    ctx.lineWidth = 1.75
    ctx.lineCap = 'butt'
    ctx.setLineDash([6, 3])
    strokePolyline(ctx, curve(ref.speed, X, Y))
    ctx.setLineDash([])
  }
  const own = curve(lap.speed, X, Y)
  glow(ctx, { y: M.t, h: y1 - M.t }, ink.slots[0]!, own)
  ctx.lineCap = 'round'
  ctx.strokeStyle = ink.slots[0]!
  ctx.lineWidth = 2.5
  strokePolyline(ctx, own)
  for (const f of pins) pin(ctx, X(f), Y(atFraction(lap.speed, f)))

  let D: ((d: number) => number) | null = null
  const delta = ref ? deltaTo(lap, ref) : null
  if (delta) {
    const top = bottom - strip, a = Math.min(0, ...delta), b = Math.max(0, ...delta), span = Math.max(0.05, b - a)
    D = (d) => top + 3 + ((b - d) / span) * (strip - 6)
    const z = D(0), xy = curve(delta, X, D)
    fillDelta(ctx, { x0, x1 }, { y: top, h: strip }, ink, xy, z)
    // Above the zero line the lap is behind, below it ahead.
    for (const [c, y, hh] of [[ink.loss, top, z - top], [ink.gain, z, bottom - z]] as const) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x0, y, x1 - x0, hh)
      ctx.clip()
      ctx.strokeStyle = c
      ctx.lineWidth = 2
      strokePolyline(ctx, xy)
      ctx.restore()
    }
    ctx.strokeStyle = ink.hair2
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x0, z)
    ctx.lineTo(x1, z)
    ctx.stroke()
    ctx.textAlign = 'right'
    ctx.fillText('Δ s', x0 - 6, z)
  }

  if (at === null) return
  const x = X(at), v = atFraction(lap.speed, at)
  ctx.strokeStyle = ink.fg
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x, M.t)
  ctx.lineTo(x, bottom)
  ctx.stroke()
  ctx.fillStyle = ink.slots[0]!
  ctx.strokeStyle = ink.bg
  ctx.lineWidth = 2
  for (const y of [Y(v), ...(D ? [D(atFraction(delta!, at))] : [])]) {
    ctx.beginPath()
    ctx.arc(x, y, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.font = BOLD
  ctx.fillStyle = ink.fg
  figures(ctx, readout(lap, ref, at), x1, 9, 'right')
}

/** The cursor in words: the chart's readout and its spoken value. */
export function readout(lap: LapTrace, ref: LapTrace | null, at: number): string {
  const v = `${metres(at * lap.lengthM)} · ${kmh(atFraction(lap.speed, at))}`
  if (!ref) return `${v} ${U.speed}`
  return `${v} vs ${kmh(atFraction(ref.speed, at))} ${U.speed} · Δ ${gap(atFraction(lap.t, at) - atFraction(ref.t, at))}`
}
