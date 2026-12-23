// Sector timing and the Stats page's SECTORS and SPLITS tables (WEB-53) — the port of
// studio/session.py's lap_sector_splits (with _project_sector_lines, _collapsed_sector_lines,
// _sector_drift → CornerModel.sector_shift), bests.session_best_splits, consistency.sector_sigmas,
// stats.sector_medians / sector_counts / split_matrix, and the cells stats_panel._refresh_sectors
// and _refresh_splits print. Pure TypeScript over the lap columns the session already memoized.
//
// LINES ARE INPUT. The desktop has sector lines only when the driver adds them (the map's "Add
// sector", which places evenly spaced lines he then drags) or a saved track / the recording's
// sidecar carries them; with none, both tables are hidden. WEB-54: the web's map has Add sector /
// Reset sectors (app/Sectors.tsx), which feed `Analysis.sectors(lines)` through a sectors-only
// worker. Lines are [x1, y1, x2, y2] in the session's LOCAL metres (Session.x / y's frame).
//
// THE SPLITS. Each line's lap distance is where the lap's trace — first shifted onto the session's
// consensus line (the robust receiver de-drift) — crosses the line's INFINITE extension inside a
// window around the nearest pass; the elapsed time at each boundary is interpolated on (odometer,
// elapsed). A line that lands within 0.2 % of the lap odometer of an earlier line on ANY valid lap
// is dropped for the whole session. N surviving lines give N+1 splits summing to the lap time.
//
// WEB-55: the lap table's S cells (lap_table.LapTable.refresh + _apply_highlights' texts) and the
// charts' boundary guides (Session.sector_plot_positions' best-lap odometer metres) ride here too.
//
// The cells' hovers are built on the page (statsHoverMore.ts, WEB-80) off `cnt` and SPLITS' `tip`. Quickest passes' sector rows: analysis/quickest.ts (WEB-61).

import { consensusOffset, residualScale, robustShift, sessionGeometry, type Geometry, type LapCols,
  type SessionCorners, type Trace } from './corners'
import { interp } from './lag'
import { median, percentile, sigma } from './np'
import { pyFixed } from './ideal'
import { fmtTime, MATRIX_MIN_LAPS, pyRound } from './statsTables'
import { quickestSectors, withClips, type QuickestPart } from './quickest'
import { PASS_LEAD_S, PASS_TAIL_S } from './slowLaps'

export type SectorLine = readonly [number, number, number, number]

const SECTOR_DEDUPE_FRAC = 0.002     // Session._SECTOR_DEDUPE_FRAC
const ROLLING_SEARCH_FRAC = 0.02     // bests.ROLLING_SEARCH_FRAC
const MIN_SPREAD_LAPS = 3            // stats.MIN_SPREAD_LAPS
const MATRIX_SCALE_MIN_S = 0.30      // stats.MATRIX_SCALE_MIN_S
const MATRIX_SCALE_PCT = 90.0
const DASH = '—'
const BEST_SECTOR_MARK = ' ★'        // lap_table.BEST_SECTOR_MARK
const BEHIND = '▼'                   // theme.DELTA_BEHIND_ARROW

export const SECTOR_COLUMNS = ['Sector', 'Best', 'Median', 'σ (s)'] as const

export interface SectorTables {
  /** SECTORS: per split column S{k} · Best · Median · σ (s); absent with no sector line. */
  sectors: { n: number; cells: string[]; cnt: number }[] | null
  /** SPLITS: Lap · S1… · Lap time per clean lap, and the note under it; absent with no sector line
   *  or under MATRIX_MIN_LAPS clean laps. */
  splits: { columns: string[]; rows: { n: number; cells: string[] }[]; note: string
    /** WEB-80, the cells' hovers' figures: per column the typical (median) and best split and the
     *  lap number owning the best; the lap numbers timed as measured (sector_as_measured_ids). */
    tip: { med: (number | null)[]; best: (number | null)[]; lap: (number | null)[]; asm: number[] } } | null
  /** The splits themselves, by lap id (every valid lap), for the gate. */
  byLap: Map<number, number[]>
  /** Lines that collapsed onto an earlier one (Session.collapsed_sector_lines). */
  collapsed: number[]
  /** WEB-55, the lap table's S columns: one per line plus one (sector_count() + 1, collapsed lines
   *  included: their trailing column is blank on every lap), and per valid lap number (1-based)
   *  its cells as the desktop prints them — the split to the hundredth, " ★" on a session best. */
  lapS: { cols: number; byN: Record<number, string[]>; raw?: Record<number, number[]> } | null
  /** WEB-55, the charts' boundary guides: the best lap's ascending boundary odometer metres
   *  (sector_boundary_distances(best), the desktop's 'distance' positions with no reference) and
   *  that lap's length; null with no line or no best lap. */
  guides: { d: number[]; refDistM: number } | null
  /** WEB-61: Corners ▸ Quickest passes' sector rows (Session.quickest_sectors); absent without SPLITS. */
  quickest?: QuickestPart | null
}

