// WEB-161: the driver's own marks (studio/marks.py, marks_panel.py), the DOM-free half: what a mark is, where it is on
// the seek bar, its words, and the Marks page's rows, filter and order. Held equal to the desktop's by check.mjs
// (fixtures/own_marks.json, dump_own_marks.py).
//
// A mark is kept as (chapter's file stem, seconds into that chapter), the desktop's anchor: it stays where it is whichever
// chapters are open with it. The seconds are the picture's (WEB-161.22). They are the driver's private notes: no
// Session, shared lap, lap file or report carries them.

import type { Session } from '../contracts'
import { fmtClock } from '../video/qualityTip'
import { pyFixed } from './ideal'
import { DROPOUT, EXCLUDED, type Mark } from './marks'

/** The desktop's own record, field for field; a field a newer build added is kept. */
export interface OwnMark {
  id: string; kind: 'manual'; chapter: string; t: number; t_end: number | null
  type: string; colour: string; note: string; created: string | null
  [more: string]: unknown
}
export const OWN = 3
/** One of the driver's, placed on the bar: [3, from, to, the mark]. A moment has from = to. */
export type Placed = [3, number, number, OwnMark]
export type AnyMark = Mark | Placed

export const TYPES = ['note', 'good', 'mistake', 'traffic', 'track', 'kart']
const COLOUR_OF = ['grey', 'lime', 'coral', 'purple', 'cyan', 'blue']
/** The six he can pick, and the derived marks' two (`marks.COLOURS`). */
export const COLOURS = ['grey', 'cyan', 'purple', 'blue', 'coral', 'lime']
export const HUE: Record<string, string> = { grey: 'var(--dim)', cyan: '#5BC8E0', purple: '#B794F6', blue: '#7FA8F5', coral: '#E89B6B', lime: '#9FD66B', warn: 'var(--mid, #EFE45A)', bad: 'var(--slower)' }
export const typeColour = (type: string): string => COLOUR_OF[TYPES.indexOf(type)] ?? 'grey'
export const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1)

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const secs = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
const one = (v: unknown, of: string[], or: string): string => (of.includes(str(v).toLowerCase()) ? str(v).toLowerCase() : or)

/** `_norm_mark` of a `_valid_mark`: what the store holds, read; null for what is no mark. */
export function normMark(m: Record<string, unknown>): OwnMark | null {
  const { id, kind: _k, chapter, t, t_end, type, colour, note, created, ...more } = m
  const at = secs(t), end = secs(t_end)
  if (!str(id) || !str(chapter) || at === null) return null
  return { id: str(id), kind: 'manual', chapter: str(chapter), t: at, t_end: end !== null && end > at ? end : null, type: one(type, TYPES, 'note'),
    colour: one(colour, [...COLOURS, 'warn', 'bad'], 'grey'), note: str(note), created: str(created) || null, ...Object.fromEntries(Object.entries(more).sort(([a], [b]) => (a < b ? -1 : 1))) }
}
export function newMark(chapter: string, t: number, type = 'note'): OwnMark {
  const d = new Date()
  return { id: [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join(''), kind: 'manual', chapter, t, t_end: null,
    type, colour: typeColour(type), note: '', created: new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19) }
}

/** The chapters open, on the bar's clock (`ChapterMap`). */
export interface Clock { stems: string[]; starts: ArrayLike<number>; durs: ArrayLike<number> }
export const clockOf = ({ raw, name }: Session): Clock =>
  raw.logger ? { stems: [name.replace(/\.[^.]*$/, '')], starts: [0], durs: [raw.t[raw.t.length - 1] ?? 0] }   // by the log, film or none
    : ({ stems: (raw.chapterNames ?? [name]).map((n) => n.replace(/\.[^.]*$/, '')), starts: raw.chapterMediaStartS, durs: raw.chapterDurationS })
