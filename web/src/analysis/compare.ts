// Compare (WEB-35): any lap against any other — the TypeScript port of the desktop's
// Session.delta_between (studio/session.py), the compare mode's "Δ vs other" badge, and of the
// map ghost's place (CompareController.tick: lap B's sample at the place lap A is). Pure, no DOM.
//
// THE PAIR IS READ THROUGH THE BEST LAP. Both laps' corner warps hang off the best lap
// (Session._warp_to_best: the identity for the best lap, its CornerModel alignment for another,
// the straight normalized map where there is none), so lap A's odometer → the best lap's at that
// place (A's warp, inverted) → lap B's there (B's warp), and
//     Δ = elapsed_A(t) − elapsed_B(there)        (+ = A behind B)
// With neither warp real (no interior knot) the desktop keeps F2's equal-fraction projection.
// At the finish it is exactly lap A's time minus lap B's. For B = the best lap it is the
// Δ-to-best ./delta.ts draws.
//
// The desktop refuses a pair of the same lap, and a lap outside the valid set (enter_pair); a pair
// with a flagged lap (dropout, off the line) is allowed and its gap is shown uncoloured.

import type { Lap, Session } from '../contracts'
import { DELTA_S_GRID, type LapDelta, lapColumnsOf } from './delta'
import { interp, interpAt } from './lag'

export interface Cols { dist: Float64Array; elapsed: Float64Array; speed: Float64Array }
export interface Warp { best: Float64Array; lap: Float64Array }

// Per session, per lap: the rebuilt columns (the per-frame ghost and readout read them).
const colsMemo = new WeakMap<Lap[], Map<number, Cols | null>>()   // by its laps: a moved start line cuts others
export function cols(s: Session, lap: Lap): Cols | null {
  let m = colsMemo.get(s.laps)
  if (!m) colsMemo.set(s.laps, (m = new Map()))
  if (!m.has(lap.n)) {
    const c = lapColumnsOf(s, lap)
    m.set(lap.n, c && c.dist.length >= 2 ? c : null)
  }
  return m.get(lap.n)!
}

/** The lap the warps hang off: the desktop's best_lap_id (the corner model's reference lap). */
export function bestLap(s: Session): Lap | null {
  const n = s.corners?.refLapN ?? s.summary.fastestN
  return s.laps.find((l) => l.n === n) ?? null
}

/** Session._warp_to_best: (knot_best, knot_lap) — null for a degenerate lap or no best lap. */
export function warpToBest(s: Session, lap: Lap, best: Lap | null): Warp | null {
  if (!best) return null
  const lc = cols(s, lap), bc = cols(s, best)
  if (!lc || !bc) return null
  const totalLap = lc.dist[lc.dist.length - 1], totalBest = bc.dist[bc.dist.length - 1]
  if (!(totalLap > 0) || !(totalBest > 0)) return null
  const w = lap === best || s.corners?.refLapN !== best.n ? undefined : lap.warpToBest
  if (w && Math.abs(w.best[w.best.length - 1] - totalBest) <= 1e-6) return w
  return { best: Float64Array.of(0, totalBest), lap: Float64Array.of(0, totalLap) }
}

export const isReal = (w: Warp | null): boolean => w !== null && w.best.length > 2

/** Whether the desktop compares this pair (CompareController.enter_pair): two different laps,
 *  both valid. */
export function comparable(s: Session, a: number, b: number): boolean {
  if (a === b) return false
  const la = s.laps.find((l) => l.n === a), lb = s.laps.find((l) => l.n === b)
  return !!la?.valid && !!lb?.valid
}

/** Whether either lap of the pair is flagged (kept out of the bests): its gap is no verdict. */
export function pairFlagged(s: Session, a: number, b: number): boolean {
  return s.laps.some((l) => (l.n === a || l.n === b) && l.valid && !l.clean)
}

interface Pair { lc: Cols; bc: Cols; wa: Warp | null; wb: Warp | null; plain: boolean }

function pairOf(s: Session, a: number, b: number): Pair | null {
  const la = s.laps.find((l) => l.n === a), lb = s.laps.find((l) => l.n === b)
  if (!la || !lb) return null
  const lc = cols(s, la), bc = cols(s, lb)
  if (!lc || !bc || !(lc.dist[lc.dist.length - 1] > 0) || !(bc.dist[bc.dist.length - 1] > 0)) return null
  const best = bestLap(s)
  const wa = warpToBest(s, la, best), wb = warpToBest(s, lb, best)
  return { lc, bc, wa, wb, plain: !wa || !wb || (!isReal(wa) && !isReal(wb)) }
}

/** Lap B's elapsed time at the place lap A is at odometer `dA` (the shared core of every reader). */
function bElapsedAt(p: Pair, dA: number, g: { j: number }[]): number {
  const { lc, bc } = p
  if (p.plain) {   // project(): B's elapsed at A's distance fraction
    const f = dA / lc.dist[lc.dist.length - 1]
    return interpAt(f * bc.dist[bc.dist.length - 1], bc.dist, bc.elapsed, g[0])
  }
  const dBest = interpAt(dA, p.wa!.lap, p.wa!.best, g[1])
  const dB = interpAt(dBest, p.wb!.best, p.wb!.lap, g[2])
  return interpAt(dB, bc.dist, bc.elapsed, g[3])
}

