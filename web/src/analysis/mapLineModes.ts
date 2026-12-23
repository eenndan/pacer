// WEB-59: the map line's other channels (studio/map_render.py rainbow_channel), in the map-line
// chunk: Δ to best, Δ rate, Grip (est), Pedal (est) and Elevation (WEB-60). Speed and the ramp are
// ./mapLine.ts, in the boot.
// Pure, typed arrays, no DOM.
//
// Δ and Δ rate are fed from ONE Δ curve, as on the desktop (map_view._build_rainbow): ./delta.ts
// lapDelta on the reference's 400-point grid, read at each point's place on that grid — through
// the lap's corner warp where the Δ itself reads through one (Session.lap_distance_on_baseline /
// the baseline's total), else the lap's own fraction. Pedal paints the speed chart's
// Brake/Throttle band (driving.brake_throttle_intensity) on the lap's columns, with the session's
// brake threshold (Session.thetaB, which the worker's late message settles).
//
// WEB-60: Grip paints DrivingChannels.lap_grip_utilization — hypot(lat, long) read off the g-meter
// BY LABEL at the lap's own telemetry times, over the session's grip envelope, clipped at 1.2 —
// negated on the fixed [−1.2, 0]. The envelope is driving.grip_envelope as the Stats CORNERS grip
// column computes it (statsTables.gripCells, WEB-39), recomputed here per g-meter because that
// function keeps it inline. Elevation paints Session.lap_elevation_channel — the core's lap points'
// altitude: the smoothed fixes, and at each crossing the core's own blend of the two fixes either
// side (geometry Interpolate, its ratio recovered from the crossing time) — on the lap's own range,
// with map_view._build_rainbow's legend wording.

import type { Lap, Session } from '../contracts'
import { boxcar, brakeFragments, MIN_BRAKE_S, MOVING_KMH, SMOOTH_S, speedLongG, win } from './channels'
import { DELTA_S_GRID, lapDelta } from './delta'
import { interp } from './lag'
import { flatHint, painted, pyRound, type LapLine, type LineColour } from './mapLine'

export type LineMode = 'off' | 'speed' | 'delta' | 'delta_rate' | 'grip' | 'brake_throttle' | 'elevation'

export const DELTA_FLAT_EPS_S = 0.005
export const DELTA_BEST_LAP_HINT = 'this is your best lap — no delta'
export const RATE_WINDOW_S = 0.4
export const RATE_FLAT_EPS_SS = 0.005
export const RATE_SCALE_PCTL = 98.0
export const THROTTLE_ENV_G = 0.5                   // driving.THROTTLE_ENV_G
export const GRIP_UTIL_DISPLAY_MAX = 1.2            // map_render.GRIP_UTIL_DISPLAY_MAX
export const GRIP_UTIL_CLIP = 1.2                   // driving.GRIP_UTIL_CLIP
export const GRIP_ENV_PCT = 98.0, GRIP_ENV_FLOOR = 0.3   // driving.GRIP_ENV_PCT / GRIP_ENV_FLOOR
/** map_view's Elevation legend: what the ramp is and what nobody measured about it. */
export const ELEVATION_SOURCE = 'GPS altitude', ELEVATION_NOISE = 'noise not measured'
export const ELEVATION_SOURCE_SHORT = 'GPS', ELEVATION_NOISE_SHORT = '±?'
export const ELEVATION_LEGEND_TIP = 'Elevation is the GPS receiver\'s altitude, relative to this lap\'s ' +
  'lowest point. Its noise is not measured on this recording: on two other recordings its within-lap ' +
  'wander measured 0.57 m and 2.40 m (median), so a rise of a few metres may be mostly noise.'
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

type GMeter = NonNullable<Session['g']>
const envelopes = new WeakMap<GMeter, number>()

/** DrivingChannels._grip_envelope: the p98 of hypot(long, lat) over the moving samples, floored —
 *  the three series paired at one index on the g grid (a GPS meter has no long_g_gps: its
 *  longitudinal is then speed_long_g of the trace speed on the g grid). Cached per meter. */
