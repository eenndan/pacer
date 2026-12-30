// Corners and the clean-lap corridor (WEB-30): the port of studio/corners.py's detection, session
// geometry, corridor test and per-lap corner stats, as studio/corner_model.py + session.py apply
// them. Pure TypeScript over the core's lap columns; no DOM.
//
//   valid laps ─ corridor (consensus line over the whole-trace laps, median-length reference)
//              ─ off-line laps ─ out of the bests ─ best lap ─ clean laps
//   clean laps ─ pooled curvature (median κ on the best lap's odometer) ─ detect ─ C1…Cn
//   each valid lap ─ one spatial warp onto the best lap (session geometry de-drift) ─ corner stats
//
// numpy's semantics are kept where they decide a value (np.interp, np.gradient, np.histogram's
// edge rule, np.searchsorted, np.argmin's first minimum, Python's round-half-even); a least-squares
// fit is solved by its 2x2 normal equations where numpy uses an SVD (same solution, last-bit
// rounding), and numpy's pairwise sums are plain sums here (~1e-13 relative).

import { alike, type Change } from './alike'
import { GAP_TIME_S } from './laps'
import { interp, gradient, unwrap, pyRound } from './lag'
import { boxcar, diff, median } from './np'

// --- corners.py constants ------------------------------------------------------------------
export const KAPPA_SMOOTH_M = 8.0
export const GRID_STEP_M = 0.75
export const LOG_KAPPA_FLOOR = 1e-4
export const HYSTERESIS_RATIO = 0.8
export const MERGE_GAP_M = 10.0
export const MIN_SPAN_M = KAPPA_SMOOTH_M
export const MIN_TURN_DEG = 30.0
export const VALLEY_RATIO = 0.6
export const MIN_SPLIT_TURN_DEG = 90.0
const SPATIAL_SEARCH_FRAC = 0.02
const SPATIAL_HEADING_MIN_COS = 0.5
export const SPATIAL_MATCH_MAX_M = 3.0
export const DRIFT_STATIONS = 256
export const DRIFT_MIN_LAPS = 3
export const DRIFT_MIN_STATIONS = 32
export const ANCHOR_MIN_LAPS = 8
const DRIFT_ARC_FRAC = 0.05
export const TIMING_TRIM_K = 3.0
export const TIMING_SCALE_FLOOR_M = 0.5
export const TIMING_MIN_KEPT = 0.6
export const TIMING_MIN_SPREAD = 0.1
export const CORRIDOR_MAX_M = 10.0
export const CORRIDOR_SUSTAIN_M = 10.0
export const CORRIDOR_MIN_LAPS = 4
export const CORRIDOR_MAX_SHARE = 0.4

const DEG = 180 / Math.PI

/** One lap's local-frame trace and odometer (the desktop's `_lap_columns` xs, ys, cum). */
export interface Trace { x: Float64Array; y: Float64Array; d: Float64Array }

/** corners.Corner, in reference (best) lap odometer metres. */
export interface DetectedCorner {
  cid: number; enter: number; exit: number; apex: number; direction: 1 | -1; turnDeg: number
}

/** corners.CornerStat without the deltas (any lap minus the best lap's row), speeds in m/s. */
export interface CornerStat {
  timeS: number; minSpeed: number; minSpeedDist: number; entrySpeed: number; exitSpeed: number
}

// --- small numpy pieces ---------------------------------------------------------------------
/** np.searchsorted(a, v, 'left'). */
function searchLeft(a: ArrayLike<number>, v: number): number {
  let lo = 0, hi = a.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m }
  return lo
}

function interp1(x: number, xp: ArrayLike<number>, fp: ArrayLike<number>): number {
  return interp([x], xp, fp)[0]
}

/** np.gradient(f) on unit spacing (edge_order 1). */
function gradUnit(f: Float64Array): Float64Array {
  const n = f.length
  const out = new Float64Array(n)
  for (let i = 1; i < n - 1; i++) out[i] = (f[i + 1] - f[i - 1]) / 2.0
  out[0] = f[1] - f[0]
  out[n - 1] = f[n - 1] - f[n - 2]
  return out
}

/** corners._unit_tangents. Needs length >= 2. */
function unitTangents(x: Float64Array, y: Float64Array): [Float64Array, Float64Array] {
  const tx = gradUnit(x), ty = gradUnit(y)
  for (let i = 0; i < tx.length; i++) {
    let nrm = Math.hypot(tx[i], ty[i])
    if (nrm === 0) nrm = 1.0
    tx[i] /= nrm; ty[i] /= nrm
  }
  return [tx, ty]
}

/** np.linspace(a, b, n) (numpy's fill: i*step + a, the last set to b). */
function linspace(a: number, b: number, n: number): Float64Array {
  const out = new Float64Array(n)
  const step = (b - a) / (n - 1)
  for (let i = 0; i < n; i++) out[i] = i * step + a
  if (n > 1) out[n - 1] = b
  return out
}

/** np.trapezoid(y[j0..j1], x[j0..j1]). */
function trapezoid(y: Float64Array, x: Float64Array, j0: number, j1: number): number {
  let s = 0
  for (let i = j0; i < j1; i++) s += (x[i + 1] - x[i]) * (y[i + 1] + y[i]) / 2.0
  return s
}

