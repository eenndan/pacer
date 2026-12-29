// WEB-172: best lap by session at one track (studio/library.py: is_trustworthy, one_way, _pb_rows, pb_heats, pb_steps, track_summary,
// pb_left_out; studio/library_dialog.py: _pb_xs, _pb_x_range, _pb_y_range, _day_ticks, _show_summary, _show_pb). Which sessions
// count, which of them set a personal best and what is said over the chart: the desktop's own, by check.mjs (dump_diary.py).

import { lapTime } from '../app/format'

/** '' : its best may stand as one. The library's tag else: the line is not confirmed, the clock is estimated, or the lap has a GPS dropout. */
export type Trust = '' | 'provisional' | 'estimated' | 'dropout'
export interface PbSession {
  id: string; track: string | null
  /** "YYYY-MM-DD" by the GPS's clock, on this machine's calendar; null with none. */
  date: string | null; startMs: number
  /** 1 anticlockwise, -1 clockwise, 0 unknown. */
  way: number
  best: number | null; trust: Trust; wet: boolean
}
const PRECISION_S = 0.07, HEAT_MS = 60_000, DAY_S = 86400, DAY_TICKS_MAX = 14, X_PAD_DAYS = 0.45
export const PB_TITLE = 'Best lap by session'
const LEFT_OUT = ['no laps', 'provisional', 'estimated', 'dropout', 'undated'] as const
const WAYS: Record<number, string> = { 1: 'anticlockwise', [-1]: 'clockwise' }
export const wayWord = (way: number): string => WAYS[way] ?? ''
const many = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`

/** Whether the track has sessions known to run each way round. */
export const bothWays = (all: readonly PbSession[], track: string): boolean => [1, -1].every((w) => all.some((r) => r.track === track && r.way === w))
/** `_one_way`: the sessions read beside one that ran `way`, and the name they go by. */
export function oneWay(all: readonly PbSession[], track: string, way: number): [PbSession[], string] {
  const here = all.filter((r) => r.track === track)
  if (!way || !bothWays(all, track)) return [here, track]
  const rows = here.filter((r) => !r.way || r.way === way)
  return [rows, rows.every((r) => r.way === way) ? `${track}, ${WAYS[way]}` : track]
}

const order = <T>(cmp: ((a: T, b: T) => number)[]) => (a: T, b: T): number => { for (const f of cmp) { const d = f(a, b); if (d) return d } return 0 }
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
type Point = PbSession & { date: string; best: number }
/** `_pb_rows`: those that count, in the order they were driven. */
export const points = (rows: readonly PbSession[]): Point[] => rows.filter((r): r is Point => !!r.date && r.best !== null && !r.trust)
  .sort(order<Point>([(a, b) => cmp(a.date, b.date), (a, b) => +!a.startMs - +!b.startMs, (a, b) => a.startMs - b.startMs, (a, b) => a.best - b.best]))
/** `best_entry`: the session with the track's best lap. */
export const bestOne = (rows: readonly PbSession[]): PbSession | undefined => rows.filter((r) => r.best !== null && !r.trust)
  .reduce<PbSession | undefined>((a, b) => (!a || b.best! < a.best! || (b.best === a.best && cmp(b.date ?? '', a.date ?? '') < 0) ? b : a), undefined)

/** `pb_heats`: the heat of each point; two cameras on one heat share a number. */
export function heats(pts: readonly PbSession[]): number[] {
  const out = pts.map((_, i) => i), groups: number[][] = []
  for (const i of pts.flatMap((p, i) => (p.startMs ? [i] : [])).sort((a, b) => pts[a]!.startMs - pts[b]!.startMs)) {
    const g = groups.find((h) => { const a = pts[h[0]!]!, p = pts[i]!; return p.startMs - a.startMs <= HEAT_MS && !(p.way && a.way && p.way !== a.way) })
    if (g) g.push(i); else groups.push([i])
  }
  for (const g of groups) { const first = Math.min(...g); for (const i of g) out[i] = first }
  return out
}
export const level = (gapS: number): boolean => Math.abs(gapS) < PRECISION_S
/** `pb_steps`: the points that set a personal best. The first only sets the bar. */
export function steps(best: readonly number[], heat: readonly number[]): number[] {
  const out: number[] = [], seen = new Set<number>()
  heat.forEach((h, first) => {
    if (seen.has(h)) return
    seen.add(h)
    const earlier = best.filter((_, j) => j < first && heat[j] !== h)
    if (!earlier.length) return
    const top = heat.reduce((t, k, j) => (k === h && best[j]! < best[t]! ? j : t), first), prior = Math.min(...earlier)
    if (best[top]! < prior && !level(prior - best[top]!)) out.push(top)
  })
  return out.sort((a, b) => a - b)
}

export interface PbChart {
  /** "Bowl  ·  12 sessions  ·  best 1:08.201 (2026-06-14)  ·  3 PBs  ·  improving" */
  summary: string
  title: string
  /** Where there is nothing to draw: why. */
  empty: string | null
  points: { id: string; x: number; y: number; pb: boolean; wet: boolean; date: string; startMs: number }[]
  x: [number, number]; y: [number, number]
}
/** Of one track's sessions (`oneWay`). x in seconds since 1970: a day's sessions spread over it in the order they were driven. */
export function pbChart(rows: readonly PbSession[], name: string): PbChart {
  const pts = points(rows), heat = heats(pts), ys = pts.map((p) => p.best), set = steps(ys, heat), n = rows.length
  const said = [name, many(n, 'session')]
  if (pts.length) {
    const top = pts.reduce((a, b) => (b.best < a.best || (b.best === a.best && b.date < a.date) ? b : a))
    said.push(`best ${lapTime(top.best)} (${top.date})`)
    if (set.length) said.push(many(set.length, 'PB'))
    const last = heat[heat.length - 1], earlier = ys.filter((_, i) => heat[i] !== last)
    if (earlier.length) {
      const d = Math.min(...ys.filter((_, i) => heat[i] === last)) - Math.min(...earlier)
      said.push(level(d) ? 'level with your PB' : d < 0 ? 'improving' : 'off your PB')
    }
  }
  const seen = new Map<string, number>(), perDay = new Map<string, number>()
  for (const p of pts) perDay.set(p.date, (perDay.get(p.date) ?? 0) + 1)
  const xs = pts.map(({ date }) => {
    const k = seen.get(date) ?? 0
    seen.set(date, k + 1)
    return Date.parse(date) / 1000 + (DAY_S * (k + 1)) / (perDay.get(date)! + 1)
  })
  const over = n > ys.length ? `${ys.length} of ${many(n, 'session')}` : many(ys.length, 'session'), wet = pts.some((p) => p.wet) ? ' · ○ wet' : ''
  let title: string, empty: string | null = null
  if (ys.length >= 2) title = `${PB_TITLE} — ${name}  (${lapTime(Math.min(...ys))} best over ${over})${set.length ? ` · ${many(set.length, 'PB')} ringed` : ''}${wet}`
  else if (ys.length) title = `${PB_TITLE} — ${name}  (${over}: ${lapTime(ys[0]!)})${wet}`
  else {
    const why = LEFT_OUT.map((w) => [rows.filter((r) => (r.best === null ? 'no laps' : r.trust || (r.date ? '' : 'undated')) === w).length, w] as const).filter(([k]) => k)
    title = `${PB_TITLE} — ${name}  ${why.length ? `(0 of ${many(n, 'session')} charted)` : '(no dated best laps)'}`
    empty = why.length ? `${many(n, 'session')} on this track, but no dated best lap that counts as a PB: ${why.map(([k, w]) => `${k} ${w}`).join(', ')}` : 'Not enough sessions on this track yet to chart progression'
  }
  return { summary: said.join('  ·  '), title, empty, x: xs.length ? xRange(xs) : [0, 1], y: ys.length ? yRange(ys) : [0, 1],
    points: pts.map((p, i) => ({ id: p.id, x: xs[i]!, y: p.best, pb: set.includes(i), wet: p.wet, date: p.date, startMs: p.startMs })) }
}
const day = (x: number): number => Math.floor(x / DAY_S)
function xRange(xs: readonly number[]): [number, number] {
  const lo = day(Math.min(...xs)) * DAY_S, hi = (day(Math.max(...xs)) + 1) * DAY_S, padS = X_PAD_DAYS * DAY_S
  const pad = (hi - lo) / DAY_S > DAY_TICKS_MAX ? Math.max(padS, 0.05 * (hi - lo)) : padS
  return [lo - pad, hi + pad]
}
function yRange(ys: readonly number[]): [number, number] {
  const lo = Math.min(...ys), hi = Math.max(...ys), mid = (lo + hi) / 2, half = Math.max(1, 0.55 * (hi - lo))
  return [mid - half, mid + half]
}
/** Whether the axis names days ("2026-06-14"), as it does up to two weeks; months past that. */
export const byDay = (c: PbChart): boolean => { const d = c.points.map((p) => day(p.x)); return d.length > 0 && Math.max(...d) - Math.min(...d) + 1 <= DAY_TICKS_MAX }
/** `_day_ticks`: the days that get a label, by their number since 1970, those with a session first; `label` px wide on an axis of `size`. */
export function dayTicks(c: PbChart, size: number, label: number): number[] {
  const [a, b] = c.x, days: number[] = []
  for (let d = day(a); d <= day(b); d++) if (a <= (d + 0.5) * DAY_S && (d + 0.5) * DAY_S <= b) days.push(d)
  const every = Math.max(1, Math.ceil(label / ((size * DAY_S) / (b - a)))), held = new Set(c.points.map((p) => day(p.x))), out: number[] = []
  for (const d of [...days.filter((d) => held.has(d)), ...days.filter((d) => !held.has(d))]) if (out.every((o) => Math.abs(d - o) >= every)) out.push(d)
  return out.sort((x, y) => x - y)
}
