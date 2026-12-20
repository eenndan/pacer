// WEB-79: the Stats tables' per-cell hovers, in the desktop's words — PER LAP's ⚠ lap and demoted
// Time cells (stats_panel._refresh_lap_table), CORNERS BY LAP's corner cells and lap time
// (_refresh_corner_grid), STINTS' run label and σ (_refresh_stints) and the IDEAL LAP rows
// (stats_ideal.IdealSection.refresh). A THIRD lazy chunk (statsHoverCells.js), fetched by the
// controller the first time a cell is hovered, focused or tapped; every text is built then, for that
// one cell, off what the page already prints plus Session.stats.cellTip (the figures only the worker
// has). Each is held string-equal to the real widget's item toolTip() by dump_hovers.py →
// fixtures/hovers.json → check.mjs, every cell of every session's covered table.
//
// A cell is addressed as the page lays it out: (table key, body row, cell in the row — the row
// header is cell 0), the same index the desktop's QTableWidget item has.

import type { Session } from '../contracts'
import { pyFixed } from './ideal'

const DASH = '—'
const PROV = 'Provisional timing — see the map to set the start/finish line.'
const DROPOUT = 'GPS dropout in this lap or at its line — its time, distance and map are less reliable.'
const PLAY = "\nClick to play this lap's pass through the corner."
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const pyRound = (x: number, d: number) => Number(pyFixed(x, d))
/** _signal.fmt_signed (repeated, not imported: statsTables.ts is a worker module) */
const fmtSigned = (v: number, d: number) => (pyRound(v, d) !== 0 ? (v > 0 ? '+' : '−') : '') + pyFixed(Math.abs(v), d)

/** StatsView._timing_note: why a lap time on the page is demoted ("" when it is not). */
const timingNote = (s: Session) => (s.track.provisional ? PROV : s.stats?.tiles?.tip?.mute ?? '')

/** chapters._numbers / _files (_MAX_NAMED_SKIPS = 3). */
function names(m: [number, string][]): string {
  const nums = m.map(([n]) => String(n))
  const numbers = nums.length === 1 ? `chapter ${nums[0]}` : `chapters ${nums.slice(0, -1).join(', ')} and ${nums.at(-1)}`
  const files = m.slice(0, 3).map(([, f]) => f).join(', ') + (m.length > 3 ? `, +${m.length - 3} more` : '')
  return `${numbers}, ${files}`
}

/** A ⚠ lap's sentence (Session.lap_warnings, a dropout's None → lap_table.DROPOUT_TOOLTIP). */
function warnTip(n: number, s: Session): string {
  const w = s.stats?.cellTip?.warn.find((x) => x[0] === n)
  if (!w) return DROPOUT
  if (typeof w[1] === 'number') return `Lap ${n} left the line your other laps drive by ${pyFixed(w[1], 0)} m, so it is kept out of the bests.`
  return `Lap ${n} was timed across ${w[2] ? 'a chapter that could not be read' : 'a missing chapter'} (${names(w[1])}), so its ` +
    'time is wrong and it is kept out of the bests.'
}

/** stats_panel.heat_clause (MATRIX_HEAT_STEPS = (0.75, 1.0)). */
function heatClause(level: number, scale: number | null): string {
  if (scale === null) return ''
  const step = `this corner's ▼ step (${pyFixed(scale, 2)} s)`
  if (level === 0) return ` Less than ¾ of ${step} either way, so not shaded.`
  const way = level > 0 ? 'Slower' : 'Quicker'
  return Math.abs(level) === 2 ? ` ${way} by the whole of ${step} or more: the deepest shade.`
    : ` ${way} by at least ¾ of ${step}: the lighter shade.`
}

/** CORNERS BY LAP: the lap-time tail's demotion, a corner cell's sentence and its play clause. */
function gridTip(r: number, c: number, s: Session): string | null {
  const g = s.stats?.byLap, row = g?.rows[r]
  if (!row || c < 1) return null
  const text = row.cells[c]
  if (text === undefined || text === DASH) return null
  if (c === 1) return timingNote(s) || null
  const k = c - 2, cid = g.columns[c]!.slice(1)
  if (row.muted[k]) {
    return `Not marked: on lap ${row.n}, C${cid}'s entry or exit could not be matched to your best lap's line within 3 m, ` +
      "even with the GPS receiver's drift taken out, so its edge is interpolated and this time is not precise enough to " +
      'compare with the other laps — nor to play as a pass.'
  }
  const col = s.stats?.cellTip?.grid?.[k]
  if (!col) return null
  const [med, n, scale] = col
  if (med === null) return `Not marked: only ${plural(n, 'lap')} matched C${cid} on track at both edges — too few to say what a typical lap through it is.${PLAY}`
  // stats.pass_vs_typical_s: the printed pass minus the printed typical
  const gap = pyRound(pyRound(Number(text.replace(/^▼ /, '')), 2) - pyRound(med, 2), 2)
  return `${fmtSigned(gap, 2)} s against your typical C${cid} (${pyFixed(med, 2)} s, the median of the ${n} laps matched on ` +
    `track through it).${heatClause(row.heat[k] ?? 0, scale)}${PLAY}`
}

/** _signal.fmt_hms */
function hms(sec: number): string {
  const t = Math.max(pyRound(sec, 0), 0), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60
  const p2 = (v: number) => String(v).padStart(2, '0')
  return h ? `${h}:${p2(m)}:${p2(x)}` : `${m}:${p2(x)}`
}

/** One cell's hover under the table keyed `table` (its box's data-hover), or null: none there. */
export function cellHover(table: string, r: number, c: number, s: Session): string | null {
  const st = s.stats
  if (table === 'perlap') {
    const row = st?.perLap?.[r]
    if (!row) return null
    if (c === 0) return row.cells[0]!.endsWith(' ⚠') ? warnTip(row.n, s) : null
    return c === 1 ? timingNote(s) || null : null
  }
  if (table === 'bylap') return gridTip(r, c, s)
  if (table === 'stints') {
    const row = st?.stints?.rows[r]
    if (!row) return null
    if (c === 0) {
      const [dur, gap] = row.span
      return `Laps ${row.first}–${row.last} · ${hms(dur)} on track` +
        (gap === null ? '' : ` · ${hms(gap)} of recording ahead of it that no lap was analysed over`)
    }
    const n = Number(row.cells[1])
    return c === 4 && n < 3 ? `σ needs 3 laps; this run has ${n}.` : null
  }
  if (table === 'ideal') return st?.idealLap?.rows[r]?.tip ?? null
  if (table === 'momentsTable') {
    // stats_moments: the row's words (story._worded, the label's hover); the web's row header is
    // the desktop's Jump button, so it says the button's
    const m = st?.moments?.rows[r]
    if (!m) return null
    if (c === 0 && m.lapN !== null) return `Jump: select Lap ${m.lapN}${m.cid !== null ? ` and ring C${m.cid} on the map` : ''}`
    return `${m.label}: ${m.value}`
  }
  return null
}

/** The MOMENTS heading's hover: what the desktop's heading shows (StatsView's own refresh leaves it
 *  story.moments_note without the Jump clause, read off the real widget) — the web's caption. */
export function momentsHead(s: Session): string | null {
  const m = s.stats?.moments
  return m?.rows.length ? m.note : null
}