export function gripEnvelope(s: Session, g: GMeter): number {
  const got = envelopes.get(g)
  if (got !== undefined) return got
  const speed = interp(g.t, s.t, Float64Array.from(s.speed, (v) => v * 3.6))
  const lc = g.source === 'gps' && g.t.length >= 2 ? speedLongG(speed, g.t) : g.long
  const m = Math.min(lc.length, g.lat.length, speed.length)
  let env = GRIP_ENV_FLOOR
  if (m) {
    const all = new Float64Array(m), mag: number[] = []
    for (let i = 0; i < m; i++) { const v = Math.hypot(lc[i]!, g.lat[i]!); all[i] = v; if (speed[i]! > MOVING_KMH) mag.push(v) }
    env = Math.max(percentile(mag.length ? Float64Array.from(mag) : all, GRIP_ENV_PCT), GRIP_ENV_FLOOR)
  }
  envelopes.set(g, env)
  return env
}

/** The lap's points on the telemetry axis (Session._lap_columns' times): the start crossing, the
 *  fixes [startIdx, endIdx), the finish crossing. */
export function lapTimes(s: Session, lap: Lap, n: number): Float64Array {
  const t = new Float64Array(n)
  t[0] = lap.startT
  for (let j = 1; j < n - 1; j++) t[j] = s.t[lap.startIdx + j - 1]!
  t[n - 1] = lap.endT
  return t
}

/** DrivingChannels.lap_grip_utilization on the lap's points, or null without a g signal. */
export function gripPoints(s: Session, lap: Lap, line: LapLine): Float64Array | null {
  const g = s.g
  const n = line.t.length
  if (!g || !g.t.length || n < 2) return null
  const t = lapTimes(s, lap, n)
  const lg = interp(t, g.t, g.long), la = interp(t, g.t, g.lat)
  const env = Math.max(gripEnvelope(s, g), GRIP_ENV_FLOOR)
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const a = la[i]!, b = lg[i]!
    out[i] = Number.isFinite(a) && Number.isFinite(b) ? Math.min(Math.max(Math.hypot(a, b) / env, 0), GRIP_UTIL_CLIP) : NaN
  }
  return out
}

/** Session.lap_elevation_channel: the altitude of the core's lap points, or null (an older cached
 *  Session carries none). A crossing is the core's Interpolate(first, second, r) of the fixes either
 *  side, r the crossing's place in their time span (the core blends the time by the same r). */
export function elevationPoints(s: Session, lap: Lap, line: LapLine): Float64Array | null {
  const alt = s.alt
  const n = line.t.length
  if (!alt || alt.length !== s.t.length || n < 2) return null
  const a = lap.startIdx, b = lap.endIdx
  const out = new Float64Array(n)
  const blend = (i: number, j: number, at: number) => {
    const r = (at - s.t[i]!) / (s.t[j]! - s.t[i]!)
    return Number.isFinite(r) ? alt[i]! * (1 - r) + alt[j]! * r : alt[j]!
  }
  out[0] = a > 0 ? blend(a - 1, a, lap.startT) : alt[a]!
  for (let j = 0; j < n - 2; j++) out[1 + j] = alt[a + j]!
  const last = Math.min(b, alt.length - 1)
  out[n - 1] = b < alt.length && b > a ? blend(b - 1, b, lap.endT) : alt[last]!
  return out
}

function elevationColour(t: Float64Array, e: Float64Array): LineColour | null {
  let mn = Infinity, mx = -Infinity
  for (const v of e) if (!Number.isNaN(v)) { if (v < mn) mn = v; if (v > mx) mx = v }
  if (mn === Infinity) return null
  const rise = `+${pyRound(mx - mn)} m`
  // a rise under half a metre is GPS noise, not relief (map_render, MAP-10)
  if (rise === '+0 m') return flatHint('elevation', 'flat')
  return {
    ...painted(t, e, `${ELEVATION_SOURCE}: lowest`, `${rise} · ${ELEVATION_NOISE}`),
    short: [`${ELEVATION_SOURCE_SHORT}: lowest`, `${rise} ${ELEVATION_NOISE_SHORT}`], tip: ELEVATION_LEGEND_TIP,
  }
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
  if (mode === 'grip') {
    const u = gripPoints(s, lap, line)
    if (!u) return null
    return painted(line.t, u.map((v) => -v), 'committed', 'unused (est)', -GRIP_UTIL_DISPLAY_MAX, 0)
  }
  if (mode === 'elevation') {
    const e = elevationPoints(s, lap, line)
    return e ? elevationColour(line.t, e) : null
  }
  return null
}
