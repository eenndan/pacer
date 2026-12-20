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
// NOT PORTED: the desktop's eighth column, "Grip (est)" — driving.corner_grip reads the lap's g
// against the session's g-g envelope, which the web does not build yet. And every hover tooltip.

import type { BrakeDetail, BrakeRows } from './brakePoints'
import type { SessionCorners } from './corners'
import { median, percentile, sigma } from './np'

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
  marked: boolean
}

/** Python's round(x, d) on the binary value (half to even where the double is an exact tie). */
function pyRound(x: number, d: number): number {
  const s = x.toFixed(d), r = Number(s)
  const f = 10 ** d, k = x * f
  if (Math.abs(k - Math.trunc(k)) === 0.5 && Number.isInteger(k * 2)) {
    const lo = Math.floor(k), even = lo % 2 === 0 ? lo : lo + 1
    return even / f
  }
  return r
}

function fixed(v: number | null, d: number): string { return v === null ? DASH : v.toFixed(d) }

/** _signal.fmt_signed(v, 2). */
export function fmtSigned(v: number, d = 2): string {
  const text = Math.abs(v).toFixed(d)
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
  const times: number[][] = [], apex: number[][] = []
  for (let k = 0; k < n; k++) { times.push([]); apex.push([]) }
  for (const id of sc.clean) {
    const st = ca.stats.get(id), seg = ca.segs.get(id)
    if (!st || st.length !== n) continue
    for (let k = 0; k < n; k++) {
      const ok = !!seg && seg.edgeOk[2 * k] && seg.edgeOk[2 * k + 1]
      if (!ok) continue
      if (Number.isFinite(st[k].timeS)) times[k].push(st[k].timeS)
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
    return { c, m, best, med, sig, half, score: half !== null && loss !== null ? half * loss : 0.0,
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
    return {
      cid: r.c.cid, direction: r.c.direction > 0 ? 'left' as const : 'right' as const, marked: marked.has(i),
      cells: [`C${r.c.cid}`, fixed(r.best, 2), fixed(r.med, 2), fixed(r.m >= MIN_SPREAD_LAPS ? r.sig : null, 2), loss,
        fixed(r.apexBest, 1), fixed(r.apexMed, 1)],
    }
  })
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
