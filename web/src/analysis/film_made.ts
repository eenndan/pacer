// SRV-39, SRV-48: made-up film for the checks of film.ts, as a camera on a kart or a head would have it, the true moments known: a straight with posts, boards and
// marks, driven past again and again, under a chosen sky, through a chosen lens. Test code: nothing of the page asks for it.
import { HIGH, type Pass, WIDE } from './film'

/** Upright and lying rectangles, metres: across (right of the middle), up from the road, along. */
interface Thing { x: number; w: number; low: number; high: number; z: number; long: number; grey: number; tall?: number }
export interface Look {
  /** Beside the road: as at a line with a gantry; nearly nothing; or one post like the other, so many metres apart. */
  place?: 'rich' | 'bare' | number
  /** Sun: shadows that wander by so many metres an hour a metre of height, and how far the laps are apart, s. The sun itself in the picture. */
  sun?: { wanders: number; seen?: boolean }
  /** Pixels: how narrow the lens is (62: GoPro's Linear, on a picture 120 wide). `from`: another one from that pass on. */
  lens?: number; other?: { lens: number; from: number }
  /** On the kart: low, shaken, turning with it, its own nose in the picture. */
  fixed?: boolean
  /** Drops on the lens, that stay a lap or two and run. */
  rain?: number
  /** Of the light, and what noise is on it: 1 and 4 by day. */
  light?: number; noise?: number
  /** Clouds pass: a shade over all, that comes and goes. */
  clouds?: boolean
}
/** What is odd about one pass. `off`: m that GPS is late. */
export interface Odd { off?: number; away?: 'all' | 'some'; ahead?: boolean; traffic?: boolean; lost?: boolean; /** Of the usual speed, really. */ slow?: number; stuck?: boolean }
export interface Made { pass: Pass; /** m along at s of the film. */ place(t: number): number; going(t: number): number }
export const LINE = 60
const FPS = 30, SKY = 14, LAP_S = 50

