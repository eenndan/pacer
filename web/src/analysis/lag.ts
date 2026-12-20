// The GPS-to-video lag, measured from the gyro (WEB-28): the port of what the desktop's
// `Session._install_gps_lag` installs — studio/rotation.py `yaw_rate_series` + `_path_reference`
// + `measure_lag`, over the clean-band laps (`Session.valid_lap_ids`) on the pure two-clock map.
//
//   gyro, grav ─ yaw rate (gyro · gravity direction, 0.30 s centred boxcar) ─┐
//   valid laps ─ path rate κ·ds/dt (centred 8 m curvature window) ─ to media ─┴─ lag sweep
//
// The sweep correlates the two rates over ±2 s (0.05 s coarse, 0.005 s fine, a parabolic vertex)
// and returns the peak flipped so + = the GPS stamps are LATE. It refuses — null, "not measured",
// never 0 — a peak at the edge of the search or with r < 0.5, a camera with no GYRO or no usable
// GRAV direction, and fewer than 16 path samples; `clock.withGpsLag` then refuses past 1 s.
// Only the lag is ported: the rotation channel's trust verdict (corner r, closed-loop ratios) does
// not gate it on the desktop either.
//
// numpy's semantics are kept where they decide a value: np.interp's clamping and exact-knot rule,
// np.gradient's non-uniform second-order interior, np.unwrap, Python's round-half-even for window
// widths, np.rint for the sweep's sample index, np.arange's `start + i*((start+step)-start)` fill.

import { boxcar, diff, mean, median } from './np'

/** One IMU stream as columns: the desktop's (N,4) [t, x, y, z] array, media clock. */
export interface ImuColumns { t: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array }
/** GYRO + GRAV (the GPS lag); ACCL (WEB-33) for its stamps only: the g-meter grid's two ends. */
export interface Imu { gyro: ImuColumns; grav: ImuColumns; accl?: ImuColumns }

export const LOWPASS_S = 0.30
export const LAG_SEARCH_S = 2.0
export const LAG_COARSE_S = 0.05
export const LAG_FINE_S = 0.005
export const LAG_MIN_CORR = 0.5
export const MIN_LAP_SAMPLES = 16       // rotation._MIN_LAP_SAMPLES
export const MIN_GRAV_NORM = 0.5        // gmeter.MIN_GRAV_NORM
export const GRAV_PERM = [1, 0, 2]      // gmeter.GRAV_PERM: GRAV's element order onto GYRO's
export const KAPPA_SMOOTH_M = 8.0       // corners.KAPPA_SMOOTH_M

/** np.median without the sort: two quickselects (the same order statistics, so the same value). */
function fastMedian(a: Float64Array): number {
  const n = a.length
  if (n === 0) return NaN
  const w = Float64Array.from(a)
  const select = (k: number): number => {
    let lo = 0, hi = n - 1
    while (hi > lo) {
      const pivot = w[(lo + hi) >> 1]
      let i = lo, j = hi
      while (i <= j) {
        while (w[i] < pivot) i++
        while (w[j] > pivot) j--
        if (i <= j) { const t = w[i]; w[i] = w[j]; w[j] = t; i++; j-- }
      }
      if (k <= j) hi = j
      else if (k >= i) lo = i
      else return w[k]
    }
    return w[k]
  }
  const m = n >> 1
  if (n % 2) return select(m)
  const hiV = select(m)
  let loV = -Infinity
  for (let i = 0; i < m; i++) if (w[i] > loV) loV = w[i]   // after select(m), w[0..m) <= w[m]
  return (loV + hiV) / 2
}

/** Python's round(): half to even. */
export function pyRound(x: number): number {
  const r = Math.round(x)
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}

/** np.interp(x, xp, fp) at one x (xp increasing). */
export function interpAt(x: number, xp: ArrayLike<number>, fp: ArrayLike<number>, guess: { j: number }): number {
  const n = xp.length
  if (!(x >= xp[0])) return x < xp[0] ? fp[0] : NaN
  if (x >= xp[n - 1]) return fp[n - 1]
  // xp[j] <= x < xp[j+1], walked from the last answer (the queries arrive sorted).
  let j = guess.j
  if (j < 0 || j >= n - 1 || xp[j] > x) {
    let lo = 0, hi = n - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xp[m] <= x) lo = m; else hi = m }
    j = lo
  } else {
    while (j + 1 < n - 1 && xp[j + 1] <= x) j++
  }
  guess.j = j
  if (xp[j] === x) return fp[j]
  const slope = (fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j])
  const r = slope * (x - xp[j]) + fp[j]
  return Number.isNaN(r) ? slope * (x - xp[j + 1]) + fp[j + 1] : r
}

