// The g-meter (WEB-36): the TypeScript port of studio/gmeter.py `compute` — kart-frame lateral and
// longitudinal g from the GoPro's ACCL, GRAV and CORI, checked against the GPS trajectory, and the
// GPS-derived g in its place when the accelerometer fails that check.
//
//   axis check (GRAV_PERM'd GRAV along the recording's own unloaded ACCL, ≤ 20°) ─ refused → GPS g
//   ACCL − G·ĝ ─ rotate by CORI's conjugate ─ horizontal plane ─ 0.15 s boxcar
//   ─ per chapter: Procrustes yaw + handedness onto the GPS-derived g, CORI yaw drift in 90 s windows
//   ─ split along the GPS heading ─ cross-check (r ≥ 0.4, lateral RMS gain 0.8–1.25) ─ failed → GPS g
//   ─ 50 Hz grid (np.arange over the ACCL stamps); longitudinal for the dial = the GPS speed
//     derivative on that grid over a 0.35 s boxcar (the IMU's forward axis is vibration-dominated)
//
// THE TWO FAMILIES ARE JOINED BY LABEL, as on the desktop: the IMU columns are on the chained media
// clock, the GPS trace on the telemetry axis (Session.t), and neither is moved onto the other.
//
// WEB-71: the PARTIAL-GPS cross-check (gmeter.PARTIAL_GPS_MIN_SHARE, GpsCoverage): over 25 % of the
// footage without a usable fix (the quality strip, ./quality.ts), the verdict is re-taken only where
// both instruments exist. It never changes WHICH g is shown (gmeter.py: "THE VERDICT IS NOT THE
// SOURCE") — only what DATA TRUST, the lateral-g note and the toggle say about the accelerometer.
//
// Parity: web/src/analysis/gmeter_check.ts against the desktop on the committed synthetic GoPro.
// Not bit-exact by construction — numpy's BLAS dot products, pairwise sums and LAPACK's SVD sum in
// orders this file does not reproduce (the 2×2 Procrustes here is the closed-form polar factor,
// which LAPACK's U·Vᵀ equals mathematically) — so the gate is a tolerance, stated there.

import type { ImuColumns } from './lag'
import { interp, interpMany } from './lag'
import { boxcar as npBoxcar, median } from './np'
import { G, speedLongG, gGrid } from './channels'
import { fma } from '../demux/gpmf'
import { pyFixed as pyFixedExact } from './ideal'

export const GRAV_PERM = [1, 0, 2] as const
export const OUTPUT_HZ = 50.0
export const LAT_SMOOTH_S = 0.15
export const LONG_SMOOTH_S = 0.35
const MOVING_MS = 4.0
const YAW_WIN_S = 90.0
const YAW_HOP_S = 45.0
const YAW_MIN_SAMPLES = 200
const YAW_MIN_LAT_RMS = 0.15
const YAW_MIN_WINDOWS = 3
const YAW_MIN_COND = 0.08
const LAT_CORR_MIN = 0.4
const GAIN_MIN = 0.8
const GAIN_MAX = 1.25
export const GAIN_MIN_LAT_RMS = YAW_MIN_LAT_RMS
export const AXIS_MAX_TILT_DEG = 20.0
export const MIN_GRAV_NORM = 0.5
const AXIS_SMOOTH_S = 1.0
const AXIS_QUIET_TOL = 0.02
const AXIS_MIN_QUIET = 200

/** CORI: the camera-orientation quaternion (w, x, y, z), on the media clock. */
export interface QuatColumns { t: Float64Array; w: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array }

export interface AxisCheck { n: number; tiltDeg: number; measurable: boolean; ok: boolean; hasDirection: boolean }

export interface CrossCheck {
  n: number; latCorr: number; longCorr: number
  latRmsAccl: number; latRmsGps: number; longRmsAccl: number; longRmsGps: number
  alignYawDeg: number; alignReflect: boolean; ok: boolean
}

export interface GMeter {
  times: Float64Array; lat: Float64Array; long: Float64Array
  /** The dial's longitudinal (GPS speed derivative, 0.35 s) on `times`; null on a GPS meter. */
  longGps: Float64Array | null
  source: 'accl' | 'gps'
  axis: AxisCheck | null
  cross: CrossCheck | null
  /** WEB-71: set only on the partial-GPS path (gmeter.GpsCoverage). */
  coverage?: GpsCoverage | null
}

export const PARTIAL_GPS_MIN_SHARE = 0.25
const PARTIAL_GPS_MAX_GAP_S = 1.0
export const CROSS_CHECK_MIN_OVERLAP_S = 35.0

/** gmeter.GpsCoverage: what the cross-check could look at on a partial-GPS recording. */
export interface GpsCoverage { footageS: number; noFixShare: number; movingS: number; judged: boolean; explainsSource: boolean }

