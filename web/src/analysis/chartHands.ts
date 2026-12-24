// WEB-169: what the desktop's charts say under the lines, and how several laps are laid over each other: the port of
// studio/chart_stats.py (window_stat, interval_stats, the slope floor), of plots_view.py's two readout lines, series colours and
// curve names, and of lap_table.py's cap on a selection. Pure, no DOM. fixtures/chart_hands.json (dump_chart_hands.py) holds
// every figure and word to the desktop's own widgets. Speeds here are in the display's unit already.
//
// A lap is read on the desktop's grid (Session.delta: 400 points along the best lap's metres, through the lap's warp); the web's
// chart is drawn along the lap's OWN metres, so app/chartHands.ts takes a place on it to the grid (`place`) before it asks.

import { lapTime } from '../app/format'
import type { Lap, Session } from '../contracts'
import { type Cols, type Warp, bestLap, cols, isReal, warpToBest } from './compare'
import { lapDelta } from './delta'
import { pyFixed } from './ideal'
import { interpAt } from './lag'

export const STATS = ['current', 'min', 'max', 'mean', 'range', 'delta'] as const
export type Stat = (typeof STATS)[number]
export const STAT_SHORT: Record<Stat, string> = { current: 'value', min: 'min', max: 'max', mean: 'mean', range: 'range', delta: 'delta' }
export const STAT_LABELS: Record<Stat, string> = {
  current: 'the value under the playhead',
  min: 'minimum over the visible range',
  max: 'maximum over the visible range',
  mean: 'mean over the visible range',
  range: 'range (max − min) over the visible range',
  delta: 'delta (last − first) over the visible range',
}
export const STAT_TIP = 'Which statistic the readout shows for each channel, over the x-range currently VISIBLE on the charts:\n' +
  STATS.map((s) => `  · ${STAT_SHORT[s]} — ${STAT_LABELS[s]}`).join('\n') +
  '\nRange and delta are not the same number: through one corner, range is the whole entry-to-apex drop and delta is only what you never got back.'
/** chart_stats: a slope over less than this is mostly the GPS's own noise, and is not printed. */
export const SLOPE_MIN_S = 1
const SPEED_SIGMA_KMH = 0.62
export const readoutTip = (unit: string, perKmh: number): string =>
  'Chart readout. The left half is the statistic chosen beside it, over the x-range currently VISIBLE — zoom or pan and it follows. ' +
  'Press D to drop a datum (second) cursor: the right half then reports the interval between the two cursors — elapsed time, distance, ' +
  'the value at each end, their difference, the mean, the min, the max and the rate of change. Press N to walk the biggest Δ losses of ' +
  `the lap, worst first.\n\nslope needs ≥ ${SLOPE_MIN_S.toFixed(1)} s between the cursors. The GPS is 10 Hz and its speed noise is ` +
  `±${pyFixed(SPEED_SIGMA_KMH * perKmh, 2)} ${unit}, so a shorter interval reports mostly that noise — 10% of the value at 1.0 s, 20% at 0.5 s, and over half of it one sample apart.`

type Num = ArrayLike<number>
const at = (x: number, xs: Num, ys: Num): number => interpAt(x, xs, ys, { j: 0 })

/** The stretch [x0, x1] of a curve: its two ends (read off the line unless given) and every sample between them. */
function stretch(xs: Num, ys: Num, x0: number, x1: number, y0 = at(x0, xs, ys), y1 = at(x1, xs, ys)): { x: number[]; y: number[] } {
  const x = [x0], y = [y0]
  for (let i = 0; i < xs.length; i++) if (xs[i]! >= x0 && xs[i]! <= x1) { x.push(xs[i]!); y.push(ys[i]!) }
  x.push(x1)
  y.push(y1)
  return { x, y }
}
/** The mean along x, not over the samples. */
function meanOf({ x, y }: { x: number[]; y: number[] }): number {
  let s = 0
  for (let i = 1; i < x.length; i++) s += ((x[i]! - x[i - 1]!) * (y[i]! + y[i - 1]!)) / 2
  return s / (x[x.length - 1]! - x[0]!)
}

/** chart_stats.window_stat; `current` is not a reduction and is the caller's. */
export function windowStat(xs: Num, ys: Num, x0: number, x1: number, stat: Exclude<Stat, 'current'>): number | null {
  const n = xs.length
  if (n < 2 || !(x1 > x0)) return null
  const lo = Math.max(x0, xs[0]!), hi = Math.min(x1, xs[n - 1]!)
  if (hi <= lo) return null
  const s = stretch(xs, ys, lo, hi), { y } = s
  if (stat === 'mean') return meanOf(s)
  if (stat === 'delta') return y[y.length - 1]! - y[0]!
  const min = Math.min(...y), max = Math.max(...y)
  return stat === 'min' ? min : stat === 'max' ? max : max - min
}

