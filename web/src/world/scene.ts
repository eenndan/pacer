// The place a sample lap is driven in: the road from the track's own line with its kerbs, gravel, walls and tyres, and what stands
// around it, by its look (looks.ts). Built once a track; about 200 000 triangles, most of them instances.

import { M, Mesh, add, ink, mixed, type V3 } from './geo'
import { hash } from './livery'
import type { Look } from './looks'
import { blur, wrap, type Path } from './path'

export interface Many { mesh: Mesh; at: Float32Array }
export interface Scene { path: Path; solid: Mesh; wire: Mesh; many: Many[]; lamps: { p: V3; c: V3; r: number }[]; /** How far the middle and the outermost of the track are. */ mid: V3; radius: number }
export const HALF = 4   // metres of road each side of its line

const dice = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

/** The boards' sheet: 2 columns of 8 rows, 4:1 each. The first is the track's name, the last row the marks for a corner. */
export const board = (k: number): number[] => { const x = k % 2, y = Math.floor(k / 2); return [x / 2 + 0.002, (y + 0.985) / 8, (x + 1) / 2 - 0.002, (y + 0.015) / 8] }
export const mark = (k: number): number[] => [k / 8 + 0.003, 0.997, (k + 1) / 8 - 0.003, 0.878]

function trees(look: Look): Mesh[] {
  const r = dice(5), out: Mesh[] = [], leaf = look.leaf, trunk = look.trunk
  for (let k = 0; k < 3; k++) {
    const m = new Mesh()
    if (look.tree === 'round' || look.tree === 'autumn') {
      const tone = look.tree === 'autumn' ? [leaf, ink('#d99a2b'), ink('#8e3a1f')][k]! : mixed(leaf, [ink('#7a9a3a'), ink('#2f6428'), leaf][k]!, 0.45)
      m.rod([0, 0, 0], [0.02, 0.45, 0], 0.035, 0.02, trunk, M.matte, 7, 1)
      m.ball([0, 0.62, 0], [0.24, 0.27, 0.24], tone, M.leaf, 14, 9)
      for (let j = 0; j < 8; j++) { const g = j * 0.785 + r(), h = 0.4 + 0.4 * r(), d = 0.2 - 0.1 * (h - 0.4); m.ball([d * Math.cos(g), h, d * Math.sin(g)], [0.14 + 0.06 * r(), 0.12 + 0.05 * r(), 0.14 + 0.06 * r()], mixed(tone, [tone[0] * 1.25, tone[1] * 1.2, tone[2]], r()), M.leaf, 11, 7) }
    } else if (look.tree === 'pine') {
      m.rod([0, 0, 0], [0, 0.5, 0], 0.022, 0.012, trunk, M.matte, 6, 1)
      for (let j = 0; j < 7; j++) { const y = 0.12 + j * 0.115, w = 0.2 * (1 - j / 7.6) + 0.02; m.grid(14, 3, (u, v) => { const g = u * 2 * Math.PI + j, q = w * (1 - v) * (1 + 0.22 * Math.sin(g * 5 + j * 2) * (1 - v)); return [q * Math.cos(g), y + 0.2 * v - 0.035 * (1 - v), q * Math.sin(g)] }, mixed(leaf, [leaf[0] * 0.55, leaf[1] * 0.6, leaf[2] * 0.7], r()), M.leaf, true) }
    } else if (look.tree === 'palm') {
      const lean = 0.05 + 0.1 * k
      let was: V3 = [0, 0, 0]
      for (let j = 1; j <= 6; j++) { const v = j / 6, p: V3 = [lean * v * v, 0.72 * v, 0]; m.rod(was, p, 0.022 - 0.0015 * j, 0.021 - 0.0015 * j, trunk, M.matte, 7, 1); was = p }
      for (let j = 0; j < 13; j++) { const g = j * 0.4833 * 2 + r() * 0.2, up = 0.1 + 0.16 * r(), reach = 0.3 + 0.06 * r(); m.grid(2, 7, (u, v) => { const s = (u - 0.5) * 0.115 * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.14)), d = reach * v, y = 0.72 + up * v * 1.6 - 0.42 * v * v - Math.abs(u - 0.5) * 0.05; return [lean + d * Math.cos(g) - s * Math.sin(g), y, d * Math.sin(g) + s * Math.cos(g)] }, mixed(leaf, [leaf[0] * 1.4, leaf[1] * 1.2, leaf[2]], r()), M.leaf) }
    } else {
      m.rod([0, 0, 0], [0, 0.8, 0], 0.075, 0.07, leaf, M.matte, 10, 4)
      for (const s of k ? [-1, 1] : [1]) { const y = 0.3 + 0.1 * k * (s + 1) / 2; m.rod([0, y, 0], [s * 0.2, y + 0.04, 0], 0.045, 0.045, leaf, M.matte, 8, 3); m.rod([s * 0.2, y + 0.04, 0], [s * 0.21, y + 0.27, 0], 0.045, 0.04, leaf, M.matte, 8, 3) }
    }
    out.push(m)
  }
  return out
}

