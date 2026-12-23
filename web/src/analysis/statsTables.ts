// The Stats page's CORNERS table (WEB-36): studio/stats.py corner_report over Session.corner_report's
// inputs, printed as studio/stats_corners.py prints each cell — so the strings themselves are the
// port, and web/src/analysis/check.mjs compares them to the desktop's, cell for cell.
//
// One row per corner (track order) over the consistency laps (valid, no dropout, on the line); a
// lap's corner counts only where BOTH its window edges were matched on track (lap_corner_resolved:
// knots of the lap's warp). Columns: Corner · Best · Median · σ (s) · Med loss · Apex best · Apex med.
// σ waits for MIN_SPREAD_LAPS counted passes (a dash under it); Med loss is the printed Median minus
// the printed Best (printed_med_loss), dashed under two passes, signed by fmt_signed (U+2212, an
// unsigned "0.00"); the corners where passes vary most and cost most (middle half × median loss,
// marked_corners) carry "◆ " on that cell. Speeds in km/h, the desktop's default unit.
//
// The eighth column, "Grip (est)", is gripCells below (WEB-39): it reads the g-meter, so the late
// message appends it. The cells' hovers: statsHoverMore.ts (WEB-80), off CornerRow's score / one.

import type { BrakeDetail, BrakeRows } from './brakePoints'
import type { SessionCorners } from './corners'
import { median, percentile, sigma } from './np'
import { MIN_COAST_S, MOVING_KMH, pairwiseSum, speedLongG, projectOnLap, type SessionChannels } from './channels'
import { interp } from './lag'
import { PCG64 } from './pcg64'
import { BASELINES_SENTENCE, cornerNames, cornersReconciliation, idealGapSentence, leadTies, shortlistOf,
  type Opportunities } from './coaching'
import { pyFixed, type SegmentBests } from './ideal'
import { MPH, speedCells, type Mph } from './mph'

export const CORNER_COLUMNS = ['Corner', 'Best', 'Median', 'σ (s)', 'Med loss', 'Apex best', 'Apex med'] as const
export const CORNERS_HEADING = 'CORNERS · speeds in km/h'
const MIN_SPREAD_LAPS = 3
const MIN_MIDDLE_HALF_N = 5
const MARK_MIN_MIDDLE_HALF_S = 0.07   // library.PB_PRECISION_S
const CORNER_MARK_N = 3
const DASH = '—'
const MINUS = '−'

export interface CornerRow {
  cid: number
  direction: 'left' | 'right'
  /** The seven cells, as the desktop prints them (CORNER_COLUMNS order). */
  cells: string[]
  mph: Mph
  marked: boolean
  /** For the note under the table (WEB-51): counted passes, laps with a row, the printed Med loss
   *  (null where dashed) and the middle half (null under MIN_MIDDLE_HALF_N passes). */
  n: number
  nLaps: number
  loss: number | null
  half: number | null
  /** WEB-80, the cells' hovers: the ◆ ranking score, and when ONE pass carries most of σ
   *  (CornerReport.one_pass_sigma) [its lap number, its printed gap to the median, σ without it]. */
  score: number
  one: [number, number, number] | null
}

/** Python's round(x, d): the double nearest ideal.pyFixed's decimal, as CPython's round builds it.
 *  WEB-66: every Python-rounded cell goes through that ONE exact formatter. This used to detect a
 *  tie on x·10^d, whose own rounding makes false ties: 3.45 (3.4500000000000001776…) gave 3.4,
 *  Python 3.5 — 19 155 of 1.35 M differential cases wrong, none now (dump_round.py). */
export function pyRound(x: number, d: number): number { return Number(pyFixed(x, d)) }

function fixed(v: number | null, d: number): string { return v === null ? DASH : pyFixed(v, d) }

/** _signal.fmt_signed(v, 2). */
export function fmtSigned(v: number, d = 2): string {
  const text = pyFixed(Math.abs(v), d)
  return pyRound(v, d) !== 0 ? (v > 0 ? '+' : MINUS) + text : text
}

function middleHalf(a: number[]): number | null {
  if (a.length < MIN_MIDDLE_HALF_N) return null
  return percentile(a, 75) - percentile(a, 25)
}

