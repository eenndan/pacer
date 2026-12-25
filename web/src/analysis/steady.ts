// SRV-35: start/finish crossings with the receiver's slow drift taken out: studio/dev/lap_crossing.py, the same steps and the same constants
// (steady_check.ts holds it to that file's answers), as docs/research/lap-crossing.md has them measured. An estimate: the measured times stand everywhere
// until the reader asks for these. Under a poor sky positions are off by metres, and by others within the lap. Here the kart's place ALONG the session's
// own median lap is followed: between fixes it moves by the Doppler speed; a fix is that place, plus the driver's offset across the track, plus a bias that
// drifts. The corners tell the two apart: an offset turns with the track, a bias does not. One Kalman filter and its backward pass for each run of laps,
// linearised about the last estimate.
//
// Pure typed arrays: local metres, m/s, seconds. No DOM, no core. An hour of ten fixes a second takes about a second.
import { median } from './np'

type Xy = { x: Float64Array; y: Float64Array }
const MAP = 2000        // points along the median lap
// The model: standard deviation, and the seconds in which it is forgotten.
const SPEED_SD = 0.15, SPEED_TAU = 8       // m/s: Doppler speed's slow error
const SPEED_WHITE = 0.1                    // m/s: and its error from fix to fix
const LINE_SD = 1, LINE_TAU = 3            // m across the track: the driver's own line
const BIAS_SD = 4, BIAS_TAU = 30           // m, each way: the receiver's drift
const FIX_SD = 0.4, PLACE_SD = 5           // m: what is left of a fix; how far off the first guess may be
const ROUNDS = 4                           // linearisations
const LEAD_S = 12, LEAD_MIN_S = 2, LEAD_SPEED = 0.6   // driving used before the first and after the last crossing, while faster than this share of the median
const LOST_BY = 5, LOST_SD = 3             // m/s: Doppler speed this far under the positions' own has lost the sky; how well the gap it leaves is known
const STOOD = 1.5, STOOD_S = 4             // m/s and s: slower for longer is a stop, less is the receiver in a hairpin
const DIST_OFF = 0.16, SHORT = 0.03, SLOW = 0.7   // of a lap's road that may be lost; a gap short by this lost speed; under this share of the usual is where
const MIN_LAPS = 4                         // fewer make no median line
const DRIFT_S = 1.5                        // s: the drift is told as a mean over so long to either side
const NEAR_LINE = 0.06                     // of a lap: how far from the line a crossing of it can be

export interface Steady {
  /** s, every pass of the line, those that the positions missed too; 1 sigma of each by the model (too small: see the research); and which run of laps it is in. */
  times: Float64Array; sigma: Float64Array; stint: Int32Array
  /** SRV-40: the drift itself, by run of laps: how many metres east and north the positions were off at each second `t`. Less it they are the kart's own line, in one
   *  frame for the whole recording: what lays its laps beside each other (social/contracts.ts LapTrace.drift). */
  drift: { t: Float64Array; x: Float64Array; y: Float64Array }[]
}

const hypot = (a: number, b: number): number => Math.sqrt(a * a + b * b)
/** np.interp for x that rises. */
function interp(x: Float64Array, xp: Float64Array, fp: Float64Array): Float64Array {
  const out = new Float64Array(x.length), n = xp.length
  for (let i = 0, j = 0; i < x.length; i++) {
    const v = x[i]!
    if (v <= xp[0]!) { out[i] = fp[0]!; continue }
    if (v >= xp[n - 1]!) { out[i] = fp[n - 1]!; continue }
    while (xp[j + 1]! <= v) j++
    out[i] = fp[j]! + ((fp[j + 1]! - fp[j]!) / (xp[j + 1]! - xp[j]!)) * (v - xp[j]!)
  }
  return out
}
/** The first index with a[i] >= v. */
function search(a: Float64Array, v: number): number {
  let lo = 0, hi = a.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m]! < v) lo = m + 1; else hi = m }
  return lo
}
/** A running mean of a closed curve by an odd window's weights. */
function round(a: Float64Array, w: Float64Array): Float64Array {
  const n = a.length, h = w.length >> 1, out = new Float64Array(n)
  for (let i = 0; i < n; i++) { let s = 0; for (let k = -h; k <= h; k++) s += w[k + h]! * a[(i + k + n) % n]!; out[i] = s }
  return out
}