/** `line`: how far left of the road's middle the quick way round is, at each point of `path`. */
export function sceneOf(path: Path, line: Float64Array, look: Look, seedOf: string): Scene {
  const { n, x, z, tx, tz, bend } = path, r = dice(hash(seedOf)), solid = new Mesh(), wire = new Mesh(), many: Many[] = [], lamps: Scene['lamps'] = []
  const at = (i: number, side: number, y = 0): V3 => { const j = wrap(i, n); return [x[j]! + tz[j]! * side, y, z[j]! - tx[j]! * side] }
  const mid: V3 = [x.reduce((a, b) => a + b, 0) / n, 0, z.reduce((a, b) => a + b, 0) / n]
  let radius = 0
  for (let i = 0; i < n; i++) radius = Math.max(radius, Math.hypot(x[i]! - mid[0], z[i]! - mid[2]))
  /** How far a place is from the nearest road's middle. */
  const free = (p: V3): number => { let d = 1e9; for (let i = 0; i < n; i += 2) { const a = x[i]! - p[0], b = z[i]! - p[2], q = a * a + b * b; if (q < d) d = q } return Math.sqrt(d) }
  const facing = (i: number) => { const j = wrap(i, n); return Math.atan2(-tz[j]!, tx[j]!) }   // turns +x to the way driven

  // ---- ground ----
  if (look.indoor) solid.quad([mid[0] - radius - 30, -0.03, mid[2] + radius + 30], [mid[0] + radius + 30, -0.03, mid[2] + radius + 30], [mid[0] + radius + 30, -0.03, mid[2] - radius - 30], [mid[0] - radius - 30, -0.03, mid[2] - radius - 30], [1, 1, 1], M.ground, [0, 0, 0, 0], [0, 1, 0])
  else {
    const R = look.water ? radius + 38 : 1400
    solid.grid(56, 1, (u, v) => { const g = u * 2 * Math.PI, d = v * R * (look.water ? 1 + 0.07 * Math.sin(g * 3 + 1) + 0.04 * Math.sin(g * 7) : 1); return [mid[0] + d * Math.cos(g), -0.03, mid[2] - d * Math.sin(g)] }, [1, 1, 1], M.ground)
    for (let q = solid.nv - 57 * 2; q < solid.nv; q++) { solid.v[q * 12 + 4] = 1; solid.v[q * 12 + 3] = solid.v[q * 12 + 5] = 0; solid.v[q * 12 + 6] = 0 }
    if (look.water) solid.quad([mid[0] - 1600, -0.5, mid[2] + 1600], [mid[0] + 1600, -0.5, mid[2] + 1600], [mid[0] + 1600, -0.5, mid[2] - 1600], [mid[0] - 1600, -0.5, mid[2] - 1600], ink('#1d4a5a'), M.water, undefined, [0, 1, 0])
  }

  // ---- the road ----
  const load = blur(Float64Array.from(bend, (b) => Math.min(1, Math.abs(b) * 22)), 7)
  const early = Float64Array.from(load, (v, i) => Math.max(v, 0.9 * load[wrap(i + 14, n)]!))   // where they brake for it, too
  for (let i = 0; i <= n; i++) {
    const j = wrap(i, n), c: V3 = [line[j]!, early[j]!, 0], p = solid.vert(at(i, -HALF), [0, 1, 0], -HALF, i, c, M.road)
    solid.vert(at(i, HALF), [0, 1, 0], HALF, i, c, M.road)
    if (i) { solid.tri(p - 2, p - 1, p + 1); solid.tri(p - 2, p + 1, p) }
  }
  { // the line they start from
    const q = [[-HALF, 0], [HALF, 0], [HALF, 1], [-HALF, 1]] as const, i0 = solid.nv
    for (const [s, f] of q) solid.vert(at(f ? 1 : 0, s, 0.006), [0, 1, 0], s, f, [line[0]!, 0, f ? 1 : 0.002], M.road)
    solid.tri(i0, i0 + 1, i0 + 2); solid.tri(i0, i0 + 2, i0 + 3)
  }

  // ---- corners: kerbs, gravel outside, tyres before the wall ----
  const kerb: Record<number, Float64Array> = { 1: new Float64Array(n), [-1]: new Float64Array(n) }, trap: Record<number, Float64Array> = { 1: new Float64Array(n), [-1]: new Float64Array(n) }
  for (let i = 0; i < n; i++) if (Math.abs(bend[i]!) > 0.02) {
    const s = Math.sign(bend[i]!)
    for (let j = -5; j <= 7; j++) kerb[s]![wrap(i + j, n)] = 1
    for (let j = 7; j <= 17; j++) kerb[-s]![wrap(i + j, n)] = 1
    if (Math.abs(bend[i]!) > 0.03) for (let j = -9; j <= 14; j++) trap[-s]![wrap(i + j, n)] = 1
  }
  for (const s of [1, -1]) {
    const h = blur(kerb[s]!, 2, 1), K = look.kerb
    let was = -1
    for (let i = 0; i <= n; i++) {
      const j = wrap(i, n), e = h[j]!
      if (e < 0.02) { was = -1; continue }
      const p = solid.vert(at(i, s * HALF, 0.004), [0, 1, 0], 0, i, K, M.kerb), q: V3 = [tz[j]! * -s * 0.12, 1, -tx[j]! * -s * 0.12]
      solid.vert(at(i, s * (HALF + 0.42), 0.004 + 0.05 * e), q, 0.5, i, K, M.kerb)
      solid.vert(at(i, s * (HALF + 0.85 * e), 0.004 + 0.035 * e), [0, 1, 0], 1, i, K, M.kerb)
      solid.vert(at(i, s * (HALF + 0.88 * e), -0.03), [tz[j]! * s, 0.2, -tx[j]! * s], 1, i, [0.2, 0.2, 0.2], M.matte)
      if (was >= 0) for (const k of [0, 1, 2]) { solid.tri(was + k, was + k + 1, p + k + 1); solid.tri(was + k, p + k + 1, p + k) }
      was = p
    }
  }
  // How far out the wall stands on each side: as far as wanted, nearer where another part of the track is.
  const wide = look.indoor ? 5 : look.lamp && look.hill === 3 ? 7.5 : 9
  const wall: Record<number, Float64Array> = {}
  for (const s of [1, -1]) {
    const b = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      const want = trap[s]![i] && !look.indoor ? [13, 10.5, wide, 7, 5.5, 4.95] : [wide, 7, 5.5, 4.95]
      for (const w of want) if (w <= Math.max(wide, want[0]!) && free(at(i, s * w)) > w - 0.35 && free(at(i, s * (w + 3.2))) > Math.min(w, 5)) { b[i] = w; break }
    }
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 2 * n; i++) { const p = b[wrap(i - 1, n)]!, j = wrap(i, n); if (b[j]! && p) b[j] = Math.min(b[j]!, p + 0.35) }
      for (let i = 2 * n; i > 0; i--) { const p = b[wrap(i + 1, n)]!, j = wrap(i, n); if (b[j]! && p) b[j] = Math.min(b[j]!, p + 0.35) }
    }
    wall[s] = b
    let was = -1
    for (let i = 0; i <= n; i++) {
      const j = wrap(i, n)
      if (!trap[s]![j] || b[j]! < 8 || look.indoor) { was = -1; continue }
      const p = solid.vert(at(i, s * 5.6, -0.012), [0, 1, 0], 0, i, [1, 1, 1], M.gravel)
      solid.vert(at(i, s * (b[j]! - 1), -0.012), [0, 1, 0], 1, i, [1, 1, 1], M.gravel)
      if (was >= 0) { solid.tri(was, was + 1, p + 1); solid.tri(was, p + 1, p) }
      was = p
    }
  }
  const H = look.indoor ? 0.62 : 0.82, tyres: number[] = [], caps: number[] = []
  for (const s of [1, -1]) {
    const b = wall[s]!
    for (let i = 0; i < n; i += 2) {
      const i2 = i + 2 >= n ? n : i + 2, b0 = b[i]!, b1 = b[wrap(i2, n)]!
      if (!b0 || !b1) continue
      const p = at(i, s * b0), q = at(i2, s * b1), p2 = at(i, s * (b0 + 0.4)), q2 = at(i2, s * (b1 + 0.4)), up = (v: V3, h: number): V3 => [v[0], h, v[2]], c = look.wall[Math.floor(i / 2) % 5 === 0 ? 1 : 0], inward: V3 = [-tz[i]! * s, 0.05, tx[i]! * s]
      solid.quad(p, q, up(q, H), up(p, H), c, M.block, [0, 0, 1, 1], inward)
      solid.quad(up(p, H), up(q, H), up(q2, H), up(p2, H), c, M.block, [0, 0.8, 1, 0.8], [0, 1, 0])
      solid.quad(p2, q2, up(q2, H), up(p2, H), c, M.block, [0, 0, 1, 1], [-inward[0], 0.05, -inward[2]])
      if (look.indoor) { const g: V3 = Math.floor(i / 24) % 2 ? [3.4, 0.25, 1.2] : [0.2, 1.9, 3.4]; solid.quad(up(p, H + 0.01), up(q, H + 0.01), up(q, H + 0.07), up(p, H + 0.07), g, M.light, undefined, inward) }
      if (trap[s]![i] && (look.indoor ? 0 : b0 > 5)) for (let f = 0; f < 3; f++) {
        const o = at(i, s * (b0 - 0.34 - 0.03 * r())), e = at(i2, s * (b1 - 0.34)), g = (f + 0.5) / 3
        for (let k = 0; k < 4; k++) (k === 3 && (Math.floor(i / 6) % 2) ? caps : tyres).push(o[0] + (e[0] - o[0]) * g, 0.1 + 0.2 * k, o[2] + (e[2] - o[2]) * g, r() * 6, 1, 1, 1, 1)
      }
    }
  }
  const tyre = (col: V3, m: number): Mesh => { const t = new Mesh(); t.turned([0, 0, 0], [0, 1, 0], [[-0.07, 0.17], [-0.1, 0.22], [-0.085, 0.3], [0, 0.325], [0.085, 0.3], [0.1, 0.22], [0.07, 0.17]], col, m, 14); return t }
  if (tyres.length) many.push({ mesh: tyre([1, 1, 1], M.rubber), at: new Float32Array(tyres) })
  if (caps.length) many.push({ mesh: tyre(look.tyreCap, M.block), at: new Float32Array(caps) })

  // ---- boards: the corner's arrows, metres to go, names along the straights ----
  const plate = (i: number, side: number, w: number, h: number, y: number, uv: number[], tilt = 0, turn = 0) => {
    const j = wrap(i, n), g = facing(j) + turn, c = Math.cos(g), q = Math.sin(g), p = at(j, side), X: V3 = [c, 0, -q], s = Math.sign(side), a = add(p, X, -s * w / 2), b = add(p, X, s * w / 2), back: V3 = [tz[j]! * s * tilt, 0, -tx[j]! * s * tilt]
    solid.quad([a[0], y, a[2]], [b[0], y, b[2]], add([b[0], y + h, b[2]], back), add([a[0], y + h, a[2]], back), [1, 1, 1], M.board, uv)
  }
  const corners: { from: number; apex: number; to: number; s: number }[] = []
  for (let i = 0; i < n; i++) if (Math.abs(bend[i]!) > 0.03 && Math.abs(bend[wrap(i - 1, n)]!) <= 0.03) {
    let j = i, apex = i
    while (Math.abs(bend[wrap(j, n)]!) > 0.03 && j < i + n) { if (Math.abs(bend[wrap(j, n)]!) > Math.abs(bend[wrap(apex, n)]!)) apex = j; j++ }
    if (j - i > 6) corners.push({ from: i, apex, to: j, s: Math.sign(bend[wrap(apex, n)]!) })
  }
  for (const { from, to, s } of corners) {
    const b = wall[-s]!
    for (let i = from - 2; i < to; i += 4) if (b[wrap(i, n)]) plate(i, -s * (b[wrap(i, n)]! - (look.indoor ? 0.04 : 0.02)), 1.5, look.indoor ? 0.42 : 1.1, look.indoor ? 0.1 : 0.95, mark(s > 0 ? 4 : 5))
    if (!look.indoor) for (const [k, d] of [[0, 50], [1, 30], [2, 15]] as const) {
      let clear = true
      for (let j = from - d; j < from; j++) if (Math.abs(bend[wrap(j, n)]!) > 0.02) clear = false
      if (clear && wall[-s]![wrap(from - d, n)]! > 5.4) { const p = at(from - d, -s * 5.3), g = facing(from - d); solid.block(p[0], 0, p[2], 0.03, 0.45, 0.03, g, [0.3, 0.3, 0.3], M.matte); const X: V3 = [-Math.sin(g) * 0.42, 0, -Math.cos(g) * 0.42]; solid.quad([p[0] - X[0], 0.42, p[2] - X[2]], [p[0] + X[0], 0.42, p[2] + X[2]], [p[0] + X[0], 1.26, p[2] + X[2]], [p[0] - X[0], 1.26, p[2] - X[2]], [1, 1, 1], M.board, mark(k)) }
    }
  }
  let run = 0
  for (let i = 0; i < n; i++) {
    run = early[i]! < 0.16 ? run + 1 : 0
    if (run > 6 && run % 7 === 0) for (const s of [1, -1]) if (wall[s]![i]! > 5.4 && (hash(`${seedOf}${Math.floor(i / 40)}${s}`) & 3)) plate(i, s * (wall[s]![i]! - 0.25), 5.4, 0.74, 0.02, board(1 + (hash(`${seedOf}${i}`) % 13)), 0.16)
  }

  // ---- the gate over the start, the stand beside it ----
  if (!look.indoor) {
    const g = facing(3), p = [at(3, 5.1), at(3, -5.1)], steel: V3 = [0.2, 0.21, 0.24]
    for (const q of p) for (const d of [-0.35, 0.35]) solid.rod([q[0] + d * tx[3]!, 0, q[2] + d * tz[3]!], [q[0] + d * tx[3]!, 5.3, q[2] + d * tz[3]!], 0.06, 0.06, steel, M.metal, 8, 1)
    const c = at(3, 0)
    solid.block(c[0], 4.3, c[2], 0.32, 1.35, 5.3, g, [0.03, 0.03, 0.035], M.paint)
    for (const e of [-1, 1]) { const o = add(c, [tx[3]!, 0, tz[3]!], e * 0.34), a = add(o, [tz[3]!, 0, -tx[3]!], -e * 5), b = add(o, [tz[3]!, 0, -tx[3]!], e * 5); solid.quad([a[0], 4.36, a[2]], [b[0], 4.36, b[2]], [b[0], 5.59, b[2]], [a[0], 5.59, a[2]], [1, 1, 1], M.board, board(0)) }
  }
  if (look.stand) {
    let best: [number, number, number] | null = null
    for (let i = 0; i < n; i += 5) for (const s of [1, -1]) {
      let room = 1e9, bent = 0
      for (let d = -18; d <= 18; d += 6) { room = Math.min(room, free(at(i + d, s * 15)), free(at(i + d, s * 24))); bent = Math.max(bent, Math.abs(bend[wrap(i + d, n)]!)) }
      const far = Math.min(i, n - i), score = (room > 12.5 ? 0 : 500) + far + bent * 3000
      if (!best || score < best[2]) best = [i, s, score]
    }
    if (best && best[2] < 500) {
      const [i, s] = best, j = wrap(i, n), T: V3 = [tx[j]!, 0, tz[j]!], O: V3 = [tz[j]! * s, 0, -tx[j]! * s], c = at(j, s * 13.5), L = 20, seat = look.wall[1]
      const P = (a: number, o: number, y: number): V3 => add(add([c[0], y, c[2]], T, a), O, o)
      solid.quad(P(-L, 0, 0), P(L, 0, 0), P(L, 0, 1.2), P(-L, 0, 1.2), [0.5, 0.5, 0.52], M.wall, [0, 0, 20, 1])
      for (let k = 0; k < 8; k++) {
        const y = 1.2 + k * 0.46, o = k * 0.85
        solid.quad(P(-L, o + 0.18, y), P(L, o + 0.18, y), P(L, o + 0.5, y + 0.98), P(-L, o + 0.5, y + 0.98), seat, M.crowd, [k * 7, 0, k * 7 + 62, 1], [-O[0], 0.5, -O[2]])
        solid.quad(P(-L, o, y), P(L, o, y), P(L, o + 0.85, y), P(-L, o + 0.85, y), [0.35, 0.35, 0.37], M.matte, undefined, [0, 1, 0])
      }
      for (const a of [-L, L]) solid.quad(P(a, 0, 0), P(a, 7.4, 0), P(a, 7.4, 8), P(a, 0, 1.2), [0.42, 0.43, 0.46], M.wall, [0, 0, 6, 1])
      solid.quad(P(-L, 7.4, 0), P(L, 7.4, 0), P(L, 7.4, 8), P(-L, 7.4, 8), [0.42, 0.43, 0.46], M.wall, [0, 0, 30, 1])
      solid.quad(P(-L - 1, -0.8, 7.5), P(L + 1, -0.8, 7.5), P(L + 1, 7.8, 8.1), P(-L - 1, 7.8, 8.1), look.wall[0], M.matte)
      for (let k = 0; k < 4; k++) solid.quad(P(-L - 1 + k * 10.5, -0.82, 7.1), P(-L - 1 + (k + 1) * 10.5 - 0.1, -0.82, 7.1), P(-L - 1 + (k + 1) * 10.5 - 0.1, -0.82, 8.3), P(-L - 1 + k * 10.5, -0.82, 8.3), [1, 1, 1], M.board, s > 0 ? board([0, 1, 0, 4][k]!) : (([a, b, c2, d]) => [c2!, b!, a!, d!])(board([0, 1, 0, 4][k]!)))
      for (let k = 0; k <= 4; k++) solid.rod(P(-L + k * L / 2, 0.6, 0), P(-L + k * L / 2, 0.6, 7.6), 0.09, 0.09, [0.3, 0.3, 0.33], M.metal, 8, 1)
      if (look.lamp) for (let k = 0; k < 4; k++) lamps.push({ p: P(-15 + k * 10, 2, 7), c: [look.lamp[0] * 0.25, look.lamp[1] * 0.25, look.lamp[2] * 0.25], r: 14 })
    }
  }

  // ---- wire, masts ----
  if (!look.indoor) for (const s of [1, -1]) for (let i = 0; i < n; i += 4) {
    const a = wall[s]![i]!, b = wall[s]![wrap(i + 4, n)]!
    if (a < 6.5 || b < 6.5 || hash(`${seedOf}w${Math.floor(i / 52)}${s}`) % 5 < 2) continue
    const p = at(i, s * (a + 0.7)), q = at(Math.min(i + 4, n), s * (b + 0.7)), h = 2.9
    wire.quad(p, q, [q[0], h, q[2]], [p[0], h, p[2]], [0.34, 0.35, 0.37], M.fence, [0, 0, 4, h])
    solid.rod(p, [p[0], h + 0.15, p[2]], 0.035, 0.035, [0.3, 0.31, 0.33], M.metal, 6, 1)
    solid.rod([p[0], h, p[2]], [q[0], h, q[2]], 0.02, 0.02, [0.3, 0.31, 0.33], M.metal, 5, 1)
  }
  if (look.lamp && !look.indoor) for (let i = 8, s = 1; i < n - 12; i += 34, s = -s) {
    const side = wall[s]![i]! > 5.4 ? s : wall[-s]![i]! > 5.4 ? -s : 0
    if (!side) continue
    const p = at(i, side * (wall[side]![i]! + 1.5)), h = 11, o: V3 = [-tz[i]! * side, 0, tx[i]! * side], T: V3 = [tx[i]!, 0, tz[i]!], L = look.lamp
    solid.rod(p, [p[0], h, p[2]], 0.13, 0.08, [0.28, 0.29, 0.32], M.metal, 8, 1)
    solid.box([p[0], h, p[2]], [T[0] * 1.5, 0, T[2] * 1.5], [0, 0.62, 0], [o[0] * 0.1, 0, o[2] * 0.1], [0.05, 0.05, 0.06], M.matte)
    for (let k = 0; k < 8; k++) { const c = add(add([p[0], h + (k > 3 ? 0.31 : -0.31), p[2]], T, ((k % 4) - 1.5) * 0.72), o, 0.12), X: V3 = [T[0] * 0.28, 0, T[2] * 0.28]; solid.quad([c[0] - X[0], c[1] - 0.22, c[2] - X[2]], [c[0] + X[0], c[1] - 0.22, c[2] + X[2]], [c[0] + X[0], c[1] + 0.22, c[2] + X[2]], [c[0] - X[0], c[1] + 0.22, c[2] - X[2]], [L[0] * 3, L[1] * 3, L[2] * 3], M.light) }
    lamps.push({ p: add([p[0], h, p[2]], o, 1.5), c: L, r: 58 })
  }

  // ---- what grows ----
  if (look.trees) {
    const kinds = trees(look), inst: number[][] = [[], [], []], tall = look.tree === 'cactus' ? 2.6 : look.tree === 'palm' ? 8 : look.tree === 'pine' ? 11 : 7.5
    const put = (p: V3, h: number) => { const w = h * (0.85 + 0.3 * r()); inst[Math.floor(r() * 3)]!.push(p[0], -0.05, p[2], r() * 6.28, w, h, w, r()) }
    for (let k = 0; k < 190 * look.trees; k++) {
      const i = Math.floor(r() * n), s = r() < 0.5 ? 1 : -1, d = 15 + 60 * r() ** 1.7, p = at(i, s * d)
      if (free(p) < 13.5 || (look.water && Math.hypot(p[0] - mid[0], p[2] - mid[2]) > radius + 28)) continue
      put(p, tall * (0.6 + 0.75 * r()))
    }
    if (!look.water) for (let k = 0; k < 170 * look.trees; k++) { const g = r() * 6.28, d = radius + 45 + 170 * r(); put([mid[0] + d * Math.cos(g), 0, mid[2] + d * Math.sin(g)], tall * (0.9 + 0.7 * r())) }
    if (look.tree !== 'cactus') { // bushes at their feet
      const bush = new Mesh()
      for (let j = 0; j < 5; j++) bush.ball([0.4 * Math.cos(j * 1.3), 0.28 + 0.1 * r(), 0.4 * Math.sin(j * 1.3)], [0.42, 0.36, 0.42], mixed(look.leaf, look.g0, 0.4), M.leaf, 10, 6)
      const b: number[] = []
      for (let k = 0; k < 130 * look.trees; k++) { const p = at(Math.floor(r() * n), (r() < 0.5 ? 1 : -1) * (12 + 22 * r())); if (free(p) > 11.5) { const h = 0.7 + 1.1 * r(); b.push(p[0], -0.05, p[2], r() * 6, h * 1.3, h, h * 1.3, r()) } }
      if (b.length) many.push({ mesh: bush, at: new Float32Array(b) })
    }
    kinds.forEach((mesh, k) => { if (inst[k]!.length) many.push({ mesh, at: new Float32Array(inst[k]!) }) })
  }
  // Grass that stands up beside the road.
  if (!look.indoor && look.ground === 0) {
    const tuft = new Mesh(), t: number[] = []
    for (let j = 0; j < 9; j++) { const g = r() * 6.28, d = 0.3 * r(), a = r() * 6.28, w = 0.011, h = 0.5 + 0.5 * r(), o: V3 = [d * Math.cos(g), 0, d * Math.sin(g)], q = 0.22 * r(); const i0 = tuft.vert([o[0] - w * Math.cos(a), 0, o[2] - w * Math.sin(a)], [0, 1, 0], 0, 0, look.g0, M.matte); tuft.vert([o[0] + w * Math.cos(a), 0, o[2] + w * Math.sin(a)], [0, 1, 0], 1, 0, look.g0, M.matte); tuft.vert([o[0] + q * Math.cos(g), h, o[2] + q * Math.sin(g)], [0, 1, 0], 0, 1, mixed(look.g1, [0.7, 0.7, 0.3], 0.18), M.matte); tuft.tri(i0, i0 + 1, i0 + 2) }
    for (let i = 0; i < n; i++) for (const s of [1, -1]) for (let k = 0; k < 9; k++) { const d = 4.95 + 4.2 * r() ** 1.4; if (d < wall[s]![i]! - 0.3 && !(trap[s]![i] && d > 5.4)) { const p = at(i, s * d), q = at(i + 1, s * d), f = r(), h = 0.07 + 0.09 * r(); t.push(p[0] + (q[0] - p[0]) * f, -0.03, p[2] + (q[2] - p[2]) * f, r() * 6.28, 1, h, 1, r()) } }
    many.push({ mesh: tuft, at: new Float32Array(t) })
  }

  // ---- what belongs to one place ----
  const around = (count: number, near: number, far: number, room: number, f: (p: V3, yaw: number, k: number) => void) => { for (let k = 0, tries = 0; k < count && tries < count * 14; tries++) { const p = at(Math.floor(r() * n), (r() < 0.5 ? 1 : -1) * (near + (far - near) * r())); if (free(p) > room) f(p, Math.floor(r() * 4) * 0.785, k++) } }
  if (seedOf === 'gantry-harbour') {
    const ink4 = ['#b5442c', '#2c6a8f', '#c58a2a', '#4d7a55', '#7a7f88'].map(ink)
    around(26, 20, 48, 19, (p, yaw) => { for (let k = 0; k < 1 + Math.floor(r() * 3); k++) solid.block(p[0], k * 2.6, p[2], 3.05, 2.55, 1.22, yaw, ink4[Math.floor(r() * 5)]!, M.wall, [0, 0, 18, 1]) })
    around(3, 40, 60, 30, (p) => { const c = ink('#c9502c'); for (const [a, b] of [[-5, -4], [5, -4], [-5, 4], [5, 4]] as const) solid.rod([p[0] + a, 0, p[2] + b], [p[0] + a * 0.8, 30, p[2] + b], 0.5, 0.4, c, M.matte, 6, 1); solid.block(p[0], 29, p[2], 26, 1.6, 1.2, 0.4, c, M.matte); solid.block(p[0], 31, p[2], 3, 3, 2, 0.4, c, M.matte); solid.ball([p[0], 35, p[2]], [0.4, 0.4, 0.4], [9, 0.8, 0.5], M.light, 8, 5) })
  }
  if (seedOf === 'hangar-six') around(4, 40, 75, 34, (p, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); solid.grid(18, 8, (u, v) => { const g = u * Math.PI, a = 14 * Math.cos(g), b = (v - 0.5) * 36; return [p[0] + a * c + b * s, 9 * Math.sin(g), p[2] - a * s + b * c] }, ink('#a9b0b2'), M.wall); for (const e of [-1, 1]) solid.grid(18, 1, (u, v) => { const g = u * Math.PI, a = 14 * Math.cos(g), b = e * 18; return [p[0] + a * c + b * s, 9 * Math.sin(g) * v, p[2] - a * s + b * c] }, ink('#8c4438'), M.wall) })
  if (['quillmere', 'corrie-pass', 'tinder-hollow', 'dustbowl-nine', 'sallow-fen'].includes(seedOf) || hash(seedOf) % 2) {
    around(6, 17, 30, 16, (p, _, k) => { const c = k % 2 ? look.wall[1] : ink('#f4f1ea'), w = 2.2; for (const [a, b] of [[-w, -w], [w, -w], [-w, w], [w, w]] as const) solid.rod([p[0] + a, 0, p[2] + b], [p[0] + a, 2.3, p[2] + b], 0.04, 0.04, [0.6, 0.6, 0.6], M.metal, 6, 1); const top: V3 = [p[0], 3.7, p[2]], q = ([[-w, -w], [w, -w], [w, w], [-w, w]] as const).map(([a, b]): V3 => [p[0] + a * 1.08, 2.25, p[2] + b * 1.08]); q.forEach((a, j) => { const i0 = solid.nv, nn: V3 = [(a[0] + q[(j + 1) % 4]![0]) / 2 - p[0], 1.6, (a[2] + q[(j + 1) % 4]![2]) / 2 - p[2]]; for (const v of [a, q[(j + 1) % 4]!, top]) solid.vert(v, nn, 0, 0, c, M.matte); solid.tri(i0, i0 + 1, i0 + 2) }) })
  }
  if (['quillmere', 'corrie-pass', 'dustbowl-nine'].includes(seedOf)) for (let k = 0; k < 4; k++) {
    const g = 0.7 + k * 1.7, d = radius + 130 + 60 * k, c: V3 = [mid[0] + d * Math.cos(g), 48 + 26 * (k % 3), mid[2] + d * Math.sin(g)], set = [['#d7263d', '#fff3e0'], ['#ffb21e', '#1f4fd8'], ['#0b8fa6', '#fff3e0'], ['#7a2be0', '#ffd23f']][k]!.map(ink)
    solid.grid(24, 14, (u, v) => { const a = u * 2 * Math.PI, e = (v - 0.5) * Math.PI, w = 11 * Math.cos(e) * (e < 0 ? 1 - 0.35 * (-e / 1.57) ** 1.5 : 1); return [c[0] + w * Math.cos(a), c[1] + 12.5 * Math.sin(e), c[2] - w * Math.sin(a)] }, (u) => set[Math.floor(u * 12) % 2]!, M.matte)
    solid.block(c[0], c[1] - 17, c[2], 1.1, 1.6, 1.1, 0, ink('#7a5230'), M.matte)
  }
  if (look.indoor) {
    const X = radius + 16, h = 6.4, L = look.lamp!
    for (const [a, b, c, d] of [[-X, -X, X, -X], [X, -X, X, X], [X, X, -X, X], [-X, X, -X, -X]] as const) {
      const p: V3 = [mid[0] + a, 0, mid[2] + b], q: V3 = [mid[0] + c, 0, mid[2] + d], up = (v: V3, y: number): V3 => [v[0], y, v[2]]
      solid.quad(p, q, up(q, h), up(p, h), ink('#23252f'), M.wall, [0, 0, X, 3])
      for (const [y, g] of [[1.3, [3.4, 0.25, 1.2]], [3.1, [0.2, 1.9, 3.4]]] as [number, V3][]) { const e = (v: V3): V3 => [mid[0] + (v[0] - mid[0]) * 0.997, y, mid[2] + (v[2] - mid[2]) * 0.997]; solid.quad(e(p), e(q), up(e(q), y + 0.13), up(e(p), y + 0.13), g, M.light) }
    }
    solid.quad([mid[0] - X, h, mid[2] - X], [mid[0] + X, h, mid[2] - X], [mid[0] + X, h, mid[2] + X], [mid[0] - X, h, mid[2] + X], ink('#14151c'), M.wall, [0, 0, X, X])
    for (let a = -X + 5; a < X; a += 9) {
      solid.block(mid[0] + a, h - 0.7, mid[2], 0.09, 0.16, X, 0, [0.12, 0.12, 0.14], M.metal)
      for (let b = -X + 5; b < X; b += 7) {
        solid.block(mid[0] + a + 1.4, h - 0.85, mid[2] + b, 0.09, 0.07, 1.9, 0, [L[0] * 1.5, L[1] * 1.5, L[2] * 1.5], M.light)
        if (((Math.round((a + X) / 9) + Math.round((b + X) / 7)) & 1) === 0) lamps.push({ p: [mid[0] + a + 1.4, h - 1.3, mid[2] + b], c: L, r: 17 })
      }
    }
    for (let a = -X + 9.5; a < X; a += 18) for (let b = -X + 8; b < X; b += 14) {
      const p: V3 = [mid[0] + a, 0, mid[2] + b]
      if (free(p) < 6.6) continue
      solid.block(p[0], 0, p[2], 0.28, h, 0.28, 0, ink('#2c2e3a'), M.matte)
      const g: V3 = r() < 0.5 ? [3.6, 0.3, 1.3] : [0.2, 2, 3.6]
      for (const y of [1.1, 1.5]) solid.block(p[0], y, p[2], 0.31, 0.09, 0.31, 0, g, M.light)
      lamps.push({ p: [p[0], 1.6, p[2]], c: [g[0] * 0.5, g[1] * 0.5, g[2] * 0.5], r: 11 })
    }
  }
  return { path, solid, wire, many, lamps, mid, radius }
}