/** gmeter.fmt_span: m:ss, `floor` for a measured amount set against a threshold. */
function fmtSpan(seconds: number, floor = false): string {
  const x = Math.max(seconds, 0), s = floor ? Math.trunc(x) : pyRound(x)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const footage = (c: GpsCoverage) =>
  `${pyFixedExact(c.noFixShare * 100, 0)} % of the ${fmtSpan(c.footageS)} of footage had no usable GPS fix`
/** GpsCoverage.checked_over */
export const checkedOver = (c: GpsCoverage) =>
  `checked over the ${fmtSpan(c.movingS, true)} of driving with GPS; ${footage(c)}`
/** GpsCoverage.not_checked */
export const notChecked = (c: GpsCoverage) =>
  `only ${fmtSpan(c.movingS, true)} of driving has GPS, and a check needs ${fmtSpan(CROSS_CHECK_MIN_OVERLAP_S)}; ${footage(c)}`
/** GpsCoverage.refusal */
export const coverageRefusal = (c: GpsCoverage | null | undefined): string | null => c?.explainsSource
  ? `${footage(c)}, and without GPS its forward and sideways axes cannot be found` : null
/** GpsCoverage.summary (the load log) */
export const coverageSummary = (c: GpsCoverage) =>
  `g cross-check on PARTIAL GPS: ${footage(c)} (the switch is at ${pyFixedExact(PARTIAL_GPS_MIN_SHARE * 100, 0)} %), so it ` +
  `${c.judged ? 'compared' : 'could not judge'} only the ${fmtSpan(c.movingS, true)} of driving with GPS (a verdict needs ` +
  `${fmtSpan(CROSS_CHECK_MIN_OVERLAP_S)}).`

/** gmeter._gps_covered: per IMU sample, inside the trace's span and within 1 s of a fix. */
function gpsCovered(ta: Float64Array, gt: Float64Array): Uint8Array {
  const n = gt.length, out = new Uint8Array(ta.length)
  if (n < 2) return out
  let j = 0
  for (let i = 0; i < ta.length; i++) {
    const v = ta[i]
    while (j < n && gt[j] < v) j++                       // searchsorted, side 'left' (ta increases)
    const k = Math.min(Math.max(j, 1), n - 1)
    const near = Math.min(Math.abs(v - gt[k - 1]), Math.abs(v - gt[k]))
    out[i] = v >= gt[0] && v <= gt[n - 1] && near <= PARTIAL_GPS_MAX_GAP_S ? 1 : 0
  }
  return out
}

/** AxisCheck.refusal(): the clause the g-meter toggle finishes its sentence with; null when the
 *  IMU was not refused by the axis check. */
export function axisRefusal(axis: AxisCheck | null): string | null {
  if (!axis || axis.ok) return null
  if (!axis.hasDirection) {
    return 'its gravity stream carries no direction, so gravity could not be taken out of the accelerometer'
  }
  return `its gravity reading points ${pyFixed(axis.tiltDeg, 1)}° away from its own accelerometer ` +
    `(the limit is ${pyFixed(AXIS_MAX_TILT_DEG, 0)}°), so its axes cannot be trusted`
}

/** f"{x:+.{d}f}": an ASCII sign on every figure, "+nan" too. */
const pySigned = (x: number, d: number) => Number.isNaN(x) ? '+nan' : (x > 0 || Object.is(x, 0) ? '+' : '') + pyFixedExact(x, d)
/** WEB-76: AxisCheck.summary (the DATA TRUST hover carries it on a refused accelerometer). */
export function axisSummary(a: AxisCheck): string {
  if (!a.hasDirection) {
    return `g-meter axis check [NO DIRECTION]: this recording's GRAV stream has no direction (|GRAV| below ${MIN_GRAV_NORM}, ` +
      'where a camera that writes GRAV writes a unit vector), so there is no gravity to remove from its ACCL.'
  }
  if (!a.measurable) {
    return `g-meter axis check: not measurable (${a.n} unloaded sample${a.n === 1 ? '' : 's'}, need ${AXIS_MIN_QUIET}) — ` +
      'the ACCL/GRAV frame is assumed, not verified.'
  }
  return `g-meter axis check [${a.ok ? 'ALIGNED' : 'MISALIGNED'}]: GRAV sits ${pyFixedExact(a.tiltDeg, 1)} deg off this ` +
    `recording's own ACCL over ${a.n} unloaded samples (limit ${pyFixedExact(AXIS_MAX_TILT_DEG, 0)} deg).`
}
/** WEB-76: CrossCheck.summary (gain = lat_gain, `weighed` = gain_measurable, `loose` = loose_fit). */
export function crossSummary(c: CrossCheck, gain: number, weighed: boolean, loose: boolean): string {
  const verdict = loose ? 'LOOSE FIT · IMU g used' : c.ok ? 'AGREE' : 'DISAGREE (ACCL may be mount/vibration-dominated)'
  const g = `gain x${pyFixedExact(gain, 2)}${weighed ? '' : ', not weighed — too little cornering'}`
  return `g cross-check [${verdict}] over ${c.n} moving samples: lateral r=${pySigned(c.latCorr, 2)} (rms ` +
    `${pyFixedExact(c.latRmsAccl, 2)} vs ${pyFixedExact(c.latRmsGps, 2)} g, ${g}), longitudinal r=${pySigned(c.longCorr, 2)} ` +
    `(rms ${pyFixedExact(c.longRmsAccl, 2)} vs ${pyFixedExact(c.longRmsGps, 2)} g); mount yaw ${pySigned(c.alignYawDeg, 0)} deg` +
    `${c.alignReflect ? ', reflected' : ''}.`
}

/** gmeter_overlay._PROVENANCE / source_sentence's tail: the one line shown under a GPS meter. */
export function sourceNote(source: 'accl' | 'gps', refusal: string | null): string | null {
  if (source !== 'gps') return null
  if (refusal) {
    return `This recording's accelerometer was not used: ${refusal}. Both axes are derived from the GPS trajectory instead.`
  }
  return 'No usable accelerometer, so both axes are derived from the GPS trajectory.'
}

// ---- numpy pieces ---------------------------------------------------------------------------

/** Python's f"{x:.{d}f}" (round half even on the binary value — what toFixed does too for the
 *  finite doubles a tilt can be). */
function pyFixed(x: number, d: number): string { return x.toFixed(d) }

/** Python's round(x) (half to even). */
function pyRound(x: number): number {
  const r = Math.round(x)
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}

/** _signal.boxcar: a no-op for w < 2 or fewer than 2 samples, the window clamped to the length.
 *  Long windows run as a sliding sum (the axis check's 1 s window over a 200 Hz stream). */
function boxcar(a: Float64Array, w: number): Float64Array {
  const n = a.length
  if (w < 2 || n < 2) return a
  w = Math.min(w, n)
  if (w <= 64) return npBoxcar(a, w)
  const out = new Float64Array(n)
  const back = (w - 1) >> 1
  // output i averages a[max(0, i + back - w + 1) .. min(n - 1, i + back)]
  let lo = 0, hi = -1, s = 0
  for (let i = 0; i < n; i++) {
    const L = Math.max(0, i + back - w + 1), H = Math.min(n - 1, i + back)
    while (hi < H) s += a[++hi]
    while (lo < L) s -= a[lo++]
    out[i] = s / (H - L + 1)
  }
  return out
}

/** np.gradient(f) (unit spacing). */
function gradient1(f: Float64Array): Float64Array {
  const n = f.length, out = new Float64Array(n)
  for (let i = 1; i < n - 1; i++) out[i] = (f[i + 1] - f[i - 1]) / 2.0
  out[0] = f[1] - f[0]
  out[n - 1] = f[n - 1] - f[n - 2]
  return out
}

/** np.mod for floats (the sign of the divisor). */
function pyMod(a: number, b: number): number {
  let m = a % b
  if (m !== 0) { if ((b < 0) !== (m < 0)) m += b } else m = b < 0 ? -0 : 0
  return m
}

/** np.unwrap (period 2π, discont π). */
function unwrap(p: ArrayLike<number>): Float64Array {
  const n = p.length, out = new Float64Array(n)
  if (!n) return out
  out[0] = p[0]
  let c = 0
  for (let i = 1; i < n; i++) {
    const dd = p[i] - p[i - 1]
    let m = pyMod(dd + Math.PI, 2 * Math.PI) - Math.PI
    if (m === -Math.PI && dd > 0) m = Math.PI
    let corr = m - dd
    if (Math.abs(dd) < Math.PI) corr = 0
    c += corr
    out[i] = p[i] + c
  }
  return out
}

/** numpy's pairwise summation (np.sum / np.mean over a contiguous 1-D array). */
function psum(a: ArrayLike<number>, lo = 0, n = a.length): number {
  if (n < 8) { let s = -0; for (let i = 0; i < n; i++) s += a[lo + i]; return n ? s : 0 }
  if (n <= 128) {
    const r = [a[lo], a[lo + 1], a[lo + 2], a[lo + 3], a[lo + 4], a[lo + 5], a[lo + 6], a[lo + 7]]
    let i = 8
    for (; i < n - (n % 8); i += 8) for (let k = 0; k < 8; k++) r[k] += a[lo + i + k]
    let s = ((r[0] + r[1]) + (r[2] + r[3])) + ((r[4] + r[5]) + (r[6] + r[7]))
    for (; i < n; i++) s += a[lo + i]
    return s
  }
  let n2 = Math.floor(n / 2)
  n2 -= n2 % 8
  return psum(a, lo, n2) + psum(a, lo + n2, n - n2)
}
const meanOf = (a: ArrayLike<number>) => psum(a) / a.length
function rms(a: Float64Array): number { const s = new Float64Array(a.length); for (let i = 0; i < a.length; i++) s[i] = a[i] ** 2; return Math.sqrt(meanOf(s)) }
function stdOf(a: Float64Array): number {
  const m = meanOf(a), d = new Float64Array(a.length)
  for (let i = 0; i < a.length; i++) d[i] = (a[i] - m) ** 2
  return Math.sqrt(meanOf(d))
}

/** gmeter._corr: Pearson r (np.corrcoef), 0 for a flat or too-short series. */
function corr(a: Float64Array, b: Float64Array): number {
  const n = a.length
  if (n < 2 || stdOf(a) < 1e-9 || stdOf(b) < 1e-9) return 0.0
  const ma = meanOf(a), mb = meanOf(b)
  let sab = 0, saa = 0, sbb = 0
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y }
  const r = (sab / (n - 1)) / Math.sqrt(saa / (n - 1)) / Math.sqrt(sbb / (n - 1))
  return Math.min(Math.max(r, -1), 1)
}

