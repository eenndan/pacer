// WEB-161: what the desktop's Laps table does beyond its cells (studio/lap_table.py), DOM-free: the sort, the Δbest bar with its
// words, the ★ a tied lap wears, and the strip of the laps left out. Held to the real LapTable by check.mjs
// (fixtures/lap_table.json, dump_lap_table.py). Drawn by app/LapPlus.tsx.

import type { Lap, Session } from '../contracts'
import { pyFixed } from './ideal'
import { warnTip } from './warnTip'

const NaN_ = Number.NaN
/** _signal.printed_ms: the whole milliseconds the Time column prints. */
export const printedMs = (s: number): number => Math.round(Number(pyFixed(s, 3)) * 1000)
const provisional = (s: Session): boolean => s.track.provisional || s.summary.fastestN === null

/** _fill_delta: each valid lap's gap to the best (s); none while timing is provisional. */
export function gaps(s: Session): Map<number, number> {
  const best = s.laps.find((l) => l.n === s.summary.fastestN)
  if (provisional(s) || !best) return new Map()
  const ref = printedMs(best.timeS)
  return new Map(s.laps.filter((l) => l.valid).map((l) => [l.n, (printedMs(l.timeS) - ref) / 1000]))
}

// ---- the sort -------------------------------------------------------------------------------------------

export const LAP = 0, TIME = 1, DELTA = 2, SPLIT = 3
/** WEB-223: the two columns shown on request; far past any split's. */
export const DIST = 100, ENTRY = 101
/** The number column `col` sorts lap `l` by; NaN is a blank, which is last both ways. */
function keyOf(s: Session, col: number): (l: Lap) => number {
  if (col === LAP) return (l) => l.n
  if (col === TIME) return (l) => l.timeS
  if (col === DELTA) { const g = gaps(s); return (l) => g.get(l.n) ?? NaN_ }
  if (col === DIST) return (l) => l.distanceM
  if (col === ENTRY) return (l) => s.lapEdges?.[4 * s.laps.indexOf(l) + 2] ?? NaN_
  const S = s.stats?.lapS, k = col - SPLIT
  return (l) => S?.raw?.[l.n]?.[k] ?? Number.parseFloat(S?.byN[l.n]?.[k] ?? '')
}
/** `rows` by column `col`; equal ones stay as they were. */
export function sorted(s: Session, rows: readonly Lap[], col: number, down: boolean): Lap[] {
  const key = keyOf(s, col)
  return rows.map((l): [Lap, number] => [l, key(l)])
    .sort(([, a], [, b]) => (Number.isNaN(a) || Number.isNaN(b) ? Number(Number.isNaN(a)) - Number(Number.isNaN(b)) : down ? b - a : a - b)).map(([l]) => l)
}

// ---- the Δbest bar -------------------------------------------------------------------------------------

const PB_PRECISION_S = 0.07, DELTA_FENCE_K = 1.5, DELTA_FENCE_MIN = 4
/** delta_bar_scale: the gap a full bar stands for, the slowest clean lap inside Tukey's upper fence. */
export function barScale(all: readonly number[]): number | null {
  const pos = all.filter((g) => Number.isFinite(g) && g >= 0).sort((a, b) => a - b), last = pos.at(-1)
  if (!last) return null
  if (pos.length < DELTA_FENCE_MIN) return last
  // statistics.quantiles(n=4, method="inclusive")
  const q = (i: number): number => { const m = pos.length - 1, j = Math.floor(i * m / 4), d = i * m - 4 * j; return d ? (pos[j]! * (4 - d) + pos[j + 1]! * d) / 4 : pos[j]! }
  const q3 = q(3), fence = q3 + DELTA_FENCE_K * (q3 - q(1))
  return pos.filter((g) => g <= fence).at(-1) || last
}
export type Tone = 'behind' | 'level' | 'flagged'
/** The gap in words, and what the cell cannot print (delta_tip). */
export function deltaTip(gap: number, clipped: boolean): string {
  const abs = pyFixed(Math.abs(gap), 3)
  if (gap < 0) return `${Number(abs) ? '−' : ''}${abs} s: quicker than the best lap, which this one cannot be (its ⚠ GPS dropout keeps it out of the bests).`
  return `${abs} s slower than the best lap.` +
    (gap < PB_PRECISION_S ? ' Within timing precision (under 0.07 s apart): level with the best as far as the timing can tell.' : '') +
    (clipped ? " Bar clipped: this lap is far outside the session's spread." : '')
}
export const PROVISIONAL_TIP = 'Provisional timing — see the map to set the start/finish line.'
/** Why a lap's numbers are in doubt, '' where they are not: the one note its cells hover (_apply_highlights). */
export const doubt = (s: Session, l: Lap): string => (!l.clean ? warnTip(l.n, s) : s.track.provisional ? PROVISIONAL_TIP : s.stats?.tiles?.tip?.mute ?? '')

