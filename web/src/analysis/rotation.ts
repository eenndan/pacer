// WEB-73: DATA TRUST's Rotation cross-check — the port of studio/rotation.py `_cross_check` /
// `_loop_ratios` / `RotationCheck` and of the row stats_trust.TrustSection.refresh builds off
// `Session.rotation_cross`.
//
//   yaw rate (./lag.ts, the gyro on gravity) ─┐
//   valid laps' path reference (κ, κ·ds/dt) ──┴─ r / gain, corners vs straights, closed-lap ratios
//
// A lap is a closed loop, so the yaw integrated over one is exactly ±2π: the only figure here with a
// ground truth. Each channel is integrated on its own grid (the gyro on its native samples, the path
// on the GPS fixes) over the laps where both are measurable; the verdict needs the corner r ≥ 0.6,
// both channels turning the same way and the gyro's median |ratio| inside [0.90, 1.10]. The clock
// offset is the lag sweep's (./lag.ts), never re-swept here. Built with the late message: nothing
// in it runs before the first lap is posted.
//
// numpy's semantics are kept where they decide a value: np.interp (./lag.ts), np.searchsorted's
// sides in the guard erosion, np.corrcoef's guards, np.median, np.sign's NaN, Python's round() and
// f-string rounding (pyFixed) on the printed figures.

import { corr, interp, MIN_LAP_SAMPLES, type LagMeasure, type RotationInputs } from './lag'
import { deriveThreshold } from './corners'
import { median } from './np'
import { pyFixed } from './ideal'
import { fmtSigned, pyRound } from './statsTables'

export const GUARD_S = 0.5
export const CORR_MIN = 0.6
export const LOOP_MIN = 0.90, LOOP_MAX = 1.10
/** The row's word when `pathOut`. */
export const PATH_OFF = 'gyro agrees, path off'
const TWO_PI = 2.0 * Math.PI

/** rotation.RotationCheck, its fields camel-cased. `gpsLagS` null: the offset was not measured. */
export interface RotationCheck {
  n: number; corr: number; gain: number
  cornerN: number; cornerCorr: number; cornerGain: number
  straightN: number; straightRmsGyro: number; straightRmsPath: number; straightMeanGyro: number
  loopN: number; loopRatioGyro: number; loopRatioPath: number
  ok: boolean
  gpsLagS: number | null; lagCorr: number; lagCorrAtZero: number
}

/** np.searchsorted(t, v, side) on an increasing t. */
function search(t: Float64Array, lo0: number, hi0: number, v: number, right: boolean): number {
  let lo = lo0, hi = hi0
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (right ? t[m] <= v : t[m] < v) lo = m + 1; else hi = m
  }
  return lo
}

/** rotation._erode over t[a..b): true only where the mask holds over [t − guard, t + guard]. */
function erode(mask: Uint8Array, t: Float64Array, a: number, b: number, out: Uint8Array): void {
  const cum = new Int32Array(b - a + 1)
  for (let i = a; i < b; i++) cum[i - a + 1] = cum[i - a] + mask[i]
  for (let i = a; i < b; i++) {
    const lo = search(t, a, b, t[i] - GUARD_S, false) - a
    const hi = search(t, a, b, t[i] + GUARD_S, true) - a
    out[i] = mask[i] && cum[hi] - cum[lo] === hi - lo ? 1 : 0
  }
}

/** rotation._gain: the least-squares slope of a on b through the origin. */
function gain(a: Float64Array, b: Float64Array): number {
  let ab = 0, bb = 0
  for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; bb += b[i] * b[i] }
  return ab / Math.max(bb, 1e-12)
}

/** np.trapezoid(y[i0..i1), x[i0..i1)). */
function trapezoid(y: Float64Array, x: Float64Array, i0: number, i1: number): number {
  let s = 0
  for (let i = i0 + 1; i < i1; i++) s += (x[i] - x[i - 1]) * (y[i] + y[i - 1]) / 2.0
  return s
}

