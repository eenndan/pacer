// SRV-39: lap times read off the film: the moments at which two laps' pictures are of the same place, on the film's own clock, with GPS only to say where to
// look and how fast the kart went. docs/research/lap-film.md has what it was measured against. Nothing uses it yet, and no validated time comes of it.
//
// Each pass of the line is a few seconds of small grey frames, the upper part of the picture alone: below it is the kart, the same on every lap. A frame is
// flattened to its local contrast. A frame of one lap is laid over every frame of a reference lap, at the shift that fits best: the shift takes up a head
// that turns or nods. Frames of one place fit better than their neighbours, so the fits of two laps show a ridge along "the same place at the same time".
// By their speeds the ridge has one unknown, the metres between the two laps' GPS crossings: one curve of fit against metres. Curves against a few
// reference laps, laid on one frame, add up; a kart in the way or a look over the shoulder is noise in all of them.
//
// Pure typed arrays: seconds, metres, m/s. No DOM, no decoder.
import { median } from './np'

/** One pass of the line, as filmed. */
export interface Pass {
  /** s, the film's clock: one for each frame, evenly spaced, about 2.5 s each way of `crossing`. */
  times: Float64Array
  /** m/s at each of them. */
  speed: Float64Array
  /** s, where GPS has the line (steady.ts's, better than the measured one). */
  crossing: number
  /** WIDE x HIGH grey bytes a frame: the picture made small, its upper 37 %. */
  grey: Uint8Array
}
export interface Filmed {
  /** s: when each pass was at one place, near the line; the same place on all, so that differences are lap times. */
  times: Float64Array
  /** How far the best place stands out from the next best (1 = not at all), and how many reference laps have it by themselves. */
  clear: Float64Array; agree: Int32Array
  /** Where the film may be believed. */
  sure: boolean[]
  /** The reference laps. */
  refs: number[]
}

export const WIDE = 120, HIGH = 25     // of a picture made 120 x 68
const PW = 128, PH = 32                // room for the shifts
const TURN = 30, NOD = 6               // pixels a head may turn and nod between two laps
const BLUR = 7, FLAT = 16              // pixels of local contrast; what noise a flat sky may have, squared
const FROM = -15, TO = 25              // m of a pass that are laid over the reference laps
const EVERY_S = 1 / 15, REF_EVERY_S = 1 / 30   // s: the frames laid over, and those of a reference lap; film of 30 frames a second is enough
const STEP = 0.05, REACH = 400         // m, and steps each way: how far GPS may be off
const LIKELY = 8.5                     // m, 1 sigma: how far it is off, between two laps
const RIDGE = 6, CAP = 0.25            // of those frames: wider than a ridge is; the fit above its surroundings that one frame may bring
const APART = 1.5                      // m: another place, not the same peak
const PROBES = 8, REFS = 4             // laps tried as references, and kept
const CLEAR = 1.25, AGREE = 2, SAME = 1   // what `sure` asks; m within which a reference lap agrees
const LOST = 0.6, LOST_S = 0.25        // of the usual speed, and s: under it for so long, the receiver lost the sky (or the lap was slow: then it does not match)
const MIN_PASSES = 4

const N = 2 * REACH + 1
const prior = Float64Array.from({ length: N }, (_, k) => Math.exp(-0.5 * (((k - REACH) * STEP) / LIKELY) ** 2))