/** Session.corner_report + stats_corners.refresh's cells; [] without corners or clean laps. */
export function cornerRows(sc: SessionCorners): CornerRow[] {
  const ca = sc.corners
  if (!ca || !ca.list.length || !sc.clean.length) return []
  const n = ca.list.length
  const times: number[][] = [], apex: number[][] = [], owners: number[][] = []
  for (let k = 0; k < n; k++) { times.push([]); apex.push([]); owners.push([]) }
  let nLaps = 0
  for (const id of sc.clean) {
    const st = ca.stats.get(id), seg = ca.segs.get(id)
    if (!st || st.length !== n) continue
    nLaps++
    for (let k = 0; k < n; k++) {
      const ok = !!seg && seg.edgeOk[2 * k] && seg.edgeOk[2 * k + 1]
      if (!ok) continue
      if (Number.isFinite(st[k].timeS)) { times[k].push(st[k].timeS); owners[k].push(id) }
      const a = st[k].minSpeed * 3.6
      if (Number.isFinite(a)) apex[k].push(a)
    }
  }
  const rows = ca.list.map((c, k) => {
    const t = times[k], m = t.length
    const best = m ? Math.min(...t) : null
    const med = m ? median(t) : null
    const sig = sigma(t)
    const loss = med !== null && best !== null ? med - best : null
    const half = middleHalf(t)
    // stats.corner_report's worst pass: the one farthest from the mean (the first on a tie), and
    // σ without it; one_pass_sigma from MIN_MIDDLE_HALF_N passes when σ falls below half
    let one: [number, number, number] | null = null
    if (m >= MIN_MIDDLE_HALF_N && sig !== null && med !== null) {
      const mu = t.reduce((a, b) => a + b, 0) / m
      let w = 0
      for (let i = 1; i < m; i++) if (Math.abs(t[i] - mu) > Math.abs(t[w] - mu)) w = i
      const without = sigma(t.filter((_, i) => i !== w))
      // stats._worst_pass_gap: the printed pass (median + gap) minus the printed median
      if (without !== null && without < 0.5 * sig) one = [owners[k][w] + 1, pyRound(pyRound(med + (t[w] - med), 2) - pyRound(med, 2), 2), without]
    }
    return { c, m, best, med, sig, half, one, score: half !== null && loss !== null ? half * loss : 0.0,
      apexBest: apex[k].length ? Math.max(...apex[k]) : null, apexMed: apex[k].length ? median(apex[k]) : null }
  })
  // stats.marked_corners: at most CORNER_MARK_N and half the field, a positive score, a middle half
  // at the level step or wider.
  const top = Math.min(CORNER_MARK_N, Math.max(1, Math.floor(rows.length / 2)))
  const ranked = rows.map((r, i) => ({ r, i })).sort((a, b) => -a.r.score - -b.r.score || a.i - b.i).slice(0, top)
  const marked = new Set(ranked.filter(({ r }) => r.score > 0 && r.half !== null && r.half >= MARK_MIN_MIDDLE_HALF_S).map(({ i }) => i))
  return rows.map((r, i) => {
    const printedLoss = r.m < 2 || r.med === null || r.best === null ? null
      : pyRound(pyRound(r.med, 2) - pyRound(r.best, 2), 2)
    let loss = printedLoss === null ? DASH : fmtSigned(printedLoss, 2)
    if (marked.has(i) && printedLoss !== null) loss = '◆ ' + loss
    const [apex, mph] = speedCells(5, [r.apexBest, r.apexMed])
    return {
      cid: r.c.cid, direction: r.c.direction > 0 ? 'left' as const : 'right' as const, marked: marked.has(i),
      n: r.m, nLaps, loss: printedLoss, half: r.half, score: r.score, one: r.one,
      cells: [`C${r.c.cid}`, fixed(r.best, 2), fixed(r.med, 2), fixed(r.m >= MIN_SPREAD_LAPS ? r.sig : null, 2), loss,
        ...apex],
      mph,
    }
  })
}

// ---- the CORNERS note (studio/stats_corners.py CornersSection._note_text, WEB-51) ---------------
// stats.corner_count_note (page wording), coaching.corners_reconciliation, stats.corner_no_mark_note,
// coaching.ideal_gap_sentence when the ideal lap is stated, then coaching.BASELINES_SENTENCE.

/** The CORNERS note, from the rows above, the Coaching ranking and the printed ideal gap (ms; null
 *  where the ideal lap is not stated: coaching.ideal_gap_s). '' without rows (the note hides). */
export function cornersNote(rows: CornerRow[], opps: Opportunities | null, idealGapMs: number | null): string {
  if (!rows.length) return ''
  const printed = rows.map((r) => r.loss).filter((g): g is number => g !== null)
  let sum = 0
  for (const g of printed) sum += g
  const parts = ['Med loss is measured against each corner\'s own Best above — the quickest anyone went through it, ' +
    `which is usually not your best lap's corner.${printed.length ? ` Summed, that is ${pyFixed(sum, 2)} s.` : ''}`]
  let leftOut = 0, counted = 0, of = 0
  for (const r of rows) { leftOut += r.nLaps - r.n; counted += r.n; of += r.nLaps }
  if (leftOut) {
    const [was, are] = leftOut === 1 ? ['was', 'is'] : ['were', 'are']
    parts.push(`Only corners matched on track count: ${counted} of ${of} lap × corner times here; the other ${leftOut} ` +
      `${was} interpolated between matched points, and ${are} shown muted lap by lap.`)
    const untimed = rows.filter((r) => r.nLaps && r.n === 0).map((r) => `C${r.cid}`)
    if (untimed.length) parts.push(`No lap matched ${untimed.join(', ')} on track, so ${untimed.length === 1 ? 'it has' : 'they have'} no times.`)
  }
  const coach = cornersReconciliation(opps, leftOut)
  if (coach) parts.push(coach)
  if (rows.every((r) => r.half === null)) parts.push(`No ◆ under ${MIN_MIDDLE_HALF_N} counted passes per corner.`)
  if (idealGapMs !== null) parts.push(idealGapSentence(idealGapMs))
  parts.push(BASELINES_SENTENCE)
  return parts.join(' ')
}

// ---- BRAKING (studio/stats_braking.py BrakingSection.refresh over stats.brake_consistency) -------
// One row per corner WITH a matched brake event, over Session._brake_rows (brakePoints.ts
// brakeOnsetRows' detail): n · Onset σ m (σ of the onsets on the reference odometer, a dash under
// MIN_SPREAD_LAPS) · Span m (max − min, a dash under two) · Commit % (median peak / a_max) ·
// Bound m (est) (the median metres_later of the constant-peak model — not room to gain). Every
// cell's hyphen printed as U+2212, as the desktop does.

export const BRAKE_COLUMNS = ['Corner', 'n', 'Onset σ m', 'Span m', 'Commit %', 'Bound m (est)'] as const

export function brakeRowsTable(cids: number[], rows: BrakeRows, detail: BrakeDetail): { n: number; cells: string[] }[] {
  const byLap = rows.map(([id]) => detail.get(id)).filter((m): m is NonNullable<typeof m> => !!m && m.size > 0)
  const out: { n: number; cells: string[] }[] = []
  const f = (v: number | null, d: number) => (v === null ? DASH : v.toFixed(d).replace('-', MINUS))
  for (const cid of cids) {
    const vals = byLap.map((m) => m.get(cid)).filter((v): v is [number, number | null, number] => !!v)
    if (!vals.length) continue
    const on = vals.map((v) => v[0])
    const commits = vals.map((v) => v[1]).filter((v): v is number => v !== null)
    const laters = vals.map((v) => v[2])
    const n = vals.length
    out.push({ n: cid, cells: [`C${cid}`, String(n), f(n >= MIN_SPREAD_LAPS ? sigma(on) : null, 1),
      f(n >= 2 ? Math.max(...on) - Math.min(...on) : null, 1),
      f(commits.length ? median(commits) * 100.0 : null, 0), f(median(laters), 1)] })
  }
  return out
}

