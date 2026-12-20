// The desktop's load-time signal path (studio/load.py + studio/_signal.py): the quality gate, the
// lead-in/cool-down trim and teleport/off-track cleaning, the GPS9 true-clock axis, and the
// time-aware boxcar that smooths the positions once before the lap core sees them.
// Thresholds are the desktop's, with its names; the "why" of each lives beside it there.

import type { Core } from '../core/index'
import { boxcar, diff, median, percentile } from './np'

export const MIN_START_SPEED = 3.0   // m/s: below this the car is stationary / GPS not locked
export const SPIKE_STEP = 50.0       // m: a lone fix this far from BOTH neighbours is a glitch
export const OFF_TRACK_MARGIN = 0.5  // inlier (1-99 pct) bbox widened by this fraction
export const MIN_FIX = 3             // GPS9 fix: require a 3D lock when the field is known
export const MAX_DOP = 10.0
export const GPS9_MIN_DT_S = 0.02    // a GPS9 step below this is a duplicate fix
export const GPS9_MAX_DT_S = 0.40    // ...above this the run is broken
export const SMOOTH_WINDOW = 13
export const SMOOTH_GAP_S = 1.0
export const MISSING_FIX_PERIODS = 1.5

/** The per-fix columns the pipeline carries, all one length. */
export interface Fixes {
  ms: Float64Array       // GPS stamp, ms (only its spacing is used); NaN = no stamp
  naive: Float64Array    // media clock (the payload-derived time)
  lat: Float64Array; lon: Float64Array; alt: Float64Array
  speed3d: Float64Array  // m/s, the column the desktop gates and times on
  speed2d: Float64Array
  dop: Float32Array; fix: Uint8Array
}

export function take(f: Fixes, idx: ArrayLike<number>): Fixes {
  const n = idx.length
  const pick = <T extends Float64Array | Float32Array | Uint8Array>(a: T, mk: new (n: number) => T): T => {
    const o = new mk(n)
    for (let i = 0; i < n; i++) o[i] = a[idx[i]]
    return o
  }
  return {
    ms: pick(f.ms, Float64Array), naive: pick(f.naive, Float64Array),
    lat: pick(f.lat, Float64Array), lon: pick(f.lon, Float64Array), alt: pick(f.alt, Float64Array),
    speed3d: pick(f.speed3d, Float64Array), speed2d: pick(f.speed2d, Float64Array),
    dop: pick(f.dop, Float32Array), fix: pick(f.fix, Uint8Array),
  }
}

/** _signal._quality_ok: reject non-finite position/speed, a known fix under 3D, a known DOP > 10.
 *  `fix` 255 is the unknown sentinel (the desktop's -1); dop <= 0 or non-finite is unknown. */
export function qualityOk(f: Fixes, i: number): boolean {
  if (!(Number.isFinite(f.lat[i]) && Number.isFinite(f.lon[i]) && Number.isFinite(f.speed3d[i]))) {
    return false
  }
  const fix = f.fix[i]
  if (fix < MIN_FIX) return false
  const dop = f.dop[i]
  if (Number.isFinite(dop) && dop > 0 && dop > MAX_DOP) return false
  return true
}

/** _signal._gate_quality, the kept indices. */
export function gateQuality(f: Fixes): Fixes {
  const keep: number[] = []
  for (let i = 0; i < f.lat.length; i++) if (qualityOk(f, i)) keep.push(i)
  return take(f, keep)
}

function sustainedMoving(sp: Float64Array, lo: number, hi: number, run = 5): number {
  for (let i = lo; i < hi - run + 1; i++) {
    let ok = true
    for (let k = 0; k < run; k++) if (!(sp[i + k] > MIN_START_SPEED)) { ok = false; break }
    if (ok) return i
  }
  return lo
}

/** load._clean: trim the stationary ends, drop lone teleports and off-track fixes. */
export function clean(f: Fixes, core: Core): Fixes {
  const n = f.lat.length
  if (n < 10) return f
  let lo = sustainedMoving(f.speed3d, 0, n)
  let hi = n
  while (hi > lo + 1 && f.speed3d[hi - 1] <= MIN_START_SPEED) hi--
  if (hi - lo < 10) { lo = 0; hi = n }
  const idx = Array.from({ length: hi - lo }, (_, k) => lo + k)
  const s = take(f, idx)
  const m = s.lat.length
  const mid = m >> 1
  // pacer.CoordinateSystem(s[len(s) // 2]): the middle fix, ITS altitude, is the origin.
  const { x, y } = core.csLocal({ lat: s.lat[mid], lon: s.lon[mid], alt: s.alt[mid] }, s.lat, s.lon, s.alt)
  const keep = new Uint8Array(m).fill(1)
  const dist = (i: number, j: number) => Math.hypot(x[i] - x[j], y[i] - y[j])
  for (let i = 1; i < m - 1; i++) {
    if (dist(i, i - 1) > SPIKE_STEP && dist(i, i + 1) > SPIKE_STEP && dist(i - 1, i + 1) < SPIKE_STEP) {
      keep[i] = 0
    }
  }
  const xLo = percentile(x, 1), xHi = percentile(x, 99)
  const yLo = percentile(y, 1), yHi = percentile(y, 99)
  const margin = Math.max(xHi - xLo, yHi - yLo, 1.0) * OFF_TRACK_MARGIN
  const out: number[] = []
  for (let i = 0; i < m; i++) {
    const inBox = x[i] >= xLo - margin && x[i] <= xHi + margin && y[i] >= yLo - margin && y[i] <= yHi + margin
    if (keep[i] && inBox) out.push(i)
  }
  return take(s, out)
}

