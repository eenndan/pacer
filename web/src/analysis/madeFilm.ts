// Made-up film for the check of places (SRV-51), as many rows of it as are asked for; film_made.ts has that of the line, with its weathers. A row of posts, boards and marks on the road is passed by a camera on a head that turns and nods, above a kart
// that is the same in every frame.
import { WIDE } from './pictures'

let seed = 7
const random = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
export const between = (a: number, b: number): number => a + (b - a) * random()

// ---- the straight: upright and lying rectangles, metres: across (right of the middle), up from the road, along
export interface Thing { x: number; w: number; low: number; high: number; z: number; long: number; grey: number }
export function madeRoad(long = 420): Thing[] {
  const things: Thing[] = []
  for (let z = -60; z < long; z += between(1.5, 4)) for (const side of [-1, 1]) things.push({ x: side * between(5, 7), w: between(0.4, 1.8), low: 0, high: between(0.5, 1.2), z, long: 0, grey: between(20, 230) })
  for (let z = -50; z < long; z += between(9, 22)) things.push({ x: between(-14, 14), w: between(0.3, 3), low: between(0, 3), high: between(3.5, 7), z, long: 0, grey: between(10, 240) })
  for (let z = -55; z < long - 120; z += between(4, 9)) things.push({ x: between(-4, 3), w: between(0.5, 3), low: 0, high: 0, z, long: between(0.3, 1.5), grey: between(150, 250) })
  return things.sort((a, b) => b.z - a.z)
}

const EYE = 1.1, FOCUS = 62, SKY = 14          // m above the road, pixels, the row of the horizon
/** One small grey picture: a camera `z` m along, `x` across, turned by `yaw` and nodding by `nod` pixels. `other`: a kart ahead. */
export function shot(things: readonly Thing[], HIGH: number, z: number, x: number, yaw: number, nod: number, to: Uint8Array, at: number, other: boolean): void {
  for (let r = 0; r < HIGH; r++) for (let c = 0; c < WIDE; c++) to[at + r * WIDE + c] = (r < SKY + nod ? 190 : 95) + between(-4, 4)
  const box = (x0: number, x1: number, y0: number, y1: number, grey: number) => {
    for (let r = Math.max(0, Math.round(y0)); r < Math.min(HIGH, Math.round(y1)); r++) for (let c = Math.max(0, Math.round(x0)); c < Math.min(WIDE, Math.round(x1)); c++) to[at + r * WIDE + c] = grey + between(-4, 4)
  }
  const put = (t: Thing, depth: number) => {
    const by = FOCUS / depth, l = WIDE / 2 + yaw + (t.x - x) * by, foot = SKY + nod + EYE * by
    if (t.long) box(l, l + t.w * by, SKY + nod + (EYE * FOCUS) / (depth + t.long), foot, t.grey)
    else box(l, l + t.w * by, SKY + nod + (EYE - t.high) * by, SKY + nod + (EYE - t.low) * by, t.grey)
  }
  for (const t of things) if (t.z - z > 1 && t.z - z < 90) put(t, t.z - z)
  if (other) put({ x: x - 0.8, w: 1.6, low: 0, high: 1.2, z: 0, long: 0, grey: 40 }, 7)
  box(42, 78, 20, HIGH, 30); box(50, 70, 21, 24, 220)          // the kart
}