// ---- CORNERS BY LAP (studio/stats_panel.py _refresh_corner_grid over stats.corner_matrix) -------
// One row per consistency lap (valid, no dropout, on the line), one column per corner: the lap's
// time through it (lap_corner_stats, the CORNERS table's own times) to the hundredth. A cell is
// "resolved" when both its window edges were matched on track; only a resolved cell counts toward
// its column's typical (the median, under MATRIX_MIN_LAPS resolved cells none) and ▼ step (the
// MATRIX_SCALE_PCT percentile of the deviations from it, floored at MATRIX_SCALE_MIN_S), and only a
// resolved cell is marked: "▼ " where the printed cell minus the printed median reaches the printed
// step (_behind_at_print), and a heat level −2…+2 (CornerMatrix.heat). The lead column is the lap,
// "★ " on the best lap while the timing is verified; the last is the lap time (fmt_time), dashed on
// a row with a blank cell. A row whose times are not all finite and positive is blanked. The whole
// grid is absent under MATRIX_MIN_LAPS laps or without a corner.

export const MATRIX_MIN_LAPS = 5
const MATRIX_SCALE_MIN_S = 0.30
const MATRIX_SCALE_PCT = 90.0
const MATRIX_HEAT_STEPS = [0.75, 1.0]
const BEHIND = '▼'
const BEST_MARK = '★ '

export interface CornerGrid {
  /** 'Lap', 'Lap time', then 'C1'… (CORNER_GRID_LEAD_COLUMNS + one per corner). */
  columns: string[]
  rows: { n: number; cells: string[]; heat: number[]; muted: boolean[] }[]
  /** WEB-61: the line under the grid (stats_panel._corner_grid_note_text). */
  note?: string
}

/** The laps that are no CORNERS BY LAP row, for its note: the ⊘ excluded count and each ⚠ lap's kind. */
export interface GridLeftOut { excluded: number; kinds: ('dropout' | 'off-line' | 'missing-chapter')[] }

const gridPlural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const fixed2 = (v: number) => pyFixed(v, 2)

/** stats_panel.HEAT_HUE_WORDS: the note as the chosen palette reads (WEB-161). */
const HUES = 'red slower than usual, green quicker'
export const paletteNote = (note: string, cb: boolean): string => (cb ? note.replace(HUES, 'orange slower than usual, blue quicker') : note)

/** stats_panel._corner_grid_note_text, in the standard palette's hue words; `paletteNote` says them in the chosen one's. */
export function cornerGridNote(nLaps: number, cids: number[], med: (number | null)[], scale: (number | null)[],
  cells: (number | null)[][], resolved: boolean[][], left: GridLeftOut): string {
  const scales = scale.filter((x): x is number => x !== null)
  const parts = [`${gridPlural(nLaps, 'clean lap')} × ${gridPlural(cids.length, 'corner')}.`]
  if (scales.length) {
    const lo = Math.min(...scales), hi = Math.max(...scales)
    parts.push(lo === hi ? `▼ = well off your usual time for that corner (${fixed2(lo)} s at every corner).`
      : `▼ = well off your usual time for that corner (${fixed2(lo)} s at the steadiest corner, ${fixed2(hi)} s at the most variable).`)
    const f0 = MATRIX_HEAT_STEPS[0], hLo = pyRound(f0 * lo, 2), hHi = pyRound(f0 * hi, 2)
    parts.push(`Shading is a share of that step: light from ¾ of it (${hLo.toFixed(2)}${hLo === hHi ? '' : `–${hHi.toFixed(2)}`} s), ` +
      `full at the whole step (every ▼); ${HUES}.`)
  }
  const unmarkable = cids.filter((_, k) => med[k] === null).map((c) => `C${c}`)
  if (unmarkable.length && scales.length) parts.push(`Too few laps matched on track to mark ${unmarkable.join(', ')}.`)
  else if (unmarkable.length) parts.push('Too few laps matched on track to mark any corner.')
  let n = 0, muted = 0
  cells.forEach((row, r) => row.forEach((v, c) => { if (v !== null) { n++; if (!resolved[r][c]) muted++ } }))
  if (muted) parts.push(`${muted} of ${gridPlural(n, 'cell')} ${muted === 1 ? 'is' : 'are'} muted: that lap's corner edge was not ` +
    'matched on track, so the time is shown but never marked or counted in the typical.')
  const out: string[] = []
  if (left.excluded) out.push(`${left.excluded} ⊘ excluded`)
  for (const [kind, adj] of [['dropout', 'GPS-dropout'], ['off-line', 'off-the-line'], ['missing-chapter', 'missing-chapter']] as const) {
    const k = left.kinds.filter((x) => x === kind).length
    if (k) out.push(`${k} ⚠ ${adj}`)
  }
  if (out.length) {
    const listed = out.length === 1 ? out[0] : `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}`
    parts.push(`Not in the grid: ${listed} lap${left.excluded + left.kinds.length === 1 ? '' : 's'} (see the Laps tab).`)
  }
  return parts.join(' ')
}

/** _signal.fmt_time: m:ss.mmm, the seconds field formatted (not rounded first), its 60 carried. */
export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec)) return DASH
  const m = Math.floor(sec / 60), s = sec - 60 * m
  const text = s.toFixed(3).padStart(6, '0')
  return text[0] === '6' ? `${m + 1}:00.000` : `${m}:${text}`
}

const printedGap = (a: number, b: number) => pyRound(pyRound(a, 2) - pyRound(b, 2), 2)

/** stats.corner_matrix's cells and resolved mask over the consistency laps (WEB-61: Quickest
 *  passes reads the same grid); null where the page hides CORNERS BY LAP. */
