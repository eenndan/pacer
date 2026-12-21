// WEB-93: the IDEAL LAP's elapsed curve and Δ to ideal, for the HTML report's Speed · Δ figure —
// the TypeScript port of studio/corner_model.py CornerModel.ideal_elapsed (:1403) and
// studio/session.py Session.delta_to_ideal (:4662, distance mode, no cross-recording reference).
//
// The composite itself (per partition segment its best time, its donor and where the donor's lap
// entered and left it) is the worker's (./ideal.ts, on the late message as Session.stats.idealSegs);
// the curve is built HERE, where it is drawn, from the lap columns the page already holds: the
// worker does no work for a figure nobody asked for. Between two edges the curve follows the
// DONOR'S own pace, so a lap can be transiently ahead of it inside a segment (Δ < 0).
//
// Pure, typed arrays, no DOM. Imported by the report's lazy chunk alone.

import type { Session } from '../contracts'
import { DELTA_S_GRID, lapColumnsOf } from './delta'
import { interp } from './lag'

/** One segment of the composite: [best time (s), donor lap id (0-based; null: a point, nobody
 *  donates), the segment's enter and exit on the donor's own odometer (m)]. */
export type IdealSeg = [number, number | null, number, number]

/** A lap's odometer (m, from 0) and elapsed time (s). */
export interface Cols { dist: Float64Array; elapsed: Float64Array }

/** CornerModel.ideal_elapsed at the normalized distances `s`: `edges` the 2N+2 partition edges in
 *  [0, 1] on the reference odometer, `cols` a donor's columns. */
export function idealElapsed(edges: readonly number[], segs: readonly IdealSeg[], cols: (id: number) => Cols | null,
  s: Float64Array = DELTA_S_GRID): Float64Array | null {
  const n = segs.length, cum = [0]
  for (const g of segs) cum.push(cum[cum.length - 1]! + g[0])
  const out = new Float64Array(s.length)
  const of = new Map<number, { c: Cols; t0: number }>()
  for (let j = 0; j < n; j++) {
    const [, donor, lo] = segs[j]!
    if (donor === null) continue
    const c = cols(donor)
    if (!c) return null
    of.set(j, { c, t0: interp([lo], c.dist, c.elapsed)[0]! })
  }
  let j = 0
  for (let i = 0; i < s.length; i++) {
    // np.searchsorted(edges, s, side="right") − 1, clipped to a segment (s is non-decreasing)
    while (j < n - 1 && edges[j + 1]! <= s[i]!) j++
    const lo = edges[j]!, hi = edges[j + 1]!, [, , dLo, dHi] = segs[j]!, d = of.get(j)
    if (!d || hi <= lo || dHi <= dLo) { out[i] = cum[j]!; continue }
    out[i] = cum[j]! + (interp([dLo + ((s[i]! - lo) / (hi - lo)) * (dHi - dLo)], d.c.dist, d.c.elapsed)[0]! - d.t0)
  }
  return out
}

/** The partition's edges as fractions of the reference lap (SegmentBests.s_edges). */
export function idealEdges(s: Session): number[] | null {
  const c = s.corners
  if (!c || !c.list.length || !(c.refDistM > 0)) return null
  return [0, ...c.list.flatMap((k) => [k.startDist, k.endDist]), c.refDistM].map((v) => v / c.refDistM)
}

/** Session.ideal_lap_elapsed on the 400-point grid, or null (no partition, an older cached Session). */
export function idealLapElapsed(s: Session): Float64Array | null {
  const edges = idealEdges(s), segs = s.stats?.idealSegs
  if (!edges || !segs || segs.length !== edges.length - 1) return null
  return idealElapsed(edges, segs, (id) => { const l = s.laps[id]; return l ? lapColumnsOf(s, l) : null })
}

/** Session.delta_to_ideal for lap `lapN` (1-based): x in metres of the best lap, Δ in seconds
 *  (+ = behind the ideal), the lap read through its warp onto the best lap where it has one. */
export function deltaToIdeal(s: Session, lapN: number): { x: Float64Array; dy: Float64Array } | null {
  const ideal = idealLapElapsed(s), best = s.laps.find((l) => l.n === s.corners?.refLapN), lap = s.laps.find((l) => l.n === lapN)
  const c = lap && lapColumnsOf(s, lap), bc = best && lapColumnsOf(s, best)
  if (!ideal || !c || !bc || c.dist.length < 2) return null
  const total = c.dist[c.dist.length - 1]!, base = bc.dist[bc.dist.length - 1]!
  if (!(total > 0) || !(base > 0)) return null
  const g = DELTA_S_GRID, w = lap === best || !lap!.warpToBest || lap!.warpToBest.best.length <= 2 ? null : lap!.warpToBest
  const at = w ? interp(g.map((v) => v * w.best[w.best.length - 1]!), w.best, w.lap) : g.map((v) => v * total)
  const e = interp(at, c.dist, c.elapsed)
  return { x: g.map((v) => v * base), dy: e.map((v, i) => v - ideal[i]!) }
}
