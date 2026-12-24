// The same place on two laps (WEB-205). Laps used to be paired by equal fractions of their distance: one wide corner, and all
// between it and the line is shifted. Here a lap is laid on a line both share (`laidOn`) and matched to it at
// the corners' edges (analysis/corners.ts lapAlignment), as the analysis app does. Pure, no DOM; compare/check.ts holds it.
//
// The shared line is the track's outline where every lap of the question lies on it: a corner's edges on a lap are then
// that lap's own, whatever it is compared with, so swapping two laps, or adding a third, moves no figure. Where one
// does not, they are matched to the reference's line itself; where that fails too, by distance, and `real` is false.

import type { Alignment, Trace } from '../analysis/corners'
import { lapAlignment } from '../analysis/corners'
import { interp } from '../analysis/lag'
import type { LapTelemetry, LapTrace, Track } from '../social/contracts'
import { warped } from '../social/maths'
import { apart } from '../social/sameTrack'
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
const ROUNDS = 8, STRIDE = 4, REACH = 0.06, NEAR_M = 12, SOFT_M = 1

/** The lap's points moved onto the line. Both are in metres east and north, so all that sets two recordings apart is a shift: found
 *  from how far the lap is to the side of the line all the way round, a wide corner counting for little (it is the driver's, not
 *  the GPS's). null: it stays too far off to be the same way round the same track. */
function laidOn(line: Trace, lap: Trace): Trace | null {
  const n = lap.d.length, m = line.d.length, mid = (v: Float64Array) => { let s = 0; for (const x of v) s += x; return s / v.length }
  let tx = mid(line.x) - mid(lap.x), ty = mid(line.y) - mid(lap.y), rms = Infinity
  const reach = Math.ceil(REACH * m)
  for (let round = 0; round < ROUNDS; round++) {
    let xx = 0, xy = 0, yy = 0, ox = 0, oy = 0, all = 0, sum = 0
    for (let i = 0; i < n; i += STRIDE) {
      const px = lap.x[i]! + tx, py = lap.y[i]! + ty, c = Math.round((i * (m - 1)) / (n - 1))
      let best = Infinity, at = 0
      for (let j = Math.max(1, c - reach); j < Math.min(m - 1, c + reach); j++) { const e = (line.x[j]! - px) ** 2 + (line.y[j]! - py) ** 2; if (e < best) { best = e; at = j } }
      const dx = line.x[at + 1]! - line.x[at - 1]!, dy = line.y[at + 1]! - line.y[at - 1]!, l = Math.hypot(dx, dy)
      if (!at || !(l > 0)) continue
      const nx = -dy / l, ny = dx / l, side = (line.x[at]! - px) * nx + (line.y[at]! - py) * ny, w = 1 / (1 + (side / SOFT_M) ** 2)
      xx += w * nx * nx; xy += w * nx * ny; yy += w * ny * ny; ox += w * side * nx; oy += w * side * ny
      sum += best; all++
    }
    const det = xx * yy - xy * xy
    rms = Math.sqrt(sum / Math.max(1, all))
    if (!(det > 1e-6)) return null
    const mx = (yy * ox - xy * oy) / det, my = (xx * oy - xy * ox) / det
    tx += mx
    ty += my
    if (Math.hypot(mx, my) < 0.005) break
  }
  return rms > NEAR_M ? null : { d: lap.d, x: lap.x.map((x) => x + tx), y: lap.y.map((y) => y + ty) }
}

const EVERY_M = 30
/** How far to the side a lap may pass a place and still be matched there. A kart track is 8 to 12 m wide: at the analysis app's 3 m, the laps of a real
 *  recording had no match through two hairpins on end wherever one was driven wide, and the gap there was read up to 0.8 s off (WEB-262). */
const REACH_M = 10
const STEPS_M = [1, 0.4, 0.15], LOST_M = 1   // LOST_M: what a place that is not matched counts
/** The places and more between them: a wide corner is put right soon after it, however far the next one is. */
function denser(places: readonly number[], total: number): number[] {
  const at = [0, ...places, total]
  return at.flatMap((a, i) => { const b = at[i + 1] ?? a, k = Math.round((b - a) / EVERY_M); return [...(i ? [a] : []), ...Array.from({ length: Math.max(0, k - 1) }, (_, j) => a + ((b - a) * (j + 1)) / k)] }).slice(0, -1)
}

/** The fit by the sides alone is weak where the track turns back on itself: moved 2 m along its straights, a lap still lies on the line, but each
 *  way out is then longer than the line's and each way back shorter. So the lap is moved, a little at a time, to where the metres between two
 *  places differ least in all; one wide corner is one such difference wherever the lap lies. */
function settled(places: readonly number[], total: number, end: number, line: Trace, lap: Trace | null): Alignment {
  if (!lap) return null
  const asked = [...places], at = (dx: number, dy: number): [Alignment, number] => {
    const w = lapAlignment(asked, total, end, line, { d: lap.d, x: lap.x.map((v) => v + dx), y: lap.y.map((v) => v + dy) }, [0, 0], null, REACH_M)
    let off = 0
    if (w) for (let i = 1; i < w[0].length; i++) off += Math.abs(w[1][i]! - w[1][i - 1]! - w[0][i]! + w[0][i - 1]!)
    return [w, w ? off + (asked.length + 2 - w[0].length) * LOST_M : Infinity]
  }
  let x = 0, y = 0, best = at(0, 0)
  for (const step of STEPS_M) for (let moved = true, k = 0; moved && k < 6; k++) {
    moved = false
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]] as const) {
      const t = at(x + dx, y + dy)
      if (t[1] < best[1]) { best = t; x += dx; y += dy; moved = true }
    }
  }
  return best[0]
}

/** Metres of the line → metres of the lap, by the corners' edges (metres of the line) and more where the two were matched. null: they were not. */
export function matchTo(line: Trace, lap: Trace, edges: readonly number[]): Alignment {
  const total = line.d[line.d.length - 1]!, end = lap.d[lap.d.length - 1]!
  if (!edges.length || !(total > 0) || !(end > 0)) return null
  const places = denser(edges, total), w = settled(places, total, end, line, laidOn(line, lap))
  if (!w || w[0].length - 2 < MATCHED * places.length) return null
  const a = [0], b = [0], fits = (p: number, q: number) => q >= SLOPE_MIN * p && q <= SLOPE_MAX * p
  for (let i = 1; i < w[0].length - 1; i++) {
    const p = w[0][i]!, q = w[1][i]!
    if (fits(p - a[a.length - 1]!, q - b[b.length - 1]!) && fits(total - p, end - q)) { a.push(p); b.push(q) }
  }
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