/** The orthogonal polar factor W of a 2×2 [[a, b], [c, d]] — LAPACK's U·Vᵀ of its SVD, in closed
 *  form. gmeter's `R = Vt.T @ U.T` is Wᵀ (rotation when det ≥ 0, else a reflection, as numpy's). */
function polar(a: number, b: number, c: number, d: number): [number, number, number, number] {
  if (a * d - b * c >= 0) {
    const p = a + d, q = c - b, h = Math.hypot(p, q)
    return h > 0 ? [p / h, -q / h, q / h, p / h] : [1, 0, 0, 1]
  }
  const p = a - d, q = b + c, h = Math.hypot(p, q)
  return h > 0 ? [p / h, q / h, q / h, -p / h] : [1, 0, 0, 1]
}

/** np.arange(start, stop, step): start + i·((start + step) − start), fused as numpy's fill is. */
function arange(start: number, stop: number, step: number): Float64Array {
  const n = Math.max(0, Math.ceil((stop - start) / step)), delta = (start + step) - start
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) out[i] = fma(i, delta, start)
  return out
}

const deg = (r: number) => r * (180.0 / Math.PI)
const pick = (a: Float64Array, m: Uint8Array) => {
  let k = 0
  for (let i = 0; i < m.length; i++) k += m[i]
  const out = new Float64Array(k)
  for (let i = 0, j = 0; i < m.length; i++) if (m[i]) out[j++] = a[i]
  return out
}

// ---- the GPS reference ------------------------------------------------------------------------

interface GpsG { long: Float64Array; lat: Float64Array; fx: Float64Array; fy: Float64Array; moving: Uint8Array }

