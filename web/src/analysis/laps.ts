// Which laps count (studio/_signal.py _classify_laps) and which are clean (studio/session.py
// lap_has_dropout + gapfill.find_gaps), over the WASM core's segmentation.
//
// VALID (the desktop's `valid_lap_ids`): at least MIN_LAP_SAMPLES points and MIN_LAP_TIME s, then
//   1. closed: its finish crossing within MAX_LAP_GAP_M of its start and turned at most
//      MAX_LAP_TURN_DEG (before the medians, so a piece never sets them);
//   2. time within [0.5, 1.6] x the median lap time, distance within [0.9, 1.1] x the median
//      distance of those;
//   3. no stretch of MAX_STOPPED_S or more under STOPPED_KMH.
// CLEAN (WEB-PLAN §4): valid, and no GPS dropout its time can feel — an interior gap over
// GAP_TIME_S, or a hole the smoother cannot close at its line (two or more fixes missing within
// LINE_HOLE_REACH_FIXES periods of a crossing, or the trace's own end within SMOOTH_REACH_FIXES).
// And (WEB-30, ./corners.ts) it did not leave the line the other laps drive (corners.py's
// corridor). The desktop's third exclusion, a lap timed across a missing chapter, needs the
// chapter file names, which RawTelemetry does not carry: not ported.

import type { Columns, Laps } from '../core/index'
import { median } from './np'
import { otherWay } from './alike'
import { rounds } from './sky'
import { MISSING_FIX_PERIODS, SMOOTH_WINDOW } from './signal'

export const MIN_LAP_TIME = 5.0
export const MIN_LAP_SAMPLES = 20
export const LAP_BAND_LO = 0.5, LAP_BAND_HI = 1.6
export const LAP_DIST_BAND_LO = 0.9, LAP_DIST_BAND_HI = 1.1
export const STOPPED_KMH = 10.0
export const MAX_STOPPED_S = 3.0
export const MAX_LAP_GAP_M = 15.0
export const MAX_LAP_TURN_DEG = 120.0
export const GAP_TIME_S = 0.35
export const SMOOTH_REACH_FIXES = (SMOOTH_WINDOW >> 1) + 1
export const LINE_HOLE_PERIODS = 2.5
export const LINE_HOLE_REACH_FIXES = 3

export type Exclusion = 'open' | 'band' | 'stopped' | 'hand' | 'way'

/** _signal._lap_closure: (gap m, turn deg) between a lap's two crossings. */
export function lapClosure(xs: Float64Array, ys: Float64Array): [number, number] {
  const n = Math.min(xs.length, ys.length)
  if (n < 3) return [0, 0]
  const gap = Math.hypot(xs[n - 1] - xs[0], ys[n - 1] - ys[0])
  const ax = xs[1] - xs[0], ay = ys[1] - ys[0]
  const bx = xs[n - 1] - xs[n - 2], by = ys[n - 1] - ys[n - 2]
  const na = Math.hypot(ax, ay), nb = Math.hypot(bx, by)
  if (na === 0 || nb === 0) return [gap, 0]
  const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (na * nb)))
  return [gap, Math.acos(cos) * 180 / Math.PI]
}

function isOpen(c: Columns): boolean {
  const [gap, turn] = lapClosure(c.x, c.y)
  return gap > MAX_LAP_GAP_M || turn > MAX_LAP_TURN_DEG
}

/** _signal._longest_stopped_s: the longest contiguous stretch under `kmh`, in seconds. */
export function longestStoppedS(t: Float64Array, v: Float64Array, kmh = STOPPED_KMH): number {
  const n = Math.min(t.length, v.length)
  if (n < 2) return 0
  let best = 0, start = -1, any = false
  for (let i = 0; i <= n; i++) {
    const slow = i < n && v[i] * 3.6 < kmh
    if (slow) { any = true; if (start < 0) start = i }
    else if (start >= 0) { best = Math.max(best, t[i - 1] - t[start]); start = -1 }
  }
  return any ? best : 0
}

