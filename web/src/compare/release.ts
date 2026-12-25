// Where the braking for a corner ends (WEB-335): the place from which a lap slows by less than HARD_G, read from GPS speed. Not a pedal, and not how
// hard it was pressed: one place, on or off. What it is worth is measured where the truth is known (insideTruth.ts; web/docs/next/compare.md §9.7).
import { boxcar, speedLongG, win } from '../analysis/channels'
import type { LapArrays } from '../analysis/corners'
import { interp } from '../analysis/lag'

/** Over the drag of a kart that rolls, or is turned. */
const HARD_G = 0.3
/** The one that told best of 0.2 to 0.5 s: shorter, one braking comes apart by noise; longer, a second dab is taken for the end of the first. */
const OVER_S = 0.4

/** A slowing that sets in further than this, metres, past where the braking began is another one, and its end is not that braking's (WEB-344): a lap that braked at
 *  under HARD_G, let go and slowed again at the apex read as braking 20 m longer. On laps whose truth is known the slowing sets in within 4 m in 95 of 100. */
const LATE_M = 10

/** How a lap gains speed, g, evened out. */
export const slowingOf = ({ v, elapsed }: LapArrays): Float64Array => boxcar(speedLongG(v.map((x) => x * 3.6), elapsed), win(elapsed, OVER_S))
/** Metres before the apex; 0: it brakes to the apex. null: it never slowed that much, or did so twice, or only later on, and then no one place is the end. */
export function releaseM({ d }: LapArrays, g: Float64Array, from: number, apex: number): number | null {
  const end = d.findIndex((x) => x >= apex)
  let i = Math.max(1, d.findIndex((x) => x >= from)), off: number | null = null
  for (; i < end; i++) {
    if (g[i]! > -HARD_G) continue
    if (off !== null || d[i]! - from > LATE_M) return null
    while (i < end && g[i]! <= -HARD_G) i++
    off = i >= end ? 0 : apex - interp([-HARD_G], [g[i - 1]!, g[i]!], [d[i - 1]!, d[i]!])[0]!
  }
  return off
}