/** np.interp(x, xp, fp). WEB-34: every caller's queries arrive sorted, so the common case is one
 *  forward walk of both arrays (`interpMany`); `interpAt`'s answer at every point. */
export function interp(x: ArrayLike<number>, xp: ArrayLike<number>, fp: ArrayLike<number>): Float64Array {
  const out = new Float64Array(x.length)
  const n = xp.length
  if (!n) return out
  const x0 = xp[0], xn = xp[n - 1], g = { j: 0 }
  let j = 0, prev = -Infinity
  // `interpMany` for one column, written out: the gyro's 200 Hz grid goes through here.
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    if (!(v >= x0)) { out[i] = v < x0 ? fp[0] : NaN; continue }
    if (v >= xn) { out[i] = fp[n - 1]; continue }
    if (v < prev) { g.j = j; out[i] = interpAt(v, xp, fp, g); j = g.j; prev = v; continue }
    prev = v
    while (j + 1 < n - 1 && xp[j + 1] <= v) j++
    const xj = xp[j]
    if (xj === v) { out[i] = fp[j]; continue }
    const f0 = fp[j], f1 = fp[j + 1]
    const slope = (f1 - f0) / (xp[j + 1] - xj)
    const r = slope * (v - xj) + f0
    out[i] = Number.isNaN(r) ? slope * (v - xp[j + 1]) + f1 : r
  }
  return out
}

/** np.interp of several `fps` on ONE `xp` at the same `x`, into `outs`: the knot search done once
 *  per query for all of them. A query below the last one (unsorted) falls back to `interpAt`'s
 *  bisection; NaN queries read NaN, as there. */
export function interpMany(x: ArrayLike<number>, xp: ArrayLike<number>, fps: ArrayLike<number>[], outs: Float64Array[]): void {
  const n = xp.length, m = fps.length
  if (!n) return
  const x0 = xp[0], xn = xp[n - 1]
  const g = { j: 0 }
  let j = 0, prev = -Infinity
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    if (!(v >= x0)) {
      for (let c = 0; c < m; c++) outs[c][i] = v < x0 ? fps[c][0] : NaN
      continue
    }
    if (v >= xn) { for (let c = 0; c < m; c++) outs[c][i] = fps[c][n - 1]; continue }
    if (v < prev) {   // not sorted here: the general path, for every column
      for (let c = 0; c < m; c++) { g.j = j; outs[c][i] = interpAt(v, xp, fps[c], g) }
      j = g.j; prev = v
      continue
    }
    prev = v
    // xp[j] <= v < xp[j+1] (v < xn, so j + 1 < n stays true)
    while (j + 1 < n - 1 && xp[j + 1] <= v) j++
    const xj = xp[j]
    if (xj === v) { for (let c = 0; c < m; c++) outs[c][i] = fps[c][j]; continue }
    const dx = xp[j + 1] - xj, u = v - xj
    for (let c = 0; c < m; c++) {
      const fp = fps[c], f0 = fp[j], f1 = fp[j + 1]
      const slope = (f1 - f0) / dx
      const r = slope * u + f0
      outs[c][i] = Number.isNaN(r) ? slope * (v - xp[j + 1]) + f1 : r
    }
  }
}

/** _signal.centred_boxcar: the boxcar, centred for an even width by a [1/2, 1, …, 1, 1/2] kernel. */
export function centredBoxcar(a: Float64Array, w: number): Float64Array {
  const n = a.length
  if (w < 2 || n < 2) return a
  w = Math.min(Math.trunc(w), n)
  // A long series with a wide window (the 200 Hz gyro, 60 taps) goes through prefix sums: the
  // same windows, differently rounded (~1e-13 rad/s here), where numpy's own convolve is BLAS-
  // ordered anyway; the per-lap curvature windows (a few taps) keep the direct sums.
  if (w >= 16 && n >= 4096) return prefixBoxcar(a, w)
  if (w % 2) return boxcar(a, w)
  if (w + 1 > n) return w - 1 >= 2 ? boxcar(a, w - 1) : a
  const h = w >> 1
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let num = 0, den = 0
    for (let m = -h; m <= h; m++) {
      const j = i + m
      if (j < 0 || j >= n) continue
      const k = m === -h || m === h ? 0.5 : 1
      num += a[j] * k
      den += k
    }
    out[i] = num / den
  }
  return out
}

