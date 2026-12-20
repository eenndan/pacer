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
//    XSL-RR output; next_uint32 hands out a 64-bit draw low half first and buffers the high half
//    (drawn ahead here in blocks: the same stream).
//  * shuffle: Fisher–Yates from the end, j = random_interval(i): the masked rejection loop on
//    next_uint32 (every bound here is under 2^32).
//
// SPEED: the 128-bit multiply is in plain doubles (32-bit words times 16-bit limbs, every partial
// sum under 2^53), not BigInt: ~37 ns a draw in Node 22 on an M-series Mac; a corner's 10,000
// shuffles of 32 laps are ~220,000 draws, ~9 ms.

const M32 = 0xffffffff
const INIT_A = 0x43b0d7e5, MULT_A = 0x931e8875, INIT_B = 0x8b51f9dd, MULT_B = 0x58f38ded
const MIX_L = 0xca01f9dd, MIX_R = 0x4973f715
const mul32 = (a: number, b: number) => Math.imul(a, b) >>> 0

// THE HOT PATH IS 301 BYTES OF WASM: `refill(n)` steps the LCG n times in native u64 lanes (the
// 64×64→128 product split into 32-bit halves, `i64.rotr` for XSL-RR) and stores each output at
// 32 + 8i, little-endian — low half first, numpy's next_uint32 order. Memory: state lo, hi at 0
// and 8, inc lo, hi at 16 and 24. Assembled by hand (no toolchain: the opcodes are listed in
// PR WEB-34); fixtures/pcg64.json's shuffles run through it, the raw draws through `draw` below,
// which is the fallback where WebAssembly is absent. ~6× the doubles' speed: a 32-lap corner's
// 10,000 shuffles in ~1.5 ms instead of ~10.
const WASM_B64 = 'AGFzbQEAAAABBQFgAX8AAwIBAAUDAQABBxACA21lbQIABnJlZmlsbAAACoACAf0BAgF/C34CQANAIAEgAE8NAUEAKQMAIQJBACkDCCEDIAJC/////w+DIQQgAkIgiCEFIARCxeyz/gl+IQYgBELkvpecBH4hByAFQsXss/4JfiEIIAZCIIggB0L/////D4N8IAhC/////w+DfCEJIAVC5L6XnAR+IAdCIIh8IAhCIIh8IAlCIIh8IANCxeyz/sns98LDAH58IAJCpLuZ/tGgu7AjfnwhDCAGQv////8PgyAJQiCGhCICQQApAxB8IQogDEEAKQMYfCAKIAJUrXwhC0EAIAo3AwBBACALNwMIIAFBA3QgCyAKhSALQjqIijcDICABQQFqIQEMAAsLCw=='
let wasmModule: WebAssembly.Module | null | undefined
function refillWasm(): { refill: (n: number) => void; mem: WebAssembly.Memory } | null {
  if (wasmModule === undefined) {
    try {
      const bin = atob(WASM_B64)
      wasmModule = new WebAssembly.Module(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)))
    } catch { wasmModule = null }
  }
  if (!wasmModule) return null
  const ex = new WebAssembly.Instance(wasmModule).exports as unknown as { refill: (n: number) => void; mem: WebAssembly.Memory }
  return ex
}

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
// The multiplier 0x2360ED051FC65DA44385DF649FCCF645 is written into `step` as its eight 16-bit limbs.
const INV16 = 1 / 65536   // exact: t · 2^-16, floored, is the carry

export class PCG64 {
  // the state's four 32-bit words, least significant first, in a Float64Array: as fields, a value
  // past 2^31 would be boxed on every store
  private st = new Float64Array(4)
  // the stream's eight 16-bit limbs (inc), least significant first
  private c0 = 0; private c1 = 0; private c2 = 0; private c3 = 0
  private c4 = 0; private c5 = 0; private c6 = 0; private c7 = 0
  // next_uint32's stream, drawn ahead in blocks: low half then high half of each 64-bit draw, the
  // order numpy's buffered half hands them out in. Drawing ahead is invisible while only 32-bit
  // draws are taken, which is all `shuffle` takes; `nextUint64` refuses once it has begun.
  private buf = new Uint32Array(4096)
  private pos = 0
  private len = 0
  private used32 = false
  private wasm: { refill: (n: number) => void; mem: WebAssembly.Memory } | null | undefined

  constructor(seed: number | bigint) {
    const w = seedSequenceWords(seed)
    // word k of the uint64 view = w[2k] | w[2k+1] << 32; state = (v0 << 64) | v1, inc = (v2 << 64) | v3
    const init = limbs(w[1], w[0], w[3], w[2])
    // inc = (initseq << 1) | 1, mod 2^128
    const seq = limbs(w[5], w[4], w[7], w[6])
    const inc: number[] = []
    let carry = 0
    for (let k = 0; k < 8; k++) { const v = seq[k] * 2 + carry; carry = v >= 0x10000 ? 1 : 0; inc.push(v - carry * 0x10000) }
    inc[0] += 1
    ;[this.c0, this.c1, this.c2, this.c3, this.c4, this.c5, this.c6, this.c7] = inc
    this.step()
    const st = this.st
    const s = [st[0] & 0xffff, st[0] >>> 16, st[1] & 0xffff, st[1] >>> 16,
      st[2] & 0xffff, st[2] >>> 16, st[3] & 0xffff, st[3] >>> 16]
    carry = 0
    for (let k = 0; k < 8; k++) { const v = s[k] + init[k] + carry; carry = v >= 0x10000 ? 1 : 0; s[k] = v - carry * 0x10000 }
    for (let k = 0; k < 4; k++) st[k] = s[2 * k] + s[2 * k + 1] * 0x10000
    this.step()
  }