/** rotation._cross_check over the valid laps, the offset copied from the lag sweep (null: none). */
export function crossCheck({ yr, path }: RotationInputs, lag: LagMeasure | null): RotationCheck | null {
  const { t: pt, w: pw, k: kappa, lens } = path
  const m = pt.length
  if (m < MIN_LAP_SAMPLES) return null
  const at = interp(pt, yr.t, yr.yaw)
  const finite = new Uint8Array(m)
  let nFinite = 0
  for (let i = 0; i < m; i++) if (Number.isFinite(at[i]) && Number.isFinite(pw[i])) { finite[i] = 1; nFinite++ }
  if (nFinite < MIN_LAP_SAMPLES) return null
  const threshold = deriveThreshold(kappa)
  // eroded within each lap, never across the seam between two
  const c = new Uint8Array(m), s = new Uint8Array(m), corner = new Uint8Array(m), straight = new Uint8Array(m)
  for (let i = 0; i < m; i++) { c[i] = Math.abs(kappa[i]) >= threshold ? 1 : 0; s[i] = 1 - c[i] }
  const starts: number[] = []
  let a = 0
  for (const len of lens) {
    starts.push(a)
    erode(c, pt, a, a + len, corner)
    erode(s, pt, a, a + len, straight)
    a += len
  }
  const pick = (mask: Uint8Array, v: Float64Array) => {
    const out: number[] = []
    for (let i = 0; i < m; i++) if (mask[i] && finite[i]) out.push(v[i])
    return Float64Array.from(out)
  }
  // rotation._loop_ratios: each lap's closed-loop integral on both channels, over the same laps
  const gy: number[] = [], pa: number[] = []
  const tg = yr.t, yaw = yr.yaw
  lens.forEach((len, j) => {
    const p0 = starts[j]
    if (len <= MIN_LAP_SAMPLES) return
    const g0 = search(tg, 0, tg.length, pt[p0], false), g1 = search(tg, 0, tg.length, pt[p0 + len - 1], true)
    if (g1 - g0 <= MIN_LAP_SAMPLES) return
    gy.push(trapezoid(yaw, tg, g0, g1) / TWO_PI)
    pa.push(trapezoid(pw, pt, p0, p0 + len) / TWO_PI)
  })
  const loopN = gy.length
  const loopRatioGyro = loopN ? median(gy) : NaN, loopRatioPath = loopN ? median(pa) : NaN
  const atC = pick(corner, at), pwC = pick(corner, pw), atS = pick(straight, at), pwS = pick(straight, pw)
  const atF = pick(finite, at), pwF = pick(finite, pw)
  const cornerCorr = atC.length > 2 ? corr(atC, pwC) : 0
  const sg = Math.sign(loopRatioGyro)
  const sameWay = sg === Math.sign(loopRatioPath) && sg !== 0
  const ok = cornerCorr >= CORR_MIN && loopN > 0 && sameWay && LOOP_MIN <= Math.abs(loopRatioGyro) && Math.abs(loopRatioGyro) <= LOOP_MAX
  const ms = (v: Float64Array) => { let q = 0; for (const x of v) q += x * x; return Math.sqrt(q / v.length) }
  const mean = (v: Float64Array) => { let q = 0; for (const x of v) q += x; return q / v.length }
  return {
    n: nFinite, corr: corr(atF, pwF), gain: gain(atF, pwF),
    cornerN: atC.length, cornerCorr, cornerGain: atC.length ? gain(atC, pwC) : 0,
    straightN: atS.length, straightRmsGyro: atS.length ? ms(atS) : 0, straightRmsPath: atS.length ? ms(pwS) : 0,
    straightMeanGyro: atS.length ? mean(atS) : 0,
    loopN, loopRatioGyro, loopRatioPath, ok,
    gpsLagS: lag ? lag.lagS : null, lagCorr: lag ? lag.corr : 0, lagCorrAtZero: lag ? lag.corrAtZero : 0,
  }
}

/** RotationCheck.loop_exact: this circuit's exact closed-lap target, off the PATH's direction. */
const loopExact = (r: RotationCheck) => r.loopRatioPath < 0 ? -1.0 : 1.0
/** f"{x:.{d}f}", Python's "nan" included (a check with no measurable lap). */
const fix = (x: number, d: number) => Number.isNaN(x) ? 'nan' : pyFixed(x, d)
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
const BAND = pyRound((LOOP_MAX - 1.0) * 100.0, 1)