// --- curvature + detection ------------------------------------------------------------------
/** corners.lap_curvature (the default, uncentred smoothing the corner model keeps on purpose). */
export function lapCurvature(x: Float64Array, y: Float64Array, d: Float64Array): Float64Array {
  const gy = gradient(y, d), gx = gradient(x, d)
  const h = new Float64Array(d.length)
  for (let i = 0; i < h.length; i++) h[i] = Math.atan2(gy[i], gx[i])
  const kappa = gradient(unwrap(h), d)
  const ds = median(diff(d))
  const w = Math.max(pyRound(KAPPA_SMOOTH_M / Math.max(ds, 1e-9)), 1)
  return w < 2 || kappa.length < w ? kappa : boxcar(kappa, w)
}

/** corners.pooled_curvature: the median κ profile on the reference lap's odometer grid. */
export function pooledCurvature(traces: Trace[], totalRef: number): { d: Float64Array; kappa: Float64Array } {
  const n = Math.max(pyRound(totalRef / GRID_STEP_M), 16)
  const s = linspace(0, 1, n)
  const profiles: Float64Array[] = []
  for (const tr of traces) {
    const keep: number[] = [0]
    for (let i = 1; i < tr.d.length; i++) if (tr.d[i] - tr.d[i - 1] > 1e-9) keep.push(i)
    const pick = (a: Float64Array) => Float64Array.from(keep, (i) => a[i])
    const x = pick(tr.x), y = pick(tr.y), d = pick(tr.d)
    if (d.length < 8 || !(d[d.length - 1] > 0)) continue
    const k = lapCurvature(x, y, d)
    if (!k.every(Number.isFinite)) continue
    const last = d[d.length - 1]
    profiles.push(interp(s, d.map((v) => v / last), k))
  }
  const grid = s.map((v) => v * totalRef)
  const kappa = new Float64Array(n)
  if (profiles.length) {
    const col = new Float64Array(profiles.length)
    for (let i = 0; i < n; i++) {
      for (let p = 0; p < profiles.length; p++) col[p] = profiles[p][i]
      kappa[i] = median(col)
    }
  }
  return { d: grid, kappa }
}

/** corners.derive_threshold: Otsu on log10|κ| over np.histogram's 128 bins. */
export function deriveThreshold(kappa: Float64Array): number {
  const n = kappa.length
  const a = new Float64Array(n)
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < n; i++) {
    a[i] = Math.log10(Math.max(Math.abs(kappa[i]), LOG_KAPPA_FLOOR))
    if (a[i] < lo) lo = a[i]
    if (a[i] > hi) hi = a[i]
  }
  if (lo === hi) { lo -= 0.5; hi += 0.5 }
  const B = 128
  const edges = linspace(lo, hi, B + 1)
  const hist = new Float64Array(B)
  const span = hi - lo
  for (let i = 0; i < n; i++) {
    // numpy's uniform-bin index, then its fix-up against the edges themselves.
    let k = Math.trunc(((a[i] - lo) / span) * B)
    if (k === B) k -= 1
    if (a[i] < edges[k]) k -= 1
    else if (a[i] >= edges[k + 1] && k !== B - 1) k += 1
    hist[k]++
  }
  let total = 0
  for (const h of hist) total += h
  total = Math.max(total, 1)
  let w0 = 0, mu = 0, best = -Infinity, arg = 0
  const w0s = new Float64Array(B), mus = new Float64Array(B), centers = new Float64Array(B)
  for (let i = 0; i < B; i++) {
    centers[i] = (edges[i] + edges[i + 1]) / 2.0
    const p = hist[i] / total
    w0 += p; mu += p * centers[i]
    w0s[i] = w0; mus[i] = mu
  }
  for (let i = 0; i < B; i++) {
    const w1 = 1.0 - w0s[i]
    let b = (mu * w0s[i] - mus[i]) ** 2 / (w0s[i] * w1)
    if (!Number.isFinite(b)) b = 0
    if (b > best) { best = b; arg = i }
  }
  return 10.0 ** centers[arg]
}

/** corners.detect_corners: hysteresis, sign split, jitter re-merge, valley split, filters. */
export function detectCorners(dists: Float64Array, kappa: Float64Array, threshold?: number): DetectedCorner[] {
  const n = dists.length
  if (n < 3) return []
  const hi = threshold ?? deriveThreshold(kappa)
  const lo = hi * HYSTERESIS_RATIO
  const a = kappa.map(Math.abs)
  const spans: Array<[number, number]> = []
  for (let i = 0; i < n;) {
    if (a[i] >= hi) {
      let j0 = i, j1 = i
      while (j0 > 0 && a[j0 - 1] >= lo) j0--
      while (j1 + 1 < n && a[j1 + 1] >= lo) j1++
      spans.push([j0, j1])
      i = j1 + 1
    } else i++
  }
  let parts: Array<[number, number]> = []
  for (const [j0, j1] of spans) {
    let start = j0
    for (let c = j0; c < j1; c++) {
      if (Math.sign(kappa[c + 1]) !== Math.sign(kappa[c])) { parts.push([start, c]); start = c + 1 }
    }
    parts.push([start, j1])
  }
  parts = parts.filter(([j0, j1]) => {
    if (j1 < j0) return false
    let m = -Infinity
    for (let i = j0; i <= j1; i++) if (a[i] > m) m = a[i]
    return m >= hi
  })
  const dir = (j0: number, j1: number): 1 | -1 => {
    let k = j0
    for (let i = j0 + 1; i <= j1; i++) if (a[i] > a[k]) k = i
    return kappa[k] > 0 ? 1 : -1
  }
  const merged: Array<[number, number]> = []
  for (const p of parts) {
    const last = merged[merged.length - 1]
    if (last && dir(...last) === dir(...p) && dists[p[0]] - dists[last[1]] <= MERGE_GAP_M) last[1] = p[1]
    else merged.push([p[0], p[1]])
  }
  const inPart = new Uint8Array(n)
  for (const [j0, j1] of parts) for (let i = j0; i <= j1; i++) inPart[i] = 1
  const pieces = merged.flatMap(([j0, j1]) => valleySplit(dists, kappa, a, inPart, j0, j1))
  const out: DetectedCorner[] = []
  for (const [j0, j1] of pieces) {
    if (dists[j1] - dists[j0] < MIN_SPAN_M) continue
    const turn = Math.abs(trapezoid(kappa, dists, j0, j1)) * DEG
    if (turn < MIN_TURN_DEG) continue
    let sw = 0, sdw = 0
    for (let i = j0; i <= j1; i++) { sdw += dists[i] * a[i]; sw += a[i] }
    out.push({ cid: out.length + 1, enter: dists[j0], exit: dists[j1], apex: sdw / sw,
      direction: dir(j0, j1), turnDeg: turn })
  }
  return out
}