export function cornerMatrix(sc: SessionCorners): { ids: number[]; cells: (number | null)[][]; resolved: boolean[][] } | null {
  const ca = sc.corners
  const ids = sc.clean
  if (!ca || !ca.list.length || !ids.length || ids.length < MATRIX_MIN_LAPS) return null
  const nc = ca.list.length
  const cells: (number | null)[][] = [], resolved: boolean[][] = []
  for (const id of ids) {
    const st = ca.stats.get(id) ?? [], seg = ca.segs.get(id)
    const res = seg ? Array.from({ length: nc }, (_, k) => !!(seg.edgeOk[2 * k] && seg.edgeOk[2 * k + 1])) : []
    const ok = st.length === nc && res.length === nc && st.every((x) => Number.isFinite(x.timeS) && x.timeS > 0)
    cells.push(ok ? st.map((x) => x.timeS) : new Array(nc).fill(null))
    resolved.push(ok ? res : new Array(nc).fill(false))
  }
  return { ids, cells, resolved }
}

/** Per corner of the grid: [its typical pass (the median of the resolved cells; null under
 *  MATRIX_MIN_LAPS of them), how many cells were resolved, its ▼ step (null with no typical)] —
 *  stats.CornerMatrix's medians / n_resolved / scales. */
export function gridCols(matrix: { ids: number[]; cells: (number | null)[][]; resolved: boolean[][] }, nc: number): [number | null, number, number | null][] {
  const out: [number | null, number, number | null][] = []
  for (let c = 0; c < nc; c++) {
    const col: number[] = []
    for (let r = 0; r < matrix.ids.length; r++) { const v = matrix.cells[r][c]; if (v !== null && matrix.resolved[r][c]) col.push(v) }
    if (col.length < MATRIX_MIN_LAPS) { out.push([null, col.length, null]); continue }
    const m = median(col)
    out.push([m, col.length, Math.max(MATRIX_SCALE_MIN_S, percentile(col.map((v) => v - m), MATRIX_SCALE_PCT))])
  }
  return out
}

export function cornerGrid(sc: SessionCorners, lapTime: (id: number) => number, verified: boolean,
  matrix = cornerMatrix(sc), left: GridLeftOut = { excluded: 0, kinds: [] }): CornerGrid | null {
  if (!matrix) return null
  const ca = sc.corners!
  const { ids, cells, resolved } = matrix
  const nc = ca.list.length
  const cols = gridCols(matrix, nc), med = cols.map((x) => x[0]), scale = cols.map((x) => x[2])
  const best = verified ? sc.best : null
  const rows = ids.map((id, r) => {
    let complete = true
    const out: string[] = [], heat: number[] = [], muted: boolean[] = []
    for (let c = 0; c < nc; c++) {
      const v = cells[r][c], m = med[c], sc_ = scale[c]
      let text = v === null ? DASH : pyFixed(v, 2), level = 0
      if (v === null) complete = false
      else if (resolved[r][c] && m !== null && sc_ !== null) {
        const g = printedGap(v, m)
        level = MATRIX_HEAT_STEPS.filter((f) => Math.abs(g) >= pyRound(f * sc_, 2)).length * (g > 0 ? 1 : -1)
        if (g >= pyRound(sc_, 2)) text = `${BEHIND} ${text}`
      }
      out.push(text); heat.push(level || 0); muted.push(v !== null && !resolved[r][c])
    }
    const lt = complete ? lapTime(id) : null
    return { n: id + 1, cells: [`${id === best ? BEST_MARK : ''}${id + 1}`, lt === null ? DASH : fmtTime(lt), ...out], heat, muted }
  })
  const cids = ca.list.map((c) => c.cid)
  return { columns: ['Lap', 'Lap time', ...cids.map((c) => `C${c}`)], rows,
    note: cornerGridNote(ids.length, cids, med, scale, cells, resolved, left) }
}

// ---- PER LAP (studio/stats_panel.py _refresh_lap_table over SessionStats.lap_stats) ------------
// One row per VALID lap, session order: Lap ("★ " on the best lap and any lap printing its time,
// best_lap_mark_ids; " ⚠" on a dropout, off-line or missing-chapter lap) · Time (fmt_time) · Vmax ·
// Avg (odometer / lap time) · Min, km/h · Lat g · Brk g (the g-meter's peaks inside the lap's
// window, t0 inclusive, t1 exclusive) · Brake s (the brake indicator's trapezoid inside the events)
// · Coast s (the coast spans summed). The g, brake and coast cells wait for the g-meter (Session.g),
// so the table is computed with the late message; without a g signal they are dashes, as there.

export const LAP_COLUMNS = ['Lap', 'Time', 'Vmax', 'Avg', 'Min', 'Lat g', 'Brk g', 'Brake s', 'Coast s'] as const
const WARN_SUFFIX = ' ⚠'

/** _signal.printed_ms: the whole milliseconds fmt_time prints. */
function printedMs(sec: number): number {
  const m = Math.floor(sec / 60), s = sec - 60 * m
  return m * 60000 + Math.round(Number(pyFixed(s, 3)) * 1000)
}

export interface PerLapInput {
  valid: number[]
  lapTime: (id: number) => number
  /** The lap's start on the TELEMETRY clock (Session.lap_window's t0: laps.start_timestamp). */
  start: (id: number) => number
  arrays: (id: number) => { d: Float64Array; v: Float64Array; elapsed: Float64Array }
  /** The lap's brake events, indicator and coast spans; undefined without a g signal. */
  channel: (id: number) => { events: import('./channels').BrakeEvent[]; on: Float64Array; coasts: { duration: number }[] } | undefined
  brakeTime: (id: number) => number
  g: { t: Float64Array; lat: Float64Array; long: Float64Array } | null
  best: number | null
  warned: Set<number>
}

