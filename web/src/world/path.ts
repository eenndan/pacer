// A closed line on the ground, a point a metre: where it goes, which way, how sharply. The scene's ground is x and z (z = -y of a
// lap's own metres, so left stays left), up is y.

export interface Path { n: number; len: number; x: Float64Array; z: Float64Array; tx: Float64Array; tz: Float64Array; /** 1/m, + to the left. */ bend: Float64Array }

const wrap = (i: number, n: number) => ((i % n) + n) % n
export function blur(a: Float64Array, r: number, times = 2): Float64Array {
  const n = a.length
  let from = a
  for (let k = 0; k < times; k++) {
    const to = new Float64Array(n)
    let s = 0
    for (let i = -r; i <= r; i++) s += from[wrap(i, n)]!
    for (let i = 0; i < n; i++) { to[i] = s / (2 * r + 1); s += from[wrap(i + r + 1, n)]! - from[wrap(i - r, n)]! }
    from = to
  }
  return from
}

/** Through the points of a lap (x, y in metres, y up), its last joined to its first; `soft`: how much of its wriggle is taken out (m). */
export function pathOf(xs: readonly number[], ys: readonly number[], soft = 3): Path {
  let m = xs.length
  if (Math.hypot(xs[0]! - xs[m - 1]!, ys[0]! - ys[m - 1]!) < 0.6) m--
  const px: number[] = [], pz: number[] = []
  const at = (a: readonly number[], i: number) => a[wrap(i, m)]!
  for (let i = 0; i < m; i++) for (let k = 0; k < 8; k++) {
    const t = k / 8, f = (a: readonly number[]) => { const p0 = at(a, i - 1), p1 = at(a, i), p2 = at(a, i + 1), p3 = at(a, i + 2); return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3) }
    px.push(f(xs)); pz.push(-f(ys))
  }
  const q = px.length, d = [0]
  for (let i = 1; i <= q; i++) d.push(d[i - 1]! + Math.hypot(px[i % q]! - px[i - 1]!, pz[i % q]! - pz[i - 1]!))
  const len = d[q]!, n = Math.max(24, Math.round(len))
  let x = new Float64Array(n), z = new Float64Array(n)
  for (let i = 0, j = 0; i < n; i++) {
    const s = (i / n) * len
    while (d[j + 1]! < s) j++
    const f = (s - d[j]!) / (d[j + 1]! - d[j]! || 1)
    x[i] = px[j]! + (px[(j + 1) % q]! - px[j]!) * f
    z[i] = pz[j]! + (pz[(j + 1) % q]! - pz[j]!) * f
  }
  if (soft) { x = blur(x, soft) as typeof x; z = blur(z, soft) as typeof z }
  const tx = new Float64Array(n), tz = new Float64Array(n), bend = new Float64Array(n)
  for (let i = 0; i < n; i++) { const a = wrap(i - 1, n), b = wrap(i + 1, n), dx = x[b]! - x[a]!, dz = z[b]! - z[a]!, l = Math.hypot(dx, dz) || 1; tx[i] = dx / l; tz[i] = dz / l }
  for (let i = 0; i < n; i++) { const a = wrap(i - 2, n), b = wrap(i + 2, n); bend[i] = -(tx[a]! * tz[b]! - tz[a]! * tx[b]!) / 4 }
  return { n, len, x, z, tx, tz, bend: blur(bend, 2) }
}

/** A column of the path at `s` samples along it (any number: the line is closed). */
export const read = (a: Float64Array, s: number): number => { const n = a.length, i = Math.floor(s), f = s - i, p = a[wrap(i, n)]!; return p + (a[wrap(i + 1, n)]! - p) * f }
export { wrap }
