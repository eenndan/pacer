// numpy's default generator, reproduced draw for draw (WEB-34): `np.random.default_rng(seed)` =
// Generator(PCG64(SeedSequence(seed))), and the one call the desktop's braking-direction test makes
// of it, `Generator.permuted(np.tile(b, (draws, 1)), axis=1)` — which is `draws` successive
// `shuffle`s of `b` on the one stream (measured: the rows equal sequential shuffles).
//
// THE PIECES, as numpy 2.5.3 runs them (the pixi env's; verified against it by
// fixtures/pcg64.json, `check.mjs`):
//  * SeedSequence: the seed's 32-bit words through hashmix/mix into a 4-word pool, then
//    generate_state(4, uint64) (low word first); PCG64 takes words 0:1 as the initial state
//    (high, low) and 2:3 as the stream, and seeds as pcg64_srandom_r does.
//  * PCG64: the 128-bit LCG (multiplier 0x2360ED051FC65DA44385DF649FCCF645) stepped BEFORE the
//    XSL-RR output; next_uint32 hands out a 64-bit draw low half first and buffers the high half.
//  * shuffle: Fisher–Yates from the end, j = random_interval(i): the masked rejection loop on
//    next_uint32 (every bound here is under 2^32).
//
// SPEED: the 128-bit multiply is eight 16-bit limbs in plain numbers (every partial sum stays
// under 2^53), not BigInt: a corner's 10,000 shuffles of ~20 laps are ~200,000 draws.

const M32 = 0xffffffff
const INIT_A = 0x43b0d7e5, MULT_A = 0x931e8875, INIT_B = 0x8b51f9dd, MULT_B = 0x58f38ded
const MIX_L = 0xca01f9dd, MIX_R = 0x4973f715
const mul32 = (a: number, b: number) => Math.imul(a, b) >>> 0

/** SeedSequence(seed).generate_state(4, np.uint64), as 8 uint32 words (low word of each first). */
export function seedSequenceWords(seed: number | bigint): number[] {
  let s = BigInt(seed)
  if (s < 0n) throw new RangeError('SeedSequence: negative seed')
  const ent: number[] = []
  do { ent.push(Number(s & 0xffffffffn)); s >>= 32n } while (s > 0n)
  let hc = INIT_A
  const hashmix = (v: number) => {
    v = (v ^ hc) >>> 0
    hc = mul32(hc, MULT_A)
    v = mul32(v, hc)
    return (v ^ (v >>> 16)) >>> 0
  }
  const mix = (x: number, y: number) => {
    const r = (mul32(MIX_L, x) - mul32(MIX_R, y)) >>> 0
    return (r ^ (r >>> 16)) >>> 0
  }
  const pool = [0, 0, 0, 0].map((_, i) => hashmix(i < ent.length ? ent[i] : 0))
  for (let src = 0; src < 4; src++) for (let dst = 0; dst < 4; dst++) if (src !== dst) pool[dst] = mix(pool[dst], hashmix(pool[src]))
  for (let src = 4; src < ent.length; src++) for (let dst = 0; dst < 4; dst++) pool[dst] = mix(pool[dst], hashmix(ent[src]))
  let h = INIT_B
  const out: number[] = []
  for (let i = 0; i < 8; i++) {
    let v = (pool[i % 4] ^ h) >>> 0
    h = mul32(h, MULT_B)
    v = mul32(v, h)
    out.push((v ^ (v >>> 16)) >>> 0)
  }
  return out
}

/** 16-bit limbs, little-endian, of a 128-bit value given as 4 uint32 words (most significant first). */
function limbs(w3: number, w2: number, w1: number, w0: number): Float64Array {
  return Float64Array.from([w0 & 0xffff, w0 >>> 16, w1 & 0xffff, w1 >>> 16, w2 & 0xffff, w2 >>> 16, w3 & 0xffff, w3 >>> 16])
}
const MULT = limbs(0x2360ed05, 0x1fc65da4, 0x4385df64, 0x9fccf645)

export class PCG64 {
  // the state's eight 16-bit limbs, little-endian, as fields (no array on the hot path)
  private s0 = 0; private s1 = 0; private s2 = 0; private s3 = 0
  private s4 = 0; private s5 = 0; private s6 = 0; private s7 = 0
  private inc: Float64Array
  private hasU32 = false
  private u32 = 0
  /** next64's halves, left here by `draw` (no tuple allocated per draw). */
  private hi = 0
  private lo = 0

  constructor(seed: number | bigint) {
    const w = seedSequenceWords(seed)
    // word k of the uint64 view = w[2k] | w[2k+1] << 32; state = (v0 << 64) | v1, inc = (v2 << 64) | v3
    const init = limbs(w[1], w[0], w[3], w[2])
    // inc = (initseq << 1) | 1, mod 2^128
    const seq = limbs(w[5], w[4], w[7], w[6])
    this.inc = new Float64Array(8)
    let carry = 0
    for (let k = 0; k < 8; k++) { const v = seq[k] * 2 + carry; carry = v >= 0x10000 ? 1 : 0; this.inc[k] = v - carry * 0x10000 }
    this.inc[0] += 1
    this.step()
    const s = [this.s0, this.s1, this.s2, this.s3, this.s4, this.s5, this.s6, this.s7]
    carry = 0
    for (let k = 0; k < 8; k++) { const v = s[k] + init[k] + carry; carry = v >= 0x10000 ? 1 : 0; s[k] = v - carry * 0x10000 }
    ;[this.s0, this.s1, this.s2, this.s3, this.s4, this.s5, this.s6, this.s7] = s
    this.step()
  }

