// The same place on two laps (WEB-205). Laps used to be paired by equal fractions of their distance: one wide corner, and all
// between it and the line is shifted. Here a lap is laid on a line both share (`laidOn`) and matched to it where it
// crosses the gates at the corners' edges. Pure, no DOM; compare/check.ts holds it.
//
// The shared line is the track's outline where every lap of the question lies on it: a corner's edges on a lap are then
// that lap's own, whatever it is compared with, so swapping two laps, or adding a third, moves no figure. Where one
// does not, they are matched to the reference's line itself; where that fails too, by distance, and `real` is false.

import type { Alignment, Trace } from '../analysis/corners'
import { interp } from '../analysis/lag'
import type { LapTelemetry, LapTrace, Track } from '../social/contracts'
import { warped } from '../social/maths'
import { apart } from '../social/sameTrack'
export { driftless } from '../social/sameTrack'
import type { Aligned } from './types'

export const traceOf = (l: LapTrace): Trace => {
  const n = l.t.length
  return { x: Float64Array.from(l.x), y: Float64Array.from(l.y), d: Float64Array.from({ length: n }, (_, i) => (l.lengthM * i) / (n - 1)) }
}

type Line = Track['outline']
export const lineOf = (l: LapTrace): Line => l.x.slice(0, -1).map((x, i) => [x, l.y[i]!])
/** One line is the other driven the other way round: turned about, it fits much better than as it is. */
export function turned(a: Line, b: Line): boolean {
  const of = (outline: Line) => ({ name: '', lengthM: 0, outline })
  return 2 * apart(of(a), of([...b].reverse())) < apart(of(a), of(b))
}

const MATCHED = 0.5                       // of the edges, or the lap is not on that line
const SLOPE_MIN = 0.6, SLOPE_MAX = 1.6    // metres of the lap to one of the line, between two places: past it, it is the GPS and not the kart
const ROUNDS = 15, STRIDE = 4, REACH = 0.06, NEAR_M = 12, SAME_WAY = 0.7
const LOCAL_M = 100, LOCAL_HOLD = 60   // the hold, in samples: what the whole lap says of one place

const mean = (v: Float64Array) => { let s = 0; for (const x of v) s += x; return s / v.length }
/** Which way it goes at each sample, over the three to either side: unit steps. */
function headings({ x, y }: Trace): [Float64Array, Float64Array] {
  const n = x.length, hx = new Float64Array(n), hy = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 3), q = Math.min(n - 1, i + 3), dx = x[q]! - x[p]!, dy = y[q]! - y[p]!, l = Math.hypot(dx, dy) || 1
    hx[i] = dx / l
    hy[i] = dy / l
  }
  return [hx, hy]
}
interface Sums { xx: number; xy: number; yy: number; ox: number; oy: number }
/** The shift that takes most off the sides, by least squares. */
const step = ({ xx, xy, yy, ox, oy }: Sums): [number, number] => { const det = xx * yy - xy * xy; return [(yy * ox - xy * oy) / det, (xx * oy - xy * ox) / det] }

/** How far the lap is moved to lie on the line, at each place of it (WEB-269). Both are in metres east and north, so what sets two
 *  recordings apart is a shift; it is found from how far the lap is to the side all the way round, every place counting alike. Round a whole
 *  lap, what a driver does in the corners cancels in that: out and in at each bend, or a metre to one side throughout, adds up to no shift. To
 *  count wide places for less, or to fit the lengths between the corners, as was done before, lets the driver's line move the GPS. As it is a plain
 *  sum, the line's own faults move two laps alike. The GPS drifts within a lap too: near one place the lap may be moved a little otherwise.
 *  null: it stays too far off to be the same way round the same track. */