/** A closed line with its direction and its curvature by distance. */
class Road {
  s = new Float64Array(MAP + 1)
  tx = new Float64Array(MAP); ty = new Float64Array(MAP); kappa: Float64Array
  length: number; step = 0
  x: Float64Array; y: Float64Array
  constructor({ x, y }: Xy) {
    this.x = x; this.y = y
    const { s, tx, ty } = this, head = new Float64Array(MAP)
    for (let i = 0; i < MAP; i++) {
      const a = (i + MAP - 3) % MAP, b = (i + 3) % MAP, n = (i + 1) % MAP, dx = x[b]! - x[a]!, dy = y[b]! - y[a]!, l = hypot(dx, dy), g = hypot(x[n]! - x[i]!, y[n]! - y[i]!)
      tx[i] = dx / l; ty[i] = dy / l; s[i + 1] = s[i]! + g; this.step = Math.max(this.step, g)
      let h = Math.atan2(ty[i]!, tx[i]!)
      if (i) { const d = h - head[i - 1]!; h -= 2 * Math.PI * Math.round(d / (2 * Math.PI)) }
      head[i] = h
    }
    this.length = s[MAP]!
    const slope = (a: Float64Array, i: number) => (i === 0 ? a[1]! - a[0]! : i === MAP - 1 ? a[i]! - a[i - 1]! : (a[i + 1]! - a[i - 1]!) / 2)
    this.kappa = round(Float64Array.from(head, (_, i) => slope(head, i) / slope(s, i)), new Float64Array(11).fill(1 / 11))
  }
  /** Into `o`: the place, the direction and the curvature `at` metres along. */
  at(at: number, o: Float64Array): void {
    const { s, length: l } = this, d = at - l * Math.floor(at / l)
    let i = Math.min(MAP - 1, Math.floor((d / l) * MAP))
    while (i > 0 && s[i]! > d) i--
    while (i < MAP - 1 && s[i + 1]! <= d) i++
    const u = (d - s[i]!) / (s[i + 1]! - s[i]!), n = (i + 1) % MAP, m = (a: Float64Array) => a[i]! + u * (a[n]! - a[i]!), tx = m(this.tx), ty = m(this.ty), k = hypot(tx, ty)
    o[0] = m(this.x); o[1] = m(this.y); o[2] = tx / k; o[3] = ty / k; o[4] = m(this.kappa)
  }
  /** The nearest of its points, all of them asked: from one that is d away none can be under d less the road between them. */
  nearest(px: number, py: number, hint: number): number {
    const { x, y, step } = this
    let is = hint, best = hypot(px - x[hint]!, py - y[hint]!)
    for (let i = 0; i < MAP;) {
      const d = hypot(px - x[i]!, py - y[i]!)
      if (d < best || (d === best && i < is)) { best = d; is = i }
      i += Math.max(1, Math.floor((d - best) / step))
    }
    return is
  }
}

function resample({ x, y }: Xy, n: number): Xy {
  const d = new Float64Array(x.length)
  for (let i = 1; i < d.length; i++) d[i] = d[i - 1]! + hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!)
  const g = Float64Array.from({ length: n }, (_, i) => (i * d[d.length - 1]!) / (n - 1))
  return { x: interp(g, d, x), y: interp(g, d, y) }
}
/** The mean of five, the ends repeated. */
const smooth5 = (a: Float64Array): Float64Array => a.map((_, i) => { let s = 0; for (let k = -2; k <= 2; k++) s += a[Math.min(a.length - 1, Math.max(0, i + k))]!; return s / 5 })
const medians = (rows: readonly Float64Array[]): Float64Array => Float64Array.from({ length: MAP }, (_, i) => median(rows.map((r) => r[i]!)))