export function perLapRows(p: PerLapInput): { n: number; cells: string[]; mph: Mph }[] {
  const f = (v: number | null, d: number) => (v === null ? DASH : pyFixed(v, d))
  const times = new Map(p.valid.map((i) => [i, p.lapTime(i)]))
  // best_lap_mark_ids
  const starred = new Set<number>()
  if (p.best !== null) {
    starred.add(p.best)
    const bt = times.get(p.best)
    if (bt !== undefined && Number.isFinite(bt)) {
      const bms = printedMs(bt), clean = p.valid.some((i) => !p.warned.has(i))
      for (const [i, t] of times) if (Number.isFinite(t) && printedMs(t) === bms && !(p.warned.has(i) && clean)) starred.add(i)
    }
  }
  return p.valid.map((i) => {
    const lt = times.get(i)!
    const { d, v } = p.arrays(i)
    let vmax: number | null = null, vmin: number | null = null
    if (v.length) { vmax = -Infinity; vmin = Infinity; for (const x of v) { if (x > vmax) vmax = x; if (x < vmin) vmin = x } }
    const avg = d.length && lt > 0 ? (d[d.length - 1] / lt) * 3.6 : null
    let lat: number | null = null, brk: number | null = null, brakeS: number | null = null, coastS: number | null = null
    if (p.g) {
      // WEB-66: stats.lap_stats cuts gm.times by Session.lap_window — the TELEMETRY window
      // [start, start + lap time), t1 exclusive — with NO clock conversion, on either meter: the
      // GPS meter's times ARE the telemetry axis, and the accelerometer's media stamps are joined
      // to it BY LABEL (gmeter.ts). This took the lap's media window (toMedia: rate, offset, minus
      // the GPS lag — 0.43 s on the owner's recording); peaks rarely sit that close to the line,
      // but a seeded case (fixtures/lapwindow.json) moved one, and the grip p98 moved on a session.
      const t0 = p.start(i), t1 = t0 + lt
      let la = -Infinity, lo = Infinity, nla = 0, nlo = 0
      for (let k = 0; k < p.g.t.length; k++) {
        const t = p.g.t[k]
        if (!(t >= t0 && t < t1)) continue
        const a = p.g.lat[k], b = p.g.long[k]
        if (Number.isFinite(a)) { nla++; if (Math.abs(a) > la) la = Math.abs(a) }
        if (Number.isFinite(b)) { nlo++; if (b < lo) lo = b }
      }
      if (nla && nlo) { lat = la; brk = Math.max(0.0, -lo) }
      const ch = p.channel(i)
      brakeS = ch ? p.brakeTime(i) : 0.0
      coastS = ch ? ch.coasts.reduce((s, c) => s + c.duration, 0) : 0.0
    }
    const [speeds, mph] = speedCells(2, [vmax, avg, vmin])
    return { n: i + 1, mph, cells: [`${starred.has(i) ? BEST_MARK : ''}${i + 1}${p.warned.has(i) ? WARN_SUFFIX : ''}`, fmtTime(lt),
      ...speeds, f(lat, 2), f(brk, 2), f(brakeS, 1), f(coastS, 1)] }
  })
}

// ---- WEB-39: STRAIGHTS (studio/stats_straights.py) ------------------------------------------------
// Session.straights_report → stats.straights_report over the corner partition's EVEN segments, the
// cells as StraightsSection.refresh prints them, km/h. Each column counts only the laps whose edges
// IT reads were matched on track (C4: the time both ends, the trap speed the end, the exit Δ the
// preceding corner's exit, on the best lap too). A straight under 0.05 s is "too short to list".
// The exit-leverage note under the table is straightsNote below (WEB-51). The cells' hovers: statsHoverMore.ts (WEB-80), off StraightStat.tip.

export const STRAIGHT_COLUMNS = ['Straight', 'Best', 'Median', 'σ (s)', 'Trap best', 'Trap med', 'Exit Δ'] as const
export interface LabelledRows { heading: string; rows: { n: number; cells: string[]; mph?: Mph }[] }
/** stats.StraightStat, the fields the note reads, for a LISTED straight (index k = partition piece 2k). */
export interface StraightStat { index: number; label: string; ring: number; best: number | null; med: number | null
  delta: number | null; leverage: number
  /** WEB-80, the cells' hovers: [laps counted at both ends, laps with a row, at the trap, at the exit (null on the first)] */
  tip: [number, number, number, number | null] }

/** stats.straight_label: the k-th straight's label and the corner feeding it. */
function straightLabel(cids: number[], k: number): [string, number] {
  const n = cids.length
  if (k === 0) return [n ? `S/F → C${cids[0]}` : 'S/F', n ? cids[n - 1] : 0]
  if (k === n) return [`C${cids[n - 1]} → S/F`, cids[n - 1]]
  return [`C${cids[k - 1]} → C${cids[k]}`, cids[k - 1]]
}