  /** state = state · MULT + inc (mod 2^128): each 32-bit word times MULT's 16-bit limbs (written in
   *  as constants; 20 products under 2^48, the ones past bit 128 never formed), summed per 16-bit
   *  column with a carry — every column stays under 2^51, so the doubles are exact. (Int32 lanes
   *  with Math.imul measured slower: 36 products against 20.) */
  private step(): void {
    const st = this.st
    const a0 = st[0], a1 = st[1], a2 = st[2], a3 = st[3]
    let t = this.c0 + a0 * 0xf645
    let k = Math.floor(t * INV16); const l0 = t - k * 65536
    t = k + this.c1 + a0 * 0x9fcc
    k = Math.floor(t * INV16); const l1 = t - k * 65536
    t = k + this.c2 + a0 * 0xdf64 + a1 * 0xf645
    k = Math.floor(t * INV16); const l2 = t - k * 65536
    t = k + this.c3 + a0 * 0x4385 + a1 * 0x9fcc
    k = Math.floor(t * INV16); const l3 = t - k * 65536
    t = k + this.c4 + a0 * 0x5da4 + a1 * 0xdf64 + a2 * 0xf645
    k = Math.floor(t * INV16); const l4 = t - k * 65536
    t = k + this.c5 + a0 * 0x1fc6 + a1 * 0x4385 + a2 * 0x9fcc
    k = Math.floor(t * INV16); const l5 = t - k * 65536
    t = k + this.c6 + a0 * 0xed05 + a1 * 0x5da4 + a2 * 0xdf64 + a3 * 0xf645
    k = Math.floor(t * INV16); const l6 = t - k * 65536
    t = k + this.c7 + a0 * 0x2360 + a1 * 0x1fc6 + a2 * 0x4385 + a3 * 0x9fcc
    k = Math.floor(t * INV16); const l7 = t - k * 65536
    st[0] = l0 + l1 * 65536; st[1] = l2 + l3 * 65536; st[2] = l4 + l5 * 65536; st[3] = l6 + l7 * 65536
  }

  /** next_uint64 into out[i] (low half) and out[i + 1] (high half): step, then XSL-RR. Written
   *  straight into a Uint32Array — a field holding a value past 2^31 is boxed on every store. */
  private draw(out: Uint32Array, i: number): void {
    this.step()
    const st = this.st
    const xh = st[3] ^ st[1], xl = st[2] ^ st[0]
    const r = st[3] >>> 26
    if (r === 0) { out[i + 1] = xh; out[i] = xl } else if (r === 32) { out[i + 1] = xl; out[i] = xh } else if (r < 32) {
      out[i + 1] = (xh >>> r) | (xl << (32 - r))
      out[i] = (xl >>> r) | (xh << (32 - r))
    } else {
      const q = r - 32
      out[i + 1] = (xl >>> q) | (xh << (32 - q))
      out[i] = (xh >>> q) | (xl << (32 - q))
    }
  }

  /** bit_generator.random_raw(): next_uint64 as a BigInt (the fixture's check, not the hot path). */
  nextUint64(): bigint {
    if (this.used32) throw new Error('PCG64.nextUint64 after 32-bit draws is not ported')
    const two = new Uint32Array(2)
    this.draw(two, 0)
    return (BigInt(two[1]) << 32n) | BigInt(two[0])
  }

  private refill(): void {
    if (this.wasm === undefined) {
      // first 32-bit draw: hand the state and stream to the wasm generator, which keeps them
      this.wasm = refillWasm()
      if (this.wasm) {
        const w = new Uint32Array(this.wasm.mem.buffer, 0, 8)
        for (let k = 0; k < 4; k++) w[k] = this.st[k]
        const c = [this.c0, this.c1, this.c2, this.c3, this.c4, this.c5, this.c6, this.c7]
        for (let k = 0; k < 4; k++) w[4 + k] = c[2 * k] + c[2 * k + 1] * 0x10000
        this.buf = new Uint32Array(this.wasm.mem.buffer, 32, this.buf.length)
      }
    }
    const buf = this.buf
    if (this.wasm) this.wasm.refill(buf.length >> 1)
    else for (let i = 0; i < buf.length; i += 2) this.draw(buf, i)
    this.pos = 0
    this.len = buf.length
    this.used32 = true
  }

  /** next_uint32: the low half of a 64-bit draw, then its high half. */
  nextUint32(): number {
    if (this.pos === this.len) this.refill()
    return this.buf[this.pos++]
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
        if (this.pos === this.len) this.refill()
        j = (this.buf[this.pos++] & mask) >>> 0
      } while (j > i)
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp
    }
  }
}