/** gmeter._medfilt: an edge-shrinking running median of 5. */
function medfilt5(a: Float64Array): Float64Array {
  const n = a.length, h = 2, out = new Float64Array(n)
  // WEB-38: an insertion sort of the ≤ 5 window into one reused buffer, not a sorted copy per
  // sample — the same order statistics, so the same answer; a window holding a NaN takes the
  // general path (np.median's NaN rules).
  const w = new Float64Array(5)
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - h), hi = Math.min(n, i + h + 1), m = hi - lo
    let k = 0, nan = false
    for (let j = lo; j < hi; j++) {
      const v = a[j]
      if (v !== v) { nan = true; break }
      let p = k++
      while (p > 0 && w[p - 1] > v) { w[p] = w[p - 1]; p-- }
      w[p] = v
    }
    out[i] = nan ? median(a.subarray(lo, hi)) : m % 2 ? w[m >> 1] : (w[(m >> 1) - 1] + w[m >> 1]) / 2
  }
  return out
}

/** np.median by selection, not a full sort (WEB-38: the axis check's medians run over every ACCL
 *  sample): the same middle values as a sort, so the same result; a NaN takes np.median's path. */
function medianSelect(src: ArrayLike<number>): number {
  const n = src.length
  if (n < 64) return median(src)
  const a = Float64Array.from(src)
  for (let i = 0; i < n; i++) if (a[i] !== a[i]) return median(src)
  const m = n >> 1
  const hiV = select(a, m)
  if (n % 2) return hiV
  // the largest of a[0..m) is the (m-1)th order statistic once a[m] is in place
  let loV = a[0]
  for (let i = 1; i < m; i++) if (a[i] > loV) loV = a[i]
  return (loV + hiV) / 2
}

/** Hoare quickselect: a[k] becomes the k-th smallest, everything before it ≤ it. */
function select(a: Float64Array, k: number): number {
  let l = 0, r = a.length - 1
  while (r > l) {
    const mid = (l + r) >> 1
    // median of three as the pivot
    let x = a[l], y = a[mid], z = a[r]
    if (x > y) { const t = x; x = y; y = t }
    if (y > z) { y = z; if (x > y) y = x }
    const piv = y
    let i = l, j = r
    while (i <= j) {
      while (a[i] < piv) i++
      while (a[j] > piv) j--
      if (i <= j) { const t = a[i]; a[i] = a[j]; a[j] = t; i++; j-- }
    }
    if (k <= j) r = j
    else if (k >= i) l = i
    else break
  }
  return a[k]
}

/** gmeter._gps_derived_g. */
function gpsDerivedG(gt: Float64Array, gx: Float64Array, gy: Float64Array, gspeed: Float64Array): GpsG {
  const n = gt.length
  const dt = gradient1(gt)
  const pos: number[] = []
  for (let i = 0; i < n; i++) if (dt[i] > 0) pos.push(dt[i])
  const fill = pos.length ? median(pos) : 1.0
  for (let i = 0; i < n; i++) if (dt[i] <= 0) dt[i] = fill
  const xs = boxcar(medfilt5(gx), 11), ys = boxcar(medfilt5(gy), 11)
  const vx = gradient1(xs), vy = gradient1(ys)
  const fx = new Float64Array(n), fy = new Float64Array(n), psi = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    vx[i] /= dt[i]; vy[i] /= dt[i]
    const m = Math.max(Math.hypot(vx[i], vy[i]), 1e-6)
    fx[i] = vx[i] / m; fy[i] = vy[i] / m
    psi[i] = Math.atan2(vy[i], vx[i])
  }
  const yawRate = gradient1(boxcar(unwrap(psi), 11))
  const spd = boxcar(gspeed, 9)
  const dv = gradient1(spd)
  const long = new Float64Array(n), lat = new Float64Array(n), moving = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    long[i] = Math.min(Math.max(dv[i] / dt[i] / G, -2.0), 2.0)
    lat[i] = Math.min(Math.max(spd[i] * (yawRate[i] / dt[i]) / G, -3.0), 3.0)
    moving[i] = spd[i] > MOVING_MS ? 1 : 0
  }
  return { long, lat, fx, fy, moving }
}

// ---- the axis guard ---------------------------------------------------------------------------

/** gmeter.axis_check. */
export function axisCheck(accl: ImuColumns, grav: ImuColumns): AxisCheck | null {
  if (accl.t.length < 10 || grav.t.length < 4) return null
  const ta = accl.t, n = ta.length
  const span = ta[n - 1] - ta[0]
  if (span <= 0) return null
  const w = Math.max(pyRound(AXIS_SMOOTH_S * n / span), 1)
  const ax = boxcar(accl.x, w), ay = boxcar(accl.y, w), az = boxcar(accl.z, w)
  const gc = [grav.x, grav.y, grav.z]
  const g0 = new Float64Array(n), g1 = new Float64Array(n), g2 = new Float64Array(n)
  interpMany(ta, grav.t, [gc[GRAV_PERM[0]], gc[GRAV_PERM[1]], gc[GRAV_PERM[2]]], [g0, g1, g2])
  const gn = new Float64Array(n)
  for (let i = 0; i < n; i++) gn[i] = Math.sqrt(g0[i] * g0[i] + g1[i] * g1[i] + g2[i] * g2[i])
  if (medianSelect(gn) < MIN_GRAV_NORM) return { n: 0, tiltDeg: NaN, measurable: true, ok: false, hasDirection: false }
  const ang: number[] = []
  for (let i = 0; i < n; i++) {
    const m = Math.sqrt(ax[i] * ax[i] + ay[i] * ay[i] + az[i] * az[i])
    if (!(Math.abs(m - G) < AXIS_QUIET_TOL * G)) continue
    const ma = Math.max(m, 1e-12), mg = Math.max(gn[i], 1e-12)
    const dot = (ax[i] / ma) * (g0[i] / mg) + (ay[i] / ma) * (g1[i] / mg) + (az[i] / ma) * (g2[i] / mg)
    ang.push(Math.acos(Math.min(Math.max(dot, -1.0), 1.0)))
  }
  if (ang.length < AXIS_MIN_QUIET) return { n: ang.length, tiltDeg: NaN, measurable: false, ok: true, hasDirection: true }
  const tilt = deg(medianSelect(ang))
  return { n: ang.length, tiltDeg: tilt, measurable: true, ok: Number.isFinite(tilt) && tilt <= AXIS_MAX_TILT_DEG, hasDirection: true }
}

