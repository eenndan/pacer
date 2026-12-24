// WEB-61: the desktop Corners tab's "Quickest passes" view (studio/lap_table.py QuickestPassTable over
// studio/stats.py quickest_passes / quickest_sectors): per corner — and, with sector lines, per
// sector — the quickest counted pass, its lap and the laps LEVEL with it, read off the CORNERS BY LAP
// cells (the SPLITS cells for a sector) and nothing else, so its time is the CORNERS table's Best (the
// SPLITS best) by construction. DOM-free: the worker builds the rows, the Stats panel lays them out.
//
// "Level" is the app's timing step, compared on the printed milliseconds (stats.is_level): 0.07 s
// (library.PB_PRECISION_S), 0.15 s under an estimated clock (lap_race.ESTIMATED_CLOCK_TIE_S); a
// sector's is stats.SECTOR_LEVEL_S (0.15 s) or that clock's, whichever is wider. The ★ goes only on a
// quickest that stands ALONE — nothing level with it, a runner-up, and the gap to it clearing the
// step plus what the quickest of n passes reads quick by luck alone (stats.quickest_luck_s, a fit on
// Blom's expected maximum) — and only while the timing is verified.
//
// Cells, as QuickestPassTable.refresh prints them: Corner ("C3", "S1"…) · Quickest (the time to the
// hundredth, " ★" when alone; "–" untimed) · Lap ("–" untimed) · Level with (quickest_level_text, or
// for the row being cycled quickest_cycle_text without "playing"/"looping": the web plays no clip).
// Above them "N laps not counted" (the laps a reader could expect counted that are no grid row, or
// have a blank cell) and the legend "Level = within 0.07 s[ · sectors 0.15 s]"; with corners but no
// grid, the view's empty state. NOT PORTED: the
// not-counted and legend hovers (the cells' hovers: statsHoverMore.ts, WEB-80). A row's click plays the
// pass and says so in the desktop's words: app/pass.ts over analysis/pass.ts (WEB-113).

import { pyFixed } from './ideal'
import { pyRound } from './statsTables'

export const LEVEL_S = 0.07            // library.PB_PRECISION_S
const ESTIMATED_CLOCK_TIE_S = 0.15     // lap_race.ESTIMATED_CLOCK_TIE_S
const SECTOR_LEVEL_S = 0.15            // stats.SECTOR_LEVEL_S
export const MATRIX_MIN_LAPS = 5              // stats.MATRIX_MIN_LAPS
const STAR = ' ★'                      // lap_table.BEST_SECTOR_MARK
const NONE = '–'                       // the untimed cells' en dash (QuickestPassTable.refresh)
export const QUICKEST_COLUMNS = ['Corner', 'Quickest', 'Lap', 'Level with'] as const
export const QUICKEST_NEEDS_LAPS = 'Needs more laps'
// stats._QUICKEST_LUCK_FIT[(kind, "next")]: the only gap the ★ reads.
const LUCK_NEXT = { corner: [0.0034, 0.0091], sector: [0.0232, 0.0053] } as const

/** Python's round(x) to an integer: half to even on an exact tie. */
function pyRoundInt(x: number): number {
  const r = Math.round(x)
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r
}

/** Python's round(x, 3) and f"{v:.2f}": the shared exact formatter (WEB-66). */
const round3 = (x: number) => pyRound(x, 3)
const fixed = pyFixed

/** statistics.NormalDist().inv_cdf(p) for 0.5 < p < 1 − 1.4e-11: Wichura's AS241, CPython's coefficients. */
export function invNormCdf(p: number): number {
  const q = p - 0.5
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q
    const num = (((((((2.5090809287301226727e+3 * r + 3.3430575583588128105e+4) * r + 6.7265770927008700853e+4) * r +
      4.5921953931549871457e+4) * r + 1.3731693765509461125e+4) * r + 1.9715909503065514427e+3) * r +
      1.3314166789178437745e+2) * r + 3.3871328727963666080e+0) * q
    const den = (((((((5.2264952788528545610e+3 * r + 2.8729085735721942674e+4) * r + 3.9307895800092710610e+4) * r +
      2.1213794301586595867e+4) * r + 5.3941960214247511077e+3) * r + 6.8718700749205790830e+2) * r +
      4.2313330701600911252e+1) * r + 1.0)
    return num / den
  }
  // The tail below r = 5 only: past it 1 − p < 1.4e-11, a count of passes no session reaches
  // (luckNextS asks p = (n − 0.375) / (n + 0.25) for n ≥ 5).
  const r = Math.sqrt(-Math.log(q <= 0 ? p : 1.0 - p)) - 1.6
  const num = (((((((7.7454501427834140764e-4 * r + 2.2723844989269184583e-2) * r + 2.4178072517745061177e-1) * r +
    1.2704582524523683826e+0) * r + 3.6478483247632045060e+0) * r + 5.7694972214606914055e+0) * r +
    4.6303378461565452959e+0) * r + 1.4234371107496835773e+0)
  const den = (((((((1.0507500716444168432e-9 * r + 5.4759380849953449460e-4) * r + 1.5198666563616457197e-2) * r +
    1.4810397642748007459e-1) * r + 6.8976733498510000455e-1) * r + 1.6763848301838038494e+0) * r +
    2.0531916266377588219e+0) * r + 1.0)
  const x = num / den
  return q < 0 ? -x : x
}

