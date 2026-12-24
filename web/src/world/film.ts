// A lap driven through its place: where the kart is at each moment, where the eye is, and the picture of it (stage.ts). What the
// videos and the stills of the sample drivers are made with, in the page or in the encoder's worker.

import type { Conditions } from '../social/contracts'
import type { V3 } from './geo'
import { liveryOf } from './livery'
import { lookOf, type Look } from './looks'
import { blur, pathOf, read, type Path } from './path'
import { sceneOf, type Scene } from './scene'
import { eyeAt, kartFrame, place, type Eye, type KartPose, type Stage } from './stage'

/** The track's own middle (x, y in metres) and how far left of it the quick way round goes. */
export interface Middle { x: number[]; y: number[]; off: number[] }
/** Where a lap was, how it was run round (`t`, `x`, `y` at equal steps of it), by whom and on what road. No `middle`: the lap's own line is the road's. */
export interface Lap { t: readonly number[]; x: readonly number[]; y: readonly number[]; trackId: string; trackName: string; conditions: Conditions; seed: number; middle?: Middle }
export type Cam = 'onboard' | 'track' | 'grid' | 'nose' | 'chase' | 'high' | 'air'

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const scenes = new Map<string, Scene>()

export class Film {
  private path: Path
  private scene: Scene
  private look: Look
  private bend: Float64Array
  private lookIn: Float64Array
  constructor(private stage: Stage, readonly lap: Lap) {
    const { middle: m, trackId, conditions } = lap, look = lookOf(trackId, conditions), key = `${trackId}|${conditions === 'Dry' ? '' : conditions}`
    let scene = scenes.get(key)
    if (!scene) {
      const path = m ? pathOf(m.x, m.y, 2) : pathOf(lap.x, lap.y, 5), off = Float64Array.from({ length: path.n }, (_, i) => (m ? m.off[Math.round((i / path.n) * m.off.length) % m.off.length]! : 0))
      scene = sceneOf(path, off, look, trackId)
      if (scenes.size > 3) scenes.delete(scenes.keys().next().value!)
      scenes.set(key, scene)
    }
    this.scene = scene
    this.look = look
    this.use()
    this.path = pathOf(lap.x, lap.y, 2)
    this.bend = blur(this.path.bend, 3)
    this.lookIn = blur(this.path.bend, 7)
  }
  /** Its place and kart on the stage again, after another's. */
  use(): void { this.stage.setWorld(this.scene, this.look, this.lap.trackName); this.stage.setKart(liveryOf(this.lap.seed)) }
  /** Samples along the lap at `t` seconds; it runs on past the finish as it did after the start. */
  private along(t: number): number {
    const T = this.lap.t, n = T.length - 1, all = T[n]!
    if (t >= all) return this.path.n + this.along(t - all)
    if (t < 0) return this.along(t + all) - this.path.n
    let a = 0, b = n
    while (b - a > 1) { const m = (a + b) >> 1; if (T[m]! <= t) a = m; else b = m }
    // Smooth from sample to sample, by the speeds at both.
    const h = T[b]! - T[a]! || 1, f = (t - T[a]!) / h, v = (i: number) => { const p = Math.max(0, i - 1), q = Math.min(n, i + 1); return (h * (q - p)) / (T[q]! - T[p]! || 1) }
    return ((a + f * (1 - f) ** 2 * v(a) + f * f * (3 - 2 * f) + f * f * (f - 1) * v(b)) / n) * this.path.n
  }
  /** Where on the clock this share of the lap is. */
  timeAt(f: number): number { const T = this.lap.t, n = T.length - 1, k = (((f % 1) + 1) % 1) * n, i = Math.min(n - 1, Math.floor(k)); return T[i]! + (T[i + 1]! - T[i]!) * (k - i) }

  private kart(t: number): KartPose & { v: number; g: number; s: number; long: number } {
    const s = this.along(t), p = this.path, m = p.len / p.n, d = 0.12, v = ((this.along(t + d) - this.along(t - d)) * m) / (2 * d), long = clamp(((this.along(t + 0.3) - 2 * s + this.along(t - 0.3)) * m) / 0.09 / 9.81, -1.5, 1)
    const bend = read(this.bend, s + 0.6), g = clamp((v * v * bend) / 9.81, -2.4, 2.4), rough = (a: number, q: number) => Math.sin(s * a + q) * Math.sin(s * a * 0.37 + q * 2), buzz = clamp(v / 24, 0.2, 1.3), steer = clamp(Math.atan(1.06 * bend) * 2.6, -0.5, 0.5)
    return { at: [read(p.x, s), 0.004 * buzz * rough(3.1, 1), read(p.z, s)], yaw: Math.atan2(-read(p.tx, s), -read(p.tz, s)) + 0.03 * g, roll: 0.012 * g + 0.004 * buzz * rough(2.3, 4), pitch: 0.012 * long + 0.004 * buzz * rough(2.9, 2), steer, hand: clamp(steer * 3.2 + 0.02 * rough(1.7, 3), -1.25, 1.25), run: s * m, lean: 0.045 * g, headYaw: clamp(read(this.lookIn, s + 9) * 5, -0.55, 0.55), v, g, s, long }
  }