const guesses = () => [{ j: 0 }, { j: 0 }, { j: 0 }, { j: 0 }, { j: 0 }]

/** Session.delta_between(a, b, t): lap `a`'s Δ against lap `b` (1-based) at `tInA` seconds into
 *  lap a (clamped to it), at the same place on track. Null when either lap is missing or
 *  degenerate. */
export function deltaBetween(s: Session, a: number, b: number, tInA: number): number | null {
  const p = pairOf(s, a, b)
  if (!p) return null
  const g = guesses()
  const e = interpAt(tInA, p.lc.elapsed, p.lc.elapsed, g[4])
  const dA = interpAt(tInA, p.lc.elapsed, p.lc.dist, g[4])
  return e - bElapsedAt(p, dA, g)
}

/** WEB-37: seconds into lap `b` at the place lap `a` is `tInA` seconds in (clamped to lap a) —
 *  where the compare's second video pane settles (CompareController.fanout_seek_b), the time the
 *  map ghost's sample is nearest. Null when either lap is missing or degenerate. */
export function refElapsedAt(s: Session, a: number, b: number, tInA: number): number | null {
  const p = pairOf(s, a, b)
  if (!p) return null
  const g = guesses()
  return bElapsedAt(p, interpAt(tInA, p.lc.elapsed, p.lc.dist, g[4]), g)
}

/** delta_between at every sample of lap `a`'s own columns, keyed by its elapsed time. */
export function pairDeltaAlongLap(s: Session, a: number, b: number):
  { elapsed: Float64Array; deltaS: Float64Array } | null {
  const p = pairOf(s, a, b)
  if (!p) return null
  const { lc } = p
  const deltaS = new Float64Array(lc.dist.length)
  const g = guesses()
  for (let i = 0; i < deltaS.length; i++) deltaS[i] = lc.elapsed[i] - bElapsedAt(p, lc.dist[i], g)
  return { elapsed: lc.elapsed, deltaS }
}

/** The pair's Δ trace on the best lap's 400-point grid (Session.delta's frame: x = s × the best
 *  lap's distance, each lap read where its warp puts the grid point): elapsed_a − elapsed_b, and
 *  lap a's speed. What the desktop's two Δ-to-best curves differ by, point for point. */
export function pairDelta(s: Session, a: number, b: number): LapDelta | null {
  const p = pairOf(s, a, b)
  const best = bestLap(s)
  const bc = best && cols(s, best)
  if (!p || !bc) return null
  const g = DELTA_S_GRID
  const total = bc.dist[bc.dist.length - 1]
  const dist = new Float64Array(g.length)
  for (let i = 0; i < g.length; i++) dist[i] = g[i] * total
  // Each lap on the grid as Session.delta reads it: through a real warp, else its own fraction.
  const onGrid = (c: Cols, w: Warp | null) => {
    if (isReal(w)) {
      const d = interp(dist, w!.best, w!.lap)
      return { e: interp(d, c.dist, c.elapsed), v: interp(d, c.dist, c.speed), d }
    }
    const t = c.dist[c.dist.length - 1], f = new Float64Array(c.dist.length)
    for (let i = 0; i < f.length; i++) f[i] = c.dist[i] / t
    return { e: interp(g, f, c.elapsed), v: interp(g, f, c.speed), d: g.map((x) => x * t) }
  }
  const A = onGrid(p.lc, p.wa), B = onGrid(p.bc, p.wb)
  const deltaS = new Float64Array(g.length)
  for (let i = 0; i < g.length; i++) deltaS[i] = A.e[i] - B.e[i]
  return { dist, deltaS, speed: A.v, own: A.d }
}

/** The map ghost: the sample of lap `b` nearest the place lap `a` is at its sample `sampleIdx`
 *  (an index of Session.t/x/y). Null outside lap a or for a degenerate pair. */
export function refSampleAt(s: Session, a: number, b: number, sampleIdx: number): number | null {
  const la = s.laps.find((l) => l.n === a), lb = s.laps.find((l) => l.n === b)
  if (!la || !lb || sampleIdx < la.startIdx || sampleIdx > la.endIdx) return null
  const p = pairOf(s, a, b)
  if (!p) return null
  const g = guesses()
  const tInA = s.t[sampleIdx] - la.startT
  const dA = interpAt(tInA, p.lc.elapsed, p.lc.dist, g[4])
  const tB = lb.startT + bElapsedAt(p, dA, g)
  // Nearest fix of lap b by time (index_at_time).
  let lo = lb.startIdx, hi = Math.max(lb.startIdx, lb.endIdx)
  while (lo < hi) { const m = (lo + hi) >> 1; if (s.t[m] < tB) lo = m + 1; else hi = m }
  if (lo > lb.startIdx && tB - s.t[lo - 1] < s.t[lo] - tB) lo--
  return lo
}
