// SRV-90: where on the track the laps of ONE recording are at the same place, by what its camera felt. Every lap goes over the same bumps: the jolt of them and how they tip the
// kart are read by the metre, every lap is laid on the road the others found, and one hidden walk of the metres it lies ahead of or behind GPS (as filmPlace.ts has it of the
// films) says where, how well that is known, and how much there was to go by. How this was set and judged: docs/research/motion.md; motion_check.ts holds it. No DOM; it runs in
// the scan worker, which has the recording open.
import { type Imu, interp } from '../analysis/lag'

const HZ = 50
/** The whole recording, HZ a second from `from` on: the push along gravity, m/s², and the turning about one level axis, rad/s. */
export interface Moved { from: number; ch: [Float32Array, Float32Array] }
export function stripped({ gyro, accl, grav }: Imu): Moved | null {
  if (!accl || accl.t.length < 1000 || gyro.t.length < 1000 || grav.t.length < 2) return null
  const from = accl.t[0]!, n = Math.floor((accl.t[accl.t.length - 1]! - from) * HZ)
  if (!(n > 0)) return null
  const mean = (s: typeof gyro, of: (x: number, y: number, z: number, up: readonly [number, number, number]) => number): Float32Array => {
    const sum = new Float32Array(n), many = new Uint16Array(n)
    for (let i = 0, j = 0; i < s.t.length; i++) {
      const at = s.t[i]!, k = Math.round((at - from) * HZ)
      while (j < grav.t.length - 1 && grav.t[j + 1]! <= at) j++
      if (!(k >= 0 && k < n)) continue
      // GRAV writes its axes in another order than the two sensors do (analysis/gmeter.ts).
      const a = grav.y[j]!, b = grav.x[j]!, c = grav.z[j]!, l = Math.hypot(a, b, c) || 1
      sum[k]! += of(s.x[i]!, s.y[i]!, s.z[i]!, [a / l, b / l, c / l])
      many[k]!++
    }
    for (let k = 0; k < n; k++) sum[k] = many[k] ? sum[k]! / many[k]! : k ? sum[k - 1]! : 0
    return sum
  }
  // The sensors write up, right, along the lens of a camera that stands (ORIN ZXY), so what tips it is about up x the third.
  return { from, ch: [mean(accl, (x, y, z, [a, b, c]) => x * a + y * b + z * c), mean(gyro, (x, y, _, [a, b]) => (x * b - y * a) / (Math.hypot(a, b) || 1))] }
}

/** Set on made-up recordings of three tracks, judged on two others (docs/research/motion.md). */
const STEP = 0.4       // m, between two readings of the road
const REACH = 9        // m: as far to either side of where GPS has it is looked
const GRID = 0.2       // m
const GPS_M = 3        // 1 sigma of what GPS is off by between two laps, and
const FORGET_S = 12    // how long that lasts
const WALK = 1.2       // m a root second: how fast it changes
const DOUBT = 0.2      // of the readings tell nothing
const NEAR = 12        // m either side that a reading is evened out over
/** Of each channel, the bumps' length, m: from, to. */
const WAVES = [[1.5, 6], [1, 5]] as const
const LIKE = [0.2, 0.4, 0.6, 0.8]   // how alike two laps feel a bump: whichever explains them best
const N = 2 * Math.round(REACH / GRID) + 1, MID = (N - 1) / 2, PAD = Math.ceil((REACH + 2) / STEP)