/** Python's round() to an integer: half to even. */
function roundHalfEven(x: number): number {
  const f = Math.floor(x), r = x - f
  return r === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(x)
}

function argmin(a: Float64Array, lo: number, hi: number): number {
  let k = lo
  for (let i = lo + 1; i < hi; i++) if (a[i] < a[k]) k = i
  return k
}

/** _signal.polyline_line_crossing over xs[lo:hi]: (k, u) relative to lo, or null. */
function lineCrossing(xs: Float64Array, ys: Float64Array, lo: number, hi: number, l: SectorLine): [number, number] | null {
  const [x1, y1, x2, y2] = l
  const sx = x2 - x1, sy = y2 - y1, mx = (x1 + x2) / 2.0, my = (y1 + y2) / 2.0
  let best = -1, bu = 0, bd = Infinity
  for (let i = lo; i + 1 < hi; i++) {
    const ax = xs[i], ay = ys[i], vx = xs[i + 1] - ax, vy = ys[i + 1] - ay
    const den = vx * sy - vy * sx
    if (den === 0) continue
    const u = ((x1 - ax) * sy - (y1 - ay) * sx) / den
    if (!(u >= 0.0 && u <= 1.0)) continue
    const px = ax + u * vx, py = ay + u * vy
    const d = (px - mx) ** 2 + (py - my) ** 2
    if (d < bd) { bd = d; best = i; bu = u }
  }
  return best < 0 ? null : [best - lo, bu]
}

/** _signal.nearest_on_polyline over xs[lo:hi]. */
function nearestOn(xs: Float64Array, ys: Float64Array, lo: number, hi: number, px: number, py: number): [number, number] {
  let best = lo, bu = 0, bd = Infinity
  for (let i = lo; i + 1 < hi; i++) {
    const ax = xs[i], ay = ys[i], vx = xs[i + 1] - ax, vy = ys[i + 1] - ay
    const n2 = vx * vx + vy * vy
    const u = Math.min(Math.max(n2 > 0.0 ? ((px - ax) * vx + (py - ay) * vy) / n2 : 0.0, 0.0), 1.0)
    const d = (ax + u * vx - px) ** 2 + (ay + u * vy - py) ** 2
    if (d < bd) { bd = d; best = i; bu = u }
  }
  return [best - lo, bu]
}

/** Session._project_sector_lines: each line's odometer metres on this lap (line order) and the
 *  lap's collapse tolerance; null under two samples. */
function projectLines(c: LapCols, shift: [number, number], lines: readonly SectorLine[]): { d: number[]; tol: number } | null {
  const m = Math.min(c.x.length, c.dist.length)
  if (m < 2) return null
  const xs = new Float64Array(m), ys = new Float64Array(m), cum = c.dist
  for (let i = 0; i < m; i++) { xs[i] = c.x[i] - shift[0]; ys[i] = c.y[i] - shift[1] }
  const total = cum[m - 1]
  const half = Math.max(1, roundHalfEven(ROLLING_SEARCH_FRAC * m))
  const d2 = new Float64Array(m)
  const d: number[] = []
  for (const l of lines) {
    const mx = (l[0] + l[2]) / 2.0, my = (l[1] + l[3]) / 2.0
    for (let i = 0; i < m; i++) d2[i] = (xs[i] - mx) ** 2 + (ys[i] - my) ** 2
    const jg = argmin(d2, 0, m)
    const j = argmin(d2, Math.max(0, jg - half), Math.min(m, jg + half + 1))
    const lo = Math.max(0, j - half), hi = Math.min(m, j + half + 1)
    const [k, u] = lineCrossing(xs, ys, lo, hi, l) ?? nearestOn(xs, ys, lo, hi, mx, my)
    d.push(cum[lo + k] + u * (cum[lo + k + 1] - cum[lo + k]))
  }
  return { d, tol: total > 0 ? SECTOR_DEDUPE_FRAC * total : 0.0 }
}