export interface Interval { dt: number; dd: number; y0: number; y1: number; mean: number; min: number; max: number; slope: number | null }
/** chart_stats.interval_stats between two places, in either order; `ya`, `yb`: the channel's own value at each. */
export function interval(xs: Num, ys: Num, xa: number, xb: number, dt: number, dd: number, ya: number, yb: number): Interval | null {
  if (xs.length < 2 || xa === xb) return null
  if (xa > xb) [xa, xb, ya, yb] = [xb, xa, yb, ya]
  const s = stretch(xs, ys, xa, xb, ya, yb), { x, y } = s
  let slope: number | null = null
  if (dt >= SLOPE_MIN_S) { // least squares over every sample, on time laid evenly along the stretch
    const k = dt / (xb - xa), n = x.length
    let mt = 0, my = 0, tt = 0, ty = 0
    for (let i = 0; i < n; i++) { mt += ((x[i]! - xa) * k) / n; my += y[i]! / n }
    for (let i = 0; i < n; i++) { const t = (x[i]! - xa) * k - mt; tt += t * t; ty += t * (y[i]! - my) }
    slope = tt > 0 ? ty / tt : null
  }
  return { dt, dd, y0: ya, y1: yb, mean: meanOf(s), min: Math.min(...y), max: Math.max(...y), slope }
}

/** Lap `n` on the desktop's grid: metres along the best lap, its speed (the display's unit), seconds since its start and Δ to the best. */
export interface Curves { x: Float64Array; speed: Float64Array; elapsed: Float64Array; delta: Float64Array; c: Cols; w: Warp | null }
export function curves(s: Session, lap: Lap, perMs: number): Curves | null {
  const best = bestLap(s), c = cols(s, lap), bc = best && cols(s, best), d = best && lapDelta(s, lap.n, best.n)
  if (!c || !bc || !d) return null
  const total = bc.dist[bc.dist.length - 1]!, w = lap === best ? null : warpToBest(s, lap, best), g = { j: 0 }
  // the Δ less the best lap's own clock is the lap's clock, on any grid
  return {
    x: d.dist, speed: d.speed.map((v) => v * perMs), delta: d.deltaS, c, w,
    elapsed: d.deltaS.map((v, i) => v + interpAt((i / (d.dist.length - 1)) * total, bc.dist, bc.elapsed, g)),
  }
}
/** The same lap on the desktop's time axis (Session.delta, x_mode 'time'): along its own clock instead of the best lap's metres. */
export const onClock = (k: Curves): Curves => ({ ...k, x: k.elapsed })
/** The choice of axis (plots_view.x_mode_combo), its hover (CentralView) and a place on it as it is printed (PlotsView._fmt_x). */
export const AXES = ['x: distance', 'x: time'] as const
export const AXIS_TIP = 'Chart x-axis: DISTANCE around the lap (the same corner lines up across laps) or TIME into the lap (matches the video clock).'
export const fmtClock = (t: number): string => `${pyFixed(t, 2)} s`
/** A lap's own metres (from its first fix) and its clock, the two ways: how the time axis is laid. */
export interface Clock { d: number[]; t: number[] }
export function clockOf(s: Session, l: Lap, before: number): Clock {
  const d: number[] = [], t: number[] = [], d0 = s.dist[l.startIdx]!
  if (before > 0 && s.t[l.startIdx]! > l.startT) { d.push(-before); t.push(0) } // the line itself, ahead of the first fix
  for (let i = l.startIdx; i <= l.endIdx; i++) { d.push(s.dist[i]! - d0); t.push(s.t[i]! - l.startT) }
  const end = l.distanceM - before
  if (end > d[d.length - 1]! && l.timeS > t[t.length - 1]!) { d.push(end); t.push(l.timeS) }
  return { d, t }
}
export const secsAt = (c: Clock, metres: number): number => at(metres, c.d, c.t)
export const metresAt = (c: Clock, secs: number): number => at(secs, c.t, c.d)
/** TimelineController.plot_x_at_media_time: metres into the lap itself → its place on the grid. */
export function place(k: Curves, own: number): number {
  if (isReal(k.w)) return at(own, k.w!.lap, k.w!.best)
  return (own / k.c.dist[k.c.dist.length - 1]!) * k.x[k.x.length - 1]!
}
/** Metres into the lap at `t` seconds into it. */
export const ownAt = (k: Curves, t: number): number => at(t, k.c.elapsed, k.c.dist)
/** Seconds into the lap, and Δ, at a place of the grid. */
export const clockAt = (k: Curves, x: number): number => at(x, k.x, k.elapsed)
export const deltaOn = (k: Curves, delta: Num, xa: number, xb: number): number => at(Math.max(xa, xb), k.x, delta) - at(Math.min(xa, xb), k.x, delta)

// ---- the words ---------------------------------------------------------------------------------------------------------
const MINUS = '−'
/** _signal.fmt_signed. */
export function signed(v: number, d: number): string {
  const t = pyFixed(Math.abs(v), d)
  return Number(t) ? (v > 0 ? '+' : MINUS) + t : t
}
const secs = (v: number | null): string => (v === null ? '—' : `${signed(Math.abs(v) < 5e-4 ? 0 : v, 3)} s`)