const box = (v: Float64Array, h: number): Float64Array => {
  const n = v.length, s = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) s[i + 1] = s[i]! + v[i]!
  return Float64Array.from(v, (_, i) => { const a = Math.max(0, i - h), b = Math.min(n, i + h + 1); return (s[b]! - s[a]!) / (b - a) })
}
/** Under this nothing moved, and no sensor is so still: one that stopped, or is stuck. Two such stretches are as alike as can be, and that says nothing: NaN. */
const DEAD = 1e-6
const even = (x: Float64Array): Float64Array => { const near = box(x.map((v) => v * v), Math.round(NEAR / STEP)); return x.map((v, i) => (near[i]! > DEAD ? v / Math.sqrt(near[i]!) : NaN)) }
/** A lap's road by its own metres, PAD steps more at either end, and when it was at each step. */
interface Strip { road: Float64Array[]; t: Float64Array }
/** `m`: metres along the lap; `at`: when it was there, on the sensor's clock. */
export function stripOf(mv: Moved, m: ArrayLike<number>, at: ArrayLike<number>): Strip {
  const last = m.length - 1, end = m[last]!, few = Math.min(5, last), v0 = m[few]! / (at[few]! - at[0]!), v1 = (end - m[last - few]!) / (at[last]! - at[last - few]!)
  const s = Float64Array.from({ length: Math.floor(end / STEP) + 2 * PAD }, (_, i) => (i - PAD + 0.5) * STEP), t = interp(s, m, at).map((x, i) => x + Math.min(0, s[i]!) / (v0 || 1) + Math.max(0, s[i]! - end) / (v1 || 1))
  const on = t.map((x) => (x - mv.from) * HZ), ks = Float64Array.from(mv.ch[0], (_, k) => k), smooth = (v: Float64Array, wave: number) => { const h = Math.round(wave / STEP / 4); return box(box(v, h), h) }
  return { t, road: WAVES.map(([short, long], c) => { const lo = smooth(interp(on, ks, mv.ch[c]!), short), slow = smooth(lo, long); return even(lo.map((v, i) => v - slow[i]!)) }) }
}
/** What `v` reads `x` metres along its lap; nothing past what it has. */
const read = (v: Float64Array, x: number): number => { const p = x / STEP - 0.5 + PAD, i = Math.floor(p), u = p - i; return i >= 0 && i + 1 < v.length ? v[i]! * (1 - u) + v[i + 1]! * u : 0 }

interface Walked { off: Float64Array; sd: Float64Array; /** By how much each step's reading was likelier than chance. */ says: Float64Array; told: number }
/** The walk of all the metres it could be off by, forward and back. `say`: how likely the reading of each step is, N to a step. */
function walk(gap: number, say: Float64Array): Walked {
  const rows = say.length / N, keep = Math.exp(-gap / FORGET_S), spread = Math.min(WALK * Math.sqrt(gap), GPS_M), h = Math.max(1, Math.ceil((4 * spread) / GRID)), w = Float64Array.from({ length: 2 * h + 1 }, (_, i) => Math.exp(-0.5 * (((i - h) * GRID) / spread) ** 2))
  const usual = (share: number) => Float64Array.from({ length: N }, (_, k) => Math.exp(-0.5 * share * (((k - MID) * GRID) / GPS_M) ** 2)), pull = usual(1 - keep ** 2)
  const next = (p: Float64Array, o: Float64Array): void => {
    let t = 0
    for (let k = 0; k < N; k++) { let s = 0; for (let j = Math.max(0, k - h), to = Math.min(N - 1, k + h); j <= to; j++) s += p[j]! * w[j - k + h]!; t += o[k] = s * pull[k]! }
    for (let k = 0; k < N; k++) o[k]! /= t
  }
  const fore = new Float64Array(rows * N), says = new Float64Array(rows), off = new Float64Array(rows), sd = new Float64Array(rows)
  let told = 0, p = usual(1), q = new Float64Array(N)
  const sum = p.reduce((a, b) => a + b)
  p = p.map((x) => x / sum)
  for (let r = 0; r < rows; r++) {
    if (r) { next(p, q); [p, q] = [q, p] }
    let t = 0
    for (let k = 0; k < N; k++) t += p[k]! *= say[r * N + k]!
    told += says[r] = Math.log(t)
    for (let k = 0; k < N; k++) fore[r * N + k] = p[k]! /= t
  }
  p.fill(1)
  for (let r = rows - 1; r >= 0; r--) {
    let t = 0, m = 0, s = 0
    for (let k = 0; k < N; k++) { const x = fore[r * N + k]! * p[k]!; t += x; m += x * k; s += x * k * k }
    m /= t
    off[r] = (m - MID) * GRID
    sd[r] = Math.sqrt(Math.max(0, s / t - m * m)) * GRID
    if (r) { for (let k = 0; k < N; k++) p[k]! *= say[r * N + k]!; next(p, q); [p, q] = [q, p] }
  }
  return { off, sd, says, told }
}
/** How much further along a lap each step of the road `x` is than `by`, where GPS has it; `gap`: s from step to step. */
function place(x: readonly Float64Array[], gap: number, lap: Strip, by: Float64Array, only?: number): Walked {
  const rows = by.length, all = new Float64Array(rows * N).fill(1), used: Walked[] = []
  x.forEach((X, c) => {
    if (only !== undefined && c !== only) return
    const Y = lap.road[c]!, there = new Float64Array(rows * N)
    for (let r = 0; r < rows; r++) for (let k = 0; k < N; k++) there[r * N + k] = read(Y, by[r]! + (k - MID) * GRID)
    let best: Walked | null = null, saying: Float64Array | null = null
    for (const like of LIKE) {
      // Its fourth root: a reading's neighbours say much the same thing again.
      const d = 1 - like * like, say = new Float64Array(rows * N), k0 = 1 / Math.sqrt(d)
      for (let r = 0, i = 0; r < rows; r++) for (let k = 0, p = X[r]!; k < N; k++, i++) { const q = there[i]!; say[i] = p !== p || q !== q ? 1 : Math.sqrt(Math.sqrt(DOUBT + (1 - DOUBT) * k0 * Math.exp(-(like * like * (p * p + q * q) - 2 * like * p * q) / (2 * d)))) }
      const w = walk(gap, say)
      if (!(w.told > (best?.told ?? 0))) break
      best = w
      saying = say
    }
    if (best) { used.push(best); for (let i = 0; i < all.length; i++) all[i]! *= saying![i]! }
  })
  return used.length === 1 ? used[0]! : walk(gap, all)
}

