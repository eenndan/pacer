// The brake and coast channels (WEB-33): the TypeScript port of studio/driving.py's detectors as
// studio/driving_channels.py feeds them — the session brake threshold (`thresholds`), each lap's
// brake events (`lap_brake_events`), its on-the-brakes indicator (`lap_brake_on`) and its coasting
// spans (`lap_coasting_spans`). Pure numpy-shaped arithmetic, no DOM, no core.
//
// THE UNIT IS g, AS ON THE DESKTOP. Every threshold here (BRAKE_G_FLOOR, COAST_DRAG_MIN, …) is set
// in g and the series is d|v|/dt / G, so the comparisons are the desktop's to the bit; m/s² would
// move a sample that sits on a threshold. Nothing here is displayed.
//
// TWO GRIDS, as the desktop has them (the FOUR SERIES block in driving_channels.py): the threshold
// is measured on the g-meter's 50 Hz grid (np.arange over the ACCL stamps — or over the GPS times
// when there is no IMU), the speed joined onto it BY LABEL; the per-lap detectors run on the lap's
// own ~10 Hz grid. WEB-36: a refused accelerometer (gmeter.axis_check, the cross-check) puts the
// meter on the GPS grid instead, and index.ts then hands no ACCL stamps here (./gmeter.ts).
// The threshold is floored at BRAKE_G_FLOOR, which absorbs that difference on every recording
// measured (driving_channels.thresholds' docstring); the grip, pedal-band, a_max and brake-point
// channels are not ported (nothing on the web reads them).

import { boxcar as npBoxcar, diff, median, percentile } from './np'
import { interp } from './lag'
import { fma } from '../demux/gpmf'
import type { Alignment, CornerAnalysis, SessionCorners } from './corners'

export const G = 9.80665              // _signal.G
export const MAX_LONG_G = 2.0         // _signal.MAX_LONG_G
export const OUTPUT_HZ = 50.0         // gmeter.OUTPUT_HZ
export const SMOOTH_S = 0.10          // driving.SMOOTH_S
export const BRAKE_G_FLOOR = 0.16
export const BRAKE_G_CEIL = 0.30
export const BRAKE_ADAPT_PCT = 25.0
export const BRAKE_SAMPLE_FLOOR = 0.05
export const RELEASE_RATIO = 0.35
export const MIN_BRAKE_S = 0.25
export const COAST_DRAG_MIN = 0.03
export const COAST_SMOOTH_S = 0.50
export const MIN_COAST_S = 0.25
export const MOVING_KMH = 14.4
export const MERGE_TROUGH_GAP_M = 25.0
export const MERGE_ACCEL_G = 0.50
export const MERGE_GATE_S = 0.30
export const CORNER_LEAD_M = 40.0

export interface BrakeEvent { onsetDist: number; onsetTime: number; peakDecel: number; duration: number }
export interface CoastSpan { startDist: number; endDist: number; duration: number; i0: number; i1: number }
export interface LapChannels { events: BrakeEvent[]; on: Float64Array; coasts: CoastSpan[] }

/** _signal.boxcar: a no-op for w < 2 or fewer than 2 samples, the window clamped to the length. */
export function boxcar(a: Float64Array, w: number): Float64Array {
  if (w < 2 || a.length < 2) return a
  return npBoxcar(a, Math.min(w, a.length))
}

/** np.gradient(f, x), numpy's uniform-spacing branch included (every step bit-equal). */
function npGradient(f: Float64Array, x: Float64Array): Float64Array {
  const n = f.length
  const out = new Float64Array(n)
  const dx = diff(x)
  const uniform = dx.every((v) => v === dx[0])
  for (let i = 1; i < n - 1; i++) {
    if (uniform) { out[i] = (f[i + 1] - f[i - 1]) / (2.0 * dx[0]); continue }
    const dx1 = dx[i - 1], dx2 = dx[i]
    const a = -dx2 / (dx1 * (dx1 + dx2))
    const b = (dx2 - dx1) / (dx1 * dx2)
    const c = dx1 / (dx2 * (dx1 + dx2))
    out[i] = a * f[i - 1] + b * f[i] + c * f[i + 1]
  }
  out[0] = (f[1] - f[0]) / dx[0]
  out[n - 1] = (f[n - 1] - f[n - 2]) / dx[n - 2]
  return out
}

/** _signal.speed_long_g: clip((d|v|/dt)/G, ±MAX_LONG_G) from a km/h trace, unsmoothed; a seam's
 *  non-positive step replaced by the median positive one. */
