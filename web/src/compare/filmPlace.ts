// SRV-51: the same place on two laps, by their films, all along the lap. docs/research/place-film.md has what it was measured against.
//
// GPS says of every moment of one lap when the other was there, a metre or more off. Small grey pictures of the two (analysis/pictures.ts) are laid over each other
// around that: those of one place fit best, so the fits show a ridge along the lap. How far GPS is off changes slowly, so the ridge is followed as a sequence: a
// hidden walk of metres, with what each picture says for every step of them, forward and backward. Where the pictures say little (a look aside, a kart in the way,
// plain road) the walk leans on what is before and after, and in the end on GPS; how wide it is there is what is not known.
//
// Pure typed arrays: seconds into a lap, metres, m/s. No DOM, no decoder.
import { interp } from '../analysis/lag'
import { median } from '../analysis/np'
import { PW, type Spectrum, WIDE, looker } from '../analysis/pictures'
import type { KeptPlace } from './ask'
import { pack, unpack } from './lay'

export { WIDE }
/** Of a picture made 120 x 68 the upper rows: the road ahead with them, which the lap times (film.ts) do without. The wheel is there on every lap, and says nothing. */
export const HIGH = 40
const PH = 64
/** One lap's pictures, WIDE x HIGH grey bytes each, by the seconds into the lap. */
export interface LapFilm { times: Float64Array; grey: Uint8Array }
/** What GPS says: at `a` seconds into the one lap the other was there `b` seconds into it, going `v` m/s. */
export interface Guess { a: ArrayLike<number>; b: ArrayLike<number>; v: ArrayLike<number> }
export interface FilmPlace {
  /** s into the first lap. */ a: Float64Array
  /** m further along the second lap than GPS says. */ off: Float64Array
  /** m, 1 sigma: how far off it may be where that puts it. */ sd: Float64Array
  /** How much the pictures say together, a picture's log odds: the more, the better the two fit. */ told: number
  /** By the films of two cameras. */ apart?: true
}

export const TUNE = {
  reach: 9, step: 0.1,        // m each way, and between two that are told apart
  every: 1 / 15,              // s between the pictures of the first lap that are laid over the other's
  gpsM: 2, forgetS: 12,       // how far off GPS is, 1 sigma, and how long it stays so
  walk: 0.6,                  // m, 1 sigma, in one second: how fast that changes
  say: 0.75, from: 0.5, most: 6.7,   // log odds of a fit for every 1 sigma it stands out from `from` on, and of how many
  wide: 6,                    // pictures of the second lap, 1 sigma: wider than the ridge is
  strips: 5,                  // of a picture, upright, each laid over the other lap's by itself
  lost: 1.2,                  // m, 1 sigma: known no better than this it is not known, and GPS stands
  least: 0.01,                // what every picture's fits wander about their neighbours, 1 sigma, besides their own
}
const pair = new Float32Array(2)
const F = WIDE * HIGH, { spectrum, contrast, fits } = looker(HIGH, PH)

function at(xs: ArrayLike<number>, ys: ArrayLike<number>, x: number): number {
  let lo = 0, hi = xs.length - 1
  if (x <= xs[0]!) return ys[0]!
  if (x >= xs[hi]!) return ys[hi]!
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m]! <= x) lo = m; else hi = m }
  return ys[lo]! + ((ys[hi]! - ys[lo]!) * (x - xs[lo]!)) / (xs[hi]! - xs[lo]! || 1)
}

/** A flattened picture in upright strips that run into each other. What is near stands elsewhere in the picture of a lap on another line across the road, or of a camera
 *  put otherwise: strip by strip the shift takes that up, and what is far, in the middle, does not outweigh what passes at the sides, which tells the place. */
function stripsOf(x: Float32Array, n: number): Spectrum[] {
  const w = WIDE / n
  return Array.from({ length: n }, (_, q) => {
    const p = new Float32Array(PW * PH)
    let long = 0
    for (let c = 0; c < WIDE; c++) { const g = Math.min(1, 1.25 * Math.max(0, 1 - Math.abs(c + 0.5 - (q + 0.5) * w) / w)); if (g) for (let y = 0; y < HIGH; y++) long += (p[y * PW + c] = g * x[y * PW + c]!) ** 2 }
    long = 1 / (Math.sqrt(long || 1) * n)
    for (let i = 0; i < p.length; i++) p[i]! *= long
    return spectrum(p, new Float32Array(PW * PH))
  })
}