// ---- the transform ----------------------------------------------------------------------------

/** gmeter._horizontal_accel: the two in-plane components (m/s²) at the ACCL stamps. */
function horizontalAccel(accl: ImuColumns, grav: ImuColumns, cori: QuatColumns): [Float64Array, Float64Array] {
  const ta = accl.t, n = ta.length
  const A = [accl.x, accl.y, accl.z], gc = [grav.x, grav.y, grav.z]
  const gp = [new Float64Array(n), new Float64Array(n), new Float64Array(n)]
  interpMany(ta, grav.t, GRAV_PERM.map((p) => gc[p]), gp)
  for (let i = 0; i < n; i++) {
    const m = Math.max(Math.sqrt(gp[0][i] * gp[0][i] + gp[1][i] * gp[1][i] + gp[2][i] * gp[2][i]), 1e-12)
    gp[0][i] /= m; gp[1][i] /= m; gp[2][i] /= m
  }
  const qw = new Float64Array(n), qx = new Float64Array(n), qy = new Float64Array(n), qz = new Float64Array(n)
  interpMany(ta, cori.t, [cori.w, cori.x, cori.y, cori.z], [qw, qx, qy, qz])
  // the columns in CORI's element order, hoisted out of the loop
  const A0 = A[GRAV_PERM[0]], A1 = A[GRAV_PERM[1]], A2 = A[GRAV_PERM[2]]
  const G0 = gp[GRAV_PERM[0]], G1 = gp[GRAV_PERM[1]], G2 = gp[GRAV_PERM[2]]
  const lw0 = new Float64Array(n), lw1 = new Float64Array(n), lw2 = new Float64Array(n)
  let s0 = 0, s1 = 0, s2 = 0
  for (let i = 0; i < n; i++) {
    let qn = Math.sqrt(qw[i] ** 2 + qx[i] ** 2 + qy[i] ** 2 + qz[i] ** 2)
    if (qn === 0) qn = 1.0
    const w = qw[i] / qn, x = -(qx[i] / qn), y = -(qy[i] / qn), z = -(qz[i] / qn)   // the conjugate
    const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - z * w), r02 = 2 * (x * z + y * w)
    const r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w)
    const r20 = 2 * (x * z - y * w), r21 = 2 * (y * z + x * w), r22 = 1 - 2 * (x * x + y * y)
    // linear accel and gravity, both in CORI's element order (GRAV_PERM)
    const v0 = G0[i], v1 = G1[i], v2 = G2[i]
    const l0 = A0[i] - G * v0, l1 = A1[i] - G * v1, l2 = A2[i] - G * v2
    lw0[i] = r00 * l0 + r01 * l1 + r02 * l2
    lw1[i] = r10 * l0 + r11 * l1 + r12 * l2
    lw2[i] = r20 * l0 + r21 * l1 + r22 * l2
    s0 += r00 * v0 + r01 * v1 + r02 * v2
    s1 += r10 * v0 + r11 * v1 + r12 * v2
    s2 += r20 * v0 + r21 * v1 + r22 * v2
  }
  let g0 = s0 / n, g1 = s1 / n, g2 = s2 / n
  const gnm = Math.sqrt(g0 * g0 + g1 * g1 + g2 * g2)
  g0 /= gnm; g1 /= gnm; g2 /= gnm
  let e1 = [0, g2, -g1]                         // gdir × x̂
  if (Math.hypot(e1[0], e1[1], e1[2]) < 1e-3) e1 = [-g2, 0, g0]   // gdir × ŷ
  const e1n = Math.sqrt(e1[0] ** 2 + e1[1] ** 2 + e1[2] ** 2)
  e1 = e1.map((v) => v / e1n)
  let e2 = [g1 * e1[2] - g2 * e1[1], g2 * e1[0] - g0 * e1[2], g0 * e1[1] - g1 * e1[0]]
  const e2n = Math.sqrt(e2[0] ** 2 + e2[1] ** 2 + e2[2] ** 2)
  e2 = e2.map((v) => v / e2n)
  const h1 = new Float64Array(n), h2 = new Float64Array(n)
  const [e10, e11, e12] = e1, [e20, e21, e22] = e2
  for (let i = 0; i < n; i++) {
    const d = lw0[i] * g0 + lw1[i] * g1 + lw2[i] * g2
    const x = lw0[i] - d * g0, y = lw1[i] - d * g1, z = lw2[i] - d * g2
    h1[i] = x * e10 + y * e11 + z * e12
    h2[i] = x * e20 + y * e21 + z * e22
  }
  const lp = Math.max(Math.trunc(LAT_SMOOTH_S * n / Math.max(ta[n - 1] - ta[0], 1e-6)), 1)
  return [boxcar(h1, lp), boxcar(h2, lp)]
}

function verdict(latCorr: number, latRmsAccl: number, latRmsGps: number): boolean {
  if (!Number.isFinite(latCorr) || latCorr < LAT_CORR_MIN) return false
  if (latRmsGps < GAIN_MIN_LAT_RMS) return true
  const gain = latRmsAccl / Math.max(latRmsGps, 1e-9)
  return GAIN_MIN <= gain && gain <= GAIN_MAX
}

