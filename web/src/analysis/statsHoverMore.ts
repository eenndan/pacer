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
import { SPEED_SLIP } from './mph'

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

/** stats_straights._straight_count_tip, `slip` its _SPEED_SLIP. */
function countTip(n: number, of: number, what: string, slip: string): string | null {
  if (n >= of) return null
  if (n === 0) return `No value: on none of the ${plural(of, 'clean lap')} was ${what} matched to your best lap's line on track, ` +
    'and an interpolated edge can put it well out.'
  return `Over the ${n} of ${of} clean laps matched on track at ${what}. On the other ${of - n} that edge was interpolated between ` +
    `neighbouring corners, which can put a time tenths of a second and a speed ${slip} out, so ${them(of - n)} left out.`
}

/** Corners ▸ Quickest passes (lap_table.QuickestPassTable.refresh): the name's direction, the
 *  Quickest cell's ★ or why none (quickest_no_star_tip), the as-measured note on a sector row's
 *  Quickest and Lap, and the Level with cell (quickest_level_tip). */
function quickTip(r: number, c: number, s: Session): string | null {
  const st = s.stats, cp = st?.quickest?.corners, sp = st?.quickestS
  const nc = cp?.rows.length ?? 0, part = r < nc ? cp : sp, row = part?.rows[r < nc ? r : r - nc]
  if (!part || !row) return null
  if (c === 0) return row.direction ? (row.direction === 'left' ? 'Left-hander (anticlockwise)' : 'Right-hander (clockwise)') : null
  const sector = row.key < 0, what = sector ? 'sector' : 'corner', step = sector ? 'the step for sector splits' : 'the timing step'
  const L = part.levelS, lap = row.laps[0], level = row.laps.slice(1), next = /next \+(\S+)/.exec(row.cells[3]!)?.[1]
  let tip: string | null = null
  if (c === 3) {
    if (lap === undefined) {
      return sector ? "No lap's split through this sector is counted, so there is no time to name."
        : "No lap's pass through this corner was matched on track at both its entry and exit, so there is no time to name."
    }
    if (!level.length) {
      return next === undefined ? `Only this lap's pass through the ${what} is counted.`
        : `No other lap is within ${pyFixed(L, 2)} s here: the next quickest is ${next} s slower.`
    }
    return `Level with lap ${lap} (within ${pyFixed(L, 2)} s, ${step}), quickest first: ${level.length === 1 ? 'lap' : 'laps'} ` +
      `${level.join(', ')}. Which of them comes out on top is down to timing noise. Click the row again to play the next.`
  }
  if (c === 1 && row.star) tip = `★ Quickest by more than ${step}: no other lap took this ${what} within ${pyFixed(L, 2)} s of it.`
  else if (c === 1 && lap !== undefined && (level.length || next !== undefined) && !row.alone) {
    const n = level.length
    tip = n ? `${plural(n, 'more lap')} ${n === 1 ? 'is' : 'are'} level within ${pyFixed(L, 2)} s, so no ★: here it marks a quickest pass no other lap matches.`
      : `The next quickest is ${next} s slower, within ${pyFixed(row.luck <= 0 ? L : pyRound(L + row.luck, 3), 3)} s: with ` +
        `${plural(row.nc, 'pass', 'passes')}, the quickest's gap to the next is expected to read about ${pyFixed(row.luck, 3)} s ` +
        'larger than it truly is, by luck alone, so no ★.'
  }
  if (c <= 2 && sector && lap !== undefined && st?.splits?.tip.asm.includes(lap)) {
    const am = `Its quickest pass, lap ${lap}, was timed as measured: this lap ran too far off the session's line to take its receiver drift off.`
    tip = tip ? `${tip} ${am}` : am
  }
  return tip
}

/** One cell's hover under the table keyed `table` (its box's data-hover), or null: none there. */
export function cellHover(table: string, r: number, c: number, s: Session): string | null {
  const st = s.stats
  if (table === 'splits') return splitTip(r, c, s)
  if (table === 'corners') return cornerTip(r, c, s)
  if (table === 'quickest') return quickTip(r, c, s)
  if (table === 'braking') {
    const row = st?.braking?.[r]
    return row && c === 2 ? needs(Number(row.cells[1]), 'matched brake events', 'corner') : null
  }
  if (table === 'straights') {
    const row = st?.straights?.rows[r], f = st?.cellTip?.str?.[r]
    if (!row || !f || c < 1) return null
    const [n, of, trap, exit] = f, slip = SPEED_SLIP[+!!s.mph]!, ends = countTip(n, of, 'both ends of this straight', slip)
    if (c <= 3) return c === 3 ? join(needs(n, 'laps', 'straight'), ends) : ends
    if (c <= 5) return countTip(trap, of, "this straight's end", slip)
    return c === 6 && exit !== null ? countTip(exit, of, `C${row.n}'s exit`, slip) : null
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