/** Where a lap lies beside the road once shifted: `at`, the nearest point of each fix, `off`, metres to its left. */
interface Beside { at: Int32Array; off: Float64Array }
function beside(p: Xy, bx: number, by: number, m: Road, o: Beside): void {
  for (let k = 0; k < p.x.length; k++) {
    const x = p.x[k]! - bx, y = p.y[k]! - by, i = (o.at[k] = m.nearest(x, y, k ? o.at[k - 1]! : o.at[0]!))
    o.off[k] = (y - m.y[i]!) * m.tx[i]! - (x - m.x[i]!) * m.ty[i]!
  }
}
/** The one shift that lays a lap on the road, by its distance ACROSS it alone: along it, a kart that was early and a receiver that was wrong look the same. */
function laid(p: Xy, m: Road, o: Beside): void {
  let bx = 0, by = 0
  for (let r = 0; r < 4; r++) {
    beside(p, bx, by, m, o)
    let dx = 0, dy = 0
    const w = new Float64Array(p.x.length).fill(1)
    for (let q = 0; q < 8; q++) {
      let a = 1e-6, b = 0, c = 1e-6, e = 0, f = 0
      for (let k = 0; k < w.length; k++) { const i = o.at[k]!, nx = -m.ty[i]!, ny = m.tx[i]!, g = w[k]!, d = o.off[k]!; a += g * nx * nx; b += g * nx * ny; c += g * ny * ny; e += g * nx * d; f += g * ny * d }
      const det = a * c - b * b
      dx = (c * e - b * f) / det; dy = (a * f - b * e) / det
      for (let k = 0; k < w.length; k++) { const i = o.at[k]!; w[k] = 1 / (1 + (o.off[k]! + dx * m.ty[i]! - dy * m.tx[i]!) ** 2) }
    }
    bx += dx; by += dy
  }
  beside(p, bx, by, m, o)
}
function moved(m: Road, across: Float64Array, w: number): Road {
  const k = Float64Array.from({ length: w }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 1)) / (w + 1))), sum = k.reduce((a, b) => a + b, 0), a = round(across, k.map((v) => v / sum))
  const x = new Float64Array(MAP + 1), y = new Float64Array(MAP + 1)
  for (let i = 0; i <= MAP; i++) { const j = i % MAP; x[i] = m.x[j]! - m.ty[j]! * a[j]!; y[i] = m.y[j]! + m.tx[j]! * a[j]! }
  const r = resample({ x, y }, MAP + 1)
  return new Road({ x: r.x.slice(0, MAP), y: r.y.slice(0, MAP) })
}
function firstRoad(laps: readonly Xy[]): Road {
  const even = laps.map((p) => resample(p, MAP))
  let m = new Road({ x: medians(even.map((p) => p.x)), y: medians(even.map((p) => p.y)) })
  const to = laps.map((p): Beside => ({ at: new Int32Array(p.x.length), off: new Float64Array(p.x.length) }))
  for (let r = 0; r < 6; r++) {
    m = moved(m, medians(laps.map((p, l) => {
      const o = to[l]!, all = [...o.at.keys()]
      laid(p, m, o)
      all.sort((a, b) => o.at[a]! - o.at[b]! || a - b)
      // np.interp over a period: the last goes before the first, the first after the last
      const n = all.length, at = new Float64Array(n + 2), off = new Float64Array(n + 2)
      all.forEach((k, i) => { at[i + 1] = o.at[k]!; off[i + 1] = o.off[k]! })
      at[0] = at[n]! - MAP; off[0] = off[n]!; at[n + 1] = at[1]! + MAP; off[n + 1] = off[1]!
      return interp(Float64Array.from({ length: MAP }, (_, i) => i), at, off)
    })), 15)
  }
  return m
}