function crossOf(along: Float64Array, lat: Float64Array, longRef: Float64Array, latRef: Float64Array,
  yawDeg: number, reflect: boolean): CrossCheck {
  const cl = corr(lat, latRef), ca = corr(along, longRef)
  const latRmsAccl = rms(lat), latRmsGps = rms(latRef)
  return { n: along.length, latCorr: cl, longCorr: ca, latRmsAccl, latRmsGps,
    longRmsAccl: rms(along), longRmsGps: rms(longRef), alignYawDeg: yawDeg, alignReflect: reflect,
    ok: verdict(cl, latRmsAccl, latRmsGps) }
}

/** gmeter._fit_segment: W (P_enu = P·W) for one chapter, its handedness, and its cross-check. */
function fitSegment(ta: Float64Array, h1: Float64Array, h2: Float64Array, gt: Float64Array, ref: GpsG):
  { W: number[]; reflect: boolean; cross: CrossCheck | null } {
  const n = gt.length
  const p0 = interp(gt, ta, h1), p1 = interp(gt, ta, h2)
  const m = new Uint8Array(n)
  for (let i = 0; i < n; i++) { p0[i] /= G; p1[i] /= G; m[i] = ref.moving[i] && Number.isFinite(p0[i]) && Number.isFinite(p1[i]) ? 1 : 0 }
  const P0 = pick(p0, m), P1 = pick(p1, m), lg = pick(ref.long, m), la = pick(ref.lat, m)
  const fx = pick(ref.fx, m), fy = pick(ref.fy, m)
  const k = P0.length
  if (k < 10) return { W: [1, 0, 0, 1], reflect: false, cross: null }
  const ax = new Float64Array(k), ay = new Float64Array(k)
  for (let i = 0; i < k; i++) { ax[i] = lg[i] * fx[i] + la[i] * -fy[i]; ay[i] = lg[i] * fy[i] + la[i] * fx[i] }
  let best: { score: number; s: number; W: number[]; ca: number; cl: number; along: Float64Array; lat: Float64Array } | null = null
  for (const s of [1, -1]) {
    let a = 0, b = 0, c = 0, d = 0
    for (let i = 0; i < k; i++) { const q1 = s * P1[i]; a += P0[i] * ax[i]; b += P0[i] * ay[i]; c += q1 * ax[i]; d += q1 * ay[i] }
    const W = polar(a, b, c, d)
    const along = new Float64Array(k), lat = new Float64Array(k)
    for (let i = 0; i < k; i++) {
      const q1 = s * P1[i]
      const e = P0[i] * W[0] + q1 * W[2], nn = P0[i] * W[1] + q1 * W[3]
      along[i] = e * fx[i] + nn * fy[i]
      lat[i] = e * -fy[i] + nn * fx[i]
    }
    const ca = corr(along, lg), cl = corr(lat, la), score = ca + cl
    if (best === null || score > best.score) best = { score, s, W, ca, cl, along, lat }
  }
  const B = best!
  const reflect = B.s === -1
  // R = Wᵀ: yaw = atan2(R[1,0], R[0,0]) = atan2(W[0,1], W[0,0])
  const yaw = deg(Math.atan2(B.W[1], B.W[0]))
  const latRmsAccl = rms(B.lat), latRmsGps = rms(la)
  return { W: B.W, reflect, cross: { n: k, latCorr: B.cl, longCorr: B.ca, latRmsAccl, latRmsGps,
    longRmsAccl: rms(B.along), longRmsGps: rms(lg), alignYawDeg: yaw, alignReflect: reflect,
    ok: verdict(B.cl, latRmsAccl, latRmsGps) } }
}