/** `anchor_from_global`. */
export function anchor({ stems, starts, durs }: Clock, t: number): [string, number] {
  let k = stems.length - 1
  while (k > 0 && t < starts[k]!) k--
  const s = Math.max(t - (starts[k] ?? 0), 0)
  return [stems[k]!, durs[k]! > 0 ? Math.min(s, durs[k]!) : s]
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
/** `resolve` and `merge`: those of the open chapters on the bar among the derived ones, his first at one time; then the rest. */
export function merged(auto: readonly Mark[], own: readonly OwnMark[], clock: Clock): { list: AnyMark[]; off: OwnMark[] } {
  const list: AnyMark[] = [...auto], off: OwnMark[] = []
  for (const m of own) {
    const k = clock.stems.indexOf(m.chapter), at = clock.starts[k]! + m.t
    if (k < 0) off.push(m)
    else list.push([OWN, at, m.t_end === null ? at : clock.starts[k]! + m.t_end, m])
  }
  const both = (a: AnyMark, b: AnyMark): number => (a[0] === OWN && b[0] === OWN ? cmp(a[3].id, b[3].id) : Number(b[0] === OWN) - Number(a[0] === OWN))
  return { list: list.sort((a, b) => a[1] - b[1] || both(a, b)), off: off.sort((a, b) => cmp(a.id, b.id)) }
}

/** `StudioWindow._on_mark_extend`: what it says, and the new end in the mark's chapter, or null. */
export function extended(clock: Clock, m: OwnMark, t: number): [string, number | null] {
  const [chapter, s] = anchor(clock, t)
  if (chapter !== m.chapter) return ["the playhead is in a different chapter — a mark's range stays inside the chapter it starts in", null]
  return s > m.t ? [`mark extended to ${pyFixed(s - m.t, 1)} s`, s] : ['move the playhead PAST the mark, then extend it', null]
}

export const summary = (m: OwnMark): string => m.note || cap(m.type)
/** The row of a mark on the Marks page. */
export interface Row { key: string; own: OwnMark | null; mark: AnyMark | null; t: number | null; lap: number | null; cells: [string, string, string, string]; tip: string; colour: string }

/** A mark's lap: his, by its moment in a valid lap (`lap_at_time`); a derived one's own (`auto_marks`). */
export function lapOf(laps: Session['laps'], m: AnyMark): number | null {
  const holds = (t: number) => (l: Session['laps'][number]): boolean => l.startMediaT <= t && t < l.endMediaT
  const valid = laps.filter((l) => l.valid), mid = (m[1] + m[2]) / 2
  const l = m[0] === EXCLUDED ? laps.find((x) => !x.valid && holds(mid)(x))
    : m[0] === DROPOUT ? valid.find(holds(mid)) ?? valid.find((x) => m[1] < x.endMediaT && m[2] > x.startMediaT) : valid.find(holds(m[1]))
  return l?.n ?? null
}
/** What a mark is filed and found under: his by its id, a derived one by its kind and time. */
export const keyOf = (m: AnyMark): string => (m[0] === OWN ? m[3].id : `${m[0]}:${m[1]}`)
export const rangeText = (m: AnyMark): string => fmtClock(m[1]) + (m[0] === OWN && m[3].t_end === null ? '' : `–${fmtClock(m[2])}`)

/** The page's rows in `merge`'s order; `words` gives a derived mark's type, note and colour (video/marksBand.ts). */
export function rowsOf(laps: Session['laps'], { list, off }: ReturnType<typeof merged>, words: (m: Mark) => [string, string, string]): Row[] {
  const row = (m: AnyMark | null, own: OwnMark | null, [type, note, colour]: [string, string, string]): Row => {
    const lap = m && lapOf(laps, m), range = m && (!own || own.t_end !== null)
    return { key: m ? keyOf(m) : own!.id, own, mark: m, t: m && m[1], lap, colour, cells: [m ? rangeText(m) : `in ${own!.chapter}`, lap === null ? '—' : String(lap), type, note],
      tip: [`${type} — ${note}`, m ? rangeText(m) + (range ? `  ·  ${pyFixed(m[2] - m[1], 1)} s` : '')
        : `This mark is in ${own!.chapter}, which this open does not include — open the full recording to see it on the bar.`,
      own ? 'You wrote this.' : 'Found by Pacer, and re-checked on every open.'].join('\n') }
  }
  const mine = (m: OwnMark): [string, string, string] => [cap(m.type), summary(m), m.colour]
  return [...list.map((m) => (m[0] === OWN ? row(m, m[3], mine(m[3])) : row(m, null, words(m)))), ...off.map((m) => row(null, m, mine(m)))]
}

export const FILTERS = [['all', 'All marks'], ['mine', 'Mine'], ['auto', 'Found by Pacer']] as const
/** `MarksPanel`'s filter and search: in the type's name and the note. */
export function shown(rows: Row[], filter: string, search: string): Row[] {
  const needle = search.trim().toLowerCase()
  return rows.filter((r) => (filter === 'all' || (filter === 'mine') === !!r.own) && (!needle || `${r.cells[2]} ${r.own ? r.own.note : r.cells[3]}`.toLowerCase().includes(needle)))
}
export const HEADERS = ['Time', 'Lap', 'Type', 'What']
/** A header's order: by the seconds, the lap's number (the desktop: its digits as text), or the words; without one, at the end of the
 *  rising order; equal ones stay in the bar's order both ways. */
export function sorted(rows: Row[], col: number, down: boolean): Row[] {
  const by = (a: Row, b: Row): number => {
    if (col > 1) return a.cells[col]!.localeCompare(b.cells[col]!, 'en')
    const [x, y] = col ? [a.lap, b.lap] : [a.t, b.t]
    return x === y ? 0 : x === null ? 1 : y === null ? -1 : x - y
  }
  return [...rows].sort((a, b) => (down ? by(b, a) : by(a, b)))
}
