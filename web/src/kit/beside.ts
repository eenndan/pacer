// Where a name stands beside a line (SRV-36): a corner's on a track map, outside its bend, clear of the road, of the other names and of the canvas's edges.
// Where the road comes back past the corner there is no room on the outside: then round to the side, further out, or inside, whatever is nearest.

export type Box = readonly [l: number, t: number, r: number, b: number]
export interface Room {
  w: number; h: number
  /** The road's middle, px (`thin`), and how far from it a name begins. */
  line: readonly (readonly [number, number])[]; clear: number
  /** What stands there already; each name placed is added by who draws it. */
  taken: Box[]
}
const GAP = 3, EDGE = 4, STEP = 4
/** Ways round from the outside (radians) and px further out, the nearest to what is wanted first: a quarter turn is worth 22 px. */
const WAYS = [0, 25, -25, 50, -50, 80, -80, 115, -115, 150, -150, 180].flatMap((deg) => [0, 6, 13, 21, 30].map((far) => ({ turn: (deg * Math.PI) / 180, far, cost: far + Math.abs(deg) / 4 }))).sort((a, b) => a.cost - b.cost)

/** A line in px with a point every few px, no more and no fewer: what lies outside the canvas is left out. */
export function thin(at: (i: number) => readonly [number, number], n: number, w: number, h: number): [number, number][] {
  const out: [number, number][] = [], far = 40
  let x = NaN, y = NaN
  for (let i = 0; i < n; i++) {
    const [px, py] = at(i), d = Math.hypot(px - x, py - y)
    if (d < STEP) continue
    // Two samples far apart, on a map drawn close: the road between them is there too.
    for (let k = 1, m = d > STEP ? Math.min(400, Math.ceil(d / STEP)) : 1; k <= m; k++) {
      const qx = d > STEP ? x + ((px - x) * k) / m : px, qy = d > STEP ? y + ((py - y) * k) / m : py
      if (qx > -far && qy > -far && qx < w + far && qy < h + far) out.push([qx, qy])
    }
    x = px
    y = py
  }
  return out
}

export const meet = (a: Box, b: Box, gap = GAP): boolean => a[0] < b[2] + gap && a[2] > b[0] - gap && a[1] < b[3] + gap && a[3] > b[1] - gap
/** How much of the line runs through the box or closer to it than `clear`. */
export function crossed(b: Box, line: Room['line'], clear: number): number {
  let n = 0
  for (const [x, y] of line) if (Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])) < clear) n++
  return n
}

/** The box, `w` by `h`, for what is at (x, y) and has its outside to (ux, uy), a unit. null: there is no room that is free. `anyway`: then the one the road takes
 *  least of, over another name only where there is nothing else. */
export function beside(room: Room, [x, y]: readonly [number, number], [ux, uy]: readonly [number, number], w: number, h: number, anyway = false): Box | null {
  let least: Box | null = null, worst = Infinity
  for (const { turn, far } of WAYS) {
    const c = Math.cos(turn), s = Math.sin(turn), dx = ux * c - uy * s, dy = ux * s + uy * c, d = (Math.abs(dx) * w + Math.abs(dy) * h) / 2 + room.clear + far + 1
    const cx = x + d * dx, cy = y + d * dy, box: Box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]
    if (box[0] < EDGE || box[1] < EDGE || box[2] > room.w - EDGE || box[3] > room.h - EDGE) continue
    const over = room.taken.some((t) => meet(box, t))
    if (over && !anyway) continue
    const bad = crossed(box, room.line, room.clear) + (over ? 1000 : 0)
    if (!bad) return box
    if (bad < worst) { worst = bad; least = box }
  }
  return anyway ? least : null
}