type Ctx = OffscreenCanvasRenderingContext2D
const FONT = '800 {}px ui-sans-serif, system-ui, "Helvetica Neue", Arial, sans-serif'
/** Every name on them is made up. */
export function boardsOf(name: string, look: Look): OffscreenCanvas {
  const c = new OffscreenCanvas(1024, 1024), g = c.getContext('2d')! as Ctx
  const hex = (v: V3) => `rgb(${v.map((q) => Math.round(255 * Math.min(1, q) ** (1 / 2.2))).join(' ')})`, own = hex(look.kerb)
  const rows: [string, string, string][] = [[name.toUpperCase(), '#0d0f14', '#ffffff'], ['PACER', '#ff5a1f', '#1a0800'], ['KERB & CO', '#f5f5f2', '#14161c'], ['TENTHS', own, '#ffffff'], ['LATE BRAKERS CLUB', '#13294b', '#ffd23f'], ['BOX BOX BAKERY', '#ffd9a0', '#5a1f10'], ['HOLD THE LINE', '#14161c', '#ff5a1f'],
    ['LAST LAP LEMONADE', '#ffe14a', '#1c3b20'], ['TWO-STROKE TEA', '#1f6b57', '#fdf5e0'], [name.toUpperCase(), own, '#ffffff'], ['SLICK & SONS', '#d9dde6', '#101217'], ['NIGHT SHIFT', '#241a3d', '#8fe3ff'], ['FULL SEND SOUP', '#c81d25', '#fff3e0'], ['PACER', '#0d0f14', '#ff7a45']]
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  rows.forEach(([text, back, front], k) => {
    const X = (k % 2) * 512, Y = Math.floor(k / 2) * 128
    g.fillStyle = back
    g.fillRect(X, Y, 512, 128)
    if (k % 3 === 0) { g.fillStyle = front; g.globalAlpha = 0.14; for (let j = 0; j < 9; j++) { g.beginPath(); g.moveTo(X + j * 70 - 40, Y + 128); g.lineTo(X + j * 70 + 10, Y); g.lineTo(X + j * 70 + 32, Y); g.lineTo(X + j * 70 - 18, Y + 128); g.fill() } g.globalAlpha = 1 }
    g.fillStyle = front
    g.font = FONT.replace('{}', '84')
    g.fillText(text, X + 256, Y + 69, 460)
  })
  const cell = (k: number, back: string, f: () => void) => { g.save(); g.beginPath(); g.rect(k * 128, 896, 128, 128); g.clip(); g.fillStyle = back; g.fillRect(k * 128, 896, 128, 128); f(); g.restore() }
  for (const [k, s] of [[0, '50'], [1, '30'], [2, '15']] as const) cell(k, '#f6f6f2', () => { g.fillStyle = '#14161c'; g.font = FONT.replace('{}', '92'); g.fillText(s, k * 128 + 64, 966, 112); g.fillStyle = own; g.fillRect(k * 128, 1008, 128, 16) })
  for (const k of [4, 5]) cell(k, '#14161c', () => { g.fillStyle = k === 4 ? '#ffffff' : '#ffffff'; for (const j of [0, 1]) { const X = k * 128 + 18 + j * 52, d = k === 4 ? 1 : -1, o = d > 0 ? X : X + 44; g.beginPath(); g.moveTo(o + d * 30, 906); g.lineTo(o + d * 50, 906); g.lineTo(o + d * 20, 960); g.lineTo(o + d * 50, 1014); g.lineTo(o + d * 30, 1014); g.lineTo(o, 960); g.fill() } })
  return c
}
export function plateOf(num: number, back: string, front: string): OffscreenCanvas {
  const c = new OffscreenCanvas(256, 256), g = c.getContext('2d')! as Ctx
  g.fillStyle = back
  g.beginPath()
  g.roundRect(6, 6, 244, 244, 40)
  g.fill()
  g.fillStyle = front
  g.font = FONT.replace('{}', '190')
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(String(num), 128, 140, 210)
  return c
}