/** Over a run of laps: metres along the road, metres left of it, the bias, and the variance of the place. */
interface Track { from: number; to: number; s: Float64Array; left: Float64Array; bx: Float64Array; by: Float64Array; v: Float64Array }
function track(m: Road, all: { t: Float64Array; x: Float64Array; y: Float64Array; v: Float64Array; lost: Uint8Array }, from: number, to: number, s: Float64Array, last: boolean): Track {
  const n = to - from, xf = new Float64Array(5 * n), xp = new Float64Array(5 * n), pf = new Float64Array(25 * n), pp = new Float64Array(25 * n), out = new Float64Array(5 * n), H = new Float64Array(5 * n)
  const ka = new Float64Array(n), weight = new Float64Array(n).fill(1), dts = new Float64Array(n), vm = new Float64Array(n), variance = new Float64Array(n)
  for (let i = 1; i < n; i++) { dts[i] = all.t[from + i]! - all.t[from + i - 1]!; vm[i] = 0.5 * (all.v[from + i]! + all.v[from + i - 1]!) }
  const x = new Float64Array(5), p = new Float64Array(25), a = new Float64Array(25), ph = new Float64Array(10), g = new Float64Array(10), here = new Float64Array(5), L = new Float64Array(25), G = new Float64Array(25), row = new Float64Array(5)
  for (let r = 0; r < ROUNDS; r++) {
    x.fill(0); p.fill(0)
    p[0] = PLACE_SD ** 2; p[6] = SPEED_SD ** 2; p[12] = LINE_SD ** 2; p[18] = p[24] = BIAS_SD ** 2
    for (let i = 0; i < n; i++) {
      m.at(s[i]!, here)
      const tx = here[2]!, ty = here[3]!, dt = dts[i]!, k = (ka[i] = vm[i]! * here[4]! * dt), zx = all.x[from + i]! - here[0]!, zy = all.y[from + i]! - here[1]!
      if (i) {
        const fe = Math.exp(-dt / SPEED_TAU), fl = Math.exp(-dt / LINE_TAU), fb = Math.exp(-dt / BIAS_TAU)
        x[0] = x[0]! + dt * x[1]! + k * x[2]! + (vm[i]! * dt - (s[i]! - s[i - 1]!))   // inside a corner is less road
        x[1]! *= fe; x[2]! *= fl; x[3]! *= fb; x[4]! *= fb
        for (let c = 0; c < 5; c++) { a[c] = p[c]! + dt * p[5 + c]! + k * p[10 + c]!; a[5 + c] = fe * p[5 + c]!; a[10 + c] = fl * p[10 + c]!; a[15 + c] = fb * p[15 + c]!; a[20 + c] = fb * p[20 + c]! }
        for (let c = 0; c < 25; c += 5) { p[c] = a[c]! + dt * a[c + 1]! + k * a[c + 2]!; p[c + 1] = fe * a[c + 1]!; p[c + 2] = fl * a[c + 2]!; p[c + 3] = fb * a[c + 3]!; p[c + 4] = fb * a[c + 4]! }
        p[0]! += (SPEED_WHITE * dt) ** 2 + 1e-8 + (all.lost[from + i] ? LOST_SD ** 2 * dt : 0)
        p[6]! += SPEED_SD ** 2 * (1 - fe * fe); p[12]! += LINE_SD ** 2 * (1 - fl * fl); p[18]! += BIAS_SD ** 2 * (1 - fb * fb); p[24]! += BIAS_SD ** 2 * (1 - fb * fb)
      }
      xp.set(x, 5 * i); pp.set(p, 25 * i)
      H[5 * i] = tx; H[5 * i + 1] = ty; H[5 * i + 2] = zx; H[5 * i + 3] = zy
      for (let c = 0; c < 5; c++) { const q = 5 * c; ph[2 * c] = p[q]! * tx - p[q + 2]! * ty + p[q + 3]!; ph[2 * c + 1] = p[q]! * ty + p[q + 2]! * tx + p[q + 4]! }
      const R = FIX_SD ** 2 / weight[i]!, c00 = tx * ph[0]! - ty * ph[4]! + ph[6]! + R, c01 = tx * ph[1]! - ty * ph[5]! + ph[7]!, c10 = ty * ph[0]! + tx * ph[4]! + ph[8]!, c11 = ty * ph[1]! + tx * ph[5]! + ph[9]! + R, det = c00 * c11 - c01 * c10
      for (let c = 0; c < 5; c++) { g[2 * c] = (ph[2 * c]! * c11 - ph[2 * c + 1]! * c10) / det; g[2 * c + 1] = (ph[2 * c + 1]! * c00 - ph[2 * c]! * c01) / det }
      const ex = zx - (tx * x[0]! - ty * x[2]! + x[3]!), ey = zy - (ty * x[0]! + tx * x[2]! + x[4]!)
      for (let c = 0; c < 5; c++) x[c]! += g[2 * c]! * ex + g[2 * c + 1]! * ey
      for (let c = 0; c < 5; c++) for (let d = c; d < 5; d++) {
        const u = p[5 * c + d]! - g[2 * c]! * ph[2 * d]! - g[2 * c + 1]! * ph[2 * d + 1]!, w = p[5 * d + c]! - g[2 * d]! * ph[2 * c]! - g[2 * d + 1]! * ph[2 * c + 1]!
        p[5 * c + d] = p[5 * d + c] = 0.5 * (u + w)
      }
      xf.set(x, 5 * i); pf.set(p, 25 * i)
    }
    const spread = last && r === ROUNDS - 1   // how sure the place is, asked for once
    out.set(x, 5 * (n - 1)); variance[n - 1] = p[0]!
    for (let i = n - 2; i >= 0; i--) {
      const dt = dts[i + 1]!, k = ka[i + 1]!, q = 25 * i, z = 25 * (i + 1), fe = Math.exp(-dt / SPEED_TAU), fl = Math.exp(-dt / LINE_TAU), fb = Math.exp(-dt / BIAS_TAU)
      // G = Pf F' inv(Pp): Cholesky of Pp, then a row at a time
      for (let c = 0; c < 5; c++) for (let d = 0; d <= c; d++) { let v = pp[z + 5 * c + d]!; for (let e = 0; e < d; e++) v -= L[5 * c + e]! * L[5 * d + e]!; L[5 * c + d] = c === d ? Math.sqrt(v) : v / L[6 * d]! }
      for (let c = 0; c < 5; c++) {
        const o = q + 5 * c
        row[0] = pf[o]! + dt * pf[o + 1]! + k * pf[o + 2]!; row[1] = fe * pf[o + 1]!; row[2] = fl * pf[o + 2]!; row[3] = fb * pf[o + 3]!; row[4] = fb * pf[o + 4]!
        for (let d = 0; d < 5; d++) { let v = row[d]!; for (let e = 0; e < d; e++) v -= L[5 * d + e]! * row[e]!; row[d] = v / L[6 * d]! }
        for (let d = 4; d >= 0; d--) { let v = row[d]!; for (let e = d + 1; e < 5; e++) v -= L[5 * e + d]! * row[e]!; row[d] = v / L[6 * d]! }
        let v = xf[5 * i + c]!
        for (let d = 0; d < 5; d++) { G[5 * c + d] = row[d]!; v += row[d]! * (out[5 * (i + 1) + d]! - xp[5 * (i + 1) + d]!) }
        out[5 * i + c] = v
      }
      if (!spread) continue
      for (let c = 0; c < 5; c++) for (let d = 0; d < 5; d++) { let v = 0; for (let e = 0; e < 5; e++) v += G[5 * c + e]! * (p[5 * e + d]! - pp[z + 5 * e + d]!); a[5 * c + d] = v }
      for (let c = 0; c < 5; c++) for (let d = 0; d < 5; d++) { let v = pf[q + 5 * c + d]!; for (let e = 0; e < 5; e++) v += a[5 * c + e]! * G[5 * d + e]!; p[5 * c + d] = v }
      variance[i] = p[0]!
    }
    for (let i = 0; i < n; i++) {
      const o = 5 * i, tx = H[o]!, ty = H[o + 1]!, ex = H[o + 2]! - (tx * out[o]! - ty * out[o + 2]! + out[o + 3]!), ey = H[o + 3]! - (ty * out[o]! + tx * out[o + 2]! + out[o + 4]!)
      s[i]! += out[o]!
      weight[i] = 1 / (1 + (ex * ex + ey * ey) / (3 * FIX_SD) ** 2)   // a glitch loses its say
    }
  }
  const col = (c: number) => Float64Array.from({ length: n }, (_, i) => out[5 * i + c]!)
  return { from, to, s, left: col(2), bx: col(3), by: col(4), v: variance }
}