  /** The driver's own view: into the corner before the kart is, and never quite still. */
  private inside(t: number, asp: number): Eye {
    const k = this.kart(t), F = kartFrame({ ...k, roll: 0, pitch: 0 }), s = k.s, buzz = clamp(k.v / 24, 0.15, 1.3), j = (a: number, q: number) => Math.sin(s * a + q) + 0.6 * Math.sin(s * a * 2.13 + q * 3)
    const p = place(F, [k.lean * 0.7 + 0.0022 * buzz * j(2.2, 1), 1.0 + 0.0035 * buzz * j(3.4, 2) + 0.012 * k.long, 0.3 + 0.03 * Math.min(0, k.long)])
    const a = k.yaw + clamp(read(this.lookIn, s + 11) * 4.6, -0.5, 0.5) - 0.02 * k.g, tall = clamp((1.3 - asp) / 0.75, 0, 1), down = -0.29 - 0.05 * tall + 0.03 * k.long + 0.0028 * buzz * j(4.1, 5)
    return eyeAt(p, [p[0] - Math.sin(a) * Math.cos(down), p[1] + Math.sin(down), p[2] - Math.cos(a) * Math.cos(down)], ((64 + 20 * tall) * Math.PI) / 180, 0.045 * k.g + 0.0025 * buzz * j(2.7, 3))
  }
  /** A camera beside the track, on the kart, or over it, turning with the kart; it stands where it does for `t0`. */
  private outside(cam: Cam, t: number, t0: number, asp: number, dice: number): Eye {
    const still = (q: number) => { const k = this.kart(q); return { k, F: kartFrame({ ...k, roll: 0, pitch: 0 }) } }, { k: k0, F: F0 } = still(t0), { k, F } = still(t), r = (n: number) => ((dice >>> (n * 4)) & 15) / 15, tall = asp < 1
    const inner = k0.g >= 0 ? -1 : 1   // the side of the kart (x) the corner turns to
    const see = (p: V3, target: V3, wide: number, roll = 0) => eyeAt(p, target, 2 * Math.atan(wide / asp / 2 / Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2])), roll)
    if (cam === 'air') { const { mid, radius: R } = this.scene, a = r(1) * 6.28; const c = Math.cos(a), s = Math.sin(a); return eyeAt([mid[0] + R * 1.45 * c, R * 1.28, mid[2] + R * 1.45 * s], [mid[0] + R * 0.16 * c, 0, mid[2] + R * 0.16 * s], tall ? 1.05 : 0.8) }
    if (cam === 'nose') { const s = r(1) < 0.5 ? -1 : 1; return eyeAt(place(F, [s * (0.42 + 0.25 * r(2)), 0.44 + 0.18 * r(3), -1.62]), place(F, [s * -0.06, tall ? 0.62 : 0.56, 0.15]), tall ? 1.05 : 0.86, -0.05 * k.g) }
    if (cam === 'chase') return eyeAt(place(F, [-inner * (0.5 + 0.5 * r(1)), 1.25 + 0.5 * r(2), 2.9]), place(F, [inner * 0.35, 0.42, -2.2]), tall ? 1.12 : 0.92, 0.03 * k.g)
    if (cam === 'high') return see(place(F0, [inner * (5 + 4 * r(1)), 8.5 + 4 * r(2), -11]), place(F, [0, 0, -1]), tall ? 8.5 : 16, inner * -0.06)
    const side = cam === 'grid' ? 2.6 : (r(4) < 0.72 ? inner : -inner) * (2.3 + 1.5 * r(3))
    return see(place(F0, [side, 0.36 + 0.55 * r(1), -(6.2 + 2.6 * r(2))]), place(F, [0, tall ? 0.5 : 0.46, 0]), tall ? 2.35 + 0.5 * r(5) : asp > 2 ? 7.6 + r(5) : 3.7 + 0.8 * r(5), 0.03 * (r(3) - 0.5))
  }

  /** Draws the lap at `t` seconds on the stage's canvas. `shutter`: how long it is open. */
  draw(t: number, w: number, h: number, cam: Cam = 'onboard', o: { shutter?: number; dice?: number; taps?: number } = {}): void {
    const eye = (q: number) => (cam === 'onboard' ? this.inside(q, w / h) : this.outside(cam, q, t, w / h, o.dice ?? 0))
    this.stage.render({ w, h, eye: eye(t), before: eye(t - (o.shutter ?? 1 / 70)), kart: this.kart(t), inside: cam === 'onboard', time: t, blur: o.taps ?? 10, haze: cam === 'air' ? 0.35 : 1 })
  }

  /** The places worth a picture, as shares of the lap: the corners, the sharpest first. */
  corners(): number[] {
    const b = this.lookIn, n = b.length, found: [number, number][] = []
    for (let i = 0; i < n; i++) { const a = Math.abs(b[i]!); if (a < 0.022) continue; let top = true; for (let d = -14; d <= 14; d++) if (Math.abs(b[(i + d + n) % n]!) > a) top = false; if (top) found.push([i, a]) }
    return found.sort((p, q) => q[1] - p[1]).map(([i]) => i / n)
  }
}