/** stats.quickest_luck_s(key, n, "next"): n clamped up to MATRIX_MIN_LAPS, 0 under two passes. */
export function luckNextS(sector: boolean, n: number): number {
  if (n < 2) return 0
  const m = Math.max(n, MATRIX_MIN_LAPS)
  const [a, b] = LUCK_NEXT[sector ? 'sector' : 'corner']
  return Math.max(0, round3(a + b * invNormCdf((m - 0.375) / (m + 0.25))))
}

/** stats.is_level: strictly inside the step, the gap read to the millisecond at the estimated step. */
export function isLevel(gap: number, floor: number): boolean {
  return floor === LEVEL_S ? Math.abs(gap) < LEVEL_S : Math.abs(round3(gap)) < floor
}

/** stats.with_luck */
export function withLuck(level: number, luck: number): number {
  return luck <= 0 ? level : round3(level + luck)
}

export interface QuickestRow {
  /** The stretch key: a corner's cid, or a sector's stats.sector_key (−1 for S1). */
  key: number
  direction: 'left' | 'right' | null
  /** Corner · Quickest · Lap · Level with, as printed with nothing cycled. */
  cells: string[]
  star: boolean
  /** The laps a click plays in turn (lap numbers, 1-based): the quickest, then each level lap. */
  laps: number[]
  /** quickest_cycle_text for each k of `laps` (the "Level with" cell while row k is cycled). */
  cycle: string[]
  /** WEB-80, the cells' hovers: QuickestPass.alone (clear of the step plus the luck, verified or
   *  not), the passes counted and the luck term the ★ reads (stats.quickest_luck_s). */
  alone: boolean
  nc: number
  luck: number
  /** WEB-113: per lap of `laps`, the pass's clip (Session.stretch_clip), telemetry-clock [start, end];
   *  absent from an older saved session, or when a pass has none (a click then only shows it). */
  clips?: [number, number][]
}

/** WEB-113: each row's clips, all or none. */
export function withClips(part: QuickestPart | null, clip: (lap: number, key: number) => [number, number] | null): QuickestPart | null {
  for (const r of part?.rows ?? []) {
    const c = r.laps.map((n) => clip(n - 1, r.key))
    if (c.length && c.every((x) => x)) r.clips = c as [number, number][]
  }
  return part
}