// ---- the transform of a picture of PH rows of PW, complex; `way` 1 is there, -1 is back without its 1 / size
const cosines = (n: number): Float32Array => Float32Array.from({ length: n / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / n)), sines = (n: number): Float32Array => Float32Array.from({ length: n / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / n))
const mirror = (n: number): Uint16Array => Uint16Array.from({ length: n }, (_, i) => { let r = 0; for (let b = 1, k = n >> 1; k; b <<= 1, k >>= 1) if (i & b) r |= k; return r })
const CW = cosines(PW), SW = sines(PW), MW = mirror(PW), CH = cosines(PH), SH = sines(PH), MH = mirror(PH)
/** Down every column at once, of rows that lie in mirrored order: each step takes whole rows. */
function down(re: Float32Array, im: Float32Array, way: number): void {
  for (let len = 2; len <= PH; len <<= 1) {
    const half = len >> 1, jump = PH / len
    for (let k = 0; k < half; k++) {
      const c = CH[k * jump]!, s = way * SH[k * jump]!
      for (let i = k; i < PH; i += len) {
        for (let a = i * PW, b = (i + half) * PW, end = a + PW; a < end; a++, b++) {
          const p = re[b]!, q = im[b]!, x = p * c - q * s, y = p * s + q * c, u = re[a]!, v = im[a]!
          re[b] = u - x; im[b] = v - y; re[a] = u + x; im[a] = v + y
        }
      }
    }
  }
}
const rr = new Float32Array(PW), ri = new Float32Array(PW)
/** Along the row that starts at `from`, into rr and ri. */
function across(re: Float32Array, im: Float32Array, from: number, way: number): void {
  for (let i = 0; i < PW; i++) { const j = from + MW[i]!; rr[i] = re[j]!; ri[i] = im[j]! }
  for (let i = 0; i < PW; i += 4) {      // the first two steps at once: their turns are quarter ones
    const e = rr[i]! + rr[i + 1]!, f = ri[i]! + ri[i + 1]!, g = rr[i]! - rr[i + 1]!, h = ri[i]! - ri[i + 1]!
    const k = rr[i + 2]! + rr[i + 3]!, l = ri[i + 2]! + ri[i + 3]!, m = way * (ri[i + 2]! - ri[i + 3]!), n = -way * (rr[i + 2]! - rr[i + 3]!)
    rr[i] = e + k; ri[i] = f + l; rr[i + 2] = e - k; ri[i + 2] = f - l; rr[i + 1] = g + m; ri[i + 1] = h + n; rr[i + 3] = g - m; ri[i + 3] = h - n
  }
  for (let len = 8; len <= PW; len <<= 1) {
    const half = len >> 1, jump = PW / len
    for (let i = 0; i < PW; i += len) {
      for (let k = 0, a = i, b = i + half, w = 0; k < half; k++, a++, b++, w += jump) {
        const c = CW[w]!, s = way * SW[w]!, p = rr[b]!, q = ri[b]!, x = p * c - q * s, y = p * s + q * c, u = rr[a]!, v = ri[a]!
        rr[b] = u - x; ri[b] = v - y; rr[a] = u + x; ri[a] = v + y
      }
    }
  }
}
const wr = new Float32Array(PW * PH), wi = new Float32Array(PW * PH)
interface Spectrum { re: Float32Array; im: Float32Array }
/** A picture's spectrum, or that of two at once: one in `re`, one in `im`. */
function spectrum(re: Float32Array, im: Float32Array): Spectrum {
  for (let y = 0; y < PH; y++) { const to = MH[y]! * PW; if (y < HIGH) { across(re, im, y * PW, 1); wr.set(rr, to); wi.set(ri, to) } else { wr.fill(0, to, to + PW); wi.fill(0, to, to + PW) } }
  down(wr, wi, 1)
  return { re: wr.slice(), im: wi.slice() }
}