/** Every picture's fit with those of the other lap around the place GPS says: rows of `cols`, from picture `from[r]` of the second lap on. */
export interface Fits { a: Float64Array; from: Int32Array; cols: number; fit: Float32Array; times: Float64Array }
export function fitsOf(one: LapFilm, two: LapFilm, guess: Guess, tell?: (share: number) => void, T = TUNE): Fits {
  const dt = (two.times.at(-1)! - two.times[0]!) / (two.times.length - 1), stride = Math.max(1, Math.round((T.every * (one.times.length - 1)) / (one.times.at(-1)! - one.times[0]!)))
  const last = guess.a[guess.a.length - 1]!, rows: number[] = []
  for (let i = 0; i < one.times.length; i += stride) if (one.times[i]! >= 0 && one.times[i]! <= last) rows.push(i)
  // room beyond the reach for the slope of the ridge's surroundings
  const half = rows.map((i) => Math.ceil((T.reach + 1) / Math.max(4, at(guess.a, guess.v, one.times[i]!)) / dt) + 2), cols = 2 * Math.max(...half) + 2, fit = new Float32Array(rows.length * cols).fill(NaN), from = new Int32Array(rows.length)
  const kept = new Map<number, Spectrum>(), pairOf = (p: number): Spectrum | null => {      // two pictures at once: 2p and the one after
    if (p < 0 || 2 * p + 1 >= two.times.length) return null
    let s = kept.get(p)
    if (!s) { const x = new Float32Array(PW * PH), y = new Float32Array(PW * PH); contrast(two.grey, 2 * p * F, x); contrast(two.grey, (2 * p + 1) * F, y); kept.set(p, (s = spectrum(x, y))); if (kept.size > 400) kept.delete(kept.keys().next().value!) }
    return s
  }
  rows.forEach((i, r) => {
    const x = new Float32Array(PW * PH), mid = Math.round((at(guess.a, guess.b, one.times[i]!) - two.times[0]!) / dt), first = (mid - half[r]!) & ~1
    contrast(one.grey, i * F, x)
    const strips = stripsOf(x, T.strips)
    from[r] = mid - (cols >> 1) & ~1
    for (let c = first; c <= mid + half[r]!; c += 2) { const p = pairOf(c / 2); if (!p) continue; let u = 0, v = 0; for (const z of strips) { fits(z, p, pair, 0); u += pair[0]!; v += pair[1]! } fit[r * cols + c - from[r]!] = u; fit[r * cols + c + 1 - from[r]!] = v }
    if (r % 32 === 0) tell?.(r / rows.length)
  })
  return { a: Float64Array.from(rows, (i) => one.times[i]!), from, cols, fit, times: two.times }
}

/** How far each fit stands out: above its picture's usual, the other picture's usual, and its neighbours. */
function ridge({ a, from, cols, fit, times }: Fits, { wide, from: low, most, least }: typeof TUNE): Float32Array {
  const out = Float32Array.from(fit), rows = a.length, by = new Map<number, number[]>()
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const v = fit[r * cols + c]!, n = from[r]! + c; if (v === v && n < times.length) (by.get(n) ?? by.set(n, []).get(n)!).push(v) }
  const usual = new Map([...by].map(([n, v]) => [n, median(v)]))
  for (let r = 0; r < rows; r++) {
    const row = out.subarray(r * cols, (r + 1) * cols), is: number[] = []
    for (let c = 0; c < cols; c++) if (row[c] === row[c]) { row[c]! -= usual.get(from[r]! + c)!; is.push(c) }
    if (is.length < 3) { row.fill(0); continue }
    const lo = is[0]!, n = is.length, line = Float32Array.from(is, (c) => row[c]!), k = Math.ceil(3 * wide)
    row.fill(0)
    for (let i = 0; i < n; i++) {
      let s = 0, w = 0
      for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) { const g = Math.exp(-0.5 * ((j - i) / wide) ** 2); s += g * line[j]!; w += g }
      row[lo + i] = line[i]! - s / w
    }
    const part = row.subarray(lo, lo + n), by = Math.hypot(1.48 * median(Array.from(part, Math.abs)), least)
    for (let i = 0; i < n; i++) part[i] = Math.min(most, Math.max(0, part[i]! / by - low))
  }
  return out
}