function valleySplit(dists: Float64Array, kappa: Float64Array, a: Float64Array, inPart: Uint8Array,
  j0: number, j1: number): Array<[number, number]> {
  const m = j1 - j0 + 1
  if (m < 3) return [[j0, j1]]
  const left = new Float64Array(m), right = new Float64Array(m), ratio = new Float64Array(m)
  for (let i = 0; i < m; i++) left[i] = Math.max(i ? left[i - 1] : -Infinity, a[j0 + i])
  for (let i = m - 1; i >= 0; i--) right[i] = Math.max(i < m - 1 ? right[i + 1] : -Infinity, a[j0 + i])
  for (let i = 0; i < m; i++) ratio[i] = a[j0 + i] / Math.max(Math.min(left[i], right[i]), 1e-12)
  const minima: number[] = []
  for (let i = 1; i < m - 1; i++) {
    const v = a[j0 + i]
    if (v <= a[j0 + i - 1] && v <= a[j0 + i + 1] && ratio[i] <= VALLEY_RATIO && inPart[j0 + i]) minima.push(i)
  }
  minima.sort((p, q) => ratio[p] - ratio[q])   // stable, as argsort(kind="stable")
  const onItsOwn = (k0: number, k1: number) =>
    dists[k1] - dists[k0] >= MIN_SPAN_M && Math.abs(trapezoid(kappa, dists, k0, k1)) * DEG >= MIN_SPLIT_TURN_DEG
  for (const i of minima) {
    const cut = j0 + i
    if (onItsOwn(j0, cut) && onItsOwn(cut, j1)) {
      return [...valleySplit(dists, kappa, a, inPart, j0, cut), ...valleySplit(dists, kappa, a, inPart, cut, j1)]
    }
  }
  return [[j0, j1]]
}

// --- session geometry -----------------------------------------------------------------------
interface Frame { ax: Float64Array; ay: Float64Array; atx: Float64Array; aty: Float64Array; nx: Float64Array; ny: Float64Array }

/** corners._station_frame */
function stationFrame(st: Float64Array, ref: Trace): Frame {
  const ax = interp(st, ref.d, ref.x), ay = interp(st, ref.d, ref.y)
  const [rtx, rty] = unitTangents(ref.x, ref.y)
  const atx = interp(st, ref.d, rtx), aty = interp(st, ref.d, rty)
  for (let i = 0; i < st.length; i++) {
    let nrm = Math.hypot(atx[i], aty[i])
    if (nrm === 0) nrm = 1.0
    atx[i] /= nrm; aty[i] /= nrm
  }
  return { ax, ay, atx, aty, nx: aty.map((v) => -v), ny: atx }
}

/** corners.perpendicular_offsets */
function perpendicularOffsets(st: Float64Array, totalRef: number, f: Frame, lap: Trace): Float64Array {
  const out = new Float64Array(st.length).fill(NaN)
  const n = lap.d.length
  if (n < 2 || !(lap.d[n - 1] > 0) || totalRef <= 0) return out
  const k = Math.min(Math.max(5, Math.trunc(DRIFT_ARC_FRAC * n)), n)
  const [ltx, lty] = unitTangents(lap.x, lap.y)
  const total = lap.d[n - 1]
  for (let s = 0; s < st.length; s++) {
    const c = Math.min(Math.max(searchLeft(lap.d, st[s] / totalRef * total), 0), n - 1)
    let best = Infinity, bdx = 0, bdy = 0
    for (let m = -k; m <= k; m++) {
      const j = Math.min(Math.max(c + m, 0), n - 1)
      if (!(f.atx[s] * ltx[j] + f.aty[s] * lty[j] >= SPATIAL_HEADING_MIN_COS)) continue
      const dx = lap.x[j] - f.ax[s], dy = lap.y[j] - f.ay[s]
      const d2 = dx * dx + dy * dy
      if (d2 < best) { best = d2; bdx = dx; bdy = dy }
    }
    if (Number.isFinite(best)) out[s] = f.nx[s] * bdx + f.ny[s] * bdy
  }
  return out
}