/** A running mean of BLUR each way, twice, of what lies in the picture. */
function blur(a: Float32Array, b: Float32Array): void {
  const h = BLUR >> 1
  for (let round = 0; round < 2; round++) {
    for (let y = 0; y < HIGH; y++) {
      for (let x = 0; x < WIDE; x++) { let s = 0; const lo = Math.max(0, x - h), hi = Math.min(WIDE - 1, x + h); for (let k = lo; k <= hi; k++) s += a[y * WIDE + k]!; b[y * WIDE + x] = s / (hi - lo + 1) }
    }
    for (let y = 0; y < HIGH; y++) {
      const lo = Math.max(0, y - h), hi = Math.min(HIGH - 1, y + h)
      for (let x = 0; x < WIDE; x++) { let s = 0; for (let k = lo; k <= hi; k++) s += b[k * WIDE + x]!; a[y * WIDE + x] = s / (hi - lo + 1) }
    }
  }
}
const F = WIDE * HIGH
const flat = new Float32Array(F), mean = new Float32Array(F), power = new Float32Array(F), spare = new Float32Array(F)
/** A frame's local contrast, of mean 0 and length 1, added to `to` at PW a row. */
function contrast(grey: Uint8Array, at: number, to: Float32Array): void {
  for (let i = 0; i < F; i++) mean[i] = flat[i] = grey[at + i]!
  blur(mean, spare)
  for (let i = 0; i < F; i++) { flat[i]! -= mean[i]!; power[i] = flat[i]! * flat[i]! }
  blur(power, spare)
  let sum = 0, long = 0
  for (let i = 0; i < F; i++) sum += flat[i]! /= Math.sqrt(power[i]! + FLAT)
  sum /= F
  for (let i = 0; i < F; i++) { flat[i]! -= sum; long += flat[i]! * flat[i]! }
  long = 1 / Math.sqrt(long || 1)
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) to[y * PW + x] = flat[y * WIDE + x]! * long
}

/** The best fit of a frame with two others, over the shifts a head makes: `pair` is the spectrum of the two at once. */
function fits(one: Spectrum, pair: Spectrum, out: Float32Array, at: number): void {
  const { re: a, im: b } = one, { re: c, im: d } = pair
  for (let y = 0; y < PH; y++) for (let i = MH[y]! * PW, o = y * PW, end = o + PW; o < end; i++, o++) { wr[o] = a[i]! * c[i]! + b[i]! * d[i]!; wi[o] = a[i]! * d[i]! - b[i]! * c[i]! }
  down(wr, wi, -1)
  let p = -1, q = -1
  for (let k = -NOD; k <= NOD; k++) {      // only the rows a head can nod to
    across(wr, wi, ((k + PH) % PH) * PW, -1)
    for (let j = -TURN; j <= TURN; j++) { const x = (j + PW) % PW; if (rr[x]! > p) p = rr[x]!; if (ri[x]! > q) q = ri[x]! }
  }
  out[at] = p / (PW * PH); out[at + 1] = q / (PW * PH)
}

/** Metres of every frame from where GPS has the line, by the speed; where a lap's speed was lost, by the usual one. */
export function placesOf(passes: readonly Pick<Pass, 'times' | 'speed' | 'crossing'>[]): Float64Array[] {
  const at = (p: Pick<Pass, 'times' | 'speed' | 'crossing'>, dt: number): number => {
    const t = p.times, x = (dt + p.crossing - t[0]!) / (t[1]! - t[0]!), i = Math.min(Math.max(Math.floor(x), 0), t.length - 2), f = Math.min(Math.max(x - i, 0), 1)
    return p.speed[i]! * (1 - f) + p.speed[i + 1]! * f
  }
  return passes.map((p) => {
    const usual = Float64Array.from(p.times, (t) => median(passes.map((o) => at(o, t - p.crossing)))), n = p.times.length, dt = p.times[1]! - p.times[0]!, s = new Float64Array(n)
    const v = p.speed.reduce((a, x, i) => a + (x < LOST * usual[i]! ? dt : 0), 0) > LOST_S ? usual : p.speed
    for (let i = 1; i < n; i++) s[i] = s[i - 1]! + 0.5 * (v[i]! + v[i - 1]!) * (p.times[i]! - p.times[i - 1]!)
    const zero = along(p.times, s, p.crossing)
    return s.map((x) => x - zero)
  })
}
/** y at x, for x's that rise. */
function along(xs: Float64Array, ys: Float64Array, x: number): number {
  let lo = 0, hi = xs.length - 1
  if (x <= xs[0]!) return ys[0]!
  if (x >= xs[hi]!) return ys[hi]!
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m]! <= x) lo = m; else hi = m }
  return ys[lo]! + ((ys[hi]! - ys[lo]!) * (x - xs[lo]!)) / (xs[hi]! - xs[lo]! || 1)
}