export function speedLongG(speedKmh: ArrayLike<number>, t: ArrayLike<number>): Float64Array {
  const n = Math.min(speedKmh.length, t.length)
  if (n < 3) return new Float64Array(n)
  const v = new Float64Array(n)
  for (let i = 0; i < n; i++) v[i] = speedKmh[i] / 3.6
  let tt = Float64Array.from({ length: n }, (_, i) => t[i])
  let dt = diff(tt)
  if (dt.some((d) => d <= 0)) {
    const pos = dt.filter((d) => d > 0)
    const med = pos.length ? median(pos) : 1.0
    dt = dt.map((d) => (d <= 0 ? med : d))
    const out = new Float64Array(n)
    out[0] = tt[0]
    let c = 0
    for (let i = 1; i < n; i++) { c += dt[i - 1]; out[i] = tt[0] + c }   // tt[:1] + np.cumsum(dt)
    tt = out
  }
  const g = npGradient(v, tt)
  for (let i = 0; i < n; i++) g[i] = Math.min(Math.max(g[i] / G, -MAX_LONG_G), MAX_LONG_G)
  return g
}

/** gmeter._resample's grid: np.arange(t0, t1, 1/OUTPUT_HZ) — numpy fills start + i·(next − start),
 *  FUSED on arm64 (WEB-36: the plain product missed 2052 of 9550 points by an ulp on a GPS grid). */
export function gGrid(t0: number, t1: number): Float64Array {
  const step = 1.0 / OUTPUT_HZ
  const n = Math.max(0, Math.ceil((t1 - t0) / step))
  const delta = (t0 + step) - t0
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) out[i] = fma(i, delta, t0)
  return out
}

/** driving.derive_thresholds' theta_b over the MOVING samples of a clean long-g. */
export function deriveTheta(longG: Float64Array, speedKmh: Float64Array): number {
  const n = Math.min(longG.length, speedKmh.length)
  let moving: number[] = []
  for (let i = 0; i < n; i++) if (speedKmh[i] > MOVING_KMH) moving.push(i)
  if (!moving.length) moving = Array.from({ length: n }, (_, i) => i)
  const braking: number[] = []
  for (const i of moving) { const d = Math.max(-longG[i], 0.0); if (d > BRAKE_SAMPLE_FLOOR) braking.push(d) }
  if (!braking.length) return BRAKE_G_FLOOR
  return Math.min(Math.max(percentile(braking, BRAKE_ADAPT_PCT), BRAKE_G_FLOOR), BRAKE_G_CEIL)
}

/** DrivingChannels.thresholds: the trace's km/h speed joined BY LABEL onto the g grid (the ACCL
 *  stamps' span, else the trace's own), differentiated there. null with fewer than 2 grid points. */
export function sessionTheta(traceT: Float64Array, traceKmh: Float64Array, grid?: [number, number]): number | null {
  if (traceT.length < 2) return null
  const [t0, t1] = grid ?? [traceT[0], traceT[traceT.length - 1]]
  const gt = gGrid(t0, t1)
  if (!gt.length) return null
  const kmh = interp(gt, traceT, traceKmh)
  return deriveTheta(speedLongG(kmh, gt), kmh)
}

export function win(t: ArrayLike<number>, seconds: number): number {
  if (t.length < 3) return 1
  const dt = median(diff(t))
  return Math.max(pyRoundHalfEven(seconds / Math.max(dt, 1e-9)), 1)
}

function pyRoundHalfEven(x: number): number {
  const r = Math.round(x)
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}

/** driving._brake_fragments: Schmitt fragments (inclusive index pairs) on a smoothed long-g. */
export function brakeFragments(g: Float64Array, thetaB: number): Array<[number, number]> {
  const n = g.length, hi = thetaB, lo = thetaB * RELEASE_RATIO
  const out: Array<[number, number]> = []
  let i = 0
  while (i < n) {
    if (g[i] < -hi) {
      let j0 = i
      while (i > 0 && g[i - 1] < -lo) { j0--; i-- }
      let j1 = j0
      while (j1 + 1 < n && g[j1 + 1] < -lo) j1++
      out.push([j0, j1])
      i = j1 + 1
    } else i++
  }
  return out
}

type Raw = [number, number, number, number, number, number]   // i0, i1, onsetD, onsetT, peak, endD