/** `centredBoxcar` through one prefix sum: windows clipped to the array, the even width's two end
 *  taps at half weight. */
function prefixBoxcar(a: Float64Array, w: number): Float64Array {
  const n = a.length
  const c = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) c[i + 1] = c[i] + a[i]
  const out = new Float64Array(n)
  const sum = (lo: number, hi: number) => c[Math.min(hi, n - 1) + 1] - c[Math.max(lo, 0)]  // a[lo..hi]
  const cnt = (lo: number, hi: number) => Math.min(hi, n - 1) - Math.max(lo, 0) + 1
  if (w % 2) {
    const h = (w - 1) >> 1
    for (let i = 0; i < n; i++) out[i] = sum(i - h, i + h) / cnt(i - h, i + h)
  } else {
    const h = w >> 1
    for (let i = 0; i < n; i++) {
      let num = sum(i - h + 1, i + h - 1), den = cnt(i - h + 1, i + h - 1)
      if (i - h >= 0) { num += 0.5 * a[i - h]; den += 0.5 }
      if (i + h < n) { num += 0.5 * a[i + h]; den += 0.5 }
      out[i] = num / den
    }
  }
  return out
}

/** np.gradient(f, x) with edge_order=1 on a non-uniform axis. */
export function gradient(f: ArrayLike<number>, x: ArrayLike<number>): Float64Array {
  const n = f.length
  const out = new Float64Array(n)
  if (n < 2) return out
  const dx = diff(x)
  for (let i = 1; i < n - 1; i++) {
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

/** numpy's float mod (sign of the divisor). */
function npMod(a: number, b: number): number {
  let m = a % b
  if (m !== 0 && (m < 0) !== (b < 0)) m += b
  return m
}

/** np.unwrap (period 2π). */
export function unwrap(p: Float64Array): Float64Array {
  const n = p.length
  const out = Float64Array.from(p)
  let cum = 0
  for (let i = 1; i < n; i++) {
    const dd = p[i] - p[i - 1]
    let ddmod = npMod(dd + Math.PI, 2 * Math.PI) - Math.PI
    if (ddmod === -Math.PI && dd > 0) ddmod = Math.PI
    let corr = ddmod - dd
    if (Math.abs(dd) < Math.PI) corr = 0
    cum += corr
    out[i] = p[i] + cum
  }
  return out
}

/** corners._monotonic: every non-positive step replaced by the median positive one. */
function monotonic(t: Float64Array): Float64Array {
  if (t.length < 2) return t
  const dt = diff(t)
  if (!dt.some((v) => v <= 0)) return t
  const pos = dt.filter((v) => v > 0)
  const med = pos.length ? median(pos) : 1.0
  const out = new Float64Array(t.length)
  out[0] = t[0]
  let c = 0
  for (let i = 0; i < dt.length; i++) { c += dt[i] <= 0 ? med : dt[i]; out[i + 1] = t[0] + c }
  return out
}

/** corners.lap_curvature(x, y, d, centred=True). */
export function lapCurvature(x: Float64Array, y: Float64Array, d: Float64Array): Float64Array {
  const gy = gradient(y, d), gx = gradient(x, d)
  const h = new Float64Array(d.length)
  for (let i = 0; i < h.length; i++) h[i] = Math.atan2(gy[i], gx[i])
  const kappa = gradient(unwrap(h), d)
  const ds = median(diff(d))
  const w = Math.max(pyRound(KAPPA_SMOOTH_M / Math.max(ds, 1e-9)), 1)
  return kappa.length >= w ? centredBoxcar(kappa, w) : kappa
}

/** rotation.yaw_rate_series: the gyro projected on the gravity direction, low-passed. */
export function yawRateSeries(imu: Imu, lowpassS = LOWPASS_S): { t: Float64Array; yaw: Float64Array } | null {
  const { gyro, grav } = imu
  const n = gyro.t.length
  if (n < 2 || grav.t.length < 2) return null
  const t = gyro.t
  const gcols = [grav.x, grav.y, grav.z]
  const up = GRAV_PERM.map(() => new Float64Array(n))
  interpMany(t, grav.t, GRAV_PERM.map((k) => gcols[k]), up)
  const norms = new Float64Array(n)
  for (let i = 0; i < n; i++) norms[i] = Math.sqrt(up[0][i] * up[0][i] + up[1][i] * up[1][i] + up[2][i] * up[2][i])
  if (fastMedian(norms) < MIN_GRAV_NORM) return null
  let yaw: Float64Array = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const s = Math.max(norms[i], 1e-12)
    yaw[i] = gyro.x[i] * (up[0][i] / s) + gyro.y[i] * (up[1][i] / s) + gyro.z[i] * (up[2][i] / s)
  }
  const span = t[n - 1] - t[0]
  if (lowpassS > 0 && span > 0) yaw = centredBoxcar(yaw, Math.max(pyRound(lowpassS * n / span), 1))
  return { t, yaw }
}

/** One clean lap's columns, as the core's lapColumns gives them (telemetry seconds). */
export interface LapTrace { t: Float64Array; x: Float64Array; y: Float64Array; dist: Float64Array }

/** rotation._path_reference: κ·ds/dt per lap, concatenated, with κ and each lap's sample count
 *  (its slice; WEB-73's rotation cross-check reads both). */
export interface PathRef { t: Float64Array; w: Float64Array; k: Float64Array; lens: number[] }
export function pathReference(laps: LapTrace[]): PathRef {
  const ts: Float64Array[] = [], ws: Float64Array[] = [], ks: Float64Array[] = []
  for (const L of laps) {
    const n0 = Math.min(L.t.length, L.x.length, L.y.length, L.dist.length)
    if (n0 < MIN_LAP_SAMPLES) continue
    const keep: number[] = [0]
    for (let i = 1; i < n0; i++) if (L.dist[i] - L.dist[i - 1] > 1e-9) keep.push(i)
    const pick = (a: Float64Array) => {
      const out = new Float64Array(keep.length)
      for (let q = 0; q < keep.length; q++) out[q] = a[keep[q]]
      return out
    }
    const t = pick(L.t), x = pick(L.x), y = pick(L.y), d = pick(L.dist)
    if (d.length < MIN_LAP_SAMPLES || !(d[d.length - 1] > 0)) continue
    const k = lapCurvature(x, y, d)
    const v = gradient(d, monotonic(t))
    const w = new Float64Array(k.length)
    let ok = true
    for (let i = 0; i < w.length; i++) {
      w[i] = k[i] * v[i]
      if (!Number.isFinite(k[i]) || !Number.isFinite(w[i])) ok = false
    }
    if (!ok) continue
    ts.push(t); ws.push(w); ks.push(k)
  }
  const cat = (xs: Float64Array[]) => {
    const out = new Float64Array(xs.reduce((s, a) => s + a.length, 0))
    let o = 0
    for (const a of xs) { out.set(a, o); o += a.length }
    return out
  }
  return { t: cat(ts), w: cat(ws), k: cat(ks), lens: ts.map((a) => a.length) }
}

/** One side's mean and Σ(x − mean)², summed in `corr`'s order. */
function corrSide(b: Float64Array): { mean: number; ss: number } {
  const mb = mean(b)
  let sbb = 0
  for (let i = 0; i < b.length; i++) { const db = b[i] - mb; sbb += db * db }
  return { mean: mb, ss: sbb }
}

/** np.std(a) < 1e-9 guards + np.corrcoef(a, b)[0, 1]; `bSide` is corrSide(b), precomputed. */
export function corr(a: Float64Array, b: Float64Array, bSide = corrSide(b)): number {
  const n = a.length
  if (n < 2) return 0
  const ma = mean(a), mb = bSide.mean, sbb = bSide.ss
  let sab = 0, saa = 0
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma, db = b[i] - mb
    sab += da * db; saa += da * da
  }
  if (Math.sqrt(saa / n) < 1e-9 || Math.sqrt(sbb / n) < 1e-9) return 0
  const r = (sab / (n - 1)) / Math.sqrt(saa / (n - 1)) / Math.sqrt(sbb / (n - 1))
  return Math.max(-1, Math.min(1, r))
}

