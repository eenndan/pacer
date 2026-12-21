// WEB-71: the desktop's per-second GPS QUALITY strip (studio/data_quality.py QualityTimeline, built
// by build_quality_timeline in load.load_recording from every RAW fix — before the gate drops the
// rejected ones and before the cleaner trims the lead-in — on the naive media clock, over the
// chapters' VIDEO durations), and what reads it:
//
//   * the g-meter's partial-GPS switch (Session._build_gmeter): the share of the footage whose
//     seconds are NO_FIX or POOR, and the strip's span (`noFixShare`, gmeter.ts GpsCoverage);
//   * DATA TRUST's "GPS quality over time" row (stats_trust.TrustSection.refresh): the strip with
//     the lap ⚠'s own dropout holes put in (Session.quality_timeline, QualityTimeline.with_holes),
//     its verdict(), and the valid laps each inheriting the worst second of its window
//     (Session.lap_quality).
//
// The strip is graded in the worker when the fixes are read (one pass, ≤ 7 200 cells); the row is
// built with the late message. WEB-82: the holed strip also rides the late message as `QualityBar`
// (Session.stats.qbar), which the video chunk draws under the seek bar (video/qualityBar.ts). DOM-free.

import { pyFixed } from './ideal'
import { fmtHms } from './statsTiles'
import { qualityOk, type Fixes } from './signal'
import { GAP_TIME_S, LINE_HOLE_PERIODS, LINE_HOLE_REACH_FIXES, SMOOTH_REACH_FIXES, type Steps } from './laps'

export const NO_FIX = 0, POOR = 1, MODERATE = 2, GOOD = 3, UNREPORTED = 4
const DOP_GOOD_MAX = 5.0, CELL_S = 1.0, MAX_CELLS = 7200
const LABEL = ['no fix', 'poor', 'moderate']
const UNREPORTED_MEANING = 'this camera writes no per-sample GPS quality — the GPS5-era stream carries ' +
  'neither a fix type nor a DOP, so there is nothing to grade'

export interface Strip {
  cellS: number; cls: Int8Array; n: Int32Array; reports: boolean
  /** WEB-82: per cell the fixes the gate rejected, and the worst DOP it kept (NaN: none kept). */
  drop: Int32Array; dop: Float64Array
  /** with_holes: the merged (t0, t1) media-clock holes, and the classes before them. */
  holes: [number, number][]; graded: Int8Array | null
}

const EMPTY: Strip = { cellS: CELL_S, cls: new Int8Array(0), n: new Int32Array(0), reports: false, holes: [], graded: null,
  drop: new Int32Array(0), dop: new Float64Array(0) }

/** build_quality_timeline over the raw fixes (`f.naive` the media clock; the gate's own verdict). */
export function buildStrip(f: Fixes, spanS: number): Strip {
  const t = f.naive, m = t.length
  const span = Number.isFinite(spanS) && spanS > 0 ? spanS : m ? t[m - 1] : 0
  if (!(span > 0)) return EMPTY
  const cell = Math.max(CELL_S, span / MAX_CELLS)
  const nc = Math.max(Math.ceil(span / cell), 1)
  const n = new Int32Array(nc), drop = new Int32Array(nc), dop = new Float64Array(nc).fill(-Infinity)
  const cls = new Int8Array(nc)
  let reports = false
  for (let i = 0; i < m; i++) {
    // astype(int64) then clip: a fix a hair past the span lands in the end cell (NaN → cell 0)
    const k = Math.min(Math.max(Math.trunc(t[i] / cell) || 0, 0), nc - 1)
    n[k]++
    const rej = !qualityOk(f, i)
    if (rej) drop[k]++
    const d = f.dop[i]
    if (Number.isFinite(d) && d > 0) {
      reports = true
      // the float64 the desktop holds: GPS9 writes the DOP in hundredths, the web reads float32
      if (!rej && d > dop[k]) dop[k] = Math.round(d * 100) / 100
    }
  }
  for (let k = 0; k < nc; k++) {
    if (!n[k]) continue
    if (!reports) { cls[k] = UNREPORTED; continue }
    cls[k] = drop[k] >= n[k] ? POOR : dop[k] > DOP_GOOD_MAX || drop[k] > 0 ? MODERATE : GOOD
  }
  for (let k = 0; k < nc; k++) if (dop[k] === -Infinity) dop[k] = NaN
  return { cellS: cell, cls, n, reports, holes: [], graded: null, drop, dop }
}