  /** state = state · MULT + inc (mod 2^128), unrolled: each column's sum stays under 2^36. */
  private step(): void {
    const a0 = this.s0, a1 = this.s1, a2 = this.s2, a3 = this.s3, a4 = this.s4, a5 = this.s5, a6 = this.s6, a7 = this.s7
    const m = MULT, c = this.inc
    const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7]
    let t = c[0] + a0 * m0
    let k = Math.floor(t / 65536); this.s0 = t - k * 65536
    t = k + c[1] + a0 * m1 + a1 * m0
    k = Math.floor(t / 65536); this.s1 = t - k * 65536
    t = k + c[2] + a0 * m2 + a1 * m1 + a2 * m0
    k = Math.floor(t / 65536); this.s2 = t - k * 65536
    t = k + c[3] + a0 * m3 + a1 * m2 + a2 * m1 + a3 * m0
    k = Math.floor(t / 65536); this.s3 = t - k * 65536
    t = k + c[4] + a0 * m4 + a1 * m3 + a2 * m2 + a3 * m1 + a4 * m0
    k = Math.floor(t / 65536); this.s4 = t - k * 65536
    t = k + c[5] + a0 * m5 + a1 * m4 + a2 * m3 + a3 * m2 + a4 * m1 + a5 * m0
    k = Math.floor(t / 65536); this.s5 = t - k * 65536
    t = k + c[6] + a0 * m6 + a1 * m5 + a2 * m4 + a3 * m3 + a4 * m2 + a5 * m1 + a6 * m0
    k = Math.floor(t / 65536); this.s6 = t - k * 65536
    t = k + c[7] + a0 * m7 + a1 * m6 + a2 * m5 + a3 * m4 + a4 * m3 + a5 * m2 + a6 * m1 + a7 * m0
    k = Math.floor(t / 65536); this.s7 = t - k * 65536
  }

  /** next_uint64 into (hi, lo): step, then XSL-RR. */
  private draw(): void {
    this.step()
    const xh = ((this.s7 * 0x10000 + this.s6) ^ (this.s3 * 0x10000 + this.s2)) >>> 0
    const xl = ((this.s5 * 0x10000 + this.s4) ^ (this.s1 * 0x10000 + this.s0)) >>> 0
    const r = (this.s7 >>> 10) & 63
    if (r === 0) { this.hi = xh; this.lo = xl } else if (r === 32) { this.hi = xl; this.lo = xh } else if (r < 32) {
      this.hi = ((xh >>> r) | (xl << (32 - r))) >>> 0
      this.lo = ((xl >>> r) | (xh << (32 - r))) >>> 0
    } else {
      const q = r - 32
      this.hi = ((xl >>> q) | (xh << (32 - q))) >>> 0
      this.lo = ((xh >>> q) | (xl << (32 - q))) >>> 0
    }
  }

  /** bit_generator.random_raw(): next_uint64 as a BigInt (the fixture's check, not the hot path). */
  nextUint64(): bigint {
    this.draw()
    return (BigInt(this.hi) << 32n) | BigInt(this.lo)
  }

  /** next_uint32: the low half of a 64-bit draw, the high half buffered for the next call. */
  nextUint32(): number {
    if (this.hasU32) { this.hasU32 = false; return this.u32 }
    this.draw()
    this.hasU32 = true
    this.u32 = this.hi
    return this.lo
  }

  /** random_interval(max): uniform on [0, max] by masked rejection (max < 2^32 only). */
  interval(max: number): number {
    if (max === 0) return 0
    if (max > M32) throw new RangeError('PCG64.interval: bound over 2^32 is not ported')
    let mask = max
    mask |= mask >>> 1; mask |= mask >>> 2; mask |= mask >>> 4; mask |= mask >>> 8; mask |= mask >>> 16
    mask >>>= 0
    for (;;) {
      const v = (this.nextUint32() & mask) >>> 0
      if (v <= max) return v
    }
  }

  /** Generator.shuffle on a 1-D array, in place: Fisher–Yates from the end. */
  shuffle(a: { length: number; [i: number]: number }): void {
    if (a.length - 1 > M32) throw new RangeError('PCG64.shuffle: bound over 2^32 is not ported')
    // `interval` inlined (the test's hot loop): the mask only shrinks as i does.
    let mask = M32
    for (let i = a.length - 1; i > 0; i--) {
      while ((mask >>> 1) >= i) mask >>>= 1
      let j: number
      do {
        let u: number
        if (this.hasU32) { this.hasU32 = false; u = this.u32 } else { this.draw(); this.hasU32 = true; this.u32 = this.hi; u = this.lo }
        j = (u & mask) >>> 0
      } while (j > i)
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp
    }
  }
}