/** np.linalg.lstsq of off ≈ [nx ny]·t over the `keep` stations, by the 2x2 normal equations. */
function lstsq2(off: Float64Array, nx: Float64Array, ny: Float64Array, keep: (i: number) => boolean): [number, number] {
  let sxx = 0, sxy = 0, syy = 0, sxo = 0, syo = 0
  for (let i = 0; i < off.length; i++) {
    if (!keep(i)) continue
    sxx += nx[i] * nx[i]; sxy += nx[i] * ny[i]; syy += ny[i] * ny[i]
    sxo += nx[i] * off[i]; syo += ny[i] * off[i]
  }
  const det = sxx * syy - sxy * sxy
  if (Math.abs(det) <= 1e-12 * (sxx + syy) ** 2) {
    // Rank one: lstsq's minimum-norm answer lies along the one direction the normals span.
    const tr = sxx + syy
    if (tr === 0) return [0, 0]
    return [sxo / tr, syo / tr]
  }
  return [(syy * sxo - sxy * syo) / det, (sxx * syo - sxy * sxo) / det]
}

/** corners._rigid_shift */
function rigidShift(off: Float64Array, nx: Float64Array, ny: Float64Array): { t: [number, number]; rms: number } {
  let nOk = 0
  for (const v of off) if (Number.isFinite(v)) nOk++
  if (nOk < DRIFT_MIN_STATIONS) return { t: [0, 0], rms: 0 }
  const t = lstsq2(off, nx, ny, (i) => Number.isFinite(off[i]))
  let ss = 0
  for (let i = 0; i < off.length; i++) if (Number.isFinite(off[i])) ss += (off[i] - (nx[i] * t[0] + ny[i] * t[1])) ** 2
  return { t, rms: Math.sqrt(ss / nOk) }
}

/** corners.robust_shift */
export function robustShift(off: Float64Array, nx: Float64Array, ny: Float64Array, scale: number): [number, number] | null {
  const n = off.length
  const ok = new Uint8Array(n)
  let nOk = 0
  for (let i = 0; i < n; i++) if (Number.isFinite(off[i])) { ok[i] = 1; nOk++ }
  if (nOk < DRIFT_MIN_STATIONS) return null
  let keep = new Uint8Array(n)
  let nKeep = 0
  for (let i = 0; i < n; i++) if (ok[i] && Math.abs(off[i]) <= TIMING_TRIM_K * scale) { keep[i] = 1; nKeep++ }
  if (nKeep < TIMING_MIN_KEPT * nOk) { keep = ok.slice(); nKeep = nOk }
  let t: [number, number] = [0, 0]
  for (let it = 0; it < 12; it++) {
    if (nKeep < Math.max(DRIFT_MIN_STATIONS, TIMING_MIN_KEPT * nOk)) return null
    let a = 0, b = 0, c = 0
    for (let i = 0; i < n; i++) if (keep[i]) { a += nx[i] * nx[i]; b += nx[i] * ny[i]; c += ny[i] * ny[i] }
    a /= nKeep; b /= nKeep; c /= nKeep
    const lmin = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b)
    if (lmin < TIMING_MIN_SPREAD) return null
    const k = keep
    t = lstsq2(off, nx, ny, (i) => k[i] === 1)
    const next = new Uint8Array(n)
    let nNext = 0, same = true
    for (let i = 0; i < n; i++) {
      if (ok[i] && Math.abs(off[i] - (nx[i] * t[0] + ny[i] * t[1])) <= TIMING_TRIM_K * scale) { next[i] = 1; nNext++ }
      if (next[i] !== keep[i]) same = false
    }
    if (same) break
    keep = next; nKeep = nNext
  }
  return t
}

/** corners.SessionGeometry, as far as the corridor and the corner warp read it. */
export interface Geometry {
  stations: Float64Array; totalRef: number; frame: Frame; selfOffset: Float64Array
  consensus: Float64Array; shift: Map<number, [number, number]>; lapOffsets: Map<number, Float64Array>
  nLaps: number
}

/** corners.session_geometry */
export function sessionGeometry(ref: Trace | null, laps: Map<number, Trace>): Geometry | null {
  if (!ref || laps.size < DRIFT_MIN_LAPS || ref.d.length < 2) return null
  const totalRef = ref.d[ref.d.length - 1]
  if (!(totalRef > 0)) return null
  const step = totalRef / DRIFT_STATIONS
  const stations = new Float64Array(DRIFT_STATIONS)
  for (let i = 0; i < DRIFT_STATIONS; i++) stations[i] = i * step + step / 2.0
  const frame = stationFrame(stations, ref)
  const selfOffset = perpendicularOffsets(stations, totalRef, frame, ref)
  const ids = [...laps.keys()].sort((p, q) => p - q)
  const offs = new Map<number, Float64Array>()
  let anyFinite = false
  for (const id of ids) {
    const o = perpendicularOffsets(stations, totalRef, frame, laps.get(id)!)
    for (let i = 0; i < o.length; i++) { o[i] -= selfOffset[i]; if (Number.isFinite(o[i])) anyFinite = true }
    offs.set(id, o)
  }
  if (!anyFinite) return null
  const consensus = new Float64Array(DRIFT_STATIONS)
  let nFinite = 0
  const col: number[] = []
  for (let s = 0; s < DRIFT_STATIONS; s++) {
    col.length = 0
    for (const id of ids) { const v = offs.get(id)![s]; if (!Number.isNaN(v)) col.push(v) }
    consensus[s] = col.length ? median(col) : NaN
    if (Number.isFinite(consensus[s])) nFinite++
  }
  if (nFinite < DRIFT_MIN_STATIONS) return null
  const shift = new Map<number, [number, number]>(), lapOffsets = new Map<number, Float64Array>()
  for (const id of ids) {
    const o = offs.get(id)!.map((v, i) => v - consensus[i])
    shift.set(id, rigidShift(o, frame.nx, frame.ny).t)
    lapOffsets.set(id, o)
  }
  return { stations, totalRef, frame, selfOffset, consensus, shift, lapOffsets, nLaps: ids.length }
}

