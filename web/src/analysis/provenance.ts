// WEB-223: "Inspect this number" (studio/provenance.py): what one figure was made of. A lap time, a sector's split or a corner's best,
// with the window it was measured over, the GPS fixes inside, how good they were, the arithmetic with its numbers, and the figure derived
// again from those rows alone, which is allowed to disagree and then says so. Nothing here makes a figure that the app shows: each is
// handed in and explained. DOM-free; app/Inspect.tsx draws it, and toCsv writes it whole.
//
// Of the desktop's, two things differ, and both are said: the crossing is worked out in the session's local metres (the core does it in
// degrees, which the Session does not keep: the two agree to about a hundredth of a millisecond, and NEAR is where that ends), and a split is not derived again, for the browser
// keeps the splits, not where each lap crossed the sector line.

import type { Lap, Session } from '../contracts'
import { lapColumnsOf } from './delta'
import { pyFixed } from './ideal'
import { interp } from './lag'
import { label } from './pass'
import { counted } from './typical'

export type Cell = number | string | null
export interface Table { caption: string; columns: string[]; digits: (number | null)[]; rows: Cell[][]; note: string }
export interface Provenance {
  title: string; formatted: string; value: number
  method: string
  window: { kind: 'time' | 'distance'; lo: number; hi: number }
  /** The fixes inside, and how good they were. */
  n: number; locks: [string, number][]; dop: [number, number, number] | null; spacingS: number | null; gaps: number; clock: string
  tables: Table[]
  /** The last is the answer. */
  steps: [string, string][]
  again: number | null; againText: string
  notes: string[]
  recording: string; provisional: boolean
}

const MATCH = "With enough clean laps, the GPS receiver's drift is taken out before matching: each lap's trace is shifted as one piece, and the best lap's corner edges are moved sideways onto the laps' typical line, so a lap is judged on the line it drove, not on where the GPS put it."
const METHOD = {
  lap: 'The moment the kart crosses the finish line minus the moment it crosses the start line. Neither is a GPS fix: each is worked out along the one GPS chord that crosses the line, at t = t0 + f × (t1 − t0), f being how far along that chord the line lies. That is why a lap time is finer than ten fixes a second.',
  split: "The time at the sector's closing line minus the time at its opening line, each worked out between the two fixes on either side of where this lap crossed the line. The line is drawn on past its ends, so that every lap crosses it.",
  corner: `The quickest time any clean lap spent inside this corner. One lap's time there is its clock at the corner's exit minus its clock at the entry, both worked out between two fixes. Only laps whose entry and exit were both matched to the best lap's line on track are counted. ${MATCH}`,
}
export const GATE = 'Fixes without a 3D lock, or with a poor DOP, were left out when the recording was read and are not in this table. A camera that reports neither is kept, and shows as unknown.'
export const PROVISIONAL = "Provisional timing: this recording's start/finish line was placed by Pacer and not confirmed. Every lap is cut at it, so this figure can change when the line is moved."
const COLUMNS = ['#', 't (s)', 'elapsed (s)', 'd (m)', 'x (m)', 'y (m)', 'lat', 'lon', 'speed (m/s)', 'fix', 'DOP', 'role']
const DIGITS = [0, 4, 4, 2, 2, 2, 7, 7, 3, null, 2, null]
const RAW = 'fix', CROSSING = 'worked out: on the line', BRACKET = 'the fix beside'

