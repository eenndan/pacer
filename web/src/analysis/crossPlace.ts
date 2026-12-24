// Where two laps of different recordings are at the same place on track (WEB-155): what crossRef.ts works out once per pair of
// laps, and the reading of it. Kept apart so the export's worker (WEB-192) asks the page's own function and carries no more.
import { type Cols, isReal, type Warp } from './compare'
import { interpAt } from './lag'

/** `w`: the reference's best lap's odometer → lap A's; `own`: that best lap's → the shown lap's, null for the best lap itself.
 *  Without a real warp: the equal fraction. Plain data: it crosses to a worker. */
export interface CrossPlace { w: Warp | null; own: Warp | null }

const last = (a: Float64Array): number => a[a.length - 1]!
export const placeGuesses = () => [{ j: 0 }, { j: 0 }, { j: 0 }, { j: 0 }, { j: 0 }]

/** Lap A `tIn` seconds in: how far round both are, 0..1 of the reference's best lap, and the seconds into lap B there. */
export function placeAt({ w, own }: CrossPlace, A: Cols, B: Cols, tIn: number, g = placeGuesses()): [number, number] {
  const d = interpAt(tIn, A.elapsed, A.dist, g[0]!)
  const f = isReal(w) ? interpAt(d, w!.lap, w!.best, g[1]!) / last(w!.best) : d / last(A.dist)
  const dB = isReal(own) ? interpAt(f * last(own!.best), own!.best, own!.lap, g[2]!) : f * last(B.dist)
  return [f, interpAt(dB, B.dist, B.elapsed, g[3]!)]
}