/** SessionGeometry.residual_scale */
export function residualScale(g: Geometry): number {
  const r: number[] = []
  const { nx, ny } = g.frame
  for (const [id, off] of g.lapOffsets) {
    const t = g.shift.get(id)
    if (!t) continue
    for (let i = 0; i < off.length; i++) {
      const v = Math.abs(off[i] - (nx[i] * t[0] + ny[i] * t[1]))
      if (Number.isFinite(v)) r.push(v)
    }
  }
  const mad = r.length ? 1.4826 * median(r) : 0
  return Math.max(mad, TIMING_SCALE_FLOOR_M)
}

/** SessionGeometry.offsets(lap) - consensus: one lap's offsets from the consensus line (WEB-53:
 *  the sector de-drift's input for a lap outside the consensus set). */
export function consensusOffset(g: Geometry, lap: Trace): Float64Array {
  const o = perpendicularOffsets(g.stations, g.totalRef, g.frame, lap)
  return o.map((v, i) => v - g.selfOffset[i] - g.consensus[i])
}

/** corners.sustained_max: the largest value `r` holds for `k` consecutive (circular) stations. */
export function sustainedMax(r: Float64Array, k: number): number {
  const n = r.length
  if (!n) return 0
  k = Math.trunc(Math.min(Math.max(k, 1), n))
  let best = -Infinity
  for (let s = 0; s < n; s++) {
    let m = Infinity
    for (let j = 0; j < k; j++) {
      const v = r[(s + j) % n]
      m = Math.min(m, Number.isNaN(v) ? 0 : v)
    }
    if (m > best) best = m
  }
  return best
}

/** Session.off_line_metres over the laps that may be measured (valid, whole trace): {id: metres}. */
export function offLineMetres(traces: Map<number, Trace>): Map<number, number> {
  const out = new Map<number, number>()
  if (traces.size < CORRIDOR_MIN_LAPS) return out
  const order = [...traces.keys()]   // the caller's (session) order; the sort below is stable
  const byLen = [...order].sort((p, q) => {
    const a = traces.get(p)!.d, b = traces.get(q)!.d
    return a[a.length - 1] - b[b.length - 1]
  })
  const ref = byLen[byLen.length >> 1]
  const g = sessionGeometry(traces.get(ref)!, traces)
  if (!g) return out
  const { nx, ny } = g.frame
  const scale = residualScale(g)
  const step = g.totalRef / DRIFT_STATIONS
  const k = Math.ceil(CORRIDOR_SUSTAIN_M / step)
  for (const id of order) {
    const off = g.lapOffsets.get(id)!
    const t = robustShift(off, nx, ny, scale) ?? g.shift.get(id)!
    const r = off.map((v, i) => Math.abs(v - (nx[i] * t[0] + ny[i] * t[1])))
    const held = sustainedMax(r, k)
    if (held > CORRIDOR_MAX_M) out.set(id, held)
  }
  if (out.size >= CORRIDOR_MAX_SHARE * traces.size) out.clear()
  return out
}

// --- projection + per-lap stats -------------------------------------------------------------
/** corners._spatial_matches */
function spatialMatches(dRef: number[], totalRef: number, ref: Trace, lap: Trace,
  shift: [number, number], anchor: Array<[number, number]> | null, reachM = SPATIAL_MATCH_MAX_M): Float64Array {
  const out = new Float64Array(dRef.length).fill(NaN)
  const n = lap.d.length
  if (n < 2 || ref.d.length < 2 || totalRef <= 0 || !dRef.length) return out
  const lx = lap.x.map((v) => v - shift[0]), ly = lap.y.map((v) => v - shift[1])
  const ax = interp(dRef, ref.d, ref.x), ay = interp(dRef, ref.d, ref.y)
  if (anchor) for (let i = 0; i < dRef.length; i++) { ax[i] += anchor[i][0]; ay[i] += anchor[i][1] }
  const [rtx, rty] = unitTangents(ref.x, ref.y)
  const atx = interp(dRef, ref.d, rtx), aty = interp(dRef, ref.d, rty)
  const [ltx, lty] = unitTangents(lx, ly)
  const total = lap.d[n - 1]
  const k = Math.max(5, Math.trunc(SPATIAL_SEARCH_FRAC * n))
  for (let i = 0; i < dRef.length; i++) {
    const c = Math.min(Math.max(searchLeft(lap.d, (dRef[i] / totalRef) * total), 0), n - 1)
    const lo = Math.max(0, c - k), hi = Math.min(n, c + k + 1)
    let best = Infinity, j = -1
    for (let q = lo; q < hi; q++) {
      if (!(atx[i] * ltx[q] + aty[i] * lty[q] >= SPATIAL_HEADING_MIN_COS)) continue
      const dx = lx[q] - ax[i], dy = ly[q] - ay[i]
      const d2 = dx * dx + dy * dy
      if (d2 < best) { best = d2; j = q }
    }
    if (j < 0) continue
    let bestD2 = Infinity, bestDist = 0
    for (const [j0, j1] of [[Math.max(j - 1, 0), j], [j, Math.min(j + 1, n - 1)]]) {
      const vx = lx[j1] - lx[j0], vy = ly[j1] - ly[j0]
      const len2 = vx * vx + vy * vy
      let cd2: number, cdist: number
      if (len2 <= 0) {
        cd2 = (lx[j0] - ax[i]) ** 2 + (ly[j0] - ay[i]) ** 2
        cdist = lap.d[j0]
      } else {
        const u = Math.min(Math.max(((ax[i] - lx[j0]) * vx + (ay[i] - ly[j0]) * vy) / len2, 0), 1)
        const qx = lx[j0] + u * vx, qy = ly[j0] + u * vy
        cd2 = (qx - ax[i]) ** 2 + (qy - ay[i]) ** 2
        cdist = lap.d[j0] + u * (lap.d[j1] - lap.d[j0])
      }
      if (cd2 < bestD2) { bestD2 = cd2; bestDist = cdist }
    }
    if (bestD2 <= reachM ** 2) out[i] = bestDist
  }
  return out
}

