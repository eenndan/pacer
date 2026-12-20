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
  private s = new Float64Array(8)
  private inc: Float64Array
  private t = new Float64Array(8)
  private hasU32 = false
  private u32 = 0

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
    carry = 0
    for (let k = 0; k < 8; k++) { const v = this.s[k] + init[k] + carry; carry = v >= 0x10000 ? 1 : 0; this.s[k] = v - carry * 0x10000 }
    this.step()
  }

  /** state = state · MULT + inc (mod 2^128). */
  private step(): void {
    const s = this.s, t = this.t, c = this.inc
    let carry = 0
    for (let k = 0; k < 8; k++) {
      let acc = carry + c[k]
      for (let i = 0; i <= k; i++) acc += s[i] * MULT[k - i]
      carry = Math.floor(acc / 0x10000)
      t[k] = acc - carry * 0x10000
    }
    s.set(t)
  }

  /** next_uint64 as [high, low] uint32 halves: step, then XSL-RR. */
  next64Halves(): [number, number] {
    this.step()
    const s = this.s
    const xh = ((s[7] * 0x10000 + s[6]) ^ (s[3] * 0x10000 + s[2])) >>> 0
    const xl = ((s[5] * 0x10000 + s[4]) ^ (s[1] * 0x10000 + s[0])) >>> 0
    const r = (s[7] >>> 10) & 63
    if (r === 0) return [xh, xl]
    if (r === 32) return [xl, xh]
    if (r < 32) return [((xh >>> r) | (xl << (32 - r))) >>> 0, ((xl >>> r) | (xh << (32 - r))) >>> 0]
    const q = r - 32
    return [((xl >>> q) | (xh << (32 - q))) >>> 0, ((xh >>> q) | (xl << (32 - q))) >>> 0]
  }

  /** bit_generator.random_raw(): next_uint64 as a BigInt (the fixture's check, not the hot path). */
  nextUint64(): bigint {
    const [h, l] = this.next64Halves()
    return (BigInt(h) << 32n) | BigInt(l)
  }

  /** next_uint32: the low half of a 64-bit draw, the high half buffered for the next call. */
  nextUint32(): number {
    if (this.hasU32) { this.hasU32 = false; return this.u32 }
    const [h, l] = this.next64Halves()
    this.hasU32 = true
    this.u32 = h
    return l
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
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.interval(i)
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp
    }
  }
}