/** np.rint: half to even. */
function rint(x: number): number {
  const r = Math.round(x)
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r
}

/** np.arange(start, stop, step) for doubles. */
function arange(start: number, stop: number, step: number): Float64Array {
  const n = Math.max(0, Math.ceil((stop - start) / step))
  const out = new Float64Array(n)
  if (n) out[0] = start
  if (n > 1) {
    const delta = (start + step) - start
    for (let i = 1; i < n; i++) out[i] = start + i * delta
  }
  return out
}

export interface LagMeasure { lagS: number; corr: number; corrAtZero: number }

/** rotation.measure_lag: how far the GPS clock runs BEHIND the gyro's, or null (not measured).
 *  `pathT` must already be on the gyro's stamp clock (the fitted map, no lag). */
export function measureLag(tGyro: Float64Array, yaw: Float64Array, pathT: Float64Array,
  pathW: Float64Array): LagMeasure | null {
  const n = tGyro.length
  if (n < 2 || pathT.length < MIN_LAP_SAMPLES) return null
  // rotation._uniform: the gyro on a uniform grid at its own mean rate.
  const span = tGyro[n - 1] - tGyro[0]
  if (!(span > 0)) return null
  const hz = (n - 1) / span
  const t0 = tGyro[0]
  const q = new Float64Array(n)
  for (let i = 0; i < n; i++) q[i] = t0 + i / hz
  const grid = interp(q, tGyro, yaw)
  const last = n - 1
  const m = pathT.length
  const at = new Float64Array(m)
  // The path side of every correlation is the same: its mean and Σ(b − mean)² once (the same
  // sums `corr` forms, so the same bits).
  const pb = corrSide(pathW)
  const corrAt = (lag: number) => {
    for (let i = 0; i < m; i++) {
      let k = rint((pathT[i] + lag - t0) * hz)
      if (k < 0) k = 0; else if (k > last) k = last
      at[i] = grid[k]
    }
    return corr(at, pathW, pb)
  }
  const coarse = arange(-LAG_SEARCH_S, LAG_SEARCH_S + 1e-9, LAG_COARSE_S)
  const rc = Array.from(coarse, (x) => corrAt(x))
  let k = 0
  for (let i = 1; i < rc.length; i++) if (rc[i] > rc[k]) k = i
  if (k === 0 || k === coarse.length - 1) return null
  const fine = arange(coarse[k] - LAG_COARSE_S, coarse[k] + LAG_COARSE_S + 1e-9, LAG_FINE_S)
  const rf = Array.from(fine, (x) => corrAt(x))
  let j = 0
  for (let i = 1; i < rf.length; i++) if (rf[i] > rf[j]) j = i
  let best = fine[j]
  const rBest = rf[j]
  if (rBest < LAG_MIN_CORR) return null
  if (j > 0 && j < fine.length - 1) {
    const y0 = rf[j - 1], y1 = rf[j], y2 = rf[j + 1]
    const den = y0 - 2.0 * y1 + y2
    if (den < 0) best += 0.5 * (y0 - y2) / den * LAG_FINE_S
  }
  return { lagS: -best, corr: rBest, corrAtZero: corrAt(0) }
}