const lockOf = (fix: number | undefined): string => (fix === undefined || fix < 2 || fix > 3 ? 'unknown' : fix === 3 ? '3D lock' : '2D')
const median = (v: number[]): number | null => { const a = [...v].sort((x, y) => x - y), k = a.length >> 1; return a.length ? (a.length % 2 ? a[k]! : (a[k - 1]! + a[k]!) / 2) : null }
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`
const f = (v: number, d: number): string => pyFixed(v, d)

/** The fix of the recording as the camera wrote it, for track sample `i`: the two share their stamps. */
function rawAt(s: Session, i: number): number {
  const { t } = s.raw, want = s.t[i]!
  let lo = 0, hi = t.length - 1
  while (lo < hi) { const m = (lo + hi) >> 1; if (t[m]! < want) lo = m + 1; else hi = m }
  const k = lo > 0 && Math.abs(t[lo - 1]! - want) < Math.abs(t[lo]! - want) ? lo - 1 : lo
  return Math.abs((t[k] ?? NaN) - want) < 1e-3 ? k : -1
}
function fixRow(s: Session, i: number, startT: number, d: number | null, role: string): Cell[] {
  const r = rawAt(s, i), dop = r < 0 ? NaN : s.raw.dop[r]!
  return [i, s.t[i]!, s.t[i]! - startT, d, s.x[i]!, s.y[i]!, r < 0 ? null : s.raw.lat[r]!, r < 0 ? null : s.raw.lon[r]!, s.speed[i]!, lockOf(r < 0 ? undefined : s.raw.fix[r]), dop > 0 ? dop : null, role]
}
function quality(s: Session, ids: number[]): Pick<Provenance, 'n' | 'locks' | 'dop' | 'spacingS' | 'gaps' | 'clock'> {
  const rows = ids.map((i) => rawAt(s, i)), locks = new Map<string, number>(), dops: number[] = []
  for (const r of rows) {
    const k = lockOf(r < 0 ? undefined : s.raw.fix[r]), d = r < 0 ? NaN : s.raw.dop[r]!
    locks.set(k, (locks.get(k) ?? 0) + 1)
    if (d > 0) dops.push(d)
  }
  const dt = ids.slice(1).map((i, k) => s.t[i]! - s.t[ids[k]!]!), step = median(dt)
  return { n: ids.length, locks: [...locks], dop: dops.length ? [Math.min(...dops), median(dops)!, Math.max(...dops)] : null, spacingS: step,
    gaps: step ? dt.filter((x) => x > 1.5 * step).length : 0,
    clock: s.raw.logger ? "another logger's own clock, as its file has it" : s.raw.gps === 'GPS9' && !s.timing?.media ? "the GPS's own clock, a stamp on each fix" : "the video's clock: this camera stamps no fixes, or its stamps could not be used" }
}
const stem = (s: Session): string => (s.raw.chapterNames?.[0] ?? s.name).replace(/\.[^.]*$/, '')

/** Local metres against the core's degrees: what a crossing may differ by, s; and the same as a part of a chord, for a fix on the line itself. */
export const NEAR = 5e-5
const ON = 1e-3
/** pacer::Segment::Intersects: how far along `p`→`q` the line lies; null where the chord does not cross it. A fix that lies on the line to
 *  within ON of the chord counts as its end: the two spaces may put it on either side. */
export function crossing(line: readonly number[], p: readonly [number, number], q: readonly [number, number]): number | null {
  const [x1, y1, x2, y2] = line as [number, number, number, number], side = (ox: number, oy: number, dx: number, dy: number, x: number, y: number): number => -dy * (x - ox) + dx * (y - oy)
  const cx = q[0] - p[0], cy = q[1] - p[1]
  if (side(p[0], p[1], cx, cy, x2, y2) * side(p[0], p[1], cx, cy, x1, y1) >= 0) return null
  const b = side(x1, y1, x2 - x1, y2 - y1, q[0], q[1]), a = side(x1, y1, x2 - x1, y2 - y1, p[0], p[1])
  const k = a / (a - b)
  return k >= -ON && k <= 1 + ON ? Math.min(1, Math.max(0, k)) : null
}

/** A lap's time. `print` is what the table printed it with. */
export function lapTimeOf(s: Session, lap: Lap, print: (v: number) => string): Provenance | null {
  const a = lap.startIdx, b = lap.endIdx, cols = lapColumnsOf(s, lap)
  if (b - a < 2 || a < 1 || b >= s.t.length) return null
  const ids = Array.from({ length: b - a }, (_, k) => a + k), steps: [string, string][] = [], found: (number | null)[] = []
  for (const [name, i, j] of [['Start line', a - 1, a], ['Finish line', b - 1, b]] as const) {
    const k = crossing(s.track.line, [s.x[i]!, s.y[i]!], [s.x[j]!, s.y[j]!])
    const t = k === null ? null : s.t[i]! * (1 - k) + k * s.t[j]!
    found.push(t)
    steps.push([name, k === null ? `fixes ${i} and ${j} do not lie on two sides of the line, worked out here` : `between fixes ${i} and ${j}: f = ${f(k, 6)}, t = ${f(s.t[i]!, 4)} × (1 − f) + f × ${f(s.t[j]!, 4)} = ${f(t!, 6)} s`])
  }
  const [t0, t1] = found, again = t0 == null || t1 == null ? null : t1 - t0
  steps.push(['Lap time', again === null ? 'not derived again: a crossing above was not found' : `${f(t1!, 6)} − ${f(t0!, 6)} = ${f(again, 6)} s`])
  const edge = (t: number, d: number | null): Cell[] => [null, t, t - lap.startT, d, null, null, null, null, null, 'unknown', null, CROSSING]
  return {
    title: `Lap ${lap.n}, time`, formatted: print(lap.timeS), value: lap.timeS, method: METHOD.lap, window: { kind: 'time', lo: lap.startT, hi: lap.endT }, ...quality(s, ids),
    tables: [{ caption: `Every GPS fix in lap ${lap.n}, and the one on each side of it`, columns: COLUMNS, digits: DIGITS, note: GATE,
      rows: [fixRow(s, a - 1, lap.startT, null, BRACKET), edge(lap.startT, 0), ...ids.map((i, k) => fixRow(s, i, lap.startT, cols?.dist[1 + k] ?? null, RAW)),
        edge(lap.endT, cols ? cols.dist[cols.dist.length - 1]! : null), fixRow(s, b, lap.startT, null, BRACKET)] }],
    steps, again, againText: again === null ? '' : print(again), recording: stem(s), provisional: s.track.provisional,
    notes: ['The two crossings are not fixes: the receiver never sampled the line. They are only as good as where the line lies, and that is placed, by Pacer or by hand, not measured.',
      'The crossings are worked out here in metres, and by the timing itself in degrees: the two can differ by about a hundredth of a millisecond.',
      'x and y are the smoothed positions the crossings are worked out from; lat and lon are the fix as the camera wrote it.'.replace('camera', s.raw.logger ? 'logger' : 'camera')],
  }
}

/** The fixes of one lap between two of its own metres, with the one beside each end. */
function stretch(s: Session, lap: Lap, d0: number, d1: number): { rows: Cell[][]; ids: number[]; at: [number, number]; again: number } | null {
  const c = lapColumnsOf(s, lap)
  if (!c) return null
  const last = c.dist.length - 1, inside = [...c.dist.keys()].filter((k) => c.dist[k]! >= d0 && c.dist[k]! <= d1)
  if (!inside.length) return null
  const from = Math.max(0, inside[0]! - 1), to = Math.min(last, inside[inside.length - 1]! + 1), at = interp([d0, d1], c.dist, c.elapsed)
  const own = interp([d0, d1], c.dist.slice(from, to + 1), c.elapsed.slice(from, to + 1))
  const rows = Array.from({ length: to - from + 1 }, (_, j): Cell[] => {
    const k = from + j, role = c.dist[k]! < d0 || c.dist[k]! > d1 ? BRACKET : RAW
    return k === 0 || k === last ? [null, lap.startT + c.elapsed[k]!, c.elapsed[k]!, c.dist[k]!, null, null, null, null, c.speed[k]!, 'unknown', null, CROSSING] : fixRow(s, lap.startIdx + k - 1, lap.startT, c.dist[k]!, role)
  })
  return { rows, ids: inside.flatMap((k) => (k > 0 && k < last ? [lap.startIdx + k - 1] : [])), at: [at[0]!, at[1]!], again: own[1]! - own[0]! }
}

/** Sector `k` (0 for S1) of a lap, as the table prints it. */
export function splitOf(s: Session, lap: Lap, k: number): Provenance | null {
  const raw = s.stats?.lapS?.raw?.[lap.n], c = lapColumnsOf(s, lap)
  if (!raw || !c || !(raw[k]! >= 0)) return null
  const t0 = raw.slice(0, k).reduce((a, v) => a + v, 0), t1 = t0 + raw[k]!, d = interp([t0, t1], c.elapsed, c.dist), w = stretch(s, lap, d[0]!, d[1]!)
  if (!w) return null
  return {
    title: `Lap ${lap.n}, sector ${k + 1} of ${raw.length}`, formatted: f(raw[k]!, 2), value: raw[k]!, method: METHOD.split, window: { kind: 'distance', lo: d[0]!, hi: d[1]! }, ...quality(s, w.ids),
    tables: [{ caption: `The GPS fixes of lap ${lap.n} between ${f(d[0]!, 1)} m and ${f(d[1]!, 1)} m, and the one beside each end`, columns: COLUMNS, digits: DIGITS, rows: w.rows, note: GATE }],
    steps: [['Opening line', `${f(t0, 6)} s into the lap, ${f(d[0]!, 2)} m`], ['Closing line', `${f(t1, 6)} s into the lap, ${f(d[1]!, 2)} m`], ['Split', `${f(t1, 6)} − ${f(t0, 6)} = ${f(raw[k]!, 6)} s`]],
    again: null, againText: '', recording: stem(s), provisional: s.track.provisional,
    notes: ['Not derived again here: the browser keeps each split, not the point where the lap crossed the line. The metres above are read back from the times.', 'The splits of a lap always add up to its time.'],
  }
}

/** A corner's session best: the lap that set it, and all the passes it was the quickest of. */
export function cornerBestOf(s: Session, cid: number): Provenance | null {
  const of = [...counted(s, cid)].sort((a, b) => a[1] - b[1] || a[0] - b[0]), c = s.corners?.list.find((x) => x.n === cid)
  const [n, value] = of[0] ?? [], lap = s.laps.find((l) => l.n === n)
  if (!c || !lap || value === undefined || !s.corners) return null
  const w = lap.warpToBest, d = w ? interp([c.startDist, c.endDist], w.best, w.lap) : [c.startDist, c.endDist].map((x) => x * (lap.distanceM / s.corners!.refDistM)), p = stretch(s, lap, d[0]!, d[1]!)
  if (!p) return null
  const left = (s.stats?.byLap?.rows.length ?? of.length) - of.length, name = label(cid)
  return {
    title: `${name}, your quickest`, formatted: f(value, 2), value, method: METHOD.corner, window: { kind: 'distance', lo: d[0]!, hi: d[1]! }, ...quality(s, p.ids),
    tables: [{ caption: `The GPS fixes inside ${name} on lap ${n}, the lap that set it`, columns: COLUMNS, digits: DIGITS, rows: p.rows, note: GATE },
      { caption: `Time in ${name} on each of ${plural(of.length, 'clean lap')}, quickest first`, columns: ['lap', 'time (s)', 'behind the quickest (s)'], digits: [0, 4, 4], rows: of.map(([k, t]) => [k, t, t - value]),
        note: left > 0 ? `${plural(left, 'more clean lap')} left out: the entry or the exit could not be matched to the best lap's line on track.` : 'Clean laps only: no GPS dropout, on the line, and not across a missing chapter.' }],
    steps: [['Laps compared', `${of.length}${left > 0 ? `, ${left} left out` : ''}`], ['Quickest', `lap ${n}`], ['Entry', `${f(d[0]!, 2)} m, ${f(p.at[0], 6)} s into the lap`], ['Exit', `${f(d[1]!, 2)} m, ${f(p.at[1], 6)} s into the lap`],
      ['Time in the corner', `${f(p.at[1], 6)} − ${f(p.at[0], 6)} = ${f(p.at[1] - p.at[0], 6)} s`]],
    again: p.again, againText: f(p.again, 2), recording: stem(s), provisional: s.track.provisional,
    notes: ["The corner's entry and exit were found once, on the best lap, and carried over to this lap by where the two lie on track.",
      'The quickest of a few passes is what was driven, not a limit: it gets quicker as laps are added.'],
  }
}