/** _signal._classify_laps: the valid ids, and why each other substantial lap is out. SRV-100: `out` as in Session.out; what the others are held against stays as it is without it. */
export function classifyLaps(laps: Laps, out: readonly number[] = []): { valid: number[]; reasons: Map<number, Exclusion> } {
  const reasons = new Map<number, Exclusion>()
  const count = laps.lapCount
  const info = laps.laps()
  let basic: number[] = []
  for (let i = 0; i < count; i++) {
    if (info[i].sampleCount >= MIN_LAP_SAMPLES && info[i].timeS >= MIN_LAP_TIME) basic.push(i)
  }
  if (!basic.length) return { valid: [], reasons }
  const cols = new Map<number, Columns>()
  const closed: number[] = []
  for (const i of basic) {
    const c = laps.lapColumns(i)
    cols.set(i, c)
    if (isOpen(c)) reasons.set(i, 'open')
    // SRV-100: several rounds in one, GPS having missed the line each time: before the medians, or where all are such one of them is the best lap.
    else if (rounds(c) > 1) reasons.set(i, 'band')
    else closed.push(i)
  }
  basic = closed
  if (!basic.length) return { valid: [], reasons }
  const med = median(basic.map((i) => info[i].timeS))
  const lo = LAP_BAND_LO * med, hi = LAP_BAND_HI * med
  const timed = basic.filter((i) => lo <= info[i].timeS && info[i].timeS <= hi)
  let banded = timed
  if (timed.length) {
    const finite = timed.map((i) => info[i].distanceM).filter((d) => Number.isFinite(d) && d > 0)
    if (finite.length) {
      const medD = median(finite)
      const loD = LAP_DIST_BAND_LO * medD, hiD = LAP_DIST_BAND_HI * medD
      banded = timed.filter((i) => {
        const d = info[i].distanceM
        return Number.isFinite(d) && d > 0 && loD <= d && d <= hiD
      })
    }
  }
  const stopped = (i: number) => {
    const c = cols.get(i)!
    return longestStoppedS(c.t, c.fullSpeed) >= MAX_STOPPED_S
  }
  const keptBand = new Set(banded)
  for (const i of basic) if (!keptBand.has(i)) reasons.set(i, stopped(i) ? 'stopped' : 'band')
  const valid: number[] = []
  for (const i of banded) {
    if (stopped(i)) reasons.set(i, 'stopped')
    else if (out.some((t) => t > info[i].startT && t < info[i].endT)) reasons.set(i, 'hand')
    else valid.push(i)
  }
  // SRV-103: a circuit driven both ways round is two, and one lap of it is no better or worse than one of the other.
  const back = new Set(otherWay(valid, (i) => cols.get(i)!))
  for (const i of back) reasons.set(i, 'way')
  return { valid: back.size ? valid.filter((i) => !back.has(i)) : valid, reasons }
}

/** _signal._band_lap_ids */
export function bandLapIds(laps: Laps): number[] {
  return classifyLaps(laps).valid
}

/** gapfill.find_gaps, reduced to "is there one": a step over `gapS` between consecutive points. */
export function hasGap(t: Float64Array, gapS = GAP_TIME_S): boolean {
  if (t.length < 3) return false
  for (let i = 0; i + 1 < t.length; i++) if (t[i + 1] - t[i] > gapS) return true
  return false
}

/** Session._missing_fix_steps: every step of the trace long enough to have a fix missing inside
 *  it, plus the trace's two ends as steps to and from infinity; and the median period. */
export interface Steps { t0: Float64Array; t1: Float64Array; period: number }

export function missingFixSteps(t: Float64Array): Steps {
  const n = t.length
  const dt = new Float64Array(Math.max(0, n - 1))
  for (let i = 0; i + 1 < n; i++) dt[i] = t[i + 1] - t[i]
  const period = dt.length ? median(dt) : 0
  if (!(period > 0)) return { t0: new Float64Array(0), t1: new Float64Array(0), period: 0 }
  const t0 = [-Infinity], t1 = [t[0]]
  for (let i = 0; i < dt.length; i++) {
    if (dt[i] >= MISSING_FIX_PERIODS * period) { t0.push(t[i]); t1.push(t[i + 1]) }
  }
  t0.push(t[n - 1]); t1.push(Infinity)
  return { t0: Float64Array.from(t0), t1: Float64Array.from(t1), period }
}

/** Session.lap_has_dropout over one lap's point times (crossings first and last). */
export function lapHasDropout(times: Float64Array, steps: Steps): boolean {
  return holeAtLine(times, steps) || hasGap(times)
}

/** WEB-68, Session.lap_dropout_kinds: [a hole at a crossing (DROPOUT_AT_LINE), a gap inside the
 *  lap (DROPOUT_IN_LAP)] — what the GPS-quality lap vote words. A gap that is both is inside (WEB-154). */
export function lapDropoutKinds(times: Float64Array, steps: Steps): [boolean, boolean] {
  return [holeAtLine(times, steps, true), hasGap(times)]
}

function holeAtLine(times: Float64Array, steps: Steps, notInside = false): boolean {
  const { t0, t1, period } = steps
  if (t0.length && times.length >= 2) {
    for (const c of [times[0], times[times.length - 1]]) {
      for (let k = 0; k < t0.length; k++) {
        const end = !Number.isFinite(t0[k]) || !Number.isFinite(t1[k])
        const reach = (end ? SMOOTH_REACH_FIXES : LINE_HOLE_REACH_FIXES) * period
        const closes = !end && t1[k] - t0[k] < LINE_HOLE_PERIODS * period
        if (t1[k] > c - reach && t0[k] < c + reach && !closes
          && !(notInside && t0[k] >= times[0] && t1[k] <= times[times.length - 1] && t1[k] - t0[k] > GAP_TIME_S)) return true
      }
    }
  }
  return false
}
