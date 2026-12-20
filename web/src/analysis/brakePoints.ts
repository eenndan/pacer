// The braking-direction test (WEB-34): the port of Session.coaching_brake_direction — each clean
// lap's brake onset per corner (DrivingChannels.lap_brake_points through Session._brake_rows_by_lap,
// the list Stats ▸ BRAKING medianizes) paired with that lap's time through the corner, then
// coaching.brake_directions: Spearman ρ, a two-sided permutation p over BRAKE_DIRECTION_DRAWS
// shuffles seeded by the corner id, Holm across the recording's tested corners, and the line.
//
// THE DRAWS ARE NUMPY'S (./pcg64.ts), so p is the desktop's to the bit: every rank is a multiple
// of 0.5 once centred, so each dot product is a sum of exact quarters and no summation order can
// move it; ρ and every null value are one division by the same correctly rounded √.
//
// ONLY THE ONSET IS READ. The brake point's optimum (a_max, the braking-distance physics) decides
// nothing here but whether the corner has one at all: optimal_brake_distance's None where the apex
// is no slower than the onset (a_max is floored at 0.30 g, so its other None never happens).

import type { BrakeEvent } from './channels'
import { projectOnLap, type SessionChannels } from './channels'
import type { SessionCorners } from './corners'
import { interpAt } from './lag'
import { percentile } from './np'
import { G } from './channels'
import { PCG64 } from './pcg64'

export const MIN_BRAKE_LAPS = 3             // coaching.MIN_BRAKE_LAPS
export const BRAKE_DIRECTION_ALPHA = 0.05   // coaching.BRAKE_DIRECTION_ALPHA
export const BRAKE_DIRECTION_DRAWS = 10_000 // coaching.BRAKE_DIRECTION_DRAWS
export const BRAKE_MATCH_LEAD_M = 30.0      // driving.BRAKE_MATCH_LEAD_M

export interface BrakeDirection {
  cid: number; nLaps: number; rho: number; p: number; family: number; pHolm: number
}

const at = (x: number, xp: ArrayLike<number>, fp: ArrayLike<number>) => interpAt(x, xp, fp, { j: 0 })

/** driving.corner_onsets. */
function cornerOnsets(windows: Array<[number, number]>, apexes: number[], onsets: number[]): number[][] {
  const n = windows.length
  return windows.map(([lo, hi], i) => {
    const mine: number[] = []
    onsets.forEach((x, j) => {
      if (!(lo <= x && x <= hi)) return
      if (i + 1 < n && windows[i + 1][0] <= x && x <= windows[i + 1][1] && x > apexes[i]) return
      if (i > 0 && windows[i - 1][0] <= x && x <= windows[i - 1][1] && x <= apexes[i - 1]) return
      mine.push(j)
    })
    return mine
  })
}

/** Session._brake_rows_by_lap's onsets: per clean lap, cid → the brake onset on the REFERENCE
 *  odometer (× totalRef / lapTotal), only at corners the lap matched on track at both edges. */
