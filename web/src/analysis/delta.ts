// Δ to the best lap (WEB-31, WEB-30): the TypeScript port of the desktop's Session.delta
// (studio/session.py, distance mode), its default corner-anchored warp included. Pure, typed
// arrays, no DOM.
//
// The grid is the reference lap's normalized odometer s ∈ [0, 1] at 400 points (np.linspace);
// every lap is read at its own fraction s = dist / dist[-1], so a lap a few metres longer spreads
// them evenly around the lap, and
//     Δ(s) = elapsed_lap(s) − elapsed_ref(s),   x = s × ref total distance (m).
// At s = 1 that is exactly the lap-time difference the lap table prints.
//
// THE WARP (the desktop's default since TRUTH-10). Against the BEST lap, a lap that has a corner
// warp (Lap.warpToBest, CornerModel.lap_alignment, built in ./corners.ts) is read where it was on
// track rather than at the same fraction: its odometer at each grid point is the warp of the best
// lap's (x = s × best total), and its elapsed time and speed are read there. The equal-fraction
// pairing above is the fallback under the desktop's own conditions (Session._real_warp): the best
// lap itself, a lap with no warp (no corners, no usable trace, no spatial match), and — here — any
// reference other than the best lap (the desktop's delta() only ever warps to its baseline).
// Both agree at the two timing lines; inside the lap they differ by up to 0.075 s on the fixture.
//
// The lap's columns are the core's lapColumns, rebuilt from the Session: the interpolated start
// crossing, the raw fixes [startIdx, endIdx), the interpolated finish crossing. The two crossing
// chords and speeds are not in the track columns, so the scan stores them (Session.lapEdges);
// without them the Δ is not computed (null).

import type { Lap, Session } from '../contracts'
import { interp } from './lag'

export const DELTA_GRID_N = 400

/** np.linspace(0, 1, 400): i * step, the last point set to the stop exactly. */
export const DELTA_S_GRID: Float64Array = (() => {
  const g = new Float64Array(DELTA_GRID_N)
  const step = 1 / (DELTA_GRID_N - 1)
  for (let i = 0; i < DELTA_GRID_N; i++) g[i] = i * step
  g[DELTA_GRID_N - 1] = 1
  return g
})()

export interface LapDelta {
  /** Metres along the REFERENCE lap: s × its total distance. */
  dist: Float64Array
  /** The lap's elapsed time minus the reference's at the same fraction, s (+ = behind). */
  deltaS: Float64Array
  /** The lap's speed at the same fraction, m/s. */
  speed: Float64Array
}

interface LapCols { dist: Float64Array; elapsed: Float64Array; speed: Float64Array }

/** The core's lapColumns(lap) (odometer from 0, seconds from the start crossing, full speed),
 *  rebuilt from the Session; null without the scan's crossing edges or for a degenerate lap. */
export function lapColumnsOf(s: Session, lap: Lap): LapCols | null {
  const k = s.laps.indexOf(lap)
  const e = s.lapEdges
  if (k < 0 || !e || e.length < 4 * (k + 1)) return null
  const cap0 = e[4 * k], capEnd = e[4 * k + 1]
  const a = lap.startIdx, b = lap.endIdx   // raw fixes [a, b)
  const inner = Math.max(0, b - a)
  const n = inner + 2
  const dist = new Float64Array(n), elapsed = new Float64Array(n), speed = new Float64Array(n)
  speed[0] = e[4 * k + 2]
  speed[n - 1] = e[4 * k + 3]
  if (inner === 0) {
    dist[1] = cap0     // a tiny lap: one chord between the crossings (stored as cap0)
  } else {
    // Laps::GetLap: cap0 + DistanceBetween(a, a+j) = cap0 + (cum[a+j] − cum[a]), then + capEnd.
    const d0 = s.dist[a]
    for (let j = 0; j < inner; j++) {
      dist[1 + j] = cap0 + (s.dist[a + j] - d0)
      elapsed[1 + j] = s.t[a + j] - lap.startT
      speed[1 + j] = s.speed[a + j]
    }
    dist[n - 1] = dist[n - 2] + capEnd
  }
  elapsed[n - 1] = lap.endT - lap.startT
  return { dist, elapsed, speed }
}