export function world(seed: number, look: Look = {}, spread = 4): { pass(k: number, how?: Odd): Made; between(a: number, b: number): number } {
  const random = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }, between = (a: number, b: number): number => a + (b - a) * random()
  const { place = 'rich', light = 1, noise = 4 } = look, things: Thing[] = []
  if (typeof place === 'number') { for (let z = -60 - (60 % place); z < 420; z += place) for (const side of [-1, 1]) things.push({ x: side * 6, w: 0.5, low: 0, high: 1, z, long: 0, grey: 40 }, { x: side * 6, w: 1.6, low: 0.4, high: 0.8, z: z + place / 2, long: 0, grey: 220 }) } else {
    const thin = place === 'bare' ? 7 : 1
    for (let z = -60; z < 420; z += thin * between(1.5, 4)) for (const side of [-1, 1]) things.push({ x: side * between(5, 7), w: between(0.4, 1.8), low: 0, high: between(0.5, 1.2), z, long: 0, grey: between(20, 230) })
    for (let z = -50; z < 420; z += thin * between(9, 22)) things.push({ x: between(-14, 14), w: between(0.3, 3), low: between(0, 3), high: between(3.5, 7), z, long: 0, grey: between(10, 240) })
    for (let z = -55; z < 300; z += thin * between(4, 9)) things.push({ x: between(-4, 3), w: between(0.5, 3), low: 0, high: 0, z, long: between(0.3, 1.5), grey: between(150, 250) })
  }
  things.sort((a, b) => b.z - a.z)
  const eye = look.fixed ? 0.7 : 1.1, sunX = between(-30, 30), flick = [between(0.4, 0.9), between(0, 6)] as const
  let drops: { x: number; y: number; r: number; g: number }[] = []

  function shot(k: number, t: number, z: number, x: number, yaw: number, nod: number, to: Uint8Array, at: number, ahead: number[]): void {
    const focus = look.other && k >= look.other.from ? look.other.lens : look.lens ?? 62
    const all = light * (look.clouds ? 0.75 + 0.25 * Math.sin(flick[0] * t + flick[1]) : 1), hiss = () => between(-noise, noise), clamp = (v: number) => Math.max(0, Math.min(255, v))
    for (let r = 0; r < HIGH; r++) for (let c = 0; c < WIDE; c++) to[at + r * WIDE + c] = clamp((r < SKY + nod ? 190 : 95) * all + hiss())
    const box = (x0: number, x1: number, y0: number, y1: number, grey: number, share = 0) => {
      for (let r = Math.max(0, Math.round(y0)); r < Math.min(HIGH, Math.round(y1)); r++) for (let c = Math.max(0, Math.round(x0)); c < Math.min(WIDE, Math.round(x1)); c++) { const i = at + r * WIDE + c; to[i] = clamp(share ? to[i]! * share + hiss() / 4 : grey * all + hiss()) }
    }
    const put = (o: Thing, depth: number) => {
      const by = focus / depth, l = WIDE / 2 + yaw + (o.x - x) * by, foot = SKY + nod + eye * by
      if (look.sun && o.high) {
        // Its shadow, beside it and along the road, a dark lying strip: longer and turned further with every lap.
        const h = (look.sun.wanders * k * LAP_S) / 3600, dx = o.high * (0.8 + h), dz = o.high * (1.2 + h), back = focus / Math.max(1, depth + dz)
        box(l + Math.min(0, dx * by), l + o.w * by + Math.max(0, dx * by), SKY + nod + eye * back, foot + 0.6, 0, 0.55)
      }
      if (o.long) box(l, l + o.w * by, SKY + nod + (eye * focus) / (depth + o.long), foot, o.grey)
      else box(l, l + o.w * by, SKY + nod + (eye - o.high) * by, SKY + nod + (eye - o.low) * by, o.grey)
    }
    for (const o of things) if (o.z - z > 1 && o.z - z < 90) put(o, o.z - z)
    for (const a of ahead) if (a > 2) put({ x: x + (a % 1.7) - 1.6, w: 1.6, low: 0, high: 1.2, z: 0, long: 0, grey: 40 }, a)
    if (look.sun?.seen) {
      const cx = WIDE / 2 + yaw + sunX, cy = 4 + nod
      for (let r = 0; r < HIGH; r++) for (let c = 0; c < WIDE; c++) { const d = Math.hypot(c - cx, r - cy), i = at + r * WIDE + c, glare = 260 * Math.exp(-d / 14) + (Math.abs((c - cx) + 0.4 * (r - cy)) < 1.5 ? 60 : 0) + 40; to[i] = clamp(to[i]! * 0.75 + glare) }
    }
    if (look.fixed) { box(20, 100, 19, HIGH, 60); box(52, 68, 15, 20, 200); box(14, 24, 16, HIGH, 20); box(96, 106, 16, HIGH, 20) } else { box(42, 78, 20, HIGH, 30); box(50, 70, 21, 24, 220) }      // the kart
    if (look.rain) {
      const was = to.slice(at, at + WIDE * HIGH)
      for (const o of drops) for (let r = Math.max(0, Math.floor(o.y - o.r)); r < Math.min(HIGH, o.y + o.r); r++) for (let c = Math.max(0, Math.floor(o.x - 1.6 * o.r)); c < Math.min(WIDE, o.x + 1.6 * o.r); c++) {
        if (((c - o.x) / 1.6) ** 2 + (r - o.y) ** 2 > o.r * o.r) continue
        // a drop shows the scene small and upside down: smeared here, brighter or darker than what is behind it
        let s = 0, m = 0
        for (let q = -3; q <= 3; q++) { const i = Math.max(0, Math.min(HIGH - 1, 2 * Math.round(o.y) - r)) * WIDE + Math.max(0, Math.min(WIDE - 1, c + 2 * q)); s += was[i]!; m++ }
        to[at + r * WIDE + c] = clamp((s / m) * 0.7 + o.g)
      }
    }
  }

  return { between, pass(k, how = {}) {
    const from = 100 + LAP_S * k, v0 = between(13, 15) * (how.slow ?? 1), gain = between(2.2, 3) * (how.slow ?? 1), x = between(-0.3, 0.3), late = how.off ?? between(-spread, spread), n = 150
    const at = (t: number) => v0 * t + 0.5 * gain * t * t, when = (z: number) => (-v0 + Math.sqrt(v0 * v0 + 2 * gain * z)) / gain
    const gps = when(LINE + late), start = gps - 2.5
    const times = Float64Array.from({ length: n }, (_, i) => from + start + i / FPS), speed = times.map((t) => (how.lost ? 1 : v0 + gain * (t - from))), grey = new Uint8Array(n * WIDE * HIGH)
    const slow = [between(1, 3), between(0, 6), between(2, 5), between(0, 6)], cars = how.traffic ? [between(6, 14), between(12, 30)] : how.ahead ? [7] : [], gains = cars.map(() => (how.traffic ? between(-3, 3) : 0))
    if (look.rain) drops = [...drops.filter(() => random() < 0.5), ...Array.from({ length: look.rain }, () => ({ x: between(0, WIDE), y: between(0, HIGH), r: between(1.5, 5), g: between(20, 110) }))].slice(-look.rain)
    for (let i = 0; i < n; i++) {
      const t = start + i / FPS, gone = how.away === 'all' || (how.away === 'some' && i > 30 && i < 60)
      const yaw = look.fixed ? between(-0.6, 0.6) + 2 * Math.sin(slow[0]! * t + slow[1]!) : 5 * Math.sin(slow[0]! * t + slow[1]!) + (gone ? 75 : 0), nod = look.fixed ? between(-0.7, 0.7) : 1.5 * Math.sin(slow[2]! * t + slow[3]!)
      if (how.stuck && i) { grey.copyWithin(i * WIDE * HIGH, 0, WIDE * HIGH); continue }
      for (const o of drops) { o.y += 0.01 * o.r; if (o.y > HIGH) o.y = 0 }
      shot(k, t, gone && how.away === 'all' ? 250 - at(t) : at(t), x, yaw, nod, grey, i * WIDE * HIGH, cars.map((c, j) => c + gains[j]! * (i / FPS)))
    }
    return { pass: { times, speed, crossing: from + gps, grey }, place: (t) => at(t - from), going: (t) => v0 + gain * (t - from) }
  } }
}