/** The line under the figure: does it come out again? */
export function verdict(p: Provenance): { ok: boolean | null; text: string } {
  if (p.again === null) return { ok: null, text: 'Not derived again from these rows' }
  const off = Math.abs(p.again - p.value)
  return off < NEAR ? { ok: true, text: `Derived again from the rows below: ${off < 1e-6 ? 'the same' : `the same to within ${f(Math.ceil(off * 1e6) / 1e3, 3)} ms`}` }
    : { ok: false, text: `Derived again from the rows below: ${p.againText}. That is not the figure shown.` }
}
export const windowText = (p: Provenance): string => {
  const { kind, lo, hi } = p.window, d = kind === 'time' ? 3 : 1, u = kind === 'time' ? 's' : 'm'
  return `${f(lo, d)} to ${f(hi, d)} ${u}`
}
export const show = (v: Cell, digits: number | null): string => (v === null || (typeof v === 'number' && !Number.isFinite(v)) ? '—' : typeof v === 'number' ? (digits === null ? String(v) : f(v, digits)) : v)

const csv = (v: Cell): string => { const t = v === null || (typeof v === 'number' && !Number.isFinite(v)) ? '' : String(v); return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
/** All of it: the facts, then every table whole, its figures unrounded. */
export function toCsv(p: Provenance): string {
  const row = (...c: Cell[]): string => c.map(csv).join(',')
  const out = [row('pacer provenance', p.title), row('displayed', p.formatted), row('value', p.value), row('unit', 's'), row('method', p.method),
    row('window', `${p.window.kind}: ${p.window.lo} .. ${p.window.hi} ${p.window.kind === 'time' ? 's' : 'm'}`), row('fixes in the window', p.n), row('fix quality', p.locks.map(([k, n]) => `${k}=${n}`).join('; ')),
    row('dop min/median/max', p.dop?.join('; ') ?? ''), row('time axis', p.clock), row('derived again', p.again), row('derivation', verdict(p).text), row('recording', p.recording), row('timing', p.provisional ? PROVISIONAL : ''),
    ...p.steps.map(([k, t]) => row(`step: ${k}`, t)), ...p.notes.map((t) => row('note', t))]
  for (const t of p.tables) out.push('', row(t.caption), row(...t.columns), ...t.rows.map((r) => row(...r)), row('note', t.note))
  return out.join('\n') + '\n'
}