/** driving.merge_brake_maneuvers. */
function mergeManeuvers(raw: Raw[], elapsed: Float64Array, gate: Float64Array,
  windows: Array<[number, number]> | null): BrakeEvent[] {
  const cornerOf = (d: number) => {
    if (!windows) return null
    for (let k = 0; k < windows.length; k++) if (windows[k][0] <= d && d <= windows[k][1]) return k
    return null
  }
  const sustained = (e: Raw) => elapsed[e[1]] - elapsed[e[0]] >= MIN_BRAKE_S
  const groups: Array<[...Raw, boolean]> = [[...raw[0], sustained(raw[0])]]
  for (const ev of raw.slice(1)) {
    const a = groups[groups.length - 1]
    let thr = false
    if (ev[0] > a[1]) {
      let mx = -Infinity
      for (let q = a[1]; q <= ev[0]; q++) if (gate[q] > mx) mx = gate[q]
      thr = mx > MERGE_ACCEL_G
    }
    const gap = ev[2] - a[5]
    const ca = cornerOf(a[2]), cb = cornerOf(ev[2])
    const block = ca !== null && cb !== null && ca !== cb
    if (!thr && gap <= MERGE_TROUGH_GAP_M && !block) {
      a[1] = ev[1]; a[4] = Math.max(a[4], ev[4]); a[5] = ev[5]
      if (!a[6] && sustained(ev)) { a[0] = ev[0]; a[2] = ev[2]; a[3] = ev[3]; a[6] = true }
    } else groups.push([...ev, sustained(ev)])
  }
  return groups.filter((g) => g[6]).map((g) => ({ onsetDist: g[2], onsetTime: g[3], peakDecel: g[4],
    duration: elapsed[g[1]] - elapsed[g[0]] }))
}

/** driving.brake_events on one lap (dist / elapsed / clean long-g aligned). */
export function brakeEvents(dist: Float64Array, elapsed: Float64Array, longG: Float64Array, thetaB: number,
  windows: Array<[number, number]> | null): BrakeEvent[] {
  const n = Math.min(dist.length, elapsed.length, longG.length)
  if (n < 2) return []
  const d = dist.subarray(0, n), e = elapsed.subarray(0, n)
  const g = boxcar(longG.subarray(0, n), win(e, SMOOTH_S))
  const raw: Raw[] = brakeFragments(g, thetaB).map(([j0, j1]) => {
    let mn = Infinity
    for (let q = j0; q <= j1; q++) if (g[q] < mn) mn = g[q]
    return [j0, j1, d[j0], e[j0], -mn, d[j1]]
  })
  if (!raw.length) return []
  return mergeManeuvers(raw, e, boxcar(g, win(e, MERGE_GATE_S)), windows)
}

/** driving.brake_on: 1 where the long-g boxcarred over COAST_SMOOTH_S is at or past −theta_b. */
export function brakeOn(elapsed: Float64Array, longG: Float64Array, thetaB: number): Float64Array {
  const n = Math.min(elapsed.length, longG.length)
  const e = elapsed.subarray(0, n)
  const g = boxcar(longG.subarray(0, n), win(e, COAST_SMOOTH_S))
  return Float64Array.from(g, (v) => (v <= -thetaB ? 1.0 : 0.0))
}

/** driving.coasting_spans (the run's sample indices kept, for the chart's band). */
export function coastingSpans(dist: Float64Array, elapsed: Float64Array, speedKmh: Float64Array,
  longG: Float64Array, thetaB: number): CoastSpan[] {
  const n = Math.min(dist.length, elapsed.length, speedKmh.length, longG.length)
  if (n < 2) return []
  const e = elapsed.subarray(0, n)
  const g = boxcar(longG.subarray(0, n), win(e, COAST_SMOOTH_S))
  const coast = (i: number) => g[i] < -COAST_DRAG_MIN && g[i] > -thetaB && speedKmh[i] > MOVING_KMH
  const out: CoastSpan[] = []
  let i = 0
  while (i < n) {
    if (coast(i)) {
      const j0 = i
      while (i + 1 < n && coast(i + 1)) i++
      const dur = e[i] - e[j0]
      if (dur >= MIN_COAST_S) out.push({ startDist: dist[j0], endDist: dist[i], duration: dur, i0: j0, i1: i })
    }
    i++
  }
  return out
}

/** driving.brake_time_on: the trapezoid of `on` over each event's samples, clipped to [from, to]. */
export function brakeTimeOn(elapsed: Float64Array, on: Float64Array, events: BrakeEvent[],
  from = -Infinity, to = Infinity): number {
  const n = Math.min(elapsed.length, on.length)
  if (n < 2 || !events.length) return 0.0
  let total = 0.0
  for (const ev of events) {
    if (ev.onsetTime + ev.duration + 1e-9 < from || ev.onsetTime - 1e-9 > to) continue
    let i0 = -1, i1 = -1
    for (let q = 0; q < n; q++) {
      if (elapsed[q] >= ev.onsetTime - 1e-9 && elapsed[q] <= ev.onsetTime + ev.duration + 1e-9) {
        if (i0 < 0) i0 = q
        i1 = q
      }
    }
    if (i0 < 0 || i1 - i0 + 1 < 2) continue
    let t = Array.from(elapsed.subarray(i0, i1 + 1)), v = Array.from(on.subarray(i0, i1 + 1))
    if (from > t[0] || to < t[t.length - 1]) {
      const a = Math.max(from, t[0]), b = Math.min(to, t[t.length - 1])
      if (!(b > a)) continue
      const cut = [a, ...t.filter((x) => x > a && x < b), b]
      v = Array.from(interp(cut, t, v)); t = cut
    }
    // np.sum(np.diff(t) * 0.5 * (v[:-1] + v[1:])): the reduction starts from the first term and
    // adds numpy's pairwise sum of the rest.
    const terms = new Float64Array(t.length - 1)
    for (let k = 0; k + 1 < t.length; k++) terms[k] = (t[k + 1] - t[k]) * 0.5 * (v[k] + v[k + 1])
    total += terms[0] + pairwiseSum(terms, 1, terms.length - 1)
  }
  return total
}