/** gmeter._yaw_drift_correction: per-sample residual yaw (rad) at `ta`, or null. */
function yawDrift(ta: Float64Array, e: Float64Array, nn: Float64Array, gt: Float64Array, ref: GpsG): Float64Array | null {
  const n = gt.length
  if (n < 2) return null
  const ie = interp(gt, ta, e), inn = interp(gt, ta, nn)
  const ge = new Float64Array(n), gn = new Float64Array(n)
  for (let i = 0; i < n; i++) { ge[i] = ref.long[i] * ref.fx[i] + ref.lat[i] * -ref.fy[i]; gn[i] = ref.long[i] * ref.fy[i] + ref.lat[i] * ref.fx[i] }
  const centres: number[] = [], angles: number[] = []
  const tf = gt[0], tl = gt[n - 1]
  // WEB-38: on sorted stamps (the usual case) each window is one run found by a pointer that only
  // moves forward, not a scan of the whole recording per window — the same samples, in order.
  let sortedT = true
  for (let i = 1; i < n; i++) if (!(gt[i] >= gt[i - 1])) { sortedT = false; break }
  let from = 0
  for (const t0 of arange(tf, Math.max(tl - YAW_WIN_S, tf) + YAW_HOP_S, YAW_HOP_S)) {
    const idx: number[] = []
    if (sortedT) {
      while (from < n && gt[from] < t0) from++
      for (let i = from; i < n && gt[i] < t0 + YAW_WIN_S; i++) if (ref.moving[i]) idx.push(i)
    } else {
      for (let i = 0; i < n; i++) if (ref.moving[i] && gt[i] >= t0 && gt[i] < t0 + YAW_WIN_S) idx.push(i)
    }
    if (idx.length < YAW_MIN_SAMPLES) continue
    const latW = Float64Array.from(idx, (i) => ref.lat[i])
    if (rms(latW) < YAW_MIN_LAT_RMS) continue
    let sxx = 0, sxy = 0, syy = 0
    for (let k = 0; k < idx.length; k++) {
      const w = Math.abs(latW[k]), x = ge[idx[k]] * w, y = gn[idx[k]] * w
      sxx += x * x; sxy += x * y; syy += y * y
    }
    const tr = sxx + syy, disc = Math.sqrt((sxx - syy) ** 2 + 4 * sxy * sxy)
    const sv0 = Math.sqrt(Math.max((tr + disc) / 2, 0)), sv1 = Math.sqrt(Math.max((tr - disc) / 2, 0))
    if (sv0 <= 0 || sv1 / sv0 < YAW_MIN_COND) continue
    centres.push(meanOf(Float64Array.from(idx, (i) => gt[i])))
    // _fit_yaw: h = (A·w)ᵀ(B·w); r = polar(h)ᵀ; angle = atan2(r[1,0], r[0,0])
    let a = 0, b = 0, c = 0, d = 0
    for (let k = 0; k < idx.length; k++) {
      const w = Math.abs(latW[k]), i = idx[k]
      const A0 = ie[i] * w, A1 = inn[i] * w, B0 = ge[i] * w, B1 = gn[i] * w
      a += A0 * B0; b += A0 * B1; c += A1 * B0; d += A1 * B1
    }
    const W = polar(a, b, c, d)
    angles.push(Math.atan2(W[1], W[0]))
  }
  if (centres.length < YAW_MIN_WINDOWS) return null
  const order = centres.map((_, i) => i).sort((p, q) => centres[p] - centres[q] || p - q)
  const C = Float64Array.from(order, (i) => centres[i])
  const Ang = unwrap(order.map((i) => angles[i]))
  const theta = interp(ta, C, Ang)
  const last = C.length - 1
  for (const [first, i0, i1] of [[true, 0, 1], [false, last, last - 1]] as const) {
    const span = C[i0] - C[i1]
    if (Math.abs(span) < 1e-9) continue
    const slope = (Ang[i0] - Ang[i1]) / span
    for (let i = 0; i < ta.length; i++) {
      if (first ? ta[i] < C[0] : ta[i] > C[last]) theta[i] = Ang[i0] + slope * (ta[i] - C[i0])
    }
  }
  return theta
}

function mergeCrosses(cs: CrossCheck[]): CrossCheck | null {
  cs = cs.filter((c) => c.n > 0)
  if (!cs.length) return null
  let n = 0, wl = 0, wa = 0
  for (const c of cs) n += c.n
  for (const c of cs) wl += c.latCorr * c.n
  for (const c of cs) wa += c.longCorr * c.n
  wl /= n; wa /= n
  const wrms = (k: 'latRmsAccl' | 'latRmsGps' | 'longRmsAccl' | 'longRmsGps') => {
    let s = 0
    for (const c of cs) s += c[k] ** 2 * c.n
    return Math.sqrt(s / n)
  }
  const latRmsAccl = wrms('latRmsAccl'), latRmsGps = wrms('latRmsGps')
  return { n, latCorr: wl, longCorr: wa, latRmsAccl, latRmsGps, longRmsAccl: wrms('longRmsAccl'),
    longRmsGps: wrms('longRmsGps'), alignYawDeg: cs[0].alignYawDeg, alignReflect: cs[0].alignReflect,
    ok: verdict(wl, latRmsAccl, latRmsGps) }
}

function resample(t: Float64Array, lat: Float64Array, long: Float64Array): [Float64Array, Float64Array, Float64Array] {
  if (t.length < 2) return [t, lat, long]
  const out = gGrid(t[0], t[t.length - 1])
  return [out, interp(out, t, lat), interp(out, t, long)]
}

function gpsOnly(gt: Float64Array, ref: GpsG, axis: AxisCheck | null, cross: CrossCheck | null = null): GMeter {
  const [times, lat, long] = resample(gt, ref.lat, ref.long)
  return { times, lat, long, longGps: null, source: 'gps', axis, cross }
}

const EMPTY = (axis: AxisCheck | null = null): GMeter =>
  ({ times: new Float64Array(0), lat: new Float64Array(0), long: new Float64Array(0), longGps: null, source: 'accl', axis, cross: null })

/** gmeter.compute. `gpsSpeed` in m/s (the desktop's `self.tv / 3.6`); `segmentBounds` one
 *  [t0, t1) per chapter on the media clock, or undefined for one fit over the recording. */