export function straightsTable(sc: SessionCorners): (LabelledRows & { report: StraightStat[]; mph: { heading: string } }) | null {
  const ca = sc.corners
  if (!ca || !ca.list.length || sc.best === null || !sc.clean.length) return null
  const cids = ca.list.map((c) => c.cid), n = cids.length
  const times: number[][] = [], traps: number[][] = [], exits: number[][] = [], edges: boolean[][] = []
  for (const id of sc.clean) {
    const L = sc.arrays(id), st = ca.stats.get(id), seg = ca.segs.get(id)
    if (L.d.length < 2 || !st || st.length !== n || !seg) continue
    const ok = seg.edgeOk
    times.push(Array.from({ length: n + 1 }, (_, k) => ((k === 0 || ok[2 * k - 1]) && (k === n || ok[2 * k]) ? seg.times[2 * k] : NaN)))
    traps.push([...st.map((s, k) => (ok[2 * k] ? s.entrySpeed * 3.6 : NaN)), L.v[L.v.length - 1] * 3.6])
    exits.push(st.map((s, k) => (ok[2 * k + 1] ? s.exitSpeed * 3.6 : NaN)))
    edges.push(ok)
  }
  if (!times.length) return null
  const bst = ca.stats.get(sc.best), bok = ca.segs.get(sc.best)?.edgeOk ?? []
  const bestExits = bst && bst.length === n ? bst.map((s, k) => (bok[2 * k + 1] ? s.exitSpeed * 3.6 : NaN)) : cids.map(() => NaN)
  const col = (rows: number[][], k: number) => rows.map((r) => r[k]).filter((v) => Number.isFinite(v))
  const all: { label: string; ring: number; n: number; cells: string[]; mph: Mph; keep: boolean; st: StraightStat }[] = []
  for (let k = 0; k <= n; k++) {
    const t = col(times, k), tr = col(traps, k), m = t.length
    const best = m ? Math.min(...t) : null, med = m ? median(t) : null
    const ex = k >= 1 ? col(exits, k - 1) : null
    const delta = ex && ex.length && Number.isFinite(bestExits[k - 1]) ? median(ex) - bestExits[k - 1] : null
    const nExit = ex ? ex.length : m
    const [label, ring] = straightLabel(cids, k)
    const spread = med !== null && best !== null ? med - best : null
    const leverage = delta !== null && spread !== null ? Math.max(0.0, -delta) * Math.max(0.0, spread) : 0.0
    const [trap, mph] = speedCells(4, [tr.length ? Math.max(...tr) : null, tr.length ? median(tr) : null])
    const [exit, exitMph] = speedCells(6, [nExit >= 2 ? delta : null], (v) => fmtSigned(v, 1))
    all.push({ label, ring, n: m, mph: { ...mph, ...exitMph }, st: { index: k, label, ring, best, med, delta, leverage, tip: [m, times.length, tr.length, ex ? ex.length : null] },
      keep: (m === 0 && times.length > 0) || Math.max(best ?? 0, med ?? 0) >= 0.05, cells: [
      label, fixed(best, 2), fixed(med, 2), fixed(m >= MIN_SPREAD_LAPS ? sigma(t) : null, 2),
      ...trap, ...exit] })
  }
  const rows = all.filter((r) => r.keep)
  if (!rows.length) return null
  const stubs = all.length - rows.length
  const heading = (unit: string) => `STRAIGHTS · speeds in ${unit}${stubs ? ` · ${stubs} too short to list` : ''}`
  return { heading: heading('km/h'), mph: { heading: heading('mph') },
    rows: rows.map((r) => ({ n: r.ring, cells: r.cells, mph: r.mph })), report: rows.map((r) => r.st) }
}

// ---- the STRAIGHTS note (StraightsSection._note_text, WEB-51) -------------------------------------
// The listed straight with the most exit leverage (the preceding corner's exit deficit × the
// straight's median − best) whose best its lap kept, the ones above it whose lap gave it all back in
// the IDEAL LAP's rows, and whether the Coaching tab starts at that corner. '' when none has leverage.

const IDEAL_GAIN_FLOOR = 0.05        // stats_ideal.IDEAL_GAIN_FLOOR
const PB_PRECISION_S = 0.07          // library.PB_PRECISION_S
const ESTIMATED_CLOCK_TIE_S = 0.15   // lap_race.ESTIMATED_CLOCK_TIE_S

/** stats.is_level at stats.rolling_level_floor(clock_estimated). */
function isLevel(gap: number, estimated: boolean): boolean {
  return estimated ? Math.abs(Number(pyFixed(gap, 3))) < ESTIMATED_CLOCK_TIE_S : Math.abs(gap) < PB_PRECISION_S
}

/** SegmentBests.donor_net: what piece `seg`'s donor still leads `lap` by across it and its admitted,
 *  resolved neighbours; null on a point piece, the donor's own row, a lap with no row, or an unmatched piece. */
function donorNet(sb: SegmentBests, seg: number, lap: number): number | null {
  const donor = sb.donors[seg]
  if (donor === null || donor === lap || !sb.lapIds.includes(lap)) return null
  const a = sb.lapIds.indexOf(lap), b = sb.lapIds.indexOf(donor)
  const ok = (j: number) => sb.admitted[a][j] && sb.resolved[a][j] && sb.admitted[b][j] && sb.resolved[b][j]
  if (!ok(seg)) return null
  let net = 0
  for (const j of [seg, seg - 1, seg + 1]) if (j === seg || (j >= 0 && j < sb.bests.length && ok(j))) net += sb.times[a][j] - sb.times[b][j]
  return net
}

/** StraightsSection._given_back: the straights whose best is the ideal lap's own minimum there and
 *  whose IDEAL LAP row says its lap "gave all of it back" (stats_ideal.gave_all_back, its floor too). */
function givenBack(sb: SegmentBests | null, report: StraightStat[], best: number | null): Set<number> {
  const out = new Set<number>()
  const a = sb && best !== null ? sb.lapIds.indexOf(best) : -1
  if (!sb || best === null || a < 0) return out
  for (const st of report) {
    const j = 2 * st.index
    if (j >= sb.bests.length || !sb.admitted[a][j] || st.best !== sb.bests[j]) continue
    const gain = sb.times[a][j] - sb.bests[j]
    const net = gain >= IDEAL_GAIN_FLOOR ? donorNet(sb, j, best) : null
    if (net !== null && gain - net >= IDEAL_GAIN_FLOOR && net <= 0) out.add(st.index)
  }
  return out
}

