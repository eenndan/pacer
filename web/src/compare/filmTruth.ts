// SRV-83: made-up film of a whole lap, as two drivers' cameras would have it: things beside the road and on it, stood along a circuit whose every metre is known (truth.ts), passed by a camera
// of its own height, lens, tilt, turn, light and kart. Test code: nothing of the page asks for it. A drawing shows how a match of two cameras fails, not how often a real one will.
import { WIDE } from '../analysis/pictures'
import { HIGH, type LapFilm } from './filmPlace'
import { type Circuit, type Driven, dice, placeAt } from './truth'

/** Upright boards and lying marks: where its middle stands, metres east and north; half its width across the view, from how high to how high, how long it lies along the road. */
interface Thing { x: number; y: number; w: number; low: number; high: number; grey: number; lies: number; tx: number; ty: number; /** 0..1: which it is of all, by which it is gone on another day. */ u: number }
export function sceneOf(c: Circuit, seed: number): Thing[] {
  const r = dice(seed), out: Thing[] = [], b = (lo: number, hi: number) => lo + (hi - lo) * r.u(), n = c.bend.length
  const put = (s: number, side: number, w: number, low: number, high: number, grey: number, lies = 0) => { const i = Math.floor(s / 0.5) % n, h = c.head[i]!; out.push({ x: c.x[i]! - Math.sin(h) * side, y: c.y[i]! + Math.cos(h) * side, w: w / 2, low, high, grey, lies, tx: Math.cos(h), ty: Math.sin(h), u: r.u() }) }
  for (const side of [-1, 1]) for (let s = 0; s < c.length; s += b(2, 6)) put(s, side * b(5.5, 8), b(0.4, 1.8), 0, b(0.5, 1.2), b(20, 230))
  for (let s = 0; s < c.length; s += b(9, 24)) put(s, (r.u() < 0.5 ? -1 : 1) * b(8, 22), b(0.4, 4), b(0, 2), b(2.5, 7), b(10, 240))
  for (let s = 0; s < c.length; s += b(5, 14)) put(s, b(-4, 4), b(0.4, 3), 0, 0, b(130, 220), b(0.3, 1.5))
  return out
}
export interface Camera {
  /** m above the road. */ eye: number; /** Pixels, of a picture 120 wide. */ focus: number; /** The row of the horizon. */ sky: number; /** Pixels it is turned aside. */ aside: number; /** Of the light, its curve, and its noise. */ gain: number; gamma: number; noise: number
  /** What of the kart and of its driver is in the picture. */ of: 'helmet' | 'chest' | 'nose'; /** Pixels a head turns by itself, and how far it looks into a bend. */ turns: number; into: number
  /** Degrees. */ roll: number; /** Of the things, how many are not there on that day. */ gone: number
}
export const HELMET: Camera = { eye: 1.1, focus: 62, sky: 14, aside: 0, gain: 1, gamma: 1, noise: 4, of: 'helmet', turns: 4, into: 0.12, roll: 0, gone: 0 }

/** The film of the lap that begins at `startT` of the drive and takes `s` seconds. */
export function filmLap(d: Driven, startT: number, s: number, scene: readonly Thing[], cam: Camera, seed: number, FPS = 30): LapFilm {
  const r = dice(seed), c = d.circuit, m = c.bend.length, n = Math.round((s + 2) * FPS), times = Float64Array.from({ length: n }, (_, i) => i / FPS - 1), grey = new Uint8Array(n * WIDE * HIGH), wave = Array.from({ length: 4 }, () => [0.4 + 2.6 * r.u(), 6.3 * r.u()] as const), F = cam.focus, tan = Math.tan((cam.roll * Math.PI) / 180)
  const noise = Float32Array.from({ length: 8192 }, () => r.n(cam.noise)), lit = Uint8Array.from({ length: 256 }, (_, v) => Math.max(0, Math.min(255, 255 * cam.gain * (v / 255) ** cam.gamma))), here = scene.filter((t) => t.u >= cam.gone)
  const row = new Float32Array(WIDE * HIGH)
  times.forEach((t, f) => {
    const p = placeAt(d, startT + t) / 0.5, i = Math.floor(p), u = p - i, j = i % m, off = d.off[i]! + (d.off[i + 1]! - d.off[i]!) * u, h0 = c.head[j]! + ((c.head[j + 1] ?? c.head[j]!) - c.head[j]!) * u, X = c.x[j]! + (c.x[j + 1]! - c.x[j]!) * u - Math.sin(h0) * off, Y = c.y[j]! + (c.y[j + 1]! - c.y[j]!) * u + Math.cos(h0) * off
    // A driver looks where the road goes: some 12 m on.
    const h = h0 + (d.off[i + 2]! - d.off[i]!) + cam.into * 24 * c.bend[(j + 12) % m]!, ch = Math.cos(h), sh = Math.sin(h), yaw = cam.aside + cam.turns * Math.sin(wave[0]![0] * t + wave[0]![1]), nod = cam.sky + 0.3 * cam.turns * Math.sin(wave[1]![0] * t + wave[1]![1]) + 0.5 * Math.sin(9 * t + wave[2]![1]), mid = WIDE / 2 + yaw
    for (let y = 0, k = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++, k++) row[k] = y < nod + tan * (x - mid) ? 190 : 95
    const seen: { z: number; x: number; t: Thing }[] = []
    for (const o of here) { const dx = o.x - X, dy = o.y - Y, z = dx * ch + dy * sh; if (z > 0.8 && z < 90) { const x = dx * sh - dy * ch; if (Math.abs(x) * F < z * (WIDE / 2 + 40) + 3 * F) seen.push({ z, x, t: o }) } }
    seen.sort((a, b) => b.z - a.z)
    const box = (x0: number, x1: number, y0: number, y1: number, g: number) => { for (let x = Math.max(0, Math.round(x0)); x < Math.min(WIDE, Math.round(x1)); x++) { const by = tan * (x - mid); for (let y = Math.max(0, Math.round(y0 + by)); y < Math.min(HIGH, Math.round(y1 + by)); y++) row[y * WIDE + x] = g } }
    for (const { z, x, t: o } of seen) {
      const k = F / z, l = mid + (x - o.w) * k, w = 2 * o.w * k
      if (o.lies) { const near = Math.max(0.8, z - o.lies / 2); box(l, l + w, nod + (cam.eye * F) / (z + o.lies / 2), nod + (cam.eye * F) / near, o.grey) } else box(l, l + w, nod + (cam.eye - o.high) * k, nod + (cam.eye - o.low) * k, o.grey)
    }
    const own = (x0: number, x1: number, y0: number, y1: number, g: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) row[y * WIDE + x] = g }
    if (cam.of === 'helmet') { own(42, 78, 26, HIGH, 30); own(50, 70, 27, 30, 220) } else if (cam.of === 'chest') { own(30, 90, 30, HIGH, 45); own(36, 84, 27, 30, 15); own(10, 28, 33, HIGH, 80) } else { own(48, 72, 33, HIGH, 200); own(0, 10, 30, HIGH, 20); own(110, 120, 30, HIGH, 20) }
    const at = f * WIDE * HIGH, q = Math.floor(8192 * r.u())
    for (let k = 0; k < row.length; k++) grey[at + k] = Math.max(0, Math.min(255, lit[row[k]! | 0]! + noise[(k * 7 + q) & 8191]!))
  })
  return { times, grey }
}