/** Per-column helpers over ragged split lists (the widest row sets the count). */
function columnsOf(rows: number[][]): number[][] {
  const n = rows.reduce((a, r) => Math.max(a, r.length), 0)
  return Array.from({ length: n }, (_, k) => rows.filter((r) => k < r.length).map((r) => r[k]))
}

/** The sector timing and both tables for `lines` on a session. `valid` is Session.valid_lap_ids
 *  (the laps whose columns `sc` memoized); `lapTime` the core's lap time. */
export function sectorTables(sc: SessionCorners, valid: number[], lapTime: (id: number) => number,
  lines: readonly SectorLine[], verified = true, q: { expected: number[]; estimated: boolean } = { expected: valid, estimated: false }): SectorTables {
  // CornerModel.geometry: the clean laps (the best appended) against the best lap's trace.
  const best = sc.best
  const trace = (id: number): Trace => { const c = sc.cols(id); return { x: c.x, y: c.y, d: c.dist } }
  let g: Geometry | null = null
  if (best !== null && lines.length) {
    const bt = trace(best)
    if (bt.d.length >= 2 && bt.d[bt.d.length - 1] > 0) {
      const ids = sc.clean.includes(best) ? sc.clean : [...sc.clean, best]
      const traces = new Map<number, Trace>()
      for (const id of ids) { const t = trace(id); if (t.d.length >= 2 && t.d[t.d.length - 1] > 0) traces.set(id, t) }
      g = sessionGeometry(bt, traces)
    }
  }
  const scale = g ? residualScale(g) : 0
  const shifts = new Map<number, [number, number]>(), untrusted = new Set<number>()
  // CornerModel.sector_shift: (0, 0) with no geometry, or where the robust refit refused the lap.
  const shiftOf = (id: number): [number, number] => {
    let s = shifts.get(id)
    if (s) return s
    s = [0, 0]
    if (g && best !== null) {
      let off = g.lapOffsets.get(id) ?? null
      if (!off) { const t = trace(id); off = t.d.length >= 2 && t.d[t.d.length - 1] > 0 ? consensusOffset(g, t) : null }
      const t = off ? robustShift(off, g.frame.nx, g.frame.ny, scale) : null
      if (t) s = [t[0], t[1]]
      else untrusted.add(id)
    }
    shifts.set(id, s)
    return s
  }
  const projected = new Map<number, { d: number[]; tol: number } | null>()
  const project = (id: number) => {
    if (!projected.has(id)) projected.set(id, projectLines(sc.cols(id), shiftOf(id), lines))
    return projected.get(id)!
  }
  // Session._collapsed_sector_lines: placement order, decided once over every valid lap.
  const dropped = new Set<number>()
  if (lines.length >= 2) {
    const perLap = valid.map(project).filter((p) => p !== null)
    const kept: number[] = []
    for (let k = 0; k < lines.length; k++) {
      if (perLap.some((p) => kept.some((j) => Math.abs(p.d[k] - p.d[j]) <= p.tol))) dropped.add(k)
      else kept.push(k)
    }
  }
  const effective = lines.length - dropped.size
  // Session.lap_sector_splits over sector_boundary_distances.
  const byLap = new Map<number, number[]>()
  for (const id of valid) {
    const c = sc.cols(id)
    const m = Math.min(c.t.length, c.dist.length)
    if (m < 2) { byLap.set(id, []); continue }
    const cum = c.dist.subarray(0, m)
    const elapsed = new Float64Array(m)
    for (let i = 0; i < m; i++) elapsed[i] = c.t[i] - c.t[0]
    const p = lines.length ? project(id) : null
    const bounds = p ? p.d.filter((_, k) => !dropped.has(k)).sort((a, b) => a - b) : []
    const tAt = interp([0.0, ...bounds, cum[m - 1]], cum, elapsed)
    byLap.set(id, Array.from({ length: bounds.length + 1 }, (_, k) => tAt[k + 1] - tAt[k]))
  }
  const out: SectorTables = { sectors: null, splits: null, byLap, collapsed: [...dropped].sort((a, b) => a - b),
    lapS: null, guides: null }
  if (!lines.length) return out
  if (best !== null) {
    const p = project(best), c = sc.cols(best), m = Math.min(c.t.length, c.dist.length)
    if (p && m >= 2) out.guides = { d: p.d.filter((_, k) => !dropped.has(k)).sort((a, b) => a - b), refDistM: c.dist[m - 1] }
  }
  const clean = sc.clean
  const cleanRows = clean.map((id) => byLap.get(id) ?? [])
  // Bests.best_candidate_ids (no missing-chapter rule here: `valid` already leaves those laps out).
  const cands = clean.length ? clean : valid.filter((id) => !sc.offLine.has(id))
  const bests: (number | null)[] = []
  for (let k = 0; k < effective + 1; k++) {
    const vals = cands.map((id) => byLap.get(id) ?? []).filter((r) => k < r.length && Number.isFinite(r[k]) && r[k] > 0).map((r) => r[k])
    bests.push(vals.length ? Math.min(...vals) : null)
  }
  out.lapS = lapCells(valid, byLap, bests, lines.length + 1, verified && clean.length ? new Set(clean) : null, verified)
  const cols = columnsOf(cleanRows)
  // Session.sector_sigmas: no clean lap, no column — the section hides as with no line.
  out.sectors = !cols.length ? null : cols.map((col, k) => {
    const fin = col.filter((v) => Number.isFinite(v))
    const sig = sigma(col)
    const b = k < bests.length ? bests[k] : null
    const sigShown = sig !== null && fin.length >= MIN_SPREAD_LAPS ? sig : null
    return { n: k + 1, cnt: fin.length, cells: [`S${k + 1}`, b !== null ? fmtTime(b) : DASH, fin.length ? fmtTime(median(fin)) : DASH,
      sigShown !== null ? sigShown.toFixed(2) : DASH] }
  })
  out.splits = splitsGrid(clean, cleanRows, effective + 1, lapTime, untrusted)
  // WEB-61: Quickest passes' sector rows, off the SPLITS cells (Session.quickest_sectors).
  if (out.splits) out.quickest = withClips(quickestSectors({ ids: clean, cells: splitCells(cleanRows, effective + 1), columns: effective + 1 },
    q.expected, q.estimated, verified), (lap, key) => {
    // WEB-113, Session.stretch_clip: from before the line it starts at to after the line it ends at
    const sp = byLap.get(lap) ?? [], k = -key - 1
    let enter = sc.cols(lap).t[0]!
    for (let i = 0; i < k; i++) enter += sp[i]!
    return k < sp.length ? [enter - PASS_LEAD_S, enter + sp[k]! + PASS_TAIL_S] : null
  }) ?? undefined
  return out
}