function laidOn(line: Trace, lap: Trace): { shift: (at: number) => [number, number]; /** How far it still lies from the line, m. */ leftM: number } | null {
  const n = lap.d.length, m = line.d.length, reach = Math.ceil(REACH * m), [lx, ly] = headings(line), [hx, hy] = headings(lap)
  let tx = mean(line.x) - mean(lap.x), ty = mean(line.y) - mean(lap.y), sides: { at: number; nx: number; ny: number; side: number }[] = [], off = 0
  for (let round = 0; round < ROUNDS; round++) {
    const s: Sums = { xx: 0, xy: 0, yy: 0, ox: 0, oy: 0 }
    sides = []
    off = 0
    for (let i = 0; i < n; i += STRIDE) {
      const px = lap.x[i]! + tx, py = lap.y[i]! + ty, c = Math.round((i * (m - 1)) / (n - 1))
      let best = Infinity, at = 0
      for (let j = Math.max(1, c - reach); j < Math.min(m - 1, c + reach); j++) {
        const e = (line.x[j]! - px) ** 2 + (line.y[j]! - py) ** 2
        if (e < best && lx[j]! * hx[i]! + ly[j]! * hy[i]! > SAME_WAY) { best = e; at = j }
      }
      if (!at) continue
      const nx = -ly[at]!, ny = lx[at]!, side = (line.x[at]! - px) * nx + (line.y[at]! - py) * ny
      s.xx += nx * nx; s.xy += nx * ny; s.yy += ny * ny; s.ox += side * nx; s.oy += side * ny
      sides.push({ at: line.d[at]!, nx, ny, side })
      off += best
    }
    const [mx, my] = step(s)
    tx += mx
    ty += my
    if (Math.hypot(mx, my) < 0.005) break
  }
  if (sides.length < MATCHED * (n / STRIDE) || Math.sqrt(off / sides.length) > NEAR_M) return null
  return { leftM: Math.sqrt(off / sides.length), shift: (at) => {
    const s: Sums = { xx: LOCAL_HOLD, xy: 0, yy: LOCAL_HOLD, ox: 0, oy: 0 }
    for (const r of sides) {
      const w = Math.exp(-(((r.at - at) / LOCAL_M) ** 2) / 2)
      s.xx += w * r.nx * r.nx; s.xy += w * r.nx * r.ny; s.yy += w * r.ny * r.ny; s.ox += w * r.side * r.nx; s.oy += w * r.side * r.ny
    }
    const [dx, dy] = step(s)
    return [tx + dx, ty + dy]
  } }
}
/** How well a lap lies on a line, m; Infinity: it does not. */
export const strayM = (line: Trace, lap: Trace): number => laidOn(line, lap)?.leftM ?? Infinity

const EVERY_M = 30
/** The places and more between them: a wide corner is put right soon after it, however far the next one is. */
function denser(places: readonly number[], total: number): number[] {
  const at = [0, ...places, total]
  return at.flatMap((a, i) => { const b = at[i + 1] ?? a, k = Math.round((b - a) / EVERY_M); return [...(i ? [a] : []), ...Array.from({ length: Math.max(0, k - 1) }, (_, j) => a + ((b - a) * (j + 1)) / k)] }).slice(0, -1)
}

/** How far to the side a lap may pass a place and still be matched there. A kart track is 8 to 12 m wide: at the analysis app's 3 m, the laps of a real
 *  recording had no match through two hairpins on end wherever one was driven wide, and the gap there was read up to 0.8 s off (WEB-262). */
const REACH_M = 10
const ENDS = 5   // places, some 100 m of road
const GATE_M = 10, SEARCH = 0.05   // the line's direction at a gate is taken over so much to either side; how far along the lap it is looked for, of the lap
/** Where the lap crosses the gates that stand across the line at `places`, in its own metres; NaN: nowhere near. One gate is one place on the
 *  track for every lap, whatever line it drives; the nearest point of a lap to a point of the line is square to that lap instead. */