// The desktop's own arithmetic, (ts[j+1] - ts[j]) / 1000 on the millisecond stamps.
const sane = (dMs: number) => GPS9_MIN_DT_S <= dMs / 1000 && dMs / 1000 <= GPS9_MAX_DT_S

/** load._used_gps9_trueclock: at least one pair of stamped fixes a sane GPS9 step apart. */
export function usedGps9TrueClock(ms: Float64Array): boolean {
  for (let i = 0; i + 1 < ms.length; i++) {
    if (Number.isFinite(ms[i]) && Number.isFinite(ms[i + 1]) && sane(ms[i + 1] - ms[i])) return true
  }
  return false
}

/** load._gps9_times: GPS-stamp spacing, re-anchored per contiguous run to its first fix's media
 *  time; a fix outside every run keeps its media time; then a running max (monotone). */
/** load._used_gps9_trueclock: did any GPS9 run form (else the media-clock fallback, an older GPS5
 *  camera — TimingQuality.media_clock)? The run rule gps9Times re-anchors by. */
export function usedGps9(ms: Float64Array): boolean {
  for (let k = 0; k + 1 < ms.length; k++) if (Number.isFinite(ms[k]) && Number.isFinite(ms[k + 1]) && sane(ms[k + 1] - ms[k])) return true
  return false
}

export function gps9Times(ms: Float64Array, naive: Float64Array): Float64Array {
  const t = ms
  const n = t.length
  const out = Float64Array.from(naive)
  let i = 0
  while (i < n) {
    if (!Number.isFinite(t[i])) { i++; continue }
    let j = i
    while (j + 1 < n && Number.isFinite(t[j + 1]) && sane(t[j + 1] - t[j])) j++
    if (j > i) for (let k = i; k <= j; k++) out[k] = naive[i] + (t[k] - t[i]) / 1000.0
    i = j + 1
  }
  for (let k = 1; k < n; k++) if (out[k] < out[k - 1] || Number.isNaN(out[k])) out[k] = out[k - 1]
  return out
}

/** _signal._gap_segments: runs [lo, hi) with no step over `gapS`. */
export function gapSegments(t: Float64Array, gapS = SMOOTH_GAP_S): Array<[number, number]> {
  const n = t.length
  if (n === 0) return []
  const edges = [0]
  for (let i = 0; i + 1 < n; i++) if (t[i + 1] - t[i] > gapS) edges.push(i + 1)
  edges.push(n)
  const out: Array<[number, number]> = []
  for (let k = 0; k + 1 < edges.length; k++) out.push([edges[k], edges[k + 1]])
  return out
}

/** _signal._smooth_timed: the per-run boxcar, with every fix whose window holds a missing fix or
 *  is cut by an interior run edge replaced by a line fitted in time through its neighbours. */
export function smoothTimed(a: Float64Array, t: Float64Array, segs: Array<[number, number]>,
  w = SMOOTH_WINDOW): Float64Array {
  const out = Float64Array.from(a)
  if (w < 2) return out
  for (const [lo, hi] of segs) {
    if (hi - lo >= 2 && hi - lo >= w) out.set(boxcar(a.subarray(lo, hi), w), lo)
  }
  const n = t.length
  if (n < 2) return out
  const dt = diff(t)
  const period = median(dt)
  if (!(period > 0)) return out
  const h = w >> 1
  const reach = (h + 0.5) * period
  const holes = new Int32Array(n)
  for (let i = 1; i < n; i++) holes[i] = holes[i - 1] + (dt[i - 1] >= MISSING_FIX_PERIODS * period ? 1 : 0)
  for (const [lo, hi] of segs) {
    if (hi - lo < w) continue
    for (let i = lo; i < hi; i++) {
      const aLo = Math.max(i - h, lo), aHi = Math.min(i + h, hi - 1)
      const cut = (i - h < lo && lo > 0) || (i + h > hi - 1 && hi < n)
      if (!(cut || holes[aHi] > holes[aLo])) continue
      const xs: number[] = [], ys: number[] = []
      for (let j = aLo; j <= aHi; j++) {
        const x = t[j] - t[i]
        if (Math.abs(x) <= reach) { xs.push(x); ys.push(a[j]) }
      }
      let xm = 0, ym = 0
      for (let k = 0; k < xs.length; k++) { xm += xs[k]; ym += ys[k] }
      xm /= xs.length; ym /= ys.length
      let vx = 0, cxy = 0
      for (let k = 0; k < xs.length; k++) {
        vx += (xs[k] - xm) ** 2
        cxy += (xs[k] - xm) * (ys[k] - ym)
      }
      out[i] = vx > 0 ? ym - xm * cxy / vx : ym
    }
  }
  return out
}

/** load._smooth_track: lat/lon/alt smoothed per gap-free run, speeds untouched. */
export function smoothTrack(f: Fixes, times: Float64Array, w = SMOOTH_WINDOW): Fixes {
  if (w < 2 || f.lat.length < w) return f
  const segs = gapSegments(times)
  return {
    ...f,
    lat: smoothTimed(f.lat, times, segs, w),
    lon: smoothTimed(f.lon, times, segs, w),
    alt: smoothTimed(f.alt, times, segs, w),
  }
}