/** Python's f"{v:.2f}" (round half to even on an exact tie, which toFixed rounds up). */
const fixed2 = (v: number) => pyFixed(v, 2)

/** lap_table's S cells: the split to PRINT_DECIMALS, blank past a lap's splits; " ★" where it
 *  prints the column's session best (_signal.is_best_at_print), only on verified timing and never
 *  on a ⚠ lap while any lap is clean (`eligible`: the clean laps, or null for every lap). */
function lapCells(valid: number[], byLap: Map<number, number[]>, bests: (number | null)[], cols: number,
  eligible: Set<number> | null, verified: boolean): SectorTables['lapS'] {
  const byN: Record<number, string[]> = {}, raw: Record<number, number[]> = {}
  for (const id of valid) {
    const sp = raw[id + 1] = byLap.get(id) ?? []
    byN[id + 1] = Array.from({ length: cols }, (_, i) => {
      if (i >= sp.length) return ''
      const v = sp[i]!, b = i < bests.length ? bests[i] : null
      if (!Number.isFinite(v)) return ''
      const star = verified && (!eligible || eligible.has(id)) && b != null && Number.isFinite(b) && pyRound(v, 2) <= pyRound(b, 2)
      return fixed2(v) + (star ? BEST_SECTOR_MARK : '')
    })
  }
  return { cols, byN, raw }
}

const printedGap = (a: number, b: number) => pyRound(pyRound(a, 2) - pyRound(b, 2), 2)

/** stats.split_matrix's rows: a lap's splits, or null where one is missing or not positive. */
function splitCells(rows: number[][], nCols: number): (number[] | null)[] {
  return rows.map((r) => r.length === nCols && r.every((x) => Number.isFinite(x) && x > 0) ? r.slice() : null)
}