const gauss = Float64Array.from({ length: 8 * RIDGE + 1 }, (_, i) => Math.exp(-0.5 * ((i - 4 * RIDGE) / RIDGE) ** 2)), weight = gauss.reduce((a, b) => a + b, 0)
/** What stands out: each fit above its frame's usual, its reference frame's usual, and its neighbours along the reference. */
function ridge(m: Float32Array, rows: number, cols: number): Float32Array {
  const out = new Float32Array(m.length)
  for (let c = 0; c < cols; c++) { const u = median(Array.from({ length: rows }, (_, r) => m[r * cols + c]!)); for (let r = 0; r < rows; r++) out[r * cols + c] = m[r * cols + c]! - u }
  const line = new Float32Array(cols)
  for (let r = 0; r < rows; r++) {
    const row = out.subarray(r * cols, (r + 1) * cols), u = median(Array.from(row))
    for (let c = 0; c < cols; c++) line[c] = row[c]! - u
    for (let c = 0; c < cols; c++) {
      let s = 0
      for (let k = -4 * RIDGE; k <= 4 * RIDGE; k++) { let j = c + k; if (j < 0) j = -j - 1; if (j >= cols) j = 2 * cols - 1 - j; s += gauss[k + 4 * RIDGE]! * line[j]! }     // the edge mirrored
      row[c] = Math.min(Math.max(line[c]! - s / weight, 0), CAP)
    }
  }
  return out
}

interface Peak { d: number; clear: number }
function peak(c: Float64Array, likely: Float64Array | null): Peak {
  let k = 0, top = -1, next = 0
  const v = likely ? c.map((x, i) => x * likely[i]!) : c
  for (let i = 0; i < N; i++) if (v[i]! > top) { top = v[i]!; k = i }
  for (let i = 0; i < N; i++) if (Math.abs(i - k) * STEP > APART && v[i]! > next) next = v[i]!
  let d = (k - REACH) * STEP
  if (k > 0 && k < N - 1) { const [a, b, e] = [v[k - 1]!, v[k]!, v[k + 1]!], bend = a - 2 * b + e; if (bend < 0) d += (STEP * 0.5 * (a - e)) / bend }
  return { d, clear: top / Math.max(next, 1e-9) }
}