function fraction(d: Float64Array): Float64Array {
  const out = new Float64Array(d.length)
  const total = d[d.length - 1]
  for (let i = 0; i < d.length; i++) out[i] = d[i] / total
  return out
}

/** The lap's warp onto `ref` when the desktop would read through one (Session._real_warp: a real
 *  warp has an interior knot), else null: the equal-fraction pairing. */
function warpOf(session: Session, lap: Lap, ref: Lap): Lap['warpToBest'] | null {
  if (lap === ref || session.corners?.refLapN !== ref.n) return null
  const w = lap.warpToBest
  return w && w.best.length > 2 ? w : null
}

/** Δ of lap `lapN` against lap `refLapN` (both 1-based), on the reference's 400-point grid —
 *  through the corner warp where the desktop uses one, unless `plain` asks for the fraction.
 *  Null when either lap is missing or degenerate (fewer than 2 points, zero distance). */
export function lapDelta(session: Session, lapN: number, refLapN: number, plain = false): LapDelta | null {
  const lap = session.laps.find((l) => l.n === lapN)
  const ref = session.laps.find((l) => l.n === refLapN)
  if (!lap || !ref) return null
  const lc = lapColumnsOf(session, lap)
  const rc = lap === ref ? lc : lapColumnsOf(session, ref)
  if (!lc || !rc || !(lc.dist[lc.dist.length - 1] > 0) || !(rc.dist[rc.dist.length - 1] > 0)) return null
  const g = DELTA_S_GRID
  const refTotal = rc.dist[rc.dist.length - 1]
  const refOnGrid = interp(g, fraction(rc.dist), rc.elapsed)
  const dist = new Float64Array(g.length)
  for (let i = 0; i < g.length; i++) dist[i] = g[i] * refTotal
  const w = plain ? null : warpOf(session, lap, ref)
  let elapsed: Float64Array, speed: Float64Array
  if (w) {   // this lap's odometer at the best lap's grid positions, through its warp
    const dLap = interp(dist, w.best, w.lap)
    elapsed = interp(dLap, lc.dist, lc.elapsed)
    speed = interp(dLap, lc.dist, lc.speed)
  } else {
    const sLap = fraction(lc.dist)
    elapsed = interp(g, sLap, lc.elapsed)
    speed = interp(g, sLap, lc.speed)
  }
  const deltaS = new Float64Array(g.length)
  for (let i = 0; i < g.length; i++) deltaS[i] = elapsed[i] - refOnGrid[i]
  return { dist, deltaS, speed }
}

/** Δ at `d` metres along the reference lap (linear between grid points, clamped to the ends). */
export function deltaAt(delta: LapDelta, d: number): number {
  const x = delta.dist, n = x.length
  if (!(d > x[0])) return delta.deltaS[0]
  if (d >= x[n - 1]) return delta.deltaS[n - 1]
  const step = x[n - 1] / (n - 1)
  const i = Math.min(n - 2, Math.floor(d / step))
  const f = (d - x[i]) / (x[i + 1] - x[i])
  return delta.deltaS[i] + f * (delta.deltaS[i + 1] - delta.deltaS[i])
}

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
  // Session.delta_at_lap: through the warp, the best lap's odometer at this lap's place.
  const w = warpOf(session, lap, ref)
  const refAt = w ? interp(interp(lc.dist, w.lap, w.best), rc.dist, rc.elapsed)
    : interp(fraction(lc.dist), fraction(rc.dist), rc.elapsed)
  const deltaS = new Float64Array(refAt.length)
  for (let i = 0; i < deltaS.length; i++) deltaS[i] = lc.elapsed[i] - refAt[i]
  return { elapsed: lc.elapsed, deltaS }
}