/** stats.split_matrix + stats_panel._refresh_splits' cell texts and note. */
function splitsGrid(ids: number[], rows: number[][], nCols: number, lapTime: (id: number) => number,
  untrusted: Set<number>): SectorTables['splits'] {
  if (ids.length < MATRIX_MIN_LAPS || nCols < 2) return null
  const cells = splitCells(rows, nCols)
  const bests: (number | null)[] = [], meds: (number | null)[] = [], scales: number[] = [], lap: (number | null)[] = []
  const owners = ids.filter((_, r) => cells[r] !== null)
  for (let c = 0; c < nCols; c++) {
    const col = cells.filter((r) => r !== null).map((r) => r![c])
    if (!col.length) { bests.push(null); meds.push(null); lap.push(null); scales.push(MATRIX_SCALE_MIN_S); continue }
    let kb = 0
    for (let k = 1; k < col.length; k++) if (col[k] < col[kb]) kb = k
    const m = median(col)
    bests.push(col[kb]); meds.push(m); lap.push(owners[kb]! + 1)
    scales.push(Math.max(MATRIX_SCALE_MIN_S, percentile(col.map((v) => v - m), MATRIX_SCALE_PCT)))
  }
  const out = ids.map((id, r) => {
    const row = cells[r]
    const texts: string[] = [String(id + 1)]
    for (let c = 0; c < nCols; c++) {
      const v = row ? row[c] : null
      if (v === null) { texts.push(DASH); continue }
      const b = bests[c], m = meds[c]
      let text = v.toFixed(2)
      if (b !== null && Number.isFinite(b) && pyRound(v, 2) <= pyRound(b, 2)) text += BEST_SECTOR_MARK
      else if (m !== null && printedGap(v, m) >= pyRound(scales[c], 2)) text = `${BEHIND} ${text}`
      texts.push(text)
    }
    texts.push(row ? fmtTime(lapTime(id)) : DASH)
    return { n: id + 1, cells: texts }
  })
  const lo = Math.min(...scales), hi = Math.max(...scales)
  const scale = lo === hi ? `${lo.toFixed(2)} s` : `${lo.toFixed(2)}–${hi.toFixed(2)} s`
  return {
    columns: ['Lap', ...Array.from({ length: nCols }, (_, c) => `S${c + 1}`), 'Lap time'], rows: out,
    note: `${ids.length} clean laps × ${nCols} sectors. ★ is the sector's best to the hundredth (Quickest ` +
      'passes, on the Corners tab, says how many laps are level with it); ▼ is ' + scale + ' or more ' +
      "slower than that sector's own typical lap, each sector scaled by its own spread.",
    tip: { med: meds, best: bests, lap, asm: ids.filter((id) => untrusted.has(id)).map((id) => id + 1) },
  }
}

/** Session._sector_seg_at: a ±15 m line perpendicular to the trace at `frac` of its SAMPLE count
 *  (not its distance), the direction taken over the next five samples. */
function segAt(xs: ArrayLike<number>, ys: ArrayLike<number>, frac: number): SectorLine {
  const n = xs.length
  const i = Math.min(Math.trunc(n * frac), n - 2)
  const j = Math.min(i + 5, n - 1)
  const dx = xs[j] - xs[i], dy = ys[j] - ys[i]
  const length = Math.hypot(dx, dy) || 1.0
  const nx = -dy / length, ny = dx / length
  const cx = xs[i], cy = ys[i]
  return [cx - nx * 15, cy - ny * 15, cx + nx * 15, cy + ny * 15]
}

/** WEB-54, Session.suggest_sectors: `count` lines evenly subdividing the lap, the k-th at
 *  k/(count+1) of the way round the BEST lap's trace (the full trace when there is no best lap
 *  yet; zero lines when there is not even that). The map's Add sector replaces the whole set with
 *  `suggestSectors(n + 1)` while the lines are still the suggested ones (map_view._add_sector). */
export function suggestSectors(sc: SessionCorners, count: number,
  full: { x: ArrayLike<number>; y: ArrayLike<number> }): SectorLine[] {
  if (count < 1) return []
  let xs: ArrayLike<number> | null = null, ys: ArrayLike<number> = []
  if (sc.best !== null) {
    const c = sc.cols(sc.best)
    if (c.x.length >= 4) { xs = c.x; ys = c.y }
  }
  if (xs === null) {
    if (full.x.length < 4) return Array.from({ length: count }, () => [0, 0, 0, 0] as const)
    xs = full.x; ys = full.y
  }
  const out: SectorLine[] = []
  for (let k = 1; k <= count; k++) out.push(segAt(xs, ys, k / (count + 1)))
  return out
}