/** The passes at one place, by the film; null where there are too few. `tell` hears the share done. */
export function filmTimes(passes: readonly Pass[], tell?: (share: number) => void): Filmed | null {
  const n = passes.length
  if (n < MIN_PASSES) return null
  const places = placesOf(passes), refSpectra = new Map<number, Spectrum[]>()
  const every = (i: number, s: number): number => Math.max(1, Math.round(s / (passes[i]!.times[1]! - passes[i]!.times[0]!)))
  const spectraOf = (j: number): Spectrum[] => {
    let is = refSpectra.get(j)
    if (!is) {
      const by = every(j, REF_EVERY_S)
      is = []
      for (let f = 0; f < passes[j]!.times.length; f += 2 * by) {
        const g = passes[j]!.grey, a = new Float32Array(PW * PH), b = new Float32Array(PW * PH)
        contrast(g, f * F, a); if ((f + by + 1) * F <= g.length) contrast(g, (f + by) * F, b)
        is.push(spectrum(a, b))
      }
      refSpectra.set(j, is)
    }
    return is
  }
  const probes = [...new Set(Array.from({ length: Math.min(PROBES, n) }, (_, i) => Math.round(((i + 0.5) * n) / Math.min(PROBES, n) - 0.5)))]
  let todo = probes.length * probes.length + REFS * (n - probes.length), did = 0

  /** Of one pass against each of some reference laps: the mean ridge for every step of metres. */
  const curves = (i: number, refs: readonly number[]): Map<number, Float64Array> => {
    const s = places[i]!, asked: number[] = []
    for (let f = 0, by = every(i, EVERY_S); f < s.length; f += by) if (s[f]! > FROM && s[f]! < TO) asked.push(f)
    const frames = asked.map((f) => { const a = new Float32Array(PW * PH); contrast(passes[i]!.grey, f * F, a); return spectrum(a, new Float32Array(PW * PH)) })
    return new Map(refs.filter((j) => j !== i).map((j) => {
      const pairs = spectraOf(j), cols = 2 * pairs.length, m = new Float32Array(frames.length * cols), own = places[j]!, by = every(j, REF_EVERY_S), last = Math.floor((own.length - 1) / by)
      frames.forEach((z, r) => pairs.forEach((p, c) => fits(z, p, m, r * cols + 2 * c)))
      const a = ridge(m, frames.length, cols), out = new Float64Array(N), index = Float64Array.from(own, (_, k) => k / by)
      for (let k = 0; k < N; k++) {
        let sum = 0, count = 0
        for (let r = 0; r < asked.length; r++) {
          const at = s[asked[r]!]! + (k - REACH) * STEP
          if (at < own[0]! || at > own[own.length - 1]!) continue
          const x = along(own, index, at), c = Math.floor(x), f = x - c
          if (c >= last) continue
          sum += a[r * cols + c]! * (1 - f) + a[r * cols + c + 1]! * f; count++
        }
        out[k] = count > asked.length / 2 ? sum / count : 0
      }
      tell?.(Math.min(++did / todo, 1))
      return [j, out]
    }))
  }

  // The reference laps: of a few spread over the session, those that the others are found on best. No lap is known to be good beforehand: a head may be turned.
  const known = new Map(probes.map((i) => [i, curves(i, probes)]))
  const refs = probes.map((j) => ({ j, clear: median(probes.filter((i) => i !== j).map((i) => peak(known.get(i)!.get(j)!, prior).clear)) })).sort((a, b) => b.clear - a.clear).slice(0, REFS).map((r) => r.j)
  for (const j of probes) if (!refs.includes(j)) refSpectra.delete(j)
  todo = did + (n - probes.length) * refs.length
  const all = passes.map((_, i) => known.get(i) ?? curves(i, refs))

  // Those onto one frame, the clearest first, then each against all the others; then every pass on that frame, its curves added up.
  const zero = new Map([[refs[0]!, 0]])
  const joint = (i: number, use: readonly number[]): Float64Array => {
    const sum = new Float64Array(N)
    for (const j of use) {
      const c = all[i]!.get(j)!, by = zero.get(j)! / STEP
      for (let k = 0; k < N; k++) { const x = k - by, f = Math.floor(x); if (f >= 0 && f < N - 1) sum[k]! += c[f]! * (1 - x + f) + c[f + 1]! * (x - f) }
    }
    return sum
  }
  for (let left = refs.slice(1); left.length;) {
    const best = left.map((i) => ({ i, ...peak(joint(i, [...zero.keys()]), prior) })).reduce((a, b) => (b.clear > a.clear ? b : a))
    zero.set(best.i, best.d); left = left.filter((i) => i !== best.i)
  }
  for (let round = 0; round < 3; round++) for (const i of refs.slice(1)) zero.set(i, peak(joint(i, refs.filter((j) => j !== i)), prior).d)
  const found = passes.map((_, i) => {
    const use = refs.filter((j) => j !== i), p = peak(joint(i, use), prior)
    return { ...p, agree: use.filter((j) => Math.abs(peak(all[i]!.get(j)!, prior).d + zero.get(j)! - p.d) < SAME).length }
  })
  const middle = median(found.map((p) => p.d))      // the place nearest to where GPS has the line, over all of them
  return {
    times: Float64Array.from(found, (p, i) => along(places[i]!, passes[i]!.times, middle - p.d)),
    clear: Float64Array.from(found, (p) => p.clear), agree: Int32Array.from(found, (p) => p.agree),
    sure: found.map((p) => p.clear > CLEAR && p.agree >= AGREE), refs,
  }
}

/** The film's times where it is sure, GPS's elsewhere: both at one place, for the film's lies where GPS has the line in the middle of all passes. */
export const joined = (film: Filmed, passes: readonly Pick<Pass, 'crossing'>[]): Float64Array => Float64Array.from(passes, (p, i) => (film.sure[i] ? film.times[i]! : p.crossing))