/** RotationCheck.path_out: passed, while the GPS path's PRINTED closed-lap error is past the band. */
export function pathOut(r: RotationCheck): boolean {
  return r.ok && pyRound(Math.abs(r.loopRatioPath - loopExact(r)) * 100.0, 1) > BAND
}

/** RotationCheck.lag_clause: the clock offset as one clause, or "" when it was not measured. */
export function lagClause(r: RotationCheck): string {
  const g = r.gpsLagS
  if (g === null) return ''
  if (Math.abs(g) < 0.005) return 'the GPS trace and the gyroscope agree on the clock to within 0.01 s'
  return `the GPS trace runs ${pyFixed(Math.abs(g), 2)} s ${g >= 0 ? 'behind' : 'ahead of'} the gyroscope, ` +
    'and these figures are measured with that offset left in'
}

/** RotationCheck.summary: the load log's line (f"{x:+.2f}": ASCII signs, "+nan"). */
export function rotationSummary(r: RotationCheck): string {
  const sg = (x: number, d: number) => (x > 0 || Object.is(x, 0) || Number.isNaN(x) ? '+' : '') + fix(x, d)
  const le = loopExact(r)
  const verdict = pathOut(r) ? PATH_OFF.toUpperCase() : r.ok ? 'AGREE' : 'DISAGREE'
  const clause = lagClause(r)
  const lag = clause ? `; ${clause} (r=${sg(r.lagCorr, 2)} at that offset against ${sg(r.lagCorrAtZero, 2)} with it left in)` : ''
  return `rotation cross-check [${verdict}] over ${r.n} samples: r=${sg(r.corr, 2)} vs path dtheta/dt (gain x${fix(r.gain, 2)}); ` +
    `corners r=${sg(r.cornerCorr, 2)} gain x${fix(r.cornerGain, 2)}; straights rms ${fix(r.straightRmsGyro, 2)} vs ` +
    `${fix(r.straightRmsPath, 2)} rad/s; closed-lap rotation ${fix(r.loopRatioGyro, 3)}x2pi measured vs ${fix(r.loopRatioPath, 3)}x2pi ` +
    `inferred (${fix(Math.abs(r.loopRatioGyro - le) * 100.0, 1)}% vs ${fix(Math.abs(r.loopRatioPath - le) * 100.0, 1)}% off an exact ` +
    `${sg(le, 3)}) over ${r.loopN} laps${lag}.`
}

/** stats_trust's `measured`: the figures, on the row when the two disagree and on the hover always. */
export const rotationMeasured = (r: RotationCheck) =>
  `over ${plural(r.loopN, 'closed lap')} the gyroscope's measured yaw integrates to ${fix(r.loopRatioGyro, 3)}×2π and the path-derived rate to ` +
  `${fix(r.loopRatioPath, 3)}×2π, against an exact ${fmtSigned(loopExact(r), 3)} · r=${fmtSigned(r.cornerCorr, 2)} between them through the corners`

/** stats_trust's Rotation cross-check row: the verdict word, its tone and the rest of the sentence. */
export function rotationRow(r: RotationCheck): { caveat: boolean; words: string; tone: 'good' | 'caution' | 'bad'; rest: string } {
  const le = loopExact(r)
  const laps = plural(r.loopN, 'closed lap')
  const gyroOff = Math.abs(r.loopRatioGyro - le) * 100.0, pathOff = Math.abs(r.loopRatioPath - le) * 100.0
  const raw = r.gpsLagS !== null ? ' (this check uses the raw GPS clock)' : ''
  const po = pathOut(r)
  const rest = po
    ? ` · the gyro counts one full turn per lap within ${fix(Math.max(gyroOff, 0.1), 1)} %, the GPS path only within ` +
      `${fix(pathOff, 1)} % (outside ±${fix(BAND, 0)} %) over ${laps}; the two match through the corners${raw}`
    : r.ok
      ? ` · the gyro and the GPS path each count one full turn per lap, within ${fix(Math.max(gyroOff, pathOff, 0.1), 1)} % over ` +
        `${laps}, and match through the corners${raw}`
      : ` · ${rotationMeasured(r)}`
  return { caveat: !r.ok || po, words: po ? PATH_OFF : r.ok ? 'agrees' : 'DISAGREES', tone: po ? 'caution' : r.ok ? 'good' : 'bad', rest }
}
