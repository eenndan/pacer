// WEB-59: the map line's other channels (studio/map_render.py rainbow_channel), in the map-line
// chunk: Δ to best, Δ rate and Pedal (est). Speed and the ramp are ./mapLine.ts, in the boot.
// Pure, typed arrays, no DOM.
//
// Δ and Δ rate are fed from ONE Δ curve, as on the desktop (map_view._build_rainbow): ./delta.ts
// lapDelta on the reference's 400-point grid, read at each point's place on that grid — through
// the lap's corner warp where the Δ itself reads through one (Session.lap_distance_on_baseline /
// the baseline's total), else the lap's own fraction. Pedal paints the speed chart's
// Brake/Throttle band (driving.brake_throttle_intensity) on the lap's columns, with the session's
// brake threshold (Session.thetaB, which the worker's late message settles).

import type { Lap, Session } from '../contracts'
import { boxcar, brakeFragments, MIN_BRAKE_S, SMOOTH_S, speedLongG, win } from './channels'
import { DELTA_S_GRID, lapDelta } from './delta'
import { interp } from './lag'
import { flatHint, painted, type LapLine, type LineColour } from './mapLine'

export type LineMode = 'off' | 'speed' | 'delta' | 'delta_rate' | 'grip' | 'brake_throttle' | 'elevation'

export const DELTA_FLAT_EPS_S = 0.005
export const DELTA_BEST_LAP_HINT = 'this is your best lap — no delta'
export const RATE_WINDOW_S = 0.4
export const RATE_FLAT_EPS_SS = 0.005
export const RATE_SCALE_PCTL = 98.0
export const THROTTLE_ENV_G = 0.5                   // driving.THROTTLE_ENV_G
const MINUS = '−'

/** _signal.fmt_signed(x, 2, "s") behind map_render._fmt_delta's 5 ms floor. */
function fmtDelta(x: number): string {
  if (Math.abs(x) < DELTA_FLAT_EPS_S) return '0.00 s'
  const text = Math.abs(x).toFixed(2)
  return `${Math.round(x * 100) !== 0 ? (x > 0 ? '+' : MINUS) : ''}${text} s`
}

/** np.percentile(a, p) (linear), numpy's own lerp. */
export function percentile(a: Float64Array, p: number): number {
  const s = Float64Array.from(a).sort()
  const v = (p / 100) * (s.length - 1)
  const i = Math.floor(v), t = v - i
  const lo = s[i]!, hi = s[Math.min(i + 1, s.length - 1)]!
  const d = hi - lo
  return t >= 0.5 ? hi - d * (1 - t) : lo + d * t
}

/** map_render.delta_rate: a centred difference over `window` s of travel, clamped at the ends. */
export function deltaRate(t: Float64Array, d: Float64Array, window = RATE_WINDOW_S): Float64Array {
  const n = t.length, half = 0.5 * window, t0 = t[0]!, t1 = t[n - 1]!
  const lo = new Float64Array(n), hi = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    lo[i] = Math.min(Math.max(t[i]! - half, t0), t1)
    hi[i] = Math.min(Math.max(t[i]! + half, t0), t1)
  }
  const a = interp(lo, t, d), b = interp(hi, t, d)
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) { const span = hi[i]! - lo[i]!; if (span > 0) out[i] = (b[i]! - a[i]!) / span }
  return out
}

/** The lap's Δ at each of its points against lap `refN`, or null (no reference, degenerate). */
export function deltaPoints(s: Session, lap: Lap, refN: number, line: LapLine): Float64Array | null {
  const ref = s.laps.find((l) => l.n === refN)
  const got = ref ? lapDelta(s, lap.n, refN) : null
  const cum = line.dist, total = cum[cum.length - 1]!
  if (!ref || !got || !(total > 0)) return null
  const w = lap !== ref && s.corners?.refLapN === ref.n && lap.warpToBest && lap.warpToBest.best.length > 2 ? lap.warpToBest : null
  let frac: Float64Array
  if (w) {
    const base = got.dist[got.dist.length - 1]!
    frac = interp(cum, w.lap, w.best).map((v) => v / base)
  } else frac = cum.map((v) => v / total)
  return interp(frac, DELTA_S_GRID, got.deltaS)
}

function deltaColour(t: Float64Array, d: Float64Array, rate: boolean): LineColour {
  let mx = -Infinity, mn = Infinity
  for (const v of d) { if (v > mx) mx = v; if (v < mn) mn = v }
  if (mx - mn < DELTA_FLAT_EPS_S) return { kind: 'hint', text: DELTA_BEST_LAP_HINT }
  if (!rate) return painted(t, d.map((v) => -v), fmtDelta(mx), fmtDelta(mn))
  const r = deltaRate(t, d)
  const abs = r.map(Math.abs)
  let peak = 0
  for (const v of abs) if (v > peak) peak = v
  if (peak < RATE_FLAT_EPS_SS) return flatHint('gain/loss rate', `under ${(2 * RATE_FLAT_EPS_SS).toFixed(2)} s/s`)
  const scale = Math.max(percentile(abs, RATE_SCALE_PCTL), RATE_FLAT_EPS_SS)
  const txt = `${scale.toFixed(2)} s/s`
  return painted(t, r.map((v) => -v), `losing ${txt}`, `gaining ${txt}`, -scale, scale)
}

/** driving.brake_throttle_intensity: −1 over each sustained brake fragment past −θ, +g/0.5
 *  (clipped to 1) under throttle, 0 elsewhere; zeros without a threshold. */
export function pedalIntensity(elapsed: Float64Array, longG: Float64Array, thetaB: number): Float64Array {
  const n = Math.min(elapsed.length, longG.length)
  const out = new Float64Array(n)
  if (n < 1 || !(thetaB > 0)) return out
  const e = elapsed.subarray(0, n)
  const g = boxcar(longG.subarray(0, n), win(e, SMOOTH_S))
  for (let i = 0; i < n; i++) if (g[i]! > 0) out[i] = Math.min(g[i]! / THROTTLE_ENV_G, 1)
  for (const [i0, i1] of brakeFragments(g, thetaB)) {
    if (e[i1]! - e[i0]! < MIN_BRAKE_S) continue
    let first = -1, last = -1
    for (let i = i0; i <= i1; i++) if (g[i]! < -thetaB) { if (first < 0) first = i; last = i }
    for (let i = first; i <= last; i++) out[i] = -1
  }
  return out
}

/** The per-point pedal intensity on the lap's columns, or null without a threshold. */
export function pedalPoints(s: Session, line: LapLine): Float64Array | null {
  if (s.thetaB == null || !s.g) return null
  const kmh = line.speed.map((v) => v * 3.6)
  return pedalIntensity(line.t, speedLongG(kmh, line.t), s.thetaB)
}

/** rainbow_channel for the modes this chunk owns; null where the desktop draws the plain line. */
export function modeColour(mode: LineMode, s: Session, lap: Lap, refN: number | null, line: LapLine): LineColour | null {
  if (mode === 'delta' || mode === 'delta_rate') {
    const d = refN === null ? null : deltaPoints(s, lap, refN, line)
    return d ? deltaColour(line.t, d, mode === 'delta_rate') : null
  }
  if (mode === 'brake_throttle') {
    const p = pedalPoints(s, line)
    if (!p || p.length < line.t.length) return null
    if (!p.some((v) => v !== 0)) return flatHint('brake / throttle (est)', 'neutral')
    return painted(line.t, p.subarray(0, line.t.length), 'brake (est)', 'throttle (est)', -1, 1)
  }
  return null
}