export function follow(f: Fits, guess: Guess, T = TUNE): FilmPlace {
  const { a, from, cols, times } = f, rows = a.length, dt = (times.at(-1)! - times[0]!) / (times.length - 1), R = ridge(f, T), N = 2 * Math.round(T.reach / T.step) + 1, mid = (N - 1) / 2
  const say = new Float64Array(rows * N)
  for (let r = 0; r < rows; r++) {
    const b = at(guess.a, guess.b, a[r]!), v = Math.max(4, at(guess.a, guess.v, a[r]!))
    for (let k = 0; k < N; k++) { const x = (b + ((k - mid) * T.step) / v - times[0]!) / dt - from[r]!, c = Math.floor(x), u = x - c; if (c >= 0 && c < cols - 1) say[r * N + k] = Math.exp(T.say * (R[r * cols + c]! * (1 - u) + R[r * cols + c + 1]! * u)) }
  }
  // Forward and backward: to the next picture it is drawn a little to where GPS has it, and spread a little.
  const gap = rows > 1 ? (a[rows - 1]! - a[0]!) / (rows - 1) : 1, keep = Math.exp(-gap / T.forgetS), spread = Math.sqrt(Math.min(T.walk ** 2 * gap, T.gpsM ** 2)), h = Math.ceil((4 * spread) / T.step), w = Float64Array.from({ length: 2 * h + 1 }, (_, i) => Math.exp(-0.5 * (((i - h) * T.step) / spread) ** 2))
  const usual = Float64Array.from({ length: N }, (_, k) => Math.exp((-0.5 * (1 - keep ** 2) * (((k - mid) * T.step) / T.gpsM) ** 2)))
  const sum = (v: Float64Array) => { let s = 0; for (const x of v) s += x; return s }, start = Float64Array.from({ length: N }, (_, k) => Math.exp(-0.5 * (((k - mid) * T.step) / T.gpsM) ** 2))
  const next = (p: Float64Array): Float64Array<ArrayBuffer> => { const o = new Float64Array(N); for (let k = 0; k < N; k++) { let s = 0; for (let j = Math.max(0, k - h); j <= Math.min(N - 1, k + h); j++) s += p[j]! * w[j - k + h]!; o[k] = s * usual[k]! } const t = sum(o); return o.map((x) => x / t) }
  const fore: Float64Array[] = []
  let told = 0
  for (let r = 0, p = start.map((x) => x / sum(start)); r < rows; r++) { if (r) p = next(p); p = p.map((x, k) => x * say[r * N + k]!); const t = sum(p); told += Math.log(t); p = p.map((x) => x / t); fore.push(p) }
  const off = new Float64Array(rows), sd = new Float64Array(rows), is = new Float64Array(rows)
  for (let r = rows - 1, q: Float64Array = new Float64Array(N).fill(1); r >= 0; r--) {
    let t = 0, m = 0, s = 0
    for (let k = 0; k < N; k++) { const x = fore[r]![k]! * q[k]!; t += x; m += x * k; s += x * k * k }
    m /= t
    sd[r] = Math.sqrt(Math.max(0, s / t - m * m)) * T.step
    is[r] = (m - mid) * T.step
    off[r] = is[r]! * Math.max(0, 1 - (sd[r]! / T.lost) ** 2)
    if (r) q = next(q.map((x, k) => x * say[r * N + k]!))
  }
  // SRV-57: how well it is known where it is PUT. By GPS, where the pictures do not tell, it is as far off as they last found GPS to be, or find it next.
  const found = Array.from(is, (_, r) => r).filter((r) => sd[r]! < T.lost / 2), put = Float64Array.from(sd)
  for (let r = 0, k = 0; r < rows && found.length; r++) {
    while (k + 1 < found.length && Math.abs(found[k + 1]! - r) <= Math.abs(found[k]! - r)) k++
    put[r] = Math.hypot(sd[r]!, is[found[k]!]! - off[r]!)
  }
  return { a, off, sd: put, told: told / rows }
}
export const filmPlace = (one: LapFilm, two: LapFilm, guess: Guess, tell?: (share: number) => void): FilmPlace => follow(fitsOf(one, two, guess, tell), guess)