export function brakeOnsetRows(sc: SessionCorners, ch: SessionChannels | null | undefined,
  detail?: BrakeDetail): BrakeRows {
  const ca = sc.corners
  const rows: BrakeRows = []
  if (!ca || !ca.list.length || !sc.clean.length || !ch) return rows
  // WEB-36: Session._brake_rows' other two entries — the event's peak over the session's
  // demonstrated maximum (DrivingChannels._a_max over every measured lap's events) and the
  // constant-decel model's metres past the onset (lap_brake_points' metres_later).
  let aMax = 0
  if (detail) {
    const peaks: number[] = []
    for (const lc of ch.laps.values()) for (const e of lc.events) if (Number.isFinite(e.peakDecel) && e.peakDecel > 0) peaks.push(e.peakDecel)
    aMax = peaks.length ? Math.max(percentile(peaks, AMAX_PCT), AMAX_FLOOR_G) : AMAX_FLOOR_G
  }
  for (const id of sc.clean) {
    const events: BrakeEvent[] = ch.laps.get(id)?.events ?? []
    const stats = ca.stats.get(id) ?? []
    const L = sc.arrays(id)
    if (!stats.length || L.d.length < 2 || !(ca.totalRef > 0)) continue
    const totalLap = L.d[L.d.length - 1]
    const align = ca.aligns.get(id) ?? null
    const n = Math.min(ca.list.length, stats.length)
    const proj = projectOnLap(ca.list.flatMap((c) => [c.enter, c.exit]), ca.totalRef, totalLap, align)
    const windows: Array<[number, number]> = []
    for (let i = 0; i < n; i++) windows.push([proj[2 * i] - BRAKE_MATCH_LEAD_M, proj[2 * i + 1]])
    const apexes = projectOnLap(ca.list.slice(0, n).map((c) => c.apex), ca.totalRef, totalLap, align)
    const owned = cornerOnsets(windows, apexes, events.map((e) => e.onsetDist))
    // lap_corner_stats' apex speed in km/h (as ./levers.ts reads it), and the lap's km/h column.
    const kmh = Float64Array.from(L.v, (v) => v * 3.6)
    const edgeOk = ca.segs.get(id)?.edgeOk ?? []
    const scale = totalLap > 0 ? ca.totalRef / totalLap : 1.0
    const row = new Map<number, number>()
    for (let i = 0; i < n; i++) {
      const mine = owned[i]
      if (!mine.length) continue
      const onset = events[mine[mine.length - 1]].onsetDist
      const d0 = proj[2 * i], d1 = proj[2 * i + 1]
      let j = -1
      for (let q = 0; q < L.d.length; q++) if (L.d[q] >= d0 && L.d[q] <= d1 && (j < 0 || kmh[q] < kmh[j])) j = q
      const apexKmh = j >= 0 ? kmh[j] : at((d0 + d1) / 2.0, L.d, kmh)
      if (apexKmh / 3.6 >= at(onset, L.d, kmh) / 3.6) continue   // optimal_brake_distance: None
      if (!(edgeOk[2 * i] && edgeOk[2 * i + 1])) continue          // lap_corner_resolved
      row.set(ca.list[i].cid, onset * scale)
      if (detail) {
        const vEntry = at(onset, L.d, kmh) / 3.6, vApex = apexKmh / 3.6
        const d = (vEntry ** 2 - vApex ** 2) / (2.0 * (aMax * G + G * Math.sin(0.0)))
        const later = (stats[i].minSpeedDist - d) - onset
        let m = detail.get(id)
        if (!m) detail.set(id, (m = new Map()))
        m.set(ca.list[i].cid, [onset * scale, aMax > 0 ? events[mine[mine.length - 1]].peakDecel / aMax : null, later])
      }
    }
    if (row.size) rows.push([id, row])
  }
  return rows
}

export type BrakeRows = Array<[number, Map<number, number>]>
/** Session._brake_rows in full, by lap id: cid → [onset on the reference odometer, commit fraction
 *  (peak / a_max), metres_later]. */
export type BrakeDetail = Map<number, Map<number, [number, number | null, number]>>
export const AMAX_PCT = 90.0       // driving.AMAX_PCT
export const AMAX_FLOOR_G = 0.30   // driving.AMAX_FLOOR_G

/** Session.coaching_brake_direction's pairs off `brakeOnsetRows`: cid → [(onset, time through
 *  the corner)], in the desktop's dict order (first seen). */
export function brakePairs(sc: SessionCorners, rows: BrakeRows): Map<number, Array<[number, number]>> {
  const ca = sc.corners
  const pairs = new Map<number, Array<[number, number]>>()
  if (!ca) return pairs
  const index = new Map(ca.list.map((c, k) => [c.cid, k]))
  for (const [id, row] of rows) {
    const st = ca.stats.get(id) ?? []
    for (const [cid, onset] of row) {
      const k = index.get(cid)
      if (k === undefined || k >= st.length || !Number.isFinite(st[k].timeS)) continue
      let list = pairs.get(cid)
      if (!list) pairs.set(cid, (list = []))
      list.push([onset, st[k].timeS])
    }
  }
  return pairs
}