const spanOf = (s: Strip) => s.cls.length * s.cellS

/** Session._build_gmeter's `no_fix`: the share of cells NO_FIX or POOR, and the strip's span;
 *  null with no strip (the g-meter then judges off its own trace). */
export function noFixShare(s: Strip): { share: number; spanS: number } | null {
  if (!s.cls.length) return null
  let k = 0
  for (const c of s.cls) if (c <= POOR) k++
  return { share: k / s.cls.length, spanS: spanOf(s) }
}

/** QualityTimeline._bounds: the half-open cell range over [t0, t1], never empty. */
function bounds(s: Strip, t0: number, t1: number): [number, number] {
  const n = s.cls.length
  if (!n) return [0, 0]
  if (t1 < t0) [t0, t1] = [t1, t0]
  const i0 = Math.min(Math.max(Math.floor(t0 / s.cellS), 0), n - 1)
  const i1 = Math.min(Math.max(Math.ceil(t1 / s.cellS), i0 + 1), n)
  return [i0, i1]
}

/** QualityTimeline.worst_between */
export function worstBetween(s: Strip, t0: number, t1: number): number | null {
  const [i0, i1] = bounds(s, t0, t1)
  if (i1 <= i0) return null
  let w = Infinity
  for (let i = i0; i < i1; i++) if (s.cls[i] < w) w = s.cls[i]
  return w
}

/** QualityTimeline.with_holes: every GOOD / MODERATE cell a hole touches graded NO_FIX. */
export function withHoles(s: Strip, spans: [number, number][]): Strip {
  if (!s.reports || !s.cls.length) return s
  const span = spanOf(s), cls = s.cls.slice(), holes: [number, number][] = []
  const clipped = spans.map(([a, b]) => [Math.max(a, 0), Math.min(b, span)] as [number, number])
    .sort((p, q) => p[0] - q[0] || p[1] - q[1])
  for (const [t0, t1] of clipped) {
    if (t1 <= t0) continue
    const last = holes[holes.length - 1]
    if (last && t0 <= last[1]) last[1] = Math.max(last[1], t1)
    else holes.push([t0, t1])
    const [i0, i1] = bounds(s, t0, t1)
    for (let i = i0; i < i1; i++) if (cls[i] === GOOD || cls[i] === MODERATE) cls[i] = NO_FIX
  }
  return holes.length ? { ...s, cls, holes, graded: s.cls } : s
}

/** QualityTimeline.verdict: [lead, words, rest, tone]. */
export function stripVerdict(s: Strip): [string, string, string, 'good' | 'caution' | 'bad' | 'neutral'] {
  const nc = s.cls.length
  if (!nc) return ['', '', '', 'neutral']
  const span = spanOf(s)
  if (!s.reports) {
    let fixes = 0
    for (const v of s.n) fixes += v
    if (!fixes) return ['', 'No GPS fix arrived', ` in the whole ${pyFixed(span, 0)} s of this recording — the camera wrote no usable GPS stream`, 'bad']
    return ['', '', `GPS quality not graded over ${pyFixed(span, 0)} s — ${UNREPORTED_MEANING}`, 'neutral']
  }
  // make_up(): the seconds as the fixes graded them, a second wholly inside a hole counted there
  const graded = (s.graded ?? s.cls).slice(), count = [0, 0, 0]
  for (let i = 0; i < nc; i++) {
    const a = i * s.cellS
    if (graded[i] === NO_FIX && s.holes.some(([h0, h1]) => a >= h0 && a + s.cellS <= h1)) graded[i] = GOOD
    if (graded[i] <= MODERATE) count[graded[i]]++
  }
  const parts = [0, 1, 2].filter((c) => count[c]).map((c) => `${pyFixed(count[c] * s.cellS, 0)} s ${LABEL[c]}`)
  if (s.holes.length) {
    let sum = 0
    for (const [a, b] of s.holes) sum += b - a
    const secs = Math.floor(sum + 0.5), k = s.holes.length
    parts.unshift(`${k} dropout${k === 1 ? '' : 's'} (${secs ? `${secs} s` : 'under 1 s'})`)
  }
  const hms = fmtHms(span)
  if (!parts.length) return ['', 'GPS quality good', ` over all ${hms} of the footage`, 'good']
  return [`GPS quality over ${hms} of footage: `, parts.join(', '), ', the rest good', 'caution']
}