export interface Say { unit: string; base: string }
/** PlotsView._render_window_line, without its key hint. `win`: the two ends as they are printed, null for the whole lap. */
export function windowLine(n: number, win: [string, string] | null, stat: Stat, speed: number | null, delta: number | null, { unit, base }: Say): string {
  return `lap ${n} · window ${win ? `${win[0]} → ${win[1]}` : 'whole lap'} · ${STAT_SHORT[stat]}   speed ${speed === null ? '—' : `${pyFixed(speed, 1)} ${unit}`}   ${base} ${secs(delta)}`
}
/** PlotsView._render_datum_line: the time, the distance and the Δ; the speeds and their slope; the rest, which goes first. */
export function datumLines(iv: Interval, gained: number | null, dist: string, { unit, base }: Say): [string, string, string] {
  const slope = iv.slope === null ? `slope — needs ≥ ${SLOPE_MIN_S.toFixed(1)} s, got ${pyFixed(iv.dt, 2)} s` : `slope ${signed(iv.slope, 2)} ${unit}/s`
  return [`A→B   Δt ${pyFixed(iv.dt, 2)} s   Δd ${dist}   ${base} over it ${secs(gained)}`,
    `speed   A ${pyFixed(iv.y0, 1)} → B ${pyFixed(iv.y1, 1)} ${unit}   Δ ${signed(iv.y1 - iv.y0, 1)}   ${slope}`,
    `mean ${pyFixed(iv.mean, 1)}   min ${pyFixed(iv.min, 1)}   max ${pyFixed(iv.max, 1)}`]
}
export const NO_DATUM = 'no datum: the playhead is not inside one of the plotted laps'
export const DATUM_ALONE = 'A dropped — the playhead is not inside a plotted lap'
export const datumBorn = (where: string): string => `A dropped at ${where} — scrub the cursor away from it, or drag A, to measure the interval`

// ---- several laps ------------------------------------------------------------------------------------------------------
/** lap_table.MAX_COMPARE_LAPS. */
export const MAX_LAPS = 6
/** theme.CHART_SERIES and plots_view.SERIES_DASH: the colour of a place in the drawing order and its dash (in line widths), so that a
 *  curve is told from the next without its colour. The first is the selected lap's. */
export const SERIES = ['#FFB21E', '#5BC8E0', '#B794F6', '#7FA8F5', '#E89B6B', '#9FD66B']
export const DASH = [[], [5, 3], [1, 2], [5, 2, 1, 2], [2, 2], [1, 2, 1, 2, 5, 2]]
/** PlotsView._curve_label: on provisional timing no lap number is called the best. */
export function curveName(l: Lap, best: number | null, provisional: boolean): string {
  const isBest = l.n === best
  return isBest && provisional ? `best lap ${lapTime(l.timeS)}` : `lap ${l.n} ${lapTime(l.timeS)}${isBest ? ' · best' : ''}`
}
/** LapTable._capped_selection: the fastest MAX_LAPS, equal ones by number. `keep` (the selected lap: the video and the clock are its)
 *  stays whatever its time. */
export function capped(laps: readonly Lap[], keep: number | null): number[] {
  if (laps.length <= MAX_LAPS) return laps.map((l) => l.n)
  return [...laps].sort((a, b) => Number(b.n === keep) - Number(a.n === keep) || a.timeS - b.timeS || a.n - b.n).slice(0, MAX_LAPS).map((l) => l.n).sort((a, b) => a - b)
}
/** lap_table.cap_notice; where the selected lap stayed though it is not among the fastest, the web says so. */
export function capNotice(laps: readonly Lap[], kept: readonly number[]): string {
  const all = capped(laps, null).join() === kept.join()
  return `The charts overlay at most ${MAX_LAPS} laps — showing the ${all ? `${kept.length} fastest` : `selected lap and the ${kept.length - 1} fastest`} of ${laps.length} selected: laps ${kept.join(', ')}`
}

// ---- the window (the web's own arithmetic: on the desktop it is pyqtgraph's) ----------------------------------------------
/** No closer than this many metres: about two samples of a kart at speed. */
export const MIN_SPAN_M = 20
/** The same on the time axis. */
export const MIN_SPAN_S = 1
/** [lo, hi] held inside a lap of `whole` metres, no closer than MIN_SPAN_M; null once it is all of the lap. */
export function held(lo: number, hi: number, whole: number, least = MIN_SPAN_M): [number, number] | null {
  const span = Math.max(Math.min(least, whole), hi - lo)
  if (!(span < 0.999 * whole)) return null
  lo = Math.min(whole - span, Math.max(0, (lo + hi - span) / 2))
  return [lo, lo + span]
}
/** The window `factor` times closer, the place `about` staying where it is on the screen. */
export const zoomed = ([lo, hi]: readonly [number, number], factor: number, about: number, whole: number, least = MIN_SPAN_M): [number, number] | null => {
  const span = Math.max(Math.min(least, whole), (hi - lo) / factor), f = (about - lo) / (hi - lo)
  return held(about - f * span, about + (1 - f) * span, whole, least)
}