export type Alignment = [Float64Array, Float64Array] | null

/** corners.lap_alignment */
export function lapAlignment(frame: number[], totalRef: number, totalLap: number, ref: Trace | null, lap: Trace | null,
  shift: [number, number], anchor: Array<[number, number]> | null, reachM?: number): Alignment {
  if (!ref || !lap) return null
  const m = spatialMatches(frame, totalRef, ref, lap, shift, anchor, reachM)
  const kr = [0.0], kl = [0.0]
  const order = frame.map((_, i) => i).sort((p, q) => frame[p] - frame[q])
  for (const i of order) {
    const d = frame[i], v = m[i]
    if (!Number.isFinite(v) || !(kr[kr.length - 1] < d && d < totalRef) || !(kl[kl.length - 1] < v && v < totalLap)) continue
    kr.push(d); kl.push(v)
  }
  if (kr.length === 1) return null
  kr.push(totalRef); kl.push(totalLap)
  return [Float64Array.from(kr), Float64Array.from(kl)]
}

/** corners.anchor_offsets */
export function anchorOffsets(dRef: number[], g: Geometry | null, refId: number, ref: Trace): Array<[number, number]> | null {
  if (!g || g.nLaps < ANCHOR_MIN_LAPS) return null
  const sf = stationFrame(g.stations, ref)
  const t = g.shift.get(refId) ?? [0, 0]
  const xs: number[] = [], cs: number[] = []
  for (let i = 0; i < g.stations.length; i++) {
    const c = g.consensus[i] + sf.nx[i] * t[0] + sf.ny[i] * t[1]
    if (Number.isFinite(c)) { xs.push(g.stations[i]); cs.push(c) }
  }
  if (!xs.length) return null
  const off = interp(dRef, xs, cs)
  const f = stationFrame(Float64Array.from(dRef), ref)
  return dRef.map((_, i) => [off[i] * f.nx[i], off[i] * f.ny[i]])
}

/** One lap's columns as the corner stats read them: odometer, speed (m/s), seconds from its start. */
export interface LapArrays { d: Float64Array; v: Float64Array; elapsed: Float64Array }

/** One lap's corner/straight PARTITION (corners.segment_times; CornerModel.lap_edge_resolved):
 *  the 2N+1 segment times, the lap-odometer span of each, and whether each of the 2N interior
 *  edges was matched on track (a knot of the lap's warp). What the ideal lap and the coaching
 *  ranking (./ideal.ts, ./coaching.ts) read; the corner stats are the odd segments of `times`. */
export interface LapSegments { times: Float64Array; spans: Float64Array; edgeOk: boolean[]; totalLap: number }

/** corners.lap_corner_stats, the deltas left to the reader (they are one subtraction), and the
 *  lap's partition (segment_times over [0, …edges, total], one interpolation shared). */
export function lapCornerStats(list: Pick<DetectedCorner, 'enter' | 'exit'>[], totalRef: number, L: LapArrays, align: Alignment):
  { stats: CornerStat[]; seg: LapSegments } {
  const totalLap = L.d[L.d.length - 1]
  const interior: number[] = []
  for (const c of list) interior.push(c.enter, c.exit)
  const proj = align ? interp(interior, align[0], align[1])
    : interior.map((v) => totalRef > 0 ? v * (totalLap / totalRef) : v)
  const edges = [0.0, ...proj, totalLap]
  const tAt = interp(edges, L.d, L.elapsed)
  const times = new Float64Array(edges.length - 1), spans = new Float64Array(edges.length - 1)
  for (let j = 0; j + 1 < edges.length; j++) { times[j] = tAt[j + 1] - tAt[j]; spans[j] = edges[j + 1] - edges[j] }
  // np.isin(edges, align[0]): an edge is resolved when the warp kept it as a knot.
  const knots = new Set(align ? Array.from(align[0]) : [])
  const edgeOk = align ? interior.map((v) => knots.has(v)) : interior.map(() => false)
  // A corner's slice is between its own two edges (segment 2i+1).
  const stats = list.map((_, i) => {
    const d0 = proj[2 * i], d1 = proj[2 * i + 1]
    let j = -1
    for (let q = 0; q < L.d.length; q++) if (L.d[q] >= d0 && L.d[q] <= d1 && (j < 0 || L.v[q] < L.v[j])) j = q
    let minSpeed: number, minSpeedDist: number
    if (j >= 0) { minSpeed = L.v[j]; minSpeedDist = L.d[j] }
    else { minSpeedDist = (d0 + d1) / 2.0; minSpeed = interp1(minSpeedDist, L.d, L.v) }
    return { timeS: times[2 * i + 1], minSpeed, minSpeedDist,
      entrySpeed: interp1(d0, L.d, L.v), exitSpeed: interp1(d1, L.d, L.v) }
  })
  return { stats, seg: { times, spans, edgeOk, totalLap } }
}