/** What the lag sweep and the rotation cross-check (./rotation.ts) both read: the yaw rate and
 *  the valid laps' path reference; null where the desktop builds no check (no channel, no lap). */
export interface RotationInputs { yr: { t: Float64Array; yaw: Float64Array }; path: PathRef }
export function rotationInputs(imu: Imu, laps: LapTrace[]): RotationInputs | null {
  const yr = yawRateSeries(imu)
  return yr && laps.length ? { yr, path: pathReference(laps) } : null
}

/** rotation._cross_check's sweep: the finite samples of the gyro-at-path and the path rate, the GPS
 *  times put on the gyro's clock by the fitted (lag-free) telemetry->media map. */
export function lagOf({ yr, path }: RotationInputs, toMedia: (t: number) => number): LagMeasure | null {
  if (path.t.length < MIN_LAP_SAMPLES) return null
  const at = interp(path.t, yr.t, yr.yaw)
  const qt: number[] = [], qw: number[] = []
  for (let i = 0; i < at.length; i++) {
    if (Number.isFinite(at[i]) && Number.isFinite(path.w[i])) { qt.push(toMedia(path.t[i])); qw.push(path.w[i]) }
  }
  if (qt.length < MIN_LAP_SAMPLES) return null
  return measureLag(yr.t, yr.yaw, Float64Array.from(qt), Float64Array.from(qw))
}

/** The whole measurement: IMU + the valid laps' traces + the fitted (lag-free) telemetry->media
 *  map -> the GPS lag in s, or null where the desktop leaves the map uncorrected. */
export function measureGpsLag(imu: Imu, laps: LapTrace[], toMedia: (t: number) => number): LagMeasure | null {
  const rin = rotationInputs(imu, laps)
  return rin && lagOf(rin, toMedia)
}