export function computeGMeter(accl: ImuColumns | undefined, grav: ImuColumns | undefined, cori: QuatColumns | undefined,
  gt: Float64Array, gx: Float64Array, gy: Float64Array, gpsSpeed: Float64Array,
  segmentBounds?: [number, number][], noFixShare: number | null = null, footageS: number | null = null): GMeter {
  const ref = gt.length >= 4 ? gpsDerivedG(gt, gx, gy, gpsSpeed) : null
  const haveImu = !!accl && accl.t.length > 10 && !!grav && grav.t.length > 4 && !!cori && cori.t.length > 4
  if (!haveImu) return ref ? gpsOnly(gt, ref, null) : EMPTY()
  const ta = accl!.t, n = ta.length
  const axis = axisCheck(accl!, grav!)
  if (axis && !axis.ok) return ref ? gpsOnly(gt, ref, axis) : EMPTY(axis)

  const [h1, h2] = horizontalAccel(accl!, grav!, cori!)
  const bounds = segmentBounds ?? [[ta[0], ta[n - 1] + 1.0]]
  const longG = new Float64Array(n), latG = new Float64Array(n)
  const crosses: CrossCheck[] = []
  let fxa: Float64Array | null = null, fya: Float64Array | null = null
  if (ref) { fxa = new Float64Array(n); fya = new Float64Array(n); interpMany(ta, gt, [ref.fx, ref.fy], [fxa, fya]) }
  const movingF = ref ? Float64Array.from(ref.moving) : null
  // PARTIAL GPS: decided once for the recording; `said` collects the check where both exist
  let covered: Uint8Array | null = null, share = 0
  const said: CrossCheck[] = []
  if (ref && n > 1) {
    const cov = gpsCovered(ta, gt)
    let k = 0
    for (const c of cov) k += c
    share = noFixShare === null ? 1 - k / n : noFixShare
    if (share > PARTIAL_GPS_MIN_SHARE) covered = cov
  }
  for (const [t0, t1] of bounds) {
    let i0 = -1, i1 = -1
    for (let i = 0; i < n; i++) if (ta[i] >= t0 && ta[i] < t1) { if (i0 < 0) i0 = i; i1 = i + 1 }
    if (i0 < 0) continue
    // the ACCL stamps increase, so a chapter's samples are one run
    const tS = ta.subarray(i0, i1), h1S = h1.subarray(i0, i1), h2S = h2.subarray(i0, i1)
    let W = [1, 0, 0, 1], reflect = false, cross: CrossCheck | null = null
    let sub: { gt: Float64Array; ref: GpsG } | null = null
    if (ref) {
      const g = new Uint8Array(gt.length)
      let any = false
      for (let i = 0; i < gt.length; i++) { g[i] = gt[i] >= t0 && gt[i] < t1 ? 1 : 0; if (g[i] && ref.moving[i]) any = true }
      if (any) {
        const r: GpsG = { long: pick(ref.long, g), lat: pick(ref.lat, g), fx: pick(ref.fx, g), fy: pick(ref.fy, g),
          moving: Uint8Array.from(pick(Float64Array.from(ref.moving), g)) }
        sub = { gt: pick(gt, g), ref: r }
        ;({ W, reflect, cross } = fitSegment(tS, h1S, h2S, sub.gt, r))
      }
    }
    const k = tS.length
    let e = new Float64Array(k), nn = new Float64Array(k)
    for (let i = 0; i < k; i++) {
      const p0 = h1S[i] / G, p1 = reflect ? -(h2S[i] / G) : h2S[i] / G
      e[i] = p0 * W[0] + p1 * W[2]
      nn[i] = p0 * W[1] + p1 * W[3]
    }
    if (cross && sub) {
      const drift = yawDrift(tS, e, nn, sub.gt, sub.ref)
      if (drift) {
        const e2 = new Float64Array(k), n2 = new Float64Array(k)
        for (let i = 0; i < k; i++) {
          const c = Math.cos(drift[i]), s = Math.sin(drift[i])
          e2[i] = c * e[i] - s * nn[i]; n2[i] = s * e[i] + c * nn[i]
        }
        e = e2; nn = n2
        cross.alignYawDeg += deg(drift[Math.floor(drift.length / 2)])
      }
    }
    for (let i = 0; i < k; i++) {
      if (fxa && fya) {
        const fx = fxa[i0 + i], fy = fya[i0 + i]
        longG[i0 + i] = e[i] * fx + nn[i] * fy
        latG[i0 + i] = e[i] * -fy + nn[i] * fx
      } else { longG[i0 + i] = e[i]; latG[i0 + i] = nn[i] }
    }
    if (cross && fxa && ref && movingF) {
      const refLong = new Float64Array(k), refLat = new Float64Array(k), mvF = new Float64Array(k)
      interpMany(tS, gt, [ref.long, ref.lat, movingF], [refLong, refLat, mvF])
      const mv = new Uint8Array(k)
      for (let i = 0; i < k; i++) mv[i] = mvF[i] > 0.5 && Number.isFinite(longG[i0 + i]) && Number.isFinite(latG[i0 + i]) ? 1 : 0
      const lo = longG.subarray(i0, i1), la = latG.subarray(i0, i1)
      const m = pick(lo, mv)
      const yaw = cross.alignYawDeg
      if (covered) {
        const mc = new Uint8Array(k)
        for (let i = 0; i < k; i++) mc[i] = mv[i] & covered[i0 + i]
        const mm = pick(lo, mc)
        if (mm.length >= 10) said.push(crossOf(mm, pick(la, mc), pick(refLong, mc), pick(refLat, mc), yaw, reflect))
      }
      if (m.length >= 10) cross = crossOf(m, pick(la, mv), pick(refLong, mv), pick(refLat, mv), yaw, reflect)
    }
    if (cross) crosses.push(cross)
  }
  const cross = mergeCrosses(crosses)
  const [times, lat, long] = resample(ta, latG, longG)
  const useGps = !!cross && !cross.ok && !!ref
  let shown = cross, coverage: GpsCoverage | null = null
  if (covered) {
    const rate = (n - 1) / Math.max(ta[n - 1] - ta[0], 1e-9)
    const here = mergeCrosses(said)
    const movingS = (here ? here.n : 0) / rate
    const judged = movingS >= CROSS_CHECK_MIN_OVERLAP_S
    shown = judged ? here : null
    coverage = { footageS: footageS ? footageS : ta[n - 1] - ta[0], noFixShare: share, movingS, judged,
      explainsSource: useGps && (shown === null || shown.ok) }
  }
  if (useGps) return { ...gpsOnly(gt, ref!, axis, shown), coverage }
  let longGps: Float64Array | null = null
  if (gt.length >= 4) {
    const kmh = new Float64Array(gt.length)
    for (let i = 0; i < gt.length; i++) kmh[i] = gpsSpeed[i] * 3.6
    const spdKmh = interp(times, gt, kmh)
    longGps = boxcar(speedLongG(spdKmh, times), Math.max(pyRound(LONG_SMOOTH_S * OUTPUT_HZ), 1))
  }
  return { times, lat, long, longGps, source: 'accl', axis, cross: shown, coverage }
}