export interface CornerAnalysis {
  totalRef: number
  list: DetectedCorner[]
  /** The apex in local metres on the best lap (corner_model.corner_map_markers). */
  apexXY: Array<[number, number]>
  stats: Map<number, CornerStat[]>
  /** Each other lap's warp onto the best lap (CornerModel.lap_alignment, the knots best-odometer →
   *  lap-odometer); absent where none could be built (Session._warp_to_best's normalized map). */
  warps: Map<number, [Float64Array, Float64Array]>
  /** Per lap of `statIds`, its partition (LapSegments); absent where its stats are []. */
  segs: Map<number, LapSegments>
  /** WEB-33: every measured lap's warp, the best lap's own included (what the brake merge's corner
   *  windows project through: DrivingChannels._corner_align). */
  aligns: Map<number, Alignment>
}

/** CornerModel.basis + lap_corner_stats over `statIds` and lap_alignment over `statIds` and
 *  `warpIds`, for a session whose best lap is `best` and whose clean laps (`_clean_lap_ids`, the
 *  best appended) are `clean`. */
export function analyzeCorners(best: number | null, clean: number[], statIds: number[],
  trace: (id: number) => Trace, arrays: (id: number) => LapArrays, warpIds: number[] = []): CornerAnalysis | null {
  if (best === null) return null
  const bt = trace(best)
  const n = bt.d.length
  if (n < 8 || !(bt.d[n - 1] > 0)) return null
  const totalRef = bt.d[n - 1]
  const pooled = pooledCurvature(clean.map(trace), totalRef)
  const list = detectCorners(pooled.d, pooled.kappa)
  const apexes = list.map((c) => c.apex)
  const ax = interp(apexes, bt.d, bt.x), ay = interp(apexes, bt.d, bt.y)
  const out: CornerAnalysis = { totalRef, list, apexXY: list.map((_, i) => [ax[i], ay[i]]), stats: new Map(),
    warps: new Map(), segs: new Map(), aligns: new Map() }
  if (!list.length) return out
  // CornerModel.geometry: the clean laps' consensus, the best lap's trace as the reference.
  const geoTraces = new Map<number, Trace>()
  for (const id of clean) { const t = trace(id); if (t.d.length >= 2 && t.d[t.d.length - 1] > 0) geoTraces.set(id, t) }
  const g = sessionGeometry(bt, geoTraces)
  const frame = list.flatMap((c) => [c.enter, c.exit])
  const anchor = anchorOffsets(frame, g, best, bt)
  const statSet = new Set(statIds)
  for (const id of [...statIds, ...warpIds.filter((i) => !statSet.has(i))]) {
    const L = arrays(id)
    if (L.d.length < 2 || !(L.d[L.d.length - 1] > 0)) { if (statSet.has(id)) out.stats.set(id, []); continue }
    const lt = trace(id)
    const usable = lt.d.length >= 2 && lt.d[lt.d.length - 1] > 0
    let shift: [number, number] = [0, 0], anc: Array<[number, number]> | null = null
    if (id !== best) {
      if (g) {
        // CornerModel.lap_shift: this lap's own fit (a lap outside the consensus is fitted to it),
        // minus the best lap's, so the best gets exactly (0, 0) against itself.
        const own = g.shift.get(id) ?? (usable ? fitShift(g, lt) : [0, 0])
        const ref = g.shift.get(best) ?? [0, 0]
        shift = [own[0] - ref[0], own[1] - ref[1]]
      }
      anc = anchor
    }
    const align = lapAlignment(frame, totalRef, L.d[L.d.length - 1], bt, usable ? lt : null, shift, anc)
    out.aligns.set(id, align)
    if (align && id !== best) out.warps.set(id, align)
    if (statSet.has(id)) {
      const r = lapCornerStats(list, totalRef, L, align)
      out.stats.set(id, r.stats)
      out.segs.set(id, r.seg)
    }
  }
  return out
}

/** SessionGeometry.fit's translation for a lap outside the consensus set. */
export function fitShift(g: Geometry, lap: Trace): [number, number] {
  const o = perpendicularOffsets(g.stations, g.totalRef, g.frame, lap)
  const off = o.map((v, i) => v - g.selfOffset[i] - g.consensus[i])
  return rigidShift(off, g.frame.nx, g.frame.ny).t
}

// --- the session's rule (Session.off_line_metres / lap_out_of_bests / Bests / CornerModel) -----
/** What one valid lap needs here: its columns (t, x, y, fullSpeed, dist) and lap time. */
export interface LapCols { t: Float64Array; x: Float64Array; y: Float64Array; fullSpeed: Float64Array; dist: Float64Array }