/** `t`, `x`, `y`, `speed`: the fixes that passed the quality gate, BEFORE the position smoother. `crossings`: the times today's method finds, only a
 *  starting point. `line`: its two ends. Null where there are too few whole laps to know the road by. */
export function steady(t: Float64Array, x: Float64Array, y: Float64Array, speed: Float64Array, crossings: ArrayLike<number>, line: readonly [number, number, number, number]): Steady | null {
  const N = t.length, [ax, ay, bx, by] = line, wide = hypot(bx - ax, by - ay)
  if (crossings.length < MIN_LAPS + 1 || !(wide > 0)) return null
  const ex = smooth5(x), ey = smooth5(y)
  // The Doppler speed with its drop-outs bridged: under a poor sky it falls towards 0 for a second or two on a kart at full speed, and a lap loses a hundred metres.
  let v = Float64Array.from(speed), lost = new Uint8Array(N)
  const under = t.map((_, i) => { const lo = Math.max(i - 7, 0), hi = Math.min(i + 7, N - 1); return +(hypot(ex[hi]! - ex[lo]!, ey[hi]! - ey[lo]!) / Math.max(t[hi]! - t[lo]!, 1e-9) - v[i]! > LOST_BY) })
  for (let i = 0; i < N; i++) for (let k = Math.max(0, i - 2); k <= Math.min(N - 1, i + 2); k++) if (under[k]) lost[i] = 1
  const good = [...lost.keys()].filter((i) => !lost[i])
  if (good.length && good.length < N) v = Float64Array.from(interp(t, Float64Array.from(good, (i) => t[i]!), Float64Array.from(good, (i) => v[i]!)))
  const roadBy = (v: Float64Array) => { const d = new Float64Array(N); for (let i = 1; i < N; i++) d[i] = d[i - 1]! + 0.5 * (v[i]! + v[i - 1]!) * (t[i]! - t[i - 1]!); return d }
  let dist = roadBy(v)

  // The crossings worth starting from, and how many laps lie between each and the next. Drift can carry a trace past the end of the line (two laps read as
  // one) or over it elsewhere (a lap in two); 0 is a gap that is no number of laps: a stop, a pit lane.
  const all = Array.from(crossings), lap = median(all.slice(1).map((b, i) => b - all[i]!))
  for (let i = 0; i < all.length - 1;) if (all[i + 1]! - all[i]! < 0.7 * lap) all.splice(i + 1, 1); else i++
  const c = Float64Array.from(all)
  if (c.length < 2) return null
  const between = () => { const d = interp(c, t, dist); return Array.from({ length: c.length - 1 }, (_, i) => d[i + 1]! - d[i]!) }
  const first = between(), one = median(first)
  const n = first.map((k, i) => {
    const a = c[i]!, b = c[i + 1]!, is = Math.round((b - a) / lap)
    let stood = 0
    for (let j = search(t, a); j < N && t[j]! < b; j++) if (v[j]! < STOOD && t[j]! > a) stood += j ? t[j]! - t[j - 1]! : 0
    return is && stood <= STOOD_S && Math.abs(k / one - is) < DIST_OFF * is && b - a < 1.25 * is * lap ? is : 0
  })
  const part = (a: Float64Array, i: number) => a.subarray(search(t, c[i]!), search(t, c[i + 1]!))
  const whole = n.flatMap((k, i) => (k === 1 ? [{ x: part(ex, i), y: part(ey, i) }] : []))
  if (whole.length < MIN_LAPS) return null
  let m = firstRoad(whole)
  let hx = (by - ay) / wide, hy = (ax - bx) / wide
  if (median(Array.from(c, (a) => { const i = Math.min(N - 1, Math.max(1, search(t, a))); return (x[i]! - x[i - 1]!) * hx + (y[i]! - y[i - 1]!) * hy })) < 0) { hx = -hx; hy = -hy }

  const runs: [number, number][] = []
  for (let i = 0; i < n.length;) { let j = i; while (j < n.length && n[j]) j++; if (j > i) runs.push([i, j]); i = j + 1 }
  const pace = LEAD_SPEED * median(v.slice(search(t, c[0]!), search(t, c[c.length - 1]!)))
  const reach = (at: number, way: 1 | -1) => {
    let k = search(t, at)
    while (k > 0 && k < N - 1 && Math.abs(t[k]! - at) < LEAD_S && (v[k]! > pace || Math.abs(t[k]! - at) < LEAD_MIN_S)) k += way
    return Math.min(k, N - 1)
  }
  const solve = (last: boolean): { line: number; is: Track[] } | null => {
    const d = m.x.map((_, i) => (m.x[i]! - ax) * hx + (m.y[i]! - ay) * hy)
    const z = d.findIndex((a, i) => a <= 0 && d[(i + 1) % MAP]! > 0 && hypot(m.x[i]! - 0.5 * (ax + bx), m.y[i]! - 0.5 * (ay + by)) < wide)
    if (z < 0) return null
    const line = m.s[z]! - (d[z]! / (d[(z + 1) % MAP]! - d[z]!)) * (m.s[z + 1]! - m.s[z]!)
    return { line, is: runs.map(([lo, hi]) => {
      const from = reach(c[lo]!, -1), to = reach(c[hi]!, 1) + 1, at = interp(c.slice(lo, hi + 1), t, dist), goal = new Float64Array(hi - lo + 1).fill(line)
      for (let i = 1; i < goal.length; i++) goal[i] = goal[i - 1]! + m.length * n[lo + i - 1]!
      const own = dist.slice(from, to), s = interp(own, at, goal)
      for (let i = 0; i < s.length; i++) s[i]! += Math.min(own[i]! - at[0]!, 0) + Math.max(own[i]! - at[at.length - 1]!, 0)
      return track(m, { t, x, y, v, lost }, from, to, s, last)
    }) }
  }
  const road = median(first.filter((_, i) => n[i] === 1)), here = new Float64Array(5), guess = solve(false)
  if (!guess) return null

  // The median line again, now with each lap's own moving bias taken off. And the speed: where a gap between crossings is short of road by it, whatever is
  // far under the usual speed of that place was lost and not slow.
  const grid = (k: number) => Float64Array.from({ length: MAP }, (_, i) => (k + i / MAP) * m.length), across: Float64Array[] = [], usual: Float64Array[] = []
  for (const q of guess.is) {
    const off = q.s.map((s, i) => { m.at(s, here); return (ey[q.from + i]! - q.by[i]! - here[1]!) * here[2]! - (ex[q.from + i]! - q.bx[i]! - here[0]!) * here[3]! }), own = v.subarray(q.from, q.to)
    for (let k = Math.floor(q.s[0]! / m.length) + 1; k < Math.floor(q.s[q.s.length - 1]! / m.length); k++) { across.push(looked(grid(k), q.s, off)); usual.push(looked(grid(k), q.s, own)) }
  }
  if (usual.length) {
    const prof = medians(usual), was = between(), w = v.slice(), gone = lost.slice()
    for (const q of guess.is) for (let g = 0; g < n.length; g++) if (n[g] && was[g]! < (1 - SHORT) * n[g]! * road) {
      for (let i = Math.max(q.from, search(t, c[g]!)); i < q.to && t[i]! < c[g + 1]!; i++) {
        const at = q.s[i - q.from]!, f = ((at - m.length * Math.floor(at / m.length)) / m.length) * MAP, j = Math.floor(f), is = j >= MAP - 1 ? prof[MAP - 1]! : prof[j]! + (f - j) * (prof[j + 1]! - prof[j]!)
        if (v[i]! < SLOW * is) { w[i] = is; gone[i] = 1 }
      }
    }
    v = w; lost = gone; dist = roadBy(v)
  }
  if (across.length >= MIN_LAPS) m = moved(m, medians(across), 21)
  const done = solve(true)
  if (!done) return null

  const times: number[] = [], sigma: number[] = [], stint: number[] = [], half = 0.5 * m.length
  done.is.forEach((q, r) => {
    let was = 0, near = false
    for (let i = 0; i < q.s.length; i++) {
      const j = q.from + i
      m.at(q.s[i]!, here)
      const d = (here[0]! - q.left[i]! * here[3]! - ax) * hx + (here[1]! + q.left[i]! * here[2]! - ay) * hy, u = q.s[i]! - done.line + half
      if (i && near && was <= 0 && d > 0) {
        const at = t[j - 1]! + (was / (was - d)) * (t[j]! - t[j - 1]!)
        times.push(at); stint.push(r); sigma.push(Math.sqrt(q.v[i - 1]!) / Math.max(v[j - 1]! + ((v[j]! - v[j - 1]!) * (at - t[j - 1]!)) / (t[j]! - t[j - 1]!), 1))
      }
      was = d; near = Math.abs(u - m.length * Math.floor(u / m.length) - half) < NEAR_LINE * m.length
    }
  })
  // What the fixes are off by where the kart is taken to be: the bias, and what of a quick turn of it the model had left over. A mean over DRIFT_S either way at each second.
  const drift = done.is.map((q) => {
    const n = q.to - q.from, own = t.subarray(q.from, q.to), ox = new Float64Array(n), oy = new Float64Array(n), at: number[] = [], gx: number[] = [], gy: number[] = []
    for (let i = 0; i < n; i++) { m.at(q.s[i]!, here); ox[i] = x[q.from + i]! - here[0]! + q.left[i]! * here[3]!; oy[i] = y[q.from + i]! - here[1]! - q.left[i]! * here[2]! }
    for (let k = Math.floor(own[0]!), lo = 0; k <= Math.ceil(own[n - 1]!); k++) {
      while (lo < n && own[lo]! < k - DRIFT_S) lo++
      let w = 0, a = 0, b = 0
      for (let i = lo; i < n && own[i]! < k + DRIFT_S; i++) { const g = 1 - Math.abs(own[i]! - k) / DRIFT_S; w += g; a += g * ox[i]!; b += g * oy[i]! }
      if (w > 0) { at.push(k); gx.push(a / w); gy.push(b / w) }
    }
    return { t: Float64Array.from(at), x: Float64Array.from(gx), y: Float64Array.from(gy) }
  })
  return { times: Float64Array.from(times), sigma: Float64Array.from(sigma), stint: Int32Array.from(stint), drift }
}
/** interp, for a place along the road that may stand still or step back by a hair: np.interp's own search. */
function looked(x: Float64Array, xp: Float64Array, fp: Float64Array): Float64Array {
  return x.map((v) => {
    if (v <= xp[0]!) return fp[0]!
    if (v >= xp[xp.length - 1]!) return fp[fp.length - 1]!
    let lo = 0, hi = xp.length - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xp[m]! <= v) lo = m; else hi = m }
    return fp[lo]! + ((fp[lo + 1]! - fp[lo]!) / (xp[lo + 1]! - xp[lo]!)) * (v - xp[lo]!)
  })
}
