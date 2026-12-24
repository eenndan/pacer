// The Δ an export prints on each frame (WEB-31): kept with the export, off the critical path (analysis/delta.ts is on it).
import type { Session } from '../contracts'
import { fraction, lapColumnsOf, warpOf, type LapCols } from '../analysis/delta'
import { interp } from '../analysis/lag'

/** Δ at every sample of lap `lapN`'s own columns, keyed by its elapsed time — what the desktop's
 *  per-frame delta_at_lap reads (elapsed_lap(t) − the reference's elapsed at the same distance
 *  fraction): the export's overlay interpolates it by time. Null as lapDelta. */
export function deltaAlongLap(session: Session, lapN: number, refLapN: number):
  { elapsed: Float64Array; deltaS: Float64Array } | null {
  const lap = session.laps.find((l) => l.n === lapN)
  const ref = session.laps.find((l) => l.n === refLapN)
  if (!lap || !ref) return null
  const lc = lapColumnsOf(session, lap), rc = lapColumnsOf(session, ref)
  if (!lc || !rc || !(lc.dist[lc.dist.length - 1] > 0) || !(rc.dist[rc.dist.length - 1] > 0)) return null
  const { elapsed, dist } = filled(lc)
  // Session.delta_at_lap: through the warp, the best lap's odometer at this lap's place.
  const w = warpOf(session, lap, ref)
  const refAt = w ? interp(interp(dist, w.lap, w.best), rc.dist, rc.elapsed)
    : interp(fraction(dist), fraction(rc.dist), rc.elapsed)
  const deltaS = new Float64Array(refAt.length)
  for (let i = 0; i < deltaS.length; i++) deltaS[i] = elapsed[i] - refAt[i]
  return { elapsed, deltaS }
}

/** WEB-192: a reference loaded from another recording, as the page's store has it: lap `n`'s Δ to it `tIn` seconds in, and at the flag
 *  the two printed times' difference (Session.lap_delta_shown). */
export interface RefGap { gap(n: number, tIn: number): number | null }
/** That Δ along the lap, as deltaAlongLap's, and the gap it ends on. */
export function refAlongLap(session: Session, lapN: number, ref: RefGap): { elapsed: Float64Array; deltaS: Float64Array; gapS: number } | null {
  const lap = session.laps.find((l) => l.n === lapN), c = lap && lapColumnsOf(session, lap), gapS = lap && ref.gap(lapN, lap.timeS)
  if (!c || gapS == null) return null
  const { elapsed } = filled(c)
  return { elapsed, deltaS: elapsed.map((t) => ref.gap(lapN, t)!), gapS }
}

/** The lap's odometer against its time, with a point at least every 0.15 s: across a hole in the fixes the odometer is a
 *  straight line (np.interp there too), but the reference's time at it is not (WEB-170: read at the hole's two ends alone,
 *  the Δ inside a 24 s hole was up to 0.96 s off the desktop's). */
function filled(c: LapCols): { elapsed: Float64Array; dist: Float64Array } {
  const e: number[] = [], d: number[] = []
  for (let i = 0; i < c.elapsed.length; i++) {
    const k = i ? Math.ceil((c.elapsed[i] - c.elapsed[i - 1]) / 0.15) : 1
    for (let j = 1; j < k; j++) {
      e.push(c.elapsed[i - 1] + (c.elapsed[i] - c.elapsed[i - 1]) * j / k)
      d.push(c.dist[i - 1] + (c.dist[i] - c.dist[i - 1]) * j / k)
    }
    e.push(c.elapsed[i]); d.push(c.dist[i])
  }
  return { elapsed: Float64Array.from(e), dist: Float64Array.from(d) }
}