/** coaching._avg_ranks: 0-based ranks, a tie given the mean of the ranks it spans. */
function avgRanks(x: number[]): Float64Array {
  const order = x.map((_, i) => i).sort((p, q) => x[p] - x[q] || p - q)
  const ranks = new Float64Array(x.length)
  for (let s = 0; s < order.length;) {
    let e = s + 1
    while (e < order.length && x[order[e]] === x[order[s]]) e++
    const r = (s + e - 1) / 2.0
    for (let k = s; k < e; k++) ranks[order[k]] = r
    s = e
  }
  return ranks
}

/** coaching.brake_direction: Spearman ρ and its two-sided permutation p, a family of one. */
export function brakeDirection(cid: number, onsets: number[], times: number[], draws = BRAKE_DIRECTION_DRAWS): BrakeDirection {
  const a = avgRanks(onsets), b = avgRanks(times)
  const n = a.length
  // The mean of 0..n-1 ranks is (n-1)/2 exactly however the ties fall.
  let sa = 0, sb = 0
  for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i] }
  const ma = sa / n, mb = sb / n
  for (let i = 0; i < n; i++) { a[i] -= ma; b[i] -= mb }
  let aa = 0, bb = 0, ab = 0
  for (let i = 0; i < n; i++) { aa += a[i] * a[i]; bb += b[i] * b[i]; ab += a[i] * b[i] }
  const den = Math.sqrt(aa * bb)
  if (den === 0) return { cid, nLaps: n, rho: 0, p: 1, family: 1, pHolm: 1 }
  const rho = ab / den
  const g = new PCG64(cid)
  const row = new Float64Array(n)
  const bar = Math.abs(rho) - 1e-12
  let hits = 0
  for (let d = 0; d < draws; d++) {
    row.set(b)
    g.shuffle(row)
    let s = 0
    for (let i = 0; i < n; i++) s += row[i] * a[i]
    if (Math.abs(s) / den >= bar) hits++
  }
  const p = (1.0 + hits) / (draws + 1.0)
  return { cid, nLaps: n, rho, p, family: 1, pHolm: p }
}

/** coaching.holm_adjust, in the order given. */
export function holmAdjust(ps: number[]): number[] {
  const m = ps.length
  const out = ps.map(() => 1.0)
  const order = ps.map((_, i) => i).sort((i, j) => ps[i] - ps[j] || i - j)
  let running = 0.0
  order.forEach((i, k) => { running = Math.max(running, Math.min(1.0, (m - k) * ps[i])); out[i] = running })
  return out
}

/** coaching.brake_directions: every corner with MIN_BRAKE_LAPS pairs, Holm over those tested. */
export function brakeDirections(pairs: Map<number, Array<[number, number]>>): Map<number, BrakeDirection> {
  const tested: BrakeDirection[] = []
  for (const [cid, list] of pairs) {
    if (list.length < MIN_BRAKE_LAPS) continue
    tested.push(brakeDirection(cid, list.map((q) => q[0]), list.map((q) => q[1])))
  }
  const adj = holmAdjust(tested.map((d) => d.p))
  return new Map(tested.map((d, k) => [d.cid, { ...d, family: tested.length, pHolm: adj[k] }]))
}

/** BrakeDirection.verdict. */
export function brakeVerdict(d: BrakeDirection): 'later' | 'earlier' | null {
  if (d.pHolm >= BRAKE_DIRECTION_ALPHA || d.rho === 0.0) return null
  return d.rho < 0.0 ? 'later' : 'earlier'
}

/** coaching.brake_direction_line. */
export function brakeDirectionLine(d: BrakeDirection | undefined): string | null {
  const v = d ? brakeVerdict(d) : null
  return v ? `Braking ${v} went with quicker passes here (${d!.nLaps} laps)` : null
}
