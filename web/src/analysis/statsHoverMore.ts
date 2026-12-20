// WEB-80: the rest of the Stats tables' per-cell hovers, in the desktop's words — SECTORS' Best and
// σ (stats_panel._refresh_sectors) and the SPLITS cells (_refresh_splits). A FOURTH lazy chunk
// (statsHoverMore.js), WEB-79's mechanism unchanged: the controller fetches it the first time a cell
// of one of these tables is hovered, focused or tapped, and the text is built then, for that one
// cell, off what the page prints plus the few figures only the worker has (SECTORS' counts, SPLITS'
// typical / best / best lap and the laps timed as measured, carried on those tables). Each is held
// string-equal to the real widget's item toolTip() by dump_hovers.py → fixtures/hovers.json →
// check.mjs, every cell of every covered table.

import type { Session } from '../contracts'
import { pyFixed } from './ideal'

const DASH = '—'
const pyRound = (x: number, d: number) => Number(pyFixed(x, d))
/** _signal.fmt_signed (repeated: statsTables.ts is a worker module) */
const fmtSigned = (v: number, d: number) => (pyRound(v, d) !== 0 ? (v > 0 ? '+' : '−') : '') + pyFixed(Math.abs(v), d)
/** stats.spread_needs: a dashed σ cell's line (null from 3 up, where the cell is a number). */
const needs = (n: number, nouns: string, where: string) => (n < 3 ? `σ needs 3 ${nouns}; this ${where} has ${n}.` : null)
const AS_MEASURED = "Timed as measured: this lap ran too far off the session's line to take its receiver drift off."

/** SPLITS: a ★ cell's sentence, else both anchors (the printed cell minus each printed anchor,
 *  stats.pass_vs_typical_s / printed_gap_s), then the as-measured note on such a lap's S cells. */
function splitTip(r: number, c: number, s: Session): string | null {
  const g = s.stats?.splits, row = g?.rows[r]
  if (!row || c < 1 || c > g.tip.med.length) return null
  const text = row.cells[c]!, k = c - 1, med = g.tip.med[k], best = g.tip.best[k]
  let tip = ''
  if (text.endsWith(' ★')) tip = `Session-best S${c} — no clean lap is timed quicker through this sector.`
  else if (text !== DASH && med != null && best != null) {
    const v = pyRound(Number(text.replace(/^▼ /, '')), 2)
    const gap = (x: number) => fmtSigned(pyRound(v - pyRound(x, 2), 2), 2) + ' s'
    tip = `${gap(med)} against your typical S${c} (${pyFixed(med, 2)} s); ${gap(best)} against the sector best ` +
      `(${pyFixed(best, 2)} s, lap ${g.tip.lap[k]}).`
  }
  if (g.tip.asm.includes(row.n)) tip = tip ? `${tip} ${AS_MEASURED}` : AS_MEASURED
  return tip || null
}

/** One cell's hover under the table keyed `table` (its box's data-hover), or null: none there. */
export function cellHover(table: string, r: number, c: number, s: Session): string | null {
  const st = s.stats
  if (table === 'splits') return splitTip(r, c, s)
  if (table === 'sectors') {
    // the Best cell's sentence (no ★: the whole column is bests), σ's needs
    const row = st?.sectors?.[r]
    if (!row) return null
    if (c === 1) return row.cells[1] !== DASH ? `Session-best S${row.n} split — the fastest this sector was driven, in the ` +
      'same purple the Laps tab paints on the lap that set it.' : null
    return c === 3 ? needs(row.cnt, 'laps', 'sector') : null
  }
  return null
}
