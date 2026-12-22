// WEB-65: the Stats page's STINTS section (stats_panel.StatsView._refresh_stints over
// SessionStats.stints → stats.stint_rows / split_stints / stint_gap_s), its cells as the desktop
// prints them in km/h (the default unit).
//
// A RUN is the clean laps between two breaks: a break wherever STINT_GAP_LAPS median laps' worth of
// the recording (never under STINT_GAP_MIN_S) between two clean laps was not analysed as a lap.
// Per run: Run · Laps · Best · Median · σ (s) · Lap time change/lap · Slowest point (the median of
// each lap's lowest speed) · its change/lap. σ prints from MIN_SPREAD_LAPS, both trends from
// TREND_MIN_LAPS (Theil–Sen over the lap ids, so a gap is a gap). The section is absent at one run
// — the ordinary recording — as on the desktop. NOT PORTED: the hovers (the Run cell's laps and
// time on track, the σ cell's "needs" line, the table's tooltip). No row click (the desktop has none).
// DOM-free: the view lays the rows out.

import { median, sigma } from './np'
import { fmtSigned, fmtTime, pyRound } from './statsTables'
import { speedCells, type Mph } from './mph'
import { pyFixed } from './ideal'

const DASH = '—'
export const STINT_GAP_LAPS = 3.0
export const STINT_GAP_MIN_S = 90.0
const TREND_MIN_LAPS = 6, MIN_SPREAD_LAPS = 3
const VMIN_STEADY_BAND = 0.15
export const STINT_COLUMNS = ['Run', 'Laps', 'Best', 'Median', 'σ (s)', 'Lap time change/lap', 'Slowest point',
  'Slowest point change/lap'] as const

/** The per-lap inputs, aligned: the clean laps (0-based ids, ascending), their times, telemetry
 *  windows (Session.lap_window: start, start + time) and lowest speed (km/h, null without one). */
export interface StintInput { ids: number[]; times: number[]; starts: number[]; ends: number[]; vmins: (number | null)[] }

export interface StintTable {
  heading: string
  mph?: { heading: string }
  rows: { cells: string[]; mph?: Mph; first: number; last: number
    /** WEB-79: [the run's span on track, the unanalysed seconds before it (null on the first)] (s),
     *  for its label's hover. */
    span: [number, number | null] }[]
  note: string
}

/** stats.theil_sen_slope(values, x): the median pairwise slope over the finite pairs. */
function theilSen(a: number[], x: number[]): number | null {
  const keep = a.map((v, k) => Number.isFinite(v) && Number.isFinite(x[k]))
  const av = a.filter((_, k) => keep[k]), xv = x.filter((_, k) => keep[k])
  if (av.length < 2) return null
  const s: number[] = []
  for (let i = 0; i < av.length; i++) for (let j = i + 1; j < av.length; j++) {
    const dx = xv[j]! - xv[i]!
    if (dx !== 0) s.push((av[j]! - av[i]!) / dx)
  }
  return s.length ? median(s) : null
}

/** stats.stint_gap_s */
export function stintGapS(times: number[]): number {
  const a = times.filter((t) => Number.isFinite(t) && t > 0)
  return a.length ? Math.max(STINT_GAP_MIN_S, STINT_GAP_LAPS * median(a)) : STINT_GAP_MIN_S
}

/** _signal.fmt_hms: m:ss, or h:mm:ss from an hour up (Python's round: half to even). */
export function fmtHms(seconds: number): string {
  const s = Math.max(pyRound(seconds, 0), 0)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  const p2 = (v: number) => String(v).padStart(2, '0')
  return h ? `${h}:${p2(m)}:${p2(sec)}` : `${m}:${p2(sec)}`
}

interface Stint { index: number; ids: number[]; span: [number, number | null]; best: number; median: number; sigma: number | null
  trend: number | null; vminMedian: number | null; vminTrend: number | null }

/** stats.stint_rows (split_stints inside) */
export function stints(p: StintInput, gapS = stintGapS(p.times)): Stint[] {
  if (!p.ids.length) return []
  const runs: number[][] = []   // positions into p
  for (let k = 0; k < p.ids.length; k++) {
    const gap = k === 0 ? null : p.starts[k]! - p.ends[k - 1]!
    if (runs.length && (gap === null || gap < gapS)) runs[runs.length - 1]!.push(k)
    else runs.push([k])
  }
  return runs.map((ks, n) => {
    const ids = ks.map((k) => p.ids[k]!), t = ks.map((k) => p.times[k]!)
    const start = p.starts[ks[0]!]!, end = p.ends[ks[ks.length - 1]!]!
    const prev = n ? runs[n - 1]! : null
    const v = ks.map((k) => p.vmins[k] ?? NaN)
    const fin = v.filter(Number.isFinite)
    const long = ids.length >= TREND_MIN_LAPS
    return { index: n + 1, ids, span: [end - start, prev ? start - p.ends[prev[prev.length - 1]!]! : null] as [number, number | null], best: Math.min(...t), median: median(t), sigma: sigma(t),
      trend: long ? theilSen(t, ids) : null,
      vminMedian: fin.length ? median(fin) : null,
      vminTrend: fin.length && long ? theilSen(v, ids) : null }
  })
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** StatsView._refresh_stints' texts; null at one run or none (the section is hidden). */
export function stintTable(p: StintInput): StintTable | null {
  const rows = stints(p)
  if (rows.length <= 1) return null
  return {
    heading: 'STINTS · speeds in km/h', mph: { heading: 'STINTS · speeds in mph' },
    rows: rows.map((s) => {
      const sig = s.ids.length >= MIN_SPREAD_LAPS ? s.sigma : null
      const [low, mph] = speedCells(6, [s.vminMedian])
      // the steady band is judged in km/h, whichever unit is printed
      const [slope, slopeMph] = speedCells(7, [s.vminTrend], (v) => (Math.abs(s.vminTrend!) < VMIN_STEADY_BAND ? '0.00' : fmtSigned(v, 2)))
      return { mph: { ...mph, ...slopeMph }, first: s.ids[0]! + 1, last: s.ids[s.ids.length - 1]! + 1, span: s.span, cells: [
        `R${s.index}`, String(s.ids.length), fmtTime(s.best), fmtTime(s.median),
        sig === null ? DASH : pyFixed(sig, 2),
        s.trend === null ? DASH : `${fmtSigned(s.trend, 2)} s/lap`,
        ...low, ...slope] }
    }),
    note: 'Over the clean laps only — ' + rows.map((s) => `R${s.index} ${plural(s.ids.length, 'lap')}`).join(' · ') +
      `. A run breaks at ${fmtHms(stintGapS(p.times))} of unanalysed recording; the trends are suppressed under ` +
      `${TREND_MIN_LAPS} laps.`,
  }
}
