// Small grey pictures laid over each other (SRV-39, SRV-51): how well two show the same place, at the shift that fits best, so that a head that turns or nods does
// not matter. A picture is flattened to its local contrast first. The product of two spectra is their fit at every shift at once; a real picture leaves half a
// spectrum empty, so one is laid over two others at a time. Pure typed arrays; no DOM, no decoder.

export const WIDE = 120, PW = 128      // pixels of a picture, and with room for the shifts
const TURN = 30, NOD = 6               // pixels a head may turn and nod between two laps
const BLUR = 7, FLAT = 16              // pixels of local contrast; what noise a flat sky may have, squared
export interface Spectrum { re: Float32Array; im: Float32Array }

// The transform of a picture of PH rows of PW, complex; `way` 1 is there, -1 is back without its 1 / size
const cosines = (n: number): Float32Array => Float32Array.from({ length: n / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / n)), sines = (n: number): Float32Array => Float32Array.from({ length: n / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / n))
const mirror = (n: number): Uint16Array => Uint16Array.from({ length: n }, (_, i) => { let r = 0; for (let b = 1, k = n >> 1; k; b <<= 1, k >>= 1) if (i & b) r |= k; return r })

/** For pictures of the upper HIGH rows; PH, a power of two: those with room for the shifts. */
export function looker(HIGH: number, PH: number) {
  const F = WIDE * HIGH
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
  return { spectrum, contrast, fits }
}