/** Session._dropout_kinds_of, the spans only (sorted, de-duplicated): the holes at a crossing the
 *  smoother cannot close, and every interior gap over GAP_TIME_S (gapfill.find_gaps). */
export function lapDropoutSpans(times: ArrayLike<number>, steps: Steps): [number, number][] {
  const keys = new Map<string, [number, number]>()
  const add = (a: number, b: number) => keys.set(`${a},${b}`, [a, b])
  const { t0, t1, period } = steps, n = times.length
  if (t0.length && n >= 2) {
    for (const c of [times[0], times[n - 1]]) {
      for (let k = 0; k < t0.length; k++) {
        const end = !Number.isFinite(t0[k]) || !Number.isFinite(t1[k])
        const reach = (end ? SMOOTH_REACH_FIXES : LINE_HOLE_REACH_FIXES) * period
        const closes = !end && t1[k] - t0[k] < LINE_HOLE_PERIODS * period
        if (t1[k] > c - reach && t0[k] < c + reach && !closes) {
          add(Number.isFinite(t0[k]) ? t0[k] : c - reach, Number.isFinite(t1[k]) ? t1[k] : c + reach)
        }
      }
    }
  }
  if (n >= 3) for (let i = 0; i + 1 < n; i++) if (times[i + 1] - times[i] > GAP_TIME_S) add(times[i], times[i + 1])
  return [...keys.values()]
}

/** What DATA TRUST's row reads off the strip: its verdict, whether it has holes, and how many valid
 *  laps inherit a class below good (`degraded`) or at most POOR (`holed`). */
export interface StripRow { lead: string; words: string; rest: string; tone: 'good' | 'caution' | 'bad' | 'neutral'; holes: boolean; degraded: number; holed: number }

/** Session.quality_timeline + lap_quality over the valid laps' telemetry windows (by label). */
export function stripRow(raw: Strip, holeSpans: [number, number][], windows: [number, number][]): StripRow | null {
  if (!raw.cls.length) return null
  const s = withHoles(raw, holeSpans)
  let degraded = 0, holed = 0
  for (const [a, b] of windows) {
    const q = worstBetween(s, a, b)
    if (q !== null && q < GOOD) { degraded++; if (q <= POOR) holed++ }
  }
  const [lead, words, rest, tone] = stripVerdict(s)
  return { lead, words, rest, tone, holes: s.holes.length > 0, degraded, holed }
}

/** WEB-82: what the quality bar under the seek bar draws and hovers (video_view._QualityStrip on
 *  Session.quality_timeline): the HOLED strip's cells and the verdict its resting tooltip ends with. */
export interface QualityBar {
  cellS: number; cls: Int8Array; n: Int32Array; drop: Int32Array; dop: Float64Array; reports: boolean; summary: string
}
export function qualityBar(raw: Strip, holeSpans: [number, number][]): QualityBar | null {
  if (!raw.cls.length) return null
  const s = withHoles(raw, holeSpans)
  return { cellS: s.cellS, cls: s.cls, n: s.n, drop: s.drop, dop: s.dop, reports: s.reports, summary: stripVerdict(s).slice(0, 3).join('') }
}
