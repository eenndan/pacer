// WEB-80: the rest of the Stats tables' per-cell hovers, in the desktop's words — SECTORS' Best and
// σ (stats_panel._refresh_sectors), the SPLITS cells (_refresh_splits), CORNERS' Best, Median, σ and
// Med loss (stats_corners), BRAKING's σ (stats_braking) and the STRAIGHTS cells (stats_straights). A FOURTH lazy chunk
// (statsHoverMore.js), WEB-79's mechanism unchanged: the controller fetches it the first time a cell
// of one of these tables is hovered, focused or tapped, and the text is built then, for that one
// cell, off what the page prints plus the few figures only the worker has (SECTORS' counts, SPLITS'
// typical / best / best lap and the laps timed as measured, carried on those tables; CORNERS' and
// STRAIGHTS' counts, middle half, ◆ score, one pass and phase triple on Session.stats.cellTip). Each is held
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

const plural = (n: number, w: string, many = `${w}s`) => `${n} ${n === 1 ? w : many}`
const them = (left: number) => (left === 1 ? 'it is' : 'they are')
const join = (...x: (string | null)[]) => x.filter(Boolean).join('\n') || null

/** stats_corners: the CORNERS row's Best / Median (_corner_count_tip), σ (needs, middle half, one
 *  pass) and Med loss (why ◆, the corner's phase triple) cells. */
function cornerTip(r: number, c: number, s: Session): string | null {
  const st = s.stats, row = st?.corners[r], f = st?.cellTip?.crn?.[r]
  if (!row || !f) return null
  const [n, of, half, score, one, tri] = f, cid = row.n
  // lap_table.set_corner_direction names the arrow on the name cell
  if (c === 0) return row.direction === 'left' ? 'Left-hander (anticlockwise)' : 'Right-hander (clockwise)'
  if (c === 1 || c === 2) {
    if (n >= of) return null
    if (n === 0) return `No time for C${cid}: on none of the ${plural(of, 'clean lap')} could its entry and exit both be matched ` +
      "to your best lap's line on track, and an interpolated corner time can be tenths of a second out."
    return `Over the ${n} of ${of} clean laps matched on track at C${cid}'s entry and exit. On the other ${of - n} the corner ` +
      `was interpolated between its neighbours, which can put its time tenths of a second out, so ${them(of - n)} left out of this whole row.`
  }
  if (c === 3) {
    // stats.fmt_middle_half (the corners' 0.01 s floor; a third decimal under the 0.07 s level step)
    const w = half === null ? null : half < 0.01 ? '< 0.01 s' : half < 0.07 && pyRound(half, 2) >= 0.07 ? `${pyFixed(half, 3)} s` : `${pyFixed(half, 2)} s`
    return join(n ? needs(n, 'counted passes', 'corner') : null,
      w && `The central 50 % of C${cid}'s ${plural(n, 'counted pass', 'counted passes')} span ${w}. σ counts every one of them.`,
      one && `One pass carries most of this σ (L${one[0]}: ${fmtSigned(one[1], 2)} s against the median); without it σ would be ${pyFixed(one[2], 2)} s.`)
  }
  if (c !== 4) return null
  const marks = st!.corners.filter((x) => x.marked).length
  const loss = row.cells[4]!.replace(/^◆ /, '')
  return join(row.marked ? `${marks > 1 ? `One of the ${marks} corners where your passes vary most and cost most` : 'The corner where your passes vary most and cost most'}` +
    ` — ranked by the middle half (the σ cell's hover) × median loss = ${pyFixed(half!, 2)} × ${pyFixed(Number(loss.replace('−', '-')), 2)} = ` +
    `${pyFixed(score, 3)} s², not by this column alone, and not the Coaching tab's ranking (time lost against your best lap).` : null,
    tri && `Median vs best — entry ${fmtSigned(tri[0], 2)} · apex ${fmtSigned(tri[1], 2)} · exit ${fmtSigned(tri[2], 2)} s`)
}

/** stats_straights._straight_count_tip (km/h, the web's one unit). */
function countTip(n: number, of: number, what: string): string | null {
  if (n >= of) return null
  if (n === 0) return `No value: on none of the ${plural(of, 'clean lap')} was ${what} matched to your best lap's line on track, ` +
    'and an interpolated edge can put it well out.'
  return `Over the ${n} of ${of} clean laps matched on track at ${what}. On the other ${of - n} that edge was interpolated between ` +
    `neighbouring corners, which can put a time tenths of a second and a speed several km/h out, so ${them(of - n)} left out.`
}

/** One cell's hover under the table keyed `table` (its box's data-hover), or null: none there. */
export function cellHover(table: string, r: number, c: number, s: Session): string | null {
  const st = s.stats
  if (table === 'splits') return splitTip(r, c, s)
  if (table === 'corners') return cornerTip(r, c, s)
  if (table === 'braking') {
    const row = st?.braking?.[r]
    return row && c === 2 ? needs(Number(row.cells[1]), 'matched brake events', 'corner') : null
  }
  if (table === 'straights') {
    const row = st?.straights?.rows[r], f = st?.cellTip?.str?.[r]
    if (!row || !f || c < 1) return null
    const [n, of, trap, exit] = f
    if (c <= 3) return c === 3 ? join(needs(n, 'laps', 'straight'), countTip(n, of, 'both ends of this straight')) : countTip(n, of, 'both ends of this straight')
    if (c <= 5) return countTip(trap, of, "this straight's end")
    return c === 6 && exit !== null ? countTip(exit, of, `C${row.n}'s exit`) : null
  }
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