/** A lap on the road all the laps of its recording found: at each `EVERY` m of the lap in the middle. */
export interface OnRoad { /** cm along this lap. */ cm: Int32Array; /** cm, 1 sigma. */ sd: Uint16Array; /** Thousandths: how much there is to go by thereabouts. */ told: Int16Array }
const EVERY = 5, AROUND = 80   // steps; m: what there is to go by is asked of so much road either side
/** `laps`: each one's metres and when it was there; `ref`: a lap in the middle; `on`: each lap's metres, by GPS, at every `EVERY`th step of it (`roadSteps`), null where it was not matched.
 *  `only`: by one of the two channels, so that each can be held against the other (scripts/motion-real.mts). */
export function onRoad(mv: Moved, laps: readonly { m: ArrayLike<number>; at: ArrayLike<number> }[], ref: number, on: readonly (ArrayLike<number> | null)[], only?: number): (OnRoad | null)[] {
  const strips = laps.map((l) => stripOf(mv, l.m, l.at)), R = strips[ref]!, rows = R.t.length - 2 * PAD, own = R.road.map((v) => v.slice(PAD, PAD + rows)), gap = (R.t[PAD + rows - 1]! - R.t[PAD]!) / (rows - 1)
  const steps = Float64Array.from({ length: rows }, (_, r) => r), coarse = roadSteps(laps[ref]!.m).map((m) => m / STEP - 0.5), by = on.map((o) => o && interp(steps, coarse, o))
  type Lain = { m: Float64Array; w: Walked; road: Float64Array[] }
  const lay = (x: readonly Float64Array[], i: number): Lain => { const w = place(x, gap, strips[i]!, by[i]!, only), m = by[i]!.map((v, r) => v + w.off[r]!); return { m, w, road: strips[i]!.road.map((v) => m.map((at) => read(v, at))) } }
  /** What the others felt there, each counting for as much as is known of where it was. */
  const others = (lain: readonly (Lain | null)[], but: number): Float64Array[] => own.map((x, c) => {
    const o = but === ref ? new Float64Array(rows) : x.map((v) => v || 0)
    lain.forEach((l, i) => { if (l && i !== but) for (let r = 0; r < rows; r++) o[r]! += (l.road[c]![r]! || 0) / (1 + (l.w.sd[r]! / 0.5) ** 2) })
    return even(o)
  })
  let lain = laps.map((_, i) => (i === ref || !by[i] ? null : lay(own, i)))
  for (let n = 0; n < 2; n++) lain = lain.map((l, i) => l && lay(others(lain, i), i))
  const thin = (v: (r: number) => number): number[] => Array.from({ length: Math.ceil(rows / EVERY) }, (_, k) => Math.round(v(k * EVERY)))
  return laps.map((_, i) => {
    const l = lain[i], far = l && box(l.w.says, Math.round(AROUND / STEP))
    if (i === ref) return { cm: Int32Array.from(thin((r) => (r + 0.5) * STEP * 100)), sd: Uint16Array.from(thin(() => 0)), told: Int16Array.from(thin(() => 9999)) }
    return l ? { cm: Int32Array.from(thin((r) => l.m[r]! * 100)), sd: Uint16Array.from(thin((r) => l.w.sd[r]! * 100)), told: Int16Array.from(thin((r) => far![r]! * 1000)) } : null
  })
}
/** The places of the lap in the middle that the others are asked about, m. */
export const roadSteps = (m: ArrayLike<number>): Float64Array => Float64Array.from({ length: Math.ceil(Math.floor(m[m.length - 1]! / STEP) / EVERY) }, (_, k) => (k * EVERY + 0.5) * STEP)