// ---- SRV-83: two recordings, so two cameras
/** Pictures drawn `z` times as large about the horizon's middle: a wide lens as a narrower one has it. A shift is taken up by the match itself. */
export function zoomed({ times, grey }: LapFilm, z: number): LapFilm {
  if (z <= 1) return { times, grey }
  const out = new Uint8Array(grey.length)
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) {
    const u = (x - WIDE / 2) / z + WIDE / 2, v = (y - ROW) / z + ROW, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j
    for (let p = j * WIDE + i, o = y * WIDE + x; o < out.length; p += F, o += F) out[o] = (grey[p]! * (1 - a) + grey[p + 1]! * a) * (1 - b) + (grey[p + WIDE]! * (1 - a) + grey[p + WIDE + 1]! * a) * b
  }
  return { times, grey: out }
}
const ROW = 14, LENS = 1.25
/** How much narrower the first film's lens is than the second's. What is as large in both stands at another place if the lenses are not alike: 20 % of lens put a lap 1.3 m off, and the
 *  films took themselves for sure. At the right one near and far things fit at once, so the pictures say the most there. */
export function lensOf(one: LapFilm, two: LapFilm, guess: Guess): number {
  const T = { ...TUNE, every: 0.27 }, had = new Map<number, number>(), at = (k: number): number => { const z = LENS ** k, is = had.get(k) ?? follow(fitsOf(zoomed(one, 1 / z), zoomed(two, z), guess, undefined, T), guess, T).told; had.set(k, is); return is }
  let k = [1, -1].reduce((b, x) => (at(x) > at(b) ? x : b), 0)
  if (k && at(2 * k) > at(k)) k *= 2
  for (const x of [k - 0.5, k + 0.5]) if (at(x) > at(k)) k = x
  const [a, b, c] = [at(k - 0.5), at(k), at(k + 0.5)], bend = a - 2 * b + c
  return LENS ** (k + (bend < 0 ? Math.max(-0.25, Math.min(0.25, (0.25 * (a - c)) / bend)) : 0))
}
/** Under TOLD the two films show nothing in common that could be told from chance: of two places altogether they say 0.07 to 0.10, and of one 0.2 and more. SHARE of the lap's mean
 *  shift is believed, for the height of a camera moves the whole lap by 1 to 2 m and GPS has that mean 1 m off. WIDER and ALL_M, m: how much less is known than one camera's films would. */
const TOLD = 0.2, SHARE = 0.5, WIDER = 1.7, ALL_M = 1
/** filmPlace, for laps of two recordings. */
export function filmsApart(one: LapFilm, two: LapFilm, guess: Guess, tell?: (share: number) => void): FilmPlace & { lens: number } {
  const z = lensOf(one, two, guess), is = follow(fitsOf(zoomed(one, 1 / z), zoomed(two, z), guess, tell), guess), mean = is.off.reduce((s, m) => s + m, 0) / is.off.length
  return is.told < TOLD ? { ...is, off: is.off.map(() => 0), sd: is.sd.map(() => TUNE.gpsM), apart: true, lens: z } : { ...is, off: is.off.map((m) => m - (1 - SHARE) * mean), apart: true, lens: z }
}

// ---- what is kept of it (filmed.ts)
/** Which film it is, and at which seconds of it the lap lies: another film, or the same one put right against its laps, is matched anew. `file`: the file's own mark, for
 *  two films may have a lap at the same seconds (SRV-62). */
export const filmOf = ({ clip, file }: { clip: readonly number[]; file: string }): string => `${clip.length} ${clip[0]!.toFixed(2)} ${clip[clip.length - 1]!.toFixed(2)} ${file}`

type Row = Pick<KeptPlace, 'of'> | undefined
/** Whether what is kept of a pair, this way round or the other, is of these two films. */
export const isOf = (films: readonly [string, string], is: Row, back: Row): boolean => is?.of.join() === films.join() || back?.of.join() === [...films].reverse().join()
/** What is kept of a match: cm along the lap at the reference's times, and how well known; nothing where the films told of under half the lap. It is kept as it goes with a post (lay.ts),
 *  so that who reads one has to the millisecond what its author has. */
export function toKeep({ a, off, sd, apart }: FilmPlace, times: readonly number[], warp: readonly number[], lengthM: number): Pick<KeptPlace, 'cm' | 'sd' | 'small'> {
  const cms = (v: Float64Array) => Array.from(interp(times, a, v), (m) => Math.round(m * 100))
  if (sd.filter((m) => m < TUNE.lost).length <= sd.length / 2) return { cm: [], sd: [] }
  const is = { cm: cms(off).map((cm, k) => cm + Math.round(warp[k]! * lengthM * 100)), sd: cms(apart ? sd.map((m) => Math.hypot(WIDER * m, ALL_M)) : sd) }, small = pack(is, times[times.length - 1]! - times[0]!, lengthM)
  const as = small && unpack(small, times.length, lengthM)
  return as ? { ...as, small: small! } : is
}