export function straightsNote(report: StraightStat[], sb: SegmentBests | null, best: number | null,
  opps: Opportunities | null, estimated: boolean, mph = false): string {
  const gone = givenBack(sb, report, best)
  const ranked = report.filter((st) => st.leverage > 0 && st.delta !== null && !isLevel(st.med! - st.best!, estimated))
    .sort((x, y) => y.leverage - x.leverage)
  const at = ranked.findIndex((st) => !gone.has(st.index))
  const top = at < 0 ? null : ranked[at]
  const above = ranked.slice(0, top ? at : undefined).map((st) => st.ring)
  const why = 'the lap that set the straight\'s best gave all of that time back in the corners beside it.'
  if (!top) {
    if (!above.length) return ''
    const names = above.map((c) => `C${c}`)
    const after = names.length === 1 ? names[0] : `each of ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    return `No slow exit to rank: after ${after}, ${why}`
  }
  let text = `Slow exit costing the most: C${top.ring}. Your usual exit is ${pyFixed(Math.abs(top.delta!) * (mph ? MPH : 1), 1)} ` +
    `${mph ? 'mph' : 'km/h'} under your best lap's, and the ${top.label} straight after it takes ${pyFixed(top.med! - top.best!, 2)} s longer than its best.`
  if (above.length) text += ` Not ${cornerNames(above)}: after ${above.length === 1 ? 'it' : 'each'}, ${why}`
  // The Coaching tab's start: its lead and the ranked rows its theme cannot separate from it.
  const rows = opps?.enough ? shortlistOf(opps.rows) : []
  const lead = rows.length ? rows[0].cid : null
  if (lead === null) return text
  const tied = leadTies(opps!.rows, lead).map((r) => r.cid)
  const start = tied.length ? tied : [lead]
  if (start.length === 1 && start[0] === top.ring) return `${text} C${top.ring} is also where the Coaching tab starts.`
  const names = cornerNames(start)
  if (start.includes(top.ring)) return `${text} The Coaching tab starts with ${names} — this is one of them.`
  return `${text} The Coaching tab starts with ${names}: it ranks the time lost inside the corners, and a straight is outside every corner.`
}

// ---- WEB-39: COASTING (studio/stats_coasting.py) --------------------------------------------------
// Session.coast_report: every clean lap's coasting spans (the coast channel) split over the corner/
// straight partition on the lap's own odometer and clock, ranked by seconds per lap; a place is
// "tied" with the leader unless a seeded paired sign-flip test (stats.paired_signflip_p, numpy's
// default_rng(0).integers(0, 2) draws) separates it at p < 0.05. Heading, note and cells as
// CoastingSection.refresh prints them. NOT PORTED: the hovers.

export const COAST_COLUMNS = ['Where', 's / lap', 'Laps', 'Share %', 'vs the top place'] as const
const COAST_LEAD_ALPHA = 0.05, COAST_SIGNFLIP_DRAWS = 10_000
const COAST_LIST_MIN_S = MIN_COAST_S / 5, COAST_NAMES_MAX = 6

/** stats.coast_seconds_by_piece: one lap's coasting seconds inside each piece of `edges`. */
export function coastSecondsByPiece(spans: { startDist: number; endDist: number }[], edges: number[],
  dist: Float64Array, elapsed: Float64Array): number[] {
  const out = new Array<number>(Math.max(edges.length - 1, 0)).fill(0)
  if (!out.length || dist.length < 2) return out
  for (const sp of spans) {
    for (let j = 0; j < out.length; j++) {
      const a = Math.max(edges[j], sp.startDist), b = Math.min(edges[j + 1], sp.endDist)
      if (b > a) { const [tb, ta] = interp([b, a], dist, elapsed); out[j] += tb - ta }
    }
  }
  return out
}

/** stats.paired_signflip_p over the columns of `d` (laps × k). */
export function pairedSignflipP(d: number[][], draws = COAST_SIGNFLIP_DRAWS, seed = 0): number[] {
  const n = d.length, k = n ? d[0].length : 0
  if (!n || !k) return new Array<number>(k).fill(1)
  const obs = Array.from({ length: k }, (_, j) => { let s = 0; for (let i = 0; i < n; i++) s += d[i][j]; return Math.abs(s / n) })
  const g = new PCG64(seed), sg = new Float64Array(n), hits = new Array<number>(k).fill(0)
  for (let r = 0; r < draws; r++) {
    for (let i = 0; i < n; i++) sg[i] = (g.nextUint32() >>> 31) * 2 - 1   // Lemire on [0, 1]: the top bit
    for (let j = 0; j < k; j++) {
      let s = 0
      for (let i = 0; i < n; i++) s += sg[i] * d[i][j]
      if (Math.abs(s) / n >= obs[j] - 1e-12 * Math.max(obs[j], 1.0)) hits[j]++
    }
  }
  return hits.map((h) => (1.0 + h) / (draws + 1.0))
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
/** Python's f"{x:.0f}": half to even where the double is an exact tie. */
const fixed0 = (x: number) => { const r = Math.round(x); return (Math.abs(x - Math.trunc(x)) === 0.5 && r % 2 ? r - 1 : r).toFixed(0) }

/** stats.coast_report + CoastingSection.refresh + coast_note; null without a lap row. */
export function coastTable(cids: number[], m: number[][]): (LabelledRows & { note: string }) | null {
  if (!m.length) return null
  const n = m.length, np_ = 2 * cids.length + 1
  const mean = Array.from({ length: np_ }, (_, j) => { let s = 0; for (let i = 0; i < n; i++) s += m[i][j]; return s / n })
  const perLap = pairwiseSum(mean, 0, np_)
  const order = mean.map((v, j) => [v, j] as const).filter(([v]) => v > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, j]) => j)
  const laps = plural(n, 'clean lap'), these = n === 1 ? 'this' : 'these'
  if (!order.length) return { heading: 'COASTING', note: `No coasting was detected on the ${laps}.`, rows: [] }
  const lead = order[0], rest = order.slice(1), tied = new Set([lead])
  if (rest.length) pairedSignflipP(m.map((r) => rest.map((j) => r[lead] - r[j]))).forEach((p, q) => { if (p >= COAST_LEAD_ALPHA) tied.add(rest[q]) })
  const sep = tied.size === 1
  const places = order.map((j) => {
    const [label, ring] = j % 2 ? [`C${cids[(j - 1) >> 1]}`, cids[(j - 1) >> 1]] : straightLabel(cids, j >> 1)
    return { label, ring, s: mean[j], laps: m.filter((r) => r[j] > 0).length, share: mean[j] / perLap, tied: tied.has(j) }
  })
  const listed = places.filter((p) => p.s >= COAST_LIST_MIN_S), unlisted = places.length - listed.length
  const heading = unlisted ? `COASTING · ${unlisted} ${unlisted === 1 ? 'place' : 'places'} under ${COAST_LIST_MIN_S.toFixed(2)} s/lap not listed` : 'COASTING'
  const p0 = places[0]
  let note: string
  if (!listed.length) note = `Too little coasting to list on the ${laps}: under ${COAST_LIST_MIN_S.toFixed(2)} s a lap in every place.`
  else if (places.length === 1) note = `All the coasting on the ${laps} is in ${p0.label}: ${p0.s.toFixed(2)} s a lap.`
  else if (sep) note = `${p0.label} holds the most coasting — ${p0.s.toFixed(2)} s a lap, more than ${places[1].label} (${places[1].s.toFixed(2)} s) or anywhere else by a margin ${these} ${laps} can separate.`
  else {
    const t = places.filter((p) => p.tied), names = t.map((p) => p.label)
    const list = names.length > COAST_NAMES_MAX ? `${names.slice(0, COAST_NAMES_MAX).join(', ')} and ${names.length - COAST_NAMES_MAX} more`
      : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    note = `No one place leads: ${list} are tied — between ${Math.min(...t.map((p) => p.s)).toFixed(2)} and ${p0.s.toFixed(2)} s of coasting a lap, and ${these} ${laps} cannot put them in order.`
  }
  return { heading, note, rows: listed.map((p) => ({ n: p.ring, cells: [p.label, p.s.toFixed(2), `${p.laps}/${n}`, fixed0(p.share * 100.0),
    !p.tied ? 'less' : sep ? 'top' : 'tied'] })) }
}

