// WEB-59: the track map's coloured line — the part the first paint needs. The desktop paints the
// current lap's line by a channel (map_view._RAINBOW_ORDER), "speed" by default, quantized into
// MAP_RAINBOW_N = 16 buckets on the behind → mid → ahead ramp (theme.rainbow_colors). This module
// is the ramp, the bucketing and the Speed channel (studio/map_render.py: bucketize, _seg_buckets,
// rainbow_channel("speed")); the other channels are ./mapLineModes.ts, in the map-line chunk.
// Pure, typed arrays, no DOM.
//
// THE POINTS are the desktop's lap columns (Session.lap_channels): the interpolated start crossing,
// the raw fixes [startIdx, endIdx), the interpolated finish crossing — ./delta.ts lapColumnsOf
// rebuilds their odometer, elapsed time and speed; their x/y are placed here along the two
// crossing chords. A segment takes the mean of its two ends; a segment across a GPS dropout
// (Δt > GAP_TIME_S) is not painted.

import type { Lap, Session } from '../contracts'
import { lapColumnsOf } from './delta'

export const RAINBOW_N = 16                        // theme.MAP_RAINBOW_N
export const GAP_TIME_S = 0.35                     // gapfill.GAP_TIME_S
/** theme._PALETTES[standard]: behind, data_mid, ahead (the ramp's three anchors). */
export const RAMP_ANCHORS = ['#E8746B', '#EFE45A', '#5DD6A0'] as const

/** Python's round(): half to even (an exact .5 only). */
export function pyRound(x: number): number {
  const r = Math.round(x)
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r
}

/** theme.rainbow_colors(n): `n` '#RRGGBB' low → high along the three anchors. */
export function rainbowColors(n: number = RAINBOW_N): string[] {
  const a = RAMP_ANCHORS.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)))
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (a.length - 1)
    const k = Math.min(Math.trunc(t), a.length - 2)
    const f = t - k
    const p = a[k]!, q = a[k + 1]!
    out.push('#' + [0, 1, 2].map((c) => pyRound(p[c]! + (q[c]! - p[c]!) * f).toString(16).toUpperCase().padStart(2, '0')).join(''))
  }
  return out
}

/** map_render.bucketize: ids 0..n-1 over [lo, hi] (default: the finite min / max), -1 for a
 *  non-finite value, the middle bucket for a degenerate range. Returns the ids and the limits. */
export function bucketize(v: Float64Array, n: number, lo?: number, hi?: number): { ids: Int8Array; lo: number; hi: number } {
  const ids = new Int8Array(v.length).fill(-1)
  let mn = Infinity, mx = -Infinity
  for (const x of v) if (Number.isFinite(x)) { if (x < mn) mn = x; if (x > mx) mx = x }
  if (mn === Infinity) return { ids, lo: NaN, hi: NaN }
  const l = lo ?? mn, h = hi ?? mx
  for (let i = 0; i < v.length; i++) {
    const x = v[i]!
    if (!Number.isFinite(x)) continue
    ids[i] = h <= l ? (n - 1) >> 1 : Math.min(n - 1, Math.max(0, Math.floor(((x - l) / (h - l)) * n)))
  }
  return { ids, lo: l, hi: h }
}

/** map_render._seg_buckets' values: the endpoint mean, NaN across a dropout. */
export function segValues(t: ArrayLike<number>, v: ArrayLike<number>): Float64Array {
  const out = new Float64Array(Math.max(0, v.length - 1))
  for (let i = 0; i < out.length; i++) out[i] = t[i + 1]! - t[i]! > GAP_TIME_S ? NaN : 0.5 * (v[i]! + v[i + 1]!)
  return out
}

/** One lap's points as the desktop's map draws them: local metres, elapsed s, odometer m, m/s. */
export interface LapLine { x: Float64Array; y: Float64Array; t: Float64Array; dist: Float64Array; speed: Float64Array }

export function lapLine(s: Session, lap: Lap): LapLine | null {
  const c = lapColumnsOf(s, lap)
  if (!c || c.dist.length < 2) return null
  const n = c.dist.length, a = lap.startIdx, b = lap.endIdx
  const x = new Float64Array(n), y = new Float64Array(n)
  // A crossing sits on the chord between the fixes either side, `cap` metres from the inner one.
  const along = (i: number, j: number, m: number, k: number) => {
    const dx = s.x[j]! - s.x[i]!, dy = s.y[j]! - s.y[i]!, L = Math.hypot(dx, dy)
    const f = L > 0 ? m / L : 0
    x[k] = s.x[i]! + dx * f
    y[k] = s.y[i]! + dy * f
  }
  const e = s.lapEdges!, q = s.laps.indexOf(lap)
  if (a > 0) along(a, a - 1, e[4 * q]!, 0)
  else { x[0] = s.x[a]!; y[0] = s.y[a]! }
  for (let j = 0; j < n - 2; j++) { x[1 + j] = s.x[a + j]!; y[1 + j] = s.y[a + j]! }
  if (b < s.x.length && b > a) along(b - 1, b, e[4 * q + 1]!, n - 1)
  else { x[n - 1] = s.x[Math.min(b, s.x.length - 1)]!; y[n - 1] = s.y[Math.min(b, s.x.length - 1)]! }
  return { x, y, t: c.elapsed, dist: c.dist, speed: c.speed }
}

/** A channel painted: per-segment values and buckets, the limits, the legend's two ends. */
export interface Painted { kind: 'painted'; seg: Float64Array; ids: Int8Array; lo: number; hi: number; loText: string; hiText: string
  /** WEB-60 (Elevation): the legend's short pair for a narrow map, and its tooltip. */
  short?: [string, string]; tip?: string }
/** map_render's no-gradient answer: one legend line, the plain line drawn. */
export interface Hint { kind: 'hint'; text: string }
export type LineColour = Painted | Hint

/** map_render._flat_hint. */
export const flatHint = (channel: string, value: string): Hint =>
  ({ kind: 'hint', text: `${channel} is ${value} for this whole lap — no gradient` })

export function painted(t: ArrayLike<number>, vals: ArrayLike<number>, loText: string, hiText: string, lo?: number, hi?: number): Painted {
  const seg = segValues(t, vals)
  const b = bucketize(seg, RAINBOW_N, lo, hi)
  return { kind: 'painted', seg, ids: b.ids, lo: b.lo, hi: b.hi, loText, hiText }
}

/** f"{x:.0f}": Python rounds an exact half to even. */
const fixed0 = (x: number) => String(pyRound(x))

/** rainbow_channel("speed"): km/h (or `unit`, `k` of it to the km/h, as the desktop's convert_speed), the lap's own min → max; null where it cannot be drawn. */
export function speedColour(line: LapLine, unit = 'km/h', k = 1): LineColour | null {
  const kmh = Float64Array.from(line.speed, (v) => v * 3.6 * k)
  let mn = Infinity, mx = -Infinity
  for (const v of kmh) if (!Number.isNaN(v)) { if (v < mn) mn = v; if (v > mx) mx = v }
  if (mn === Infinity) return null
  const lo = fixed0(mn), hi = fixed0(mx)
  if (lo === hi) return flatHint('speed', `${hi} ${unit}`)
  return painted(line.t, kmh, lo, `${hi} ${unit}`)
}