export interface DeltaCell { bar: [share: number, clipped: boolean, tone: Tone] | null; tip: string }
/** Per lap number, the Δbest cell's bar and hover. */
export function deltaCells(s: Session): Map<number, DeltaCell> {
  const g = gaps(s), laps = s.laps.filter((l) => l.valid), clean = laps.flatMap((l) => (l.clean && g.has(l.n) ? g.get(l.n)! : []))
  const scale = barScale(clean.length ? clean : [...g.values()])
  return new Map(laps.map((l): [number, DeltaCell] => {
    const gap = g.get(l.n), why = doubt(s, l)
    if (gap === undefined || gap <= 0 || !scale) return [l.n, { bar: null, tip: why || (gap !== undefined && gap < 0 ? deltaTip(gap, false) : '') }]
    const clipped = gap > scale * (1 + 1e-9)
    return [l.n, { bar: [Math.min(gap / scale, 1), clipped, !l.clean ? 'flagged' : gap < PB_PRECISION_S ? 'level' : 'behind'], tip: why || deltaTip(gap, clipped) }]
  }))
}
/** The columns' hovers (_lap_col_tips); the Lap column's names the web's own marks. */
export const HEAD_TIPS = [
  'Lap number (★ session best · dropout, off line or chapter gap: kept out of the bests · ▼ C5 on a slow lap: the corner marked ▼ against your typical pass (CORNERS BY LAP); hover it for the note)',
  'Lap time, measured between start/finish crossings',
  "Gap to the session's best lap (seconds; the best lap reads —). The bar's full width is the slowest counted lap that is not an outlier — a slower lap's bar ends in a break mark. A gap under 0.07 s is inside timing precision, so it is not coloured as a difference. A ⚠ lap is not counted in your bests, so its gap stays neutral: never a gain or a loss. Blank while timing is provisional: there is no best lap to measure from until the start/finish line is confirmed.",
]
export const headTip = (col: number): string => col === DIST ? "The lap's length on its own odometer, line to line" : col === ENTRY ? 'Speed over the start/finish line as the lap begins'
  : HEAD_TIPS[col] ?? splitTip(col - 2)
export const splitTip = (i: number): string => `Sector ${i} split (s) — time between this lap's sector lines. ★ Session best — no lap crossed this sector quicker.`

// ---- the ★ ----------------------------------------------------------------------------------------------

/** A lap's ★ in words (star_tip), with its note of doubt under it; '' for a lap without one. */
export function starTip(s: Session, l: Lap): string {
  const best = s.summary.fastestN
  // a ⚠ lap printing the best's time is left out, as it is of the bests, unless every lap is one
  if (provisional(s) || gaps(s).get(l.n) !== 0 || (!l.clean && l.n !== best && s.laps.some((x) => x.clean))) return ''
  return [l.n === best ? '★ Session best — the fastest complete lap in this recording.'
    : `★ Level with the best lap (lap ${best}) at the printed time — the same time as the best lap's, to the millisecond shown. Δbest is measured from lap ${best}.`, l.clean ? '' : warnTip(l.n, s)].filter(Boolean).join('\n')
}

// ---- the laps left out -----------------------------------------------------------------------------------

const MIN_LAP_TIME = 5, WARN_RATIO = 0.2, WARN_MIN = 3
const EXCLUDED_TIP = "These laps were left out of your times, bests and coaching, and each one says why: it doesn't end where it started (the start/finish line also reaches another part of the track, so a lap is cut into pieces), its distance is off this session's median lap (usually a mis-segmented start/finish crossing, an out-lap, or an in-lap), or the kart stopped during it. If a real lap was dropped, drag the start/finish line on the map."
const BRIEF_TIP = 'These start/finish crossings came too close together to be a lap (under 5 s or 20 GPS fixes apart), as when the GPS fix jumps back and forth across the line while the kart stands on it. They time nothing.'
const mid = (v: number[]): string => { const a = v.sort((x, y) => x - y), k = a.length >> 1; return pyFixed(a.length % 2 ? a[k]! : (a[k - 1]! + a[k]!) / 2, 0) }
const clock = (s: number): string => { const ms = printedMs(s), m = Math.floor(ms / 60000); return `${m}:${((ms - 60000 * m) / 1000).toFixed(3).padStart(6, '0')}` }
export interface Strip { head: string; warn: boolean; note: string; tip: string; laps: string[] }
/** The strip under the rows (_refresh_excluded); null with nothing to say. A recording kept before its reasons were lists its laps without. */
export function excludedStrip(s: Session): Strip | null {
  const kept = s.laps.filter((l) => l.valid)
  const out = s.stats?.lapsTbl?.excl ?? s.laps.flatMap((l): [number, number, number, string][] => (!l.valid && l.timeS >= MIN_LAP_TIME ? [[l.n, l.timeS, l.distanceM, '']] : []))
  const n = out.length, found = kept.length + n, brief = Math.max(0, s.laps.length - found)
  const crossings = brief ? `${brief} other start/finish crossing${brief === 1 ? ' was' : 's were'} too brief to count as a lap.` : ''
  if (!n) return brief ? { head: '', warn: false, note: crossings, tip: BRIEF_TIP, laps: [] } : null
  // Those the driver left out say nothing of the line.
  const by = s.laps.filter((l) => l.hand || l.back).length, warn = n - by >= WARN_MIN && (n - by) / found > WARN_RATIO
  return { warn, tip: n > by ? EXCLUDED_TIP : s.laps.some((l) => l.back) ? 'You drove these laps the other way round, or left them out: they are in none of your times, bests and coaching.' : 'You left these laps out of your times, bests and coaching. Open the list to count one again.', head: `${n} excluded of ${found} lap${found === 1 ? '' : 's'} found${warn ? ` (${pyFixed(100 * n / found, 0)}%)` : ''}`,
    note: !warn ? crossings : [kept.length ? `Counted laps run ~${mid(kept.map((l) => l.distanceM))} m; these run ~${mid(out.map((r) => r[2]))} m.` : '', crossings,
      'If a real lap was dropped, drag the start/finish line on the map.'].filter(Boolean).join(' '),
    laps: out.map(([k, t, d, why]) => `Lap ${k} — ${clock(t)} · ${pyFixed(d, 0)} m${why ? ` · ${why}` : ''}`) }
}