/** Session._coast_rows: the clean laps' piece seconds; null without corners / a lap / channels. */
export function coastRows(sc: SessionCorners, ch: SessionChannels | null | undefined): number[][] | null {
  const ca = sc.corners
  if (!ca || !ca.list.length || !sc.clean.length || !ch) return null
  const interior = ca.list.flatMap((c) => [c.enter, c.exit])
  const rows: number[][] = []
  for (const id of sc.clean) {
    const L = sc.arrays(id)
    if (L.d.length < 2 || !(L.d[L.d.length - 1] > 0)) continue
    const total = L.d[L.d.length - 1]
    const edges = [0.0, ...projectOnLap(interior, ca.totalRef, total, ca.aligns.get(id) ?? null), total]
    rows.push(coastSecondsByPiece(ch.laps.get(id)?.coasts ?? [], edges, L.d, L.elapsed))
  }
  return rows.length ? rows : null
}

// ---- WEB-39: CORNERS' "Grip (est)" (driving.corner_grip over DrivingChannels' session envelope) ---
// Per clean lap and corner, the median combined g (hypot of the meter's lateral and the longitudinal
// it shows, read off the meter BY LABEL at the lap's own fix times) inside the corner's window on
// that lap's odometer, over the session envelope (driving.grip_envelope: the p98 of the combined g
// over the moving samples, floored 0.3 g), clipped at 1.1; the column is the median over the laps
// whose window matched at both edges, printed as a whole %. Reads Session.g: the LATE message.

const GRIP_ENV_PCT = 98.0, GRIP_ENV_FLOOR = 0.3, CORNER_GRIP_CLIP = 1.1
export const CORNERS_GRIP_HEADING = 'CORNERS · speeds in km/h · grip %'

export function gripCells(sc: SessionCorners, g: { t: Float64Array; lat: Float64Array; long: Float64Array; source: 'accl' | 'gps' } | null,
  traceT: Float64Array, traceKmh: Float64Array): string[] | null {
  const ca = sc.corners
  if (!ca || !ca.list.length || !sc.clean.length) return null
  const n = ca.list.length
  const cols: number[][] = ca.list.map(() => [])
  if (g && g.t.length) {
    // grip_envelope, its three series paired at one index on the g grid
    // (a GPS meter carries no long_g_gps: the envelope's longitudinal is then speed_long_g on the
    // g grid, while the per-lap numerator reads the meter's own long_g)
    const speed = interp(g.t, traceT, traceKmh)
    const lc = g.source === 'gps' && g.t.length >= 2 ? speedLongG(speed, g.t) : g.long
    const m = Math.min(lc.length, g.lat.length, speed.length)
    const mag: number[] = [], all: number[] = []
    for (let i = 0; i < m; i++) { const v = Math.hypot(lc[i], g.lat[i]); all.push(v); if (speed[i] > MOVING_KMH) mag.push(v) }
    const env = m ? Math.max(percentile(mag.length ? mag : all, GRIP_ENV_PCT), GRIP_ENV_FLOOR) : GRIP_ENV_FLOOR
    const interior = ca.list.flatMap((c) => [c.enter, c.exit])
    for (const id of sc.clean) {
      const st = ca.stats.get(id), seg = ca.segs.get(id)
      if (!st || st.length !== n) continue
      const L = sc.arrays(id), total = L.d[L.d.length - 1]
      if (!(total > 0)) continue
      const t = sc.cols(id).t
      const lg = interp(t, g.t, g.long), la = interp(t, g.t, g.lat)
      const p = projectOnLap(interior, ca.totalRef, total, ca.aligns.get(id) ?? null)
      const len = Math.min(L.d.length, lg.length, la.length)
      for (let k = 0; k < n; k++) {
        if (!seg || !seg.edgeOk[2 * k] || !seg.edgeOk[2 * k + 1]) continue
        const w: number[] = []
        for (let i = 0; i < len; i++) if (L.d[i] >= p[2 * k] && L.d[i] <= p[2 * k + 1]) w.push(Math.hypot(la[i], lg[i]))
        cols[k].push(w.length ? Math.min(median(w) / env, CORNER_GRIP_CLIP) : 0.0)
      }
    }
  }
  return cols.map((c) => (c.length ? fixed0(median(c) * 100.0) : DASH))
}