function crossings(places: readonly number[], line: Trace, lap: Trace, shift: (at: number) => [number, number]): number[] {
  const total = line.d[line.d.length - 1]!, n = lap.d.length, k = Math.ceil(SEARCH * n), on = (by: number) => { const q = places.map((p) => Math.min(total, Math.max(0, p + by))); return [interp(q, line.d, line.x), interp(q, line.d, line.y)] as const }
  const [x, y] = on(0), [ax, ay] = on(-GATE_M), [bx, by] = on(GATE_M)
  return places.map((p, i) => {
    const [sx, sy] = shift(p), px = x[i]! - sx, py = y[i]! - sy, l = Math.hypot(bx[i]! - ax[i]!, by[i]! - ay[i]!), tx = (bx[i]! - ax[i]!) / l, ty = (by[i]! - ay[i]!) / l, c = Math.round((p / total) * (n - 1))
    const past = (j: number) => (lap.x[j]! - px) * tx + (lap.y[j]! - py) * ty, side = (j: number) => (lap.y[j]! - py) * tx - (lap.x[j]! - px) * ty
    let best = REACH_M, at = NaN
    for (let j = Math.max(0, c - k); j < Math.min(n - 1, c + k); j++) {
      const f = past(j), g = past(j + 1)
      if (!(f <= 0 && g > 0)) continue
      const u = f / (f - g), off = Math.abs(side(j) + u * (side(j + 1) - side(j)))
      if (off < best) { best = off; at = lap.d[j]! + u * (lap.d[j + 1]! - lap.d[j]!) }
    }
    return at
  })
}

/** Metres of the line → metres of the lap, by the corners' edges (metres of the line) and more where the two were matched. null: they were not.
 *  `more`: further places of the line, and what is told where the lap passes those (WEB-335): they move none of the match itself. */
export function matchTo(line: Trace, lap: Trace, edges: readonly number[], more?: { at: readonly number[]; put: (on: number[]) => void }): Alignment {
  const total = line.d[line.d.length - 1]!, end = lap.d[lap.d.length - 1]!
  if (!edges.length || !(total > 0) || !(end > 0)) return null
  const places = denser(edges, total), { shift } = laidOn(line, lap) ?? {}
  if (!shift) return null
  const at = crossings(places, line, lap, shift), a = [0], b = [0], fits = (p: number, q: number) => q >= SLOPE_MIN * p && q <= SLOPE_MAX * p
  if (at.filter(Number.isFinite).length < MATCHED * places.length) return null
  // SRV-59: two recordings may have been timed at lines some metres apart. Against so little road as lies between the line and a first corner that looked like
  // a slip of the GPS, the place was left out, and the corner was told as the time between the two lines. What the first and the last places agree on is that.
  const aside = (v: number[]) => { const s = v.filter(Number.isFinite).sort((x, y) => x - y); return s[s.length >> 1] ?? 0 }, lead = aside(places.slice(0, ENDS).map((p, i) => at[i]! - p)), left = aside(places.slice(-ENDS).map((p, i) => end - at.slice(-ENDS)[i]! - (total - p)))
  const start = (p: number, q: number) => a.length === 1 && q > 0 && fits(p, q - lead), finish = (p: number, q: number) => end - q > 0 && fits(total - p, end - q - left)
  places.forEach((p, i) => { const q = at[i]!, k = a.length - 1; if (p > a[k]! && (fits(p - a[k]!, q - b[k]!) || start(p, q)) && (fits(total - p, end - q) || finish(p, q))) { a.push(p); b.push(q) } })
  if (more && a.length > 1) more.put(crossings(more.at, line, lap, shift))
  return a.length === 1 ? null : [Float64Array.of(...a, total), Float64Array.of(...b, end)]
}

/** The lap's place at each sample of the reference, as fractions of its own distance. `ref`, `lap`: each one's place on the shared line. */
export function warpBetween(n: number, ref: Alignment, refM: number, lap: Alignment, lapM: number): number[] {
  const even = Array.from({ length: n }, (_, i) => i / (n - 1))
  if (!ref || !lap) return even
  const on = interp(even.map((f) => f * refM), ref[1], ref[0]), at = interp(on, lap[0], lap[1])
  return even.map((_, i) => (i === 0 ? 0 : i === n - 1 ? 1 : Math.min(1, Math.max(0, at[i]! / lapM))))
}

/** The lap read at the reference's samples. Its length is the reference's then: sample i of both is one place, so many metres on. */
export function resampled(lap: LapTelemetry, warp: number[], real: boolean, refM: number): Aligned {
  const on = (v: readonly number[]) => warped(v, warp), { g } = lap
  return { warp, real, lap: { ...lap, lengthM: refM, t: on(lap.t), speed: on(lap.speed), x: on(lap.x), y: on(lap.y), ...(g ? { g: { across: on(g.across), along: on(g.along), source: g.source } } : {}) } }
}