export interface QuickestPart {
  levelS: number
  rows: QuickestRow[]
  /** Lap ids (0-based) not counted at one stretch or more, sorted. */
  notCounted: number[]
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** stats._quickest_column + QuickestPassTable.refresh's cells for one stretch. `counted(r)`: row r's
 *  cell is counted (a corner's resolved mask; every non-blank sector cell). */
function column(key: number, label: string, direction: QuickestRow['direction'], ids: number[],
  cells: (number | null)[][], c: number, counted: (r: number) => boolean, levelS: number, verified: boolean): QuickestRow {
  const marks: [number, number][] = []
  ids.forEach((lap, r) => { const v = cells[r][c]; if (v !== null && counted(r)) marks.push([v, lap]) })
  // sorted((t, lap)): by time, then lap id
  marks.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (!marks.length) return { key, direction, cells: [label, NONE, NONE, 'not timed'], star: false, laps: [], cycle: [], alone: false, nc: 0, luck: 0 }
  const [best, lap] = marks[0]
  const ms = (x: number) => pyRoundInt(x * 1000)
  const gaps = marks.slice(1).map(([t]) => (ms(t) - ms(best)) / 1000)
  const level = marks.slice(1).filter((_, k) => isLevel(gaps[k], levelS))
  const next = gaps.length ? round3(gaps[0]) : null
  const sector = key < 0
  const luck = luckNextS(sector, marks.length)
  const alone = !level.length && next !== null && !isLevel(next, withLuck(levelS, luck))
  const star = verified && alone
  const text = level.length ? plural(level.length, 'more lap') : next === null ? 'no other lap counted' : `none · next +${next.toFixed(3)}`
  const order: [number, number][] = [[best, lap], ...level]
  const cycle = order.map(([t, id], k) => level.length ? `lap ${id + 1} (${fixed(t, 2)}) · ${k + 1} of ${order.length}` : text)
  return { key, direction, cells: [label, fixed(best, 2) + (star ? STAR : ''), String(lap + 1), text], star,
    laps: order.map(([, id]) => id + 1), cycle, alone, nc: marks.length, luck }
}

/** Session.quickest_passes over the CORNERS BY LAP matrix (rows `ids`, the consistency laps; null
 *  without the grid). `expected`: the laps a reader could expect counted (valid ∪ excluded). */
export function quickestCorners(m: { ids: number[]; cells: (number | null)[][]; resolved: boolean[][] } | null,
  corners: { cid: number; direction: 'left' | 'right' }[], expected: number[], estimated: boolean, verified: boolean): QuickestPart | null {
  if (!m || !corners.length) return null
  const levelS = estimated ? ESTIMATED_CLOCK_TIE_S : LEVEL_S
  const partial = new Set(expected.filter((id) => !m.ids.includes(id)))
  m.ids.forEach((id, r) => { if (!m.cells[r].every((v, c) => v !== null && m.resolved[r][c])) partial.add(id) })
  const rows = corners.map((c, k) => column(c.cid, `C${c.cid}`, c.direction, m.ids, m.cells, k, (r) => m.resolved[r][k], levelS, verified))
  return { levelS, rows, notCounted: [...partial].sort((a, b) => a - b) }
}

/** Session.quickest_sectors over the SPLITS matrix (rows `ids`; a row is null where a split is
 *  missing or not positive; null without the grid). */
export function quickestSectors(m: { ids: number[]; cells: (number[] | null)[]; columns: number } | null,
  expected: number[], estimated: boolean, verified: boolean): QuickestPart | null {
  if (!m) return null
  const levelS = Math.max(SECTOR_LEVEL_S, estimated ? ESTIMATED_CLOCK_TIE_S : LEVEL_S)
  const partial = new Set(expected.filter((id) => !m.ids.includes(id)))
  m.ids.forEach((id, r) => { if (m.cells[r] === null) partial.add(id) })
  const cells = m.cells.map((row) => row ?? new Array<number | null>(m.columns).fill(null))
  const rows = Array.from({ length: m.columns }, (_, c) =>
    column(-(c + 1), `S${c + 1}`, null, m.ids, cells, c, () => true, levelS, verified))
  return { levelS, rows, notCounted: [...partial].sort((a, b) => a - b) }
}

export interface QuickestView {
  /** The legend (lap_table.level_note), or null where the desktop hides it (no grid). */
  level: string | null
  /** "N laps not counted", or null. */
  notCounted: string | null
  rows: QuickestRow[]
  /** With corners but no grid: the empty state's title and body. */
  empty: { title: string; body: string } | null
}

/** QuickestPassTable.refresh + CornersPage._apply's texts: the corner rows, then the sector rows. */
export function quickestView(corners: QuickestPart | null, sectors: QuickestPart | null, counted: number): QuickestView {
  if (!corners) {
    return { level: null, notCounted: null, rows: [], empty: { title: QUICKEST_NEEDS_LAPS,
      body: `Quickest passes are read off the Stats page's CORNERS BY LAP, which needs ${MATRIX_MIN_LAPS} clean laps; ` +
        `this session has ${counted}. The Lap view still shows each lap's corners.` } }
  }
  const left = new Set([...corners.notCounted, ...(sectors?.notCounted ?? [])])
  const level = `Level = within ${corners.levelS.toFixed(2)} s` + (sectors ? ` · sectors ${sectors.levelS.toFixed(2)} s` : '')
  return { level, notCounted: left.size ? `${plural(left.size, 'lap')} not counted` : null,
    rows: [...corners.rows, ...(sectors?.rows ?? [])], empty: null }
}

// ---- the "Every lap" strip (stats.pass_strip, WEB-223) ----------------------------------------------------------------
/** One counted pass: `x` its place from the quickest (0) to the slowest on the scale (1); `behind` a ▼ pass, off the scale. */
export interface StripMark { lapN: number; timeS: number; x: number; level: boolean; behind: boolean }
/** `band`: how much of the scale the timing step is; `typical`: the median pass's place, null under five passes. */
export interface PassStrip { band: number; typical: number | null; typicalS: number | null; marks: StripMark[] }
const STRIP_MIN_SPAN_STEPS = 2
/** `of`: the counted times by lap (typical.ts counted); `level`: the row's own play order; `behind`: its ▼ laps. */
export function passStrip(of: ReadonlyMap<number, number>, level: readonly number[], behind: ReadonlySet<number>, levelS: number): PassStrip | null {
  if (!of.size) return null
  const all = [...of.values()].sort((a, b) => a - b), lo = all[0]!, k = all.length >> 1
  const hi = Math.max(lo + STRIP_MIN_SPAN_STEPS * levelS, ...[...of].flatMap(([n, t]) => (behind.has(n) ? [] : [t]))), span = hi - lo
  const x = (t: number): number => Math.min(Math.max((t - lo) / span, 0), 1)
  const typicalS = all.length < MATRIX_MIN_LAPS ? null : all.length % 2 ? all[k]! : (all[k - 1]! + all[k]!) / 2
  return { band: levelS / span, typicalS, typical: typicalS === null ? null : x(typicalS),
    marks: [...of].sort((a, b) => a[0] - b[0]).map(([lapN, t]) => ({ lapN, timeS: t, x: behind.has(lapN) ? 1 : x(t), level: level.includes(lapN), behind: behind.has(lapN) })) }
}