/** numpy's pairwise summation (blocks of 8 accumulators below 128 elements). */
export function pairwiseSum(a: ArrayLike<number>, lo: number, n: number): number {
  if (n < 8) {
    let s = 0.0
    for (let i = 0; i < n; i++) s += a[lo + i]
    return s
  }
  if (n <= 128) {
    const r = [a[lo], a[lo + 1], a[lo + 2], a[lo + 3], a[lo + 4], a[lo + 5], a[lo + 6], a[lo + 7]]
    let i = 8
    for (; i < n - (n % 8); i += 8) for (let k = 0; k < 8; k++) r[k] += a[lo + i + k]
    let s = ((r[0] + r[1]) + (r[2] + r[3])) + ((r[4] + r[5]) + (r[6] + r[7]))
    for (; i < n; i++) s += a[lo + i]
    return s
  }
  let n2 = n >> 1
  n2 -= n2 % 8
  return pairwiseSum(a, lo, n2) + pairwiseSum(a, lo + n2, n - n2)
}

/** One lap's three channels, as the desktop's accessors build them off `_lap_arrays` (odometer,
 *  m/s speed → km/h, seconds from the lap's first fix) and the lap's corner windows. */
export function lapChannels(dist: Float64Array, speedMs: Float64Array, elapsed: Float64Array, thetaB: number,
  windows: Array<[number, number]> | null): LapChannels | null {
  const n = Math.min(dist.length, speedMs.length, elapsed.length)
  if (n < 2) return null
  const d = dist.subarray(0, n), e = elapsed.subarray(0, n)
  const kmh = Float64Array.from(speedMs.subarray(0, n), (v) => v * 3.6)
  const g = speedLongG(kmh, e)
  return { events: brakeEvents(d, e, g, thetaB, windows), on: brakeOn(e, g, thetaB),
    coasts: coastingSpans(d, e, kmh, g, thetaB) }
}

// --- the session's channels (Session.driving over the valid laps) ------------------------------

/** corners.project_boundaries as the corner stats call it: through the lap's warp, else the
 *  normalized scale. */
export function projectOnLap(values: number[], totalRef: number, totalLap: number, align: Alignment): number[] {
  return align ? Array.from(interp(values, align[0], align[1]))
    : values.map((v) => (totalRef > 0 ? v * (totalLap / totalRef) : v))
}

/** DrivingChannels._corner_windows: the corners on this lap's odometer, widened CORNER_LEAD_M
 *  upstream; null with no corner model. */
export function cornerWindows(ca: CornerAnalysis | null, id: number, totalLap: number): Array<[number, number]> | null {
  if (!ca || !ca.list.length || !(totalLap > 0) || !(ca.totalRef > 0)) return null
  const interior = ca.list.flatMap((c) => [c.enter, c.exit])
  const p = projectOnLap(interior, ca.totalRef, totalLap, ca.aligns.get(id) ?? null)
  return ca.list.map((_, i) => [Math.max(0.0, p[2 * i] - CORNER_LEAD_M), p[2 * i + 1]])
}

export interface SessionChannels { thetaB: number; laps: Map<number, LapChannels> }

/** The threshold and each lap of `ids`' channels; null without a speed trace to measure on. */
export function sessionChannels(sc: SessionCorners, ids: number[], traceT: Float64Array, traceSpeedMs: Float64Array,
  accl?: { t: Float64Array }, held?: number): SessionChannels | null {
  const kmh = Float64Array.from(traceSpeedMs, (v) => v * 3.6)
  // gmeter.compute's have_imu: more than 10 ACCL samples (GRAV and CORI assumed beside them).
  const grid: [number, number] | undefined = accl && accl.t.length > 10 ? [accl.t[0], accl.t[accl.t.length - 1]] : undefined
  const thetaB = held ?? sessionTheta(traceT, kmh, grid)
  if (thetaB === null) return null
  const laps = new Map<number, LapChannels>()
  for (const id of ids) {
    const L = sc.arrays(id)
    if (L.d.length < 2) continue
    const ch = lapChannels(L.d, L.v, L.elapsed, thetaB, cornerWindows(sc.corners, id, L.d[L.d.length - 1]))
    if (ch) laps.set(id, ch)
  }
  return { thetaB, laps }
}
