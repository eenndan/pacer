// Triangles for the sample world: a growing buffer and the few shapes everything in it is made of.
// A vertex: place 3, normal 3, uv 2, colour 3 (linear), material 1.

export type V3 = [number, number, number]
export const STRIDE = 12

/** The materials of shaders.ts. */
export const M = { paint: 0, matte: 1, road: 2, ground: 3, kerb: 4, leaf: 5, fence: 6, light: 7, board: 8, crowd: 9, rubber: 10, gravel: 11, plate: 12, metal: 13, water: 14, cloth: 15, glass: 16, block: 17, wall: 18 } as const

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
/** '#rrggbb' as linear light. */
export const ink = (hex: string): V3 => { const n = parseInt(hex.slice(1), 16); return [lin((n >> 16) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)] }
export const mixed = (a: V3, b: V3, f: number): V3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

export type Paint = V3 | ((u: number, v: number) => V3)

export class Mesh {
  v = new Float32Array(1 << 14)
  i = new Uint32Array(1 << 14)
  nv = 0
  ni = 0

  vert(p: V3, n: V3, u: number, w: number, c: V3, m: number): number {
    const o = this.nv * STRIDE
    if (o + STRIDE > this.v.length) { const b = new Float32Array(this.v.length * 2); b.set(this.v); this.v = b }
    const v = this.v
    v[o] = p[0]; v[o + 1] = p[1]; v[o + 2] = p[2]; v[o + 3] = n[0]; v[o + 4] = n[1]; v[o + 5] = n[2]
    v[o + 6] = u; v[o + 7] = w; v[o + 8] = c[0]; v[o + 9] = c[1]; v[o + 10] = c[2]; v[o + 11] = m
    return this.nv++
  }
  tri(a: number, b: number, c: number): void {
    if (this.ni + 3 > this.i.length) { const b2 = new Uint32Array(this.i.length * 2); b2.set(this.i); this.i = b2 }
    this.i[this.ni++] = a; this.i[this.ni++] = b; this.i[this.ni++] = c
  }
  /** Four corners in order round the face; uv (0,0) (1,0) (1,1) (0,1) of `uv`: [u0, v0, u1, v1]. */
  quad(a: V3, b: V3, c: V3, d: V3, col: V3, m: number, uv: readonly number[] = [0, 0, 1, 1], n?: V3): void {
    const k = n ?? unit(cross(sub(b, a), sub(d, a)))
    const i = this.vert(a, k, uv[0]!, uv[1]!, col, m)
    this.vert(b, k, uv[2]!, uv[1]!, col, m); this.vert(c, k, uv[2]!, uv[3]!, col, m); this.vert(d, k, uv[0]!, uv[3]!, col, m)
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3)
  }
  /** A surface from a function of u and v in 0..1, its normals from its own neighbours. */
  grid(nu: number, nv: number, f: (u: number, v: number) => V3, col: Paint, m: number, flip = false): void {
    const at: V3[] = []
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) at.push(f(i / nu, j / nv))
    const g = (i: number, j: number) => at[j * (nu + 1) + i]!, near = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-4
    const base = this.nv
    for (let j = 0; j <= nv; j++) {
      const round = near(g(0, j), g(nu, j))
      for (let i = 0; i <= nu; i++) {
        const i0 = i ? i - 1 : round ? nu - 1 : 0, i1 = i < nu ? i + 1 : round ? 1 : nu
        let du = sub(g(i1, j), g(i0, j))
        const dv = sub(g(i, Math.min(nv, j + 1)), g(i, Math.max(0, j - 1)))
        if (Math.hypot(...du) < 1e-6) { const k = j ? j - 1 : 1; du = sub(g(i1, k), g(i0, k)) }   // a pole
        let n = unit(cross(du, dv))
        if (flip) n = [-n[0], -n[1], -n[2]]
        const u = i / nu, v = j / nv
        this.vert(g(i, j), n, u, v, typeof col === 'function' ? col(u, v) : col, m)
      }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + nu + 1
      this.tri(a, a + 1, b + 1); this.tri(a, b + 1, b)
    }
  }
  /** Half sizes along the three given directions. */
  box(c: V3, x: V3, y: V3, z: V3, col: V3, m: number, uv?: readonly number[]): void {
    const p = (a: number, b: number, d: number): V3 => add(add(add(c, x, a), y, b), z, d)
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), col, m, uv)
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), col, m, uv)
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), col, m, uv)
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), col, m, uv)
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), col, m, uv)
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), col, m, uv)
  }
  /** Upright box: centre of its foot, half width and depth, height, turned by `yaw`. */
  block(x: number, y: number, z: number, hx: number, h: number, hz: number, yaw: number, col: V3, m: number, uv?: readonly number[]): void {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    this.box([x, y + h / 2, z], [hx * c, 0, -hx * s], [0, h / 2, 0], [hz * s, 0, hz * c], col, m, uv)
  }
  ball(c: V3, r: V3, col: Paint, m: number, nu = 16, nv = 10): void {
    this.grid(nu, nv, (u, v) => { const a = u * 2 * Math.PI, b = (v - 0.5) * Math.PI; return [c[0] + r[0] * Math.cos(b) * Math.cos(a), c[1] + r[1] * Math.sin(b), c[2] - r[2] * Math.cos(b) * Math.sin(a)] }, col, m)
  }
  /** A rod with round ends, from `a` to `b`, `ra` and `rb` thick. */
  rod(a: V3, b: V3, ra: number, rb: number, col: Paint, m: number, nu = 10, caps = 3): void {
    const d = unit(sub(b, a)), s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = cross(s, d), n = 2 * caps + 1
    this.grid(nu, n, (u, v) => {
      const j = Math.round(v * n), low = j <= caps, q = low ? (j / caps - 1) * Math.PI / 2 : ((j - caps - 1) / caps) * Math.PI / 2
      const r = low ? ra : rb, c = add(low ? a : b, d, r * Math.sin(q)), w = r * Math.cos(q), g = u * 2 * Math.PI
      return add(add(c, s, w * Math.cos(g)), t, w * Math.sin(g))
    }, col, m)
  }
  /** Round an axis through `c` along `d`: the profile's points are [along, radius]. */
  turned(c: V3, d: V3, profile: readonly (readonly [number, number])[], col: Paint, m: number, nu = 24): void {
    const s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = cross(s, d), n = profile.length - 1
    this.grid(nu, n, (u, v) => { const [h, r] = profile[Math.round(v * n)]!, g = u * 2 * Math.PI; return add(add(add(c, d, h), s, r * Math.cos(g)), t, r * Math.sin(g)) }, col, m)
  }
}
