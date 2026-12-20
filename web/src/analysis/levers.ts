// The per-lap inputs the coaching reasons take their medians over (WEB-33): the port of
// Session._coaching_lap_inputs (coaching.lap_window_inputs: time on the brakes and time coasting
// in every corner window, with _brakes_owned_next_door; the apex and exit speeds in km/h),
// Session.corner_consistency's σ (consistency.corner_spreads) and Session.phase_report's
// Entry·Apex·Exit thirds (coaching.corner_phase_losses → stats.phase_matrix).
//
// THE THIRDS AND THE σ NEED NO CHANNEL: they are clock differences over the corner partition the
// ranking already has. Only the braking and coasting cells read ./channels.ts.

import { brakeTimeOn, projectOnLap, type BrakeEvent, type LapChannels } from './channels'
import type { Alignment, CornerAnalysis, LapArrays } from './corners'
import { interpAt } from './lag'
import { median, sigma } from './np'

export const BRAKE_APPROACH_M = 30.0   // coaching.BRAKE_APPROACH_M

export interface LapCells { brake: number[]; coast: number[]; apex: number[]; exit: number[] }

const at = (x: number, xp: ArrayLike<number>, fp: ArrayLike<number>) => interpAt(x, xp, fp, { j: 0 })

/** coaching._project_window: identity where the lap's total is the corner basis' own. */
function projectWindow(v: number[], totalRef: number, totalLap: number, align: Alignment): number[] {
  return totalRef > 0 && totalLap && totalLap !== totalRef ? projectOnLap(v, totalRef, totalLap, align) : v
}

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

/** coaching._brakes_owned_next_door. */
function ownedNextDoor(events: BrakeEvent[], windows: Array<[number, number]>, apexes: number[],
  dist: Float64Array, elapsed: Float64Array): Array<Map<number, [number, number]>> {
  const n = windows.length
  const away = windows.map(() => new Map<number, [number, number]>())
  if (n < 2 || !events.length) return away
  const lead: Array<[number, number]> = windows.map(([d0, d1]) => [d0 - BRAKE_APPROACH_M, d1])
  const onsets = events.map((e) => e.onsetDist)
  const owner = new Map<number, number>()
  cornerOnsets(lead, apexes, onsets).forEach((mine, k) => { for (const j of mine) owner.set(j, k) })
  const clock = dist.length >= 2 && elapsed.length >= 2
  for (let i = 0; i + 1 < n; i++) {
    const from = lead[i + 1][0], to = lead[i][1]
    if (!(from < to)) continue
    events.forEach((e, j) => {
      const release = clock ? at(e.onsetTime + e.duration, elapsed, dist) : onsets[j]
      if (release < from || onsets[j] > to) return
      let k = owner.get(j)
      if (k !== i && k !== i + 1) k = onsets[j] <= apexes[i] ? i : i + 1
      const [loser, part0]: [number, [number, number]] = k === i + 1 ? [i, [lead[i][0], from]] : [i + 1, [to, lead[i + 1][1]]]
      let part = part0
      const prev = away[loser].get(j)
      if (prev) part = [Math.max(prev[0], part[0]), Math.min(prev[1], part[1])]
      away[loser].set(j, part)
    })
  }
  return away
}

/** coaching._span_brake_time with the lap's brake_on (the Stats page's "on the brakes"). */
function spanBrakeTime(events: BrakeEvent[], lo: number, hi: number, L: LapArrays, on: Float64Array): number {
  return brakeTimeOn(L.elapsed, on, events, at(lo, L.d, L.elapsed), at(hi, L.d, L.elapsed))
}

/** One lap's four lever rows (Session._coaching_lap_inputs), or null where its stats do not cover
 *  every corner. `ch` absent (no channels) reads 0 for brake and coast, as the desktop's empty
 *  event list does. */
