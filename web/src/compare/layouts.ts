// Another layout of a circuit (WEB-326): a chicane set into it, a corner cut short or made longer, half of it driven another way, all of it the other way
// round. All else stays where it is. Synthetic, for roadCheck.ts; on no page.
import { interp } from '../analysis/lag'
import type { Circuit } from './truth'

const DS = 0.5, SMOOTH = 5, TIGHTEST = 0.16
type P = readonly [x: number, y: number]
export interface Layout { circuit: Circuit; /** Metres of the circuit it was made from, as metres of this one. */ to: (s: number) => number }
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** The circuit with each of its points put elsewhere, and what lies between as long as it is now. `own`: which of them are a corner more. */
export function moved({ x, y, head, near, corners, length }: Circuit, f: (s: number, p: P, head: number) => P, own?: (s: number) => boolean): Layout {
  const n = near.length, pts = Array.from({ length: n + 1 }, (_, i) => f(i * DS, [x[i]!, y[i]!], head[i]!)), d = new Float64Array(n + 1)
  for (let i = 1; i <= n; i++) d[i] = d[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])
  const m = Math.round(d[n]! / DS), at = Float64Array.from({ length: m + 1 }, (_, i) => (i * d[n]!) / m), [X, Y, S] = [pts.map((p) => p[0]), pts.map((p) => p[1]), pts.map((_, i) => i)].map((v) => interp(at, d, Float64Array.from(v))) as [Float64Array, Float64Array, Float64Array]
  const way = Float64Array.from({ length: m }, (_, i) => Math.atan2(Y[i + 1]! - Y[i]!, X[i + 1]! - X[i]!)), k = way.map((h, i) => turn(way[(i + 1) % m]! - h) / DS)
  const bend = k.map((_, i) => { let s = 0; for (let j = -SMOOTH; j <= SMOOTH; j++) s += k[(i + j + m) % m]!; return Math.max(-TIGHTEST, Math.min(TIGHTEST, s / (2 * SMOOTH + 1))) }), h = new Float64Array(m + 1)
  h[0] = way[0]!
  for (let i = 0; i < m; i++) h[i + 1] = h[i]! + turn(way[(i + 1) % m]! - way[i]!)
  const places = Float64Array.from({ length: n + 1 }, (_, i) => i * DS)
  return { circuit: { length: m * DS, x: X, y: Y, head: h, bend, near: Uint8Array.from({ length: m }, (_, i) => (own?.(S[i]! * DS) ? corners : near[Math.min(n - 1, Math.round(S[i]!))]!)), corners: corners + (own ? 1 : 0) }, to: (s) => { const w = Math.floor(s / length); return w * m * DS + interp([s - w * length], places, d)[0]! } }
}
const ramp = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10) }
const beside = (p: P, h: number, a: number): P => [p[0] - Math.sin(h) * a, p[1] + Math.cos(h) * a]
/** Out to one side by so many metres and back, from `at` on, over `over` metres. */
export const chicane = (c: Circuit, at: number, over: number, by: number): Layout => { const u = (s: number) => (s - at) / over; return moved(c, (s, p, h) => beside(p, h, by * ramp(3 * u(s)) * ramp(3 * (1 - u(s)))), (s) => u(s) >= 0 && u(s) <= 1) }
/** To one side and then to the other. */
export const esses = (c: Circuit, at: number, over: number, by: number): Layout => { const u = (s: number) => (s - at) / over; return moved(c, (s, p, h) => beside(p, h, by * Math.sin(2 * Math.PI * Math.min(1, Math.max(0, u(s)))) * ramp(4 * u(s)) * ramp(4 * (1 - u(s)))), (s) => u(s) >= 0 && u(s) <= 1) }
/** The corner from `a` to `b` comes so many metres sooner, or, below 0, later. */
export function sooner(c: Circuit, a: number, b: number, by: number, legs: number): Layout {
  const h0 = c.head[Math.round(a / DS)]!, h1 = c.head[Math.round(b / DS)]! + Math.PI, x = Math.cos(h0) + Math.cos(h1), y = Math.sin(h0) + Math.sin(h1), l = Math.hypot(x, y)
  return moved(c, (s, p) => { const w = by * ramp((s - a + legs) / legs) * ramp((b + legs - s) / legs); return [p[0] - (x / l) * w, p[1] - (y / l) * w] })
}
/** From `a` to `b` by another road altogether, `wide` as it swings. */
export function elsewhere(c: Circuit, a: number, b: number, wide: number): Layout {
  const i = Math.round(a / DS), j = Math.round(b / DS), l = wide * Math.hypot(c.x[j]! - c.x[i]!, c.y[j]! - c.y[i]!), along = (v: Float64Array, w: (h: number) => number, u: number) => { const f = u * u * (3 - 2 * u); return v[i]! * (1 - f) + v[j]! * f + l * (u * (1 - u) ** 2 * w(c.head[i]!) - u * u * (1 - u) * w(c.head[j]!)) }
  return moved(c, (s, p) => { const u = (s / DS - i) / (j - i); return u <= 0 || u >= 1 ? p : [along(c.x, Math.cos, u), along(c.y, Math.sin, u)] })
}
export function backwards({ x, y, head, bend, near, corners, length }: Circuit): Layout {
  const back = (v: Float64Array) => Float64Array.from(v).reverse()
  return { circuit: { length, x: back(x), y: back(y), head: back(head).map((h) => h + Math.PI), bend: back(bend).map((k) => -k), near: Uint8Array.from(near).reverse(), corners }, to: (s) => length - s }
}
