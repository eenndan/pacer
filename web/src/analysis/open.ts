// SRV-34: how far a lap's time is known. THE ONE SOURCE of the figure: the analysis (app/asGood.ts) and what goes with a posted lap (social/fromSession.ts,
// LapTrace.openMs) ask here, and nothing else measures it. Behind it is how far the recording's GPS wanders (wander.ts), by the lap's own
// stretch of it where that can be told. Pure, no DOM.
import type { Lap, Session } from '../contracts'
import { DRIFT_AT, DRIFT_MOST_DM, OPEN_MOST_MS } from '../social/contracts'
import { interp } from './lag'
import { wanderLevel } from './wander'

/** Under this many ms the lap's order beside another is not known, by where its GPS put the start line; 0: no more than any clock leaves open. */
export const openMsOf = (s: Session, lap: Pick<Lap, 'n' | 'openMs'>): number => lap.openMs ?? Math.min(OPEN_MOST_MS, Math.round(1000 * wanderLevel(s, lap.n)))

/** SRV-40: how far GPS had drifted along the lap (LapTrace.drift), at the lap's own times `at`. By the same test as all else: nothing where the recording's GPS does not wander, where taking
 *  the drift out does worse than leaving it (docs/research/lap-crossing.md), nor before it is worked out. */
export function driftOf(s: Session, lap: Pick<Lap, 'startT' | 'endT'>, at: (part: number) => number): number[] | null {
  const run = s.steady?.drift?.find(({ t }) => t[0]! <= lap.startT && t[t.length - 1]! >= lap.endT)
  if (!run || !(wanderLevel(s) > 0)) return null
  const t = Float64Array.from({ length: DRIFT_AT }, (_, i) => lap.startT + at(i / (DRIFT_AT - 1))), [x, y] = [interp(t, run.t, run.x), interp(t, run.t, run.y)]
  const is = Array.from(t).flatMap((_, i) => [Math.round(10 * x[i]!), Math.round(10 * y[i]!)])
  return is.every((d) => Math.abs(d) <= DRIFT_MOST_DM) ? is : null
}