export interface SessionCorners {
  dropout: Set<number>             // lap_has_dropout
  offLine: Map<number, number>     // off_line_metres
  best: number | null              // Bests.best_lap_id
  corners: CornerAnalysis | null   // CornerModel.basis + per-lap stats over the valid laps
  clean: number[]                  // consistency_lap_ids: valid, no dropout, on the line
  arrays: (id: number) => LapArrays // Session._lap_arrays (WEB-33: the channels and levers read it)
  all: number[]                    // SRV-103: `clean`, and those too that are of another day than the best (alike.ts)
  changes: Change[]                // and with which laps it changed
  kinds: number[][]                // the laps by days, `clean` among them
  dim: number[] | null             // SRV-103: GPS drops out in each of them: the corners that were not seen, by their numbers
  cols: (id: number) => LapCols     // the lap's memoized columns (WEB-33: its first fix's time)
}

/** So many laps with a gap and none without one: that is no chance (unseen.ts). */
const HOLED = 4
const BESIDE_M = 10
/** SRV-103: the corners that GPS did not see in most of `ids`: a gap lies in them or beside them. Their edges are not matched then, in any lap: nothing is measured there. By their numbers. Not those where it is only poor,
 *  under trees: of 32 weak corners the page found 24 with these measured and 18 without. */
function unseenCorners(ca: CornerAnalysis, ids: readonly number[], cols: (id: number) => LapCols): number[] {
  const all = ids.flatMap((id) => {
    const seg = ca.segs.get(id), { t, dist } = cols(id), holes: [number, number][] = []
    if (!seg) return []
    for (let i = 1; i < t.length; i++) if (t[i]! - t[i - 1]! > GAP_TIME_S) holes.push([dist[i - 1]! - BESIDE_M, dist[i]! + BESIDE_M])
    let d = 0
    const bad = Array.from(seg.spans, (m, j) => { const from = d; d += m; return j % 2 === 1 && holes.some(([a, b]) => from < b && d > a) })
    return [{ seg, bad }]
  })
  return ca.list.flatMap((c, k) => {
    if (all.filter((x) => x.bad[2 * k + 1]).length <= all.length / 2) return []
    for (const { seg } of all) seg.edgeOk[2 * k] = seg.edgeOk[2 * k + 1] = false
    return [c.cid]
  })
}

/** The valid laps' dropout and off-line verdicts, the best lap they leave, and the corners.
 *  `hasDropout` is Session.lap_has_dropout; `gapInside` Session.lap_has_gap_inside (a lap whose
 *  trace is broken is neither measured for the line nor votes). No missing-chapter rule: the
 *  chapter file names it needs are not in RawTelemetry. */
export function sessionCorners(valid: number[], lapCols: (id: number) => LapCols, lapTime: (id: number) => number,
  hasDropout: (t: Float64Array) => boolean, gapInside: (t: Float64Array) => boolean,
  closed: number[] = [], /** SRV-100: a lap whose start or end is not sure: the best only where every other is that too (stats.ts). */ unsure: (t: Float64Array) => boolean = () => false, /** And one that is known to be wrong: never. */ wrong: (t: Float64Array) => boolean = () => false): SessionCorners {
  // One crossing into the core per lap: every read below shares it.
  const memo = new Map<number, LapCols>()
  const cols = (id: number): LapCols => {
    let c = memo.get(id)
    if (!c) { c = lapCols(id); memo.set(id, c) }
    return c
  }
  const trace = (id: number): Trace => { const c = cols(id); return { x: c.x, y: c.y, d: c.dist } }
  const dropout = new Set<number>()
  const measured = new Map<number, Trace>()
  for (const id of valid) {
    const c = cols(id)
    if (hasDropout(c.t)) dropout.add(id)
    if (gapInside(c.t)) continue
    if (c.dist.length >= 2 && c.dist[c.dist.length - 1] > 0) measured.set(id, trace(id))
  }
  const offLine = offLineMetres(measured)
  const clean = valid.filter((id) => !dropout.has(id) && !offLine.has(id))
  const left = valid.filter((id) => !offLine.has(id) && !wrong(cols(id).t)), sure = left.filter((id) => !unsure(cols(id).t)), cands = clean.length ? clean : sure.length ? sure : left
  let best: number | null = null
  for (const id of cands) if (best === null || lapTime(id) < lapTime(best)) best = id
  // SRV-103: under a bridge no lap is without a gap, and nothing was said of the corners that GPS did see: of these laps they are measured, and those at the gap are not.
  const holed = !clean.length && sure.length >= HOLED ? sure : [], seen = holed.length ? holed : clean
  // Those that left the line of the others too: where a road was changed they are of the road that fewer went.
  const day = alike(holed.length ? holed : valid.filter((id) => !dropout.has(id)), trace, lapTime), all = clean, kind = day.kinds.find((p) => p.includes(best!)), same = kind ? kind.filter((id) => seen.includes(id)) : seen
  const ids = best !== null && !same.includes(best) ? [...same, best] : same
  const arrays = (id: number): LapArrays => {
    const c = cols(id)
    const m = Math.min(c.t.length, c.dist.length)
    const t0 = c.t[0]
    return { d: c.dist.subarray(0, m), v: c.fullSpeed.subarray(0, m), elapsed: c.t.subarray(0, m).map((v) => v - t0) }
  }
  const corners = analyzeCorners(best, ids, valid, trace, arrays, closed)
  const dim = !holed.length ? null : corners ? unseenCorners(corners, ids, cols) : []
  return { dropout, offLine, best, corners, clean: same, all, changes: day.changes, kinds: day.kinds, dim, arrays, cols }
}