export function lapCells(ca: CornerAnalysis, id: number, L: LapArrays, ch: LapChannels | undefined): LapCells | null {
  const n = ca.list.length
  if ((ca.stats.get(id)?.length ?? 0) !== n || L.d.length < 2) return null
  const totalLap = L.d[L.d.length - 1]
  const align = ca.aligns.get(id) ?? null
  const windows: Array<[number, number]> = [], apexes: number[] = []
  for (const c of ca.list) {
    const [d0, d1] = projectWindow([c.enter, c.exit], ca.totalRef, totalLap, align)
    windows.push([d0, d1])
    apexes.push(projectWindow([c.apex, c.apex], ca.totalRef, totalLap, align)[0])
  }
  const brake: number[] = [], coast: number[] = []
  const events = ch?.events ?? [], on = ch?.on
  const away = ch ? ownedNextDoor(events, windows, apexes, L.d, L.elapsed) : windows.map(() => new Map())
  windows.forEach(([d0, d1], i) => {
    if (!on) { brake.push(0); coast.push(0); return }
    if (!away[i].size) brake.push(spanBrakeTime(events, d0 - BRAKE_APPROACH_M, d1, L, on))
    else {
      let t = spanBrakeTime(events.filter((_, j) => !away[i].has(j)), d0 - BRAKE_APPROACH_M, d1, L, on)
      for (const [j, [a, b]] of away[i]) if (b > a) t += spanBrakeTime([events[j]], a, b, L, on)
      brake.push(t)
    }
    let c = 0.0
    for (const s of ch!.coasts) if (s.endDist >= d0 && s.startDist <= d1) c += s.duration
    coast.push(c)
  })
  // corners.lap_corner_stats' apex and exit speed, in km/h as the desktop holds them (the m/s
  // stats ×3.6 would round differently): the corner partition's own projection.
  const kmh = Float64Array.from(L.v, (v) => v * 3.6)
  const interior = ca.list.flatMap((c) => [c.enter, c.exit])
  const proj = projectOnLap(interior, ca.totalRef, totalLap, align)
  const apex: number[] = [], exit: number[] = []
  ca.list.forEach((_, i) => {
    const d0 = proj[2 * i], d1 = proj[2 * i + 1]
    let j = -1
    for (let q = 0; q < L.d.length; q++) if (L.d[q] >= d0 && L.d[q] <= d1 && (j < 0 || kmh[q] < kmh[j])) j = q
    apex.push(j >= 0 ? kmh[j] : at((d0 + d1) / 2.0, L.d, kmh))
    exit.push(at(d1, L.d, kmh))
  })
  return { brake, coast, apex, exit }
}

/** Session.corner_consistency's σ per cid (consistency.corner_spreads: ddof=1 over the cells
 *  matched at both edges on the lap; a corner with fewer than 2 such cells has none). */
export function cornerSigmas(cids: number[], timesByLap: number[][]): Map<number, number> {
  const out = new Map<number, number>()
  cids.forEach((cid, k) => {
    const s = sigma(timesByLap.map((r) => r[k]).filter(Number.isFinite))
    if (s !== null) out.set(cid, s)
  })
  return out
}

/** np.linspace(a, b, 4). */
function edges4(a: number, b: number): number[] {
  const step = (b - a) / 3
  return [a, 1 * step + a, 2 * step + a, b]
}

const spanClock = (d: ArrayLike<number>, e: ArrayLike<number>, d0: number, d1: number) =>
  d1 > d0 ? at(d1, d, e) - at(d0, d, e) : 0.0

/** Session.phase_report's per-corner median (entry, apex, exit) Δt-vs-best triple over the clean
 *  laps but the best, a cell counted only where the lap and the best were matched at both edges. */
export function phaseReport(ca: CornerAnalysis, best: number, ids: number[], arrays: (id: number) => LapArrays,
  resolved: (id: number) => boolean[]): Map<number, [number, number, number]> {
  const out = new Map<number, [number, number, number]>()
  const B = arrays(best)
  if (B.d.length < 2) return out
  const bestTotal = B.d[B.d.length - 1]
  const bestAlign = ca.aligns.get(best) ?? null
  const bestThirds = ca.list.map((c) => {
    const [b0, b1] = projectWindow([c.enter, c.exit], ca.totalRef, bestTotal, bestAlign)
    const e = edges4(b0, b1)
    return [0, 1, 2].map((k) => spanClock(B.d, B.elapsed, e[k], e[k + 1]))
  })
  const bestRes = resolved(best)
  const rows: number[][][] = []
  for (const id of ids) {
    if (id === best) continue
    const L = arrays(id)
    if (L.d.length < 2) continue
    const total = L.d[L.d.length - 1], align = ca.aligns.get(id) ?? null, res = resolved(id)
    rows.push(ca.list.map((c, k) => {
      if (!(res[k] && bestRes[k])) return [NaN, NaN, NaN]
      if (!(c.exit > c.enter)) return [0, 0, 0]   // corner_phase_losses' _NO_PHASES
      const [l0, l1] = projectWindow([c.enter, c.exit], ca.totalRef, total, align)
      const e = edges4(l0, l1)
      return [0, 1, 2].map((q) => spanClock(L.d, L.elapsed, e[q], e[q + 1]) - bestThirds[k][q])
    }))
  }
  ca.list.forEach((c, k) => {
    const tri = rows.map((r) => r[k]).filter((t) => t.every(Number.isFinite))
    if (tri.length) out.set(c.cid, [median(tri.map((t) => t[0])), median(tri.map((t) => t[1])), median(tri.map((t) => t[2]))])
  })
  return out
}

