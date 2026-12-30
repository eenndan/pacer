// WEB-210: the corners a driver is working on, and whether they moved (studio/focus.py; Session.focus_samples, focus_items, focus_context).
// One to three corners a track, each with what it measured on the day it was picked. A later session there measures the SAME stretch of track,
// by the same instrument, and says faster, slower or no change, or why nothing can be said: then there is no figure at all, in the model and
// not only in the words. DOM-free; check.mjs holds every sample, verdict and sentence to the desktop's own (dump_focus.py).

import { likeBest } from './like'
import type { Session } from '../contracts'
import { MAX_ITEMS } from './focusMax'
import { anchorOffsets, fitShift, lapAlignment, sessionGeometry, type Alignment, type Trace } from './corners'
import { lapColumnsOf } from './delta'
import { comparable, kartPair, type Diary } from './diary'
import { pyFixed } from './ideal'
import { interpAt } from './lag'
import { degraded, untrusted } from './timing'

export { MAX_ITEMS }

/** Two best laps further apart than this in length are of two layouts. */
export const MAX_LAP_TOTAL_DRIFT = 0.02
export const MIN_CORNER_LAPS = 3
const SPREAD_MARGIN = 0.5, COVER_SHARE = 0.5, MIN_ROTATION_DEG = 180, SAME_HEAT_MS = 60_000
/** level_step(): the timing step, as the cross-session one (0.05 s) is under it. */
export const LEVEL_STEP_S = 0.07
const OLD = ' (old numbering)', THIS = 'this session'
const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

export interface Sample { median: number; iqr: number; n: number; of: number; /** The quickest of them (WEB-307; not the desktop's). */ best?: number }
export interface Item {
  cid: number; direction: number
  /** The stretch, as fractions of a lap: what the item IS. `cid` is only what it was called that day. */
  enter: number; exit: number
  median: number; iqr: number; n: number; of: number; best?: number
  /** The recording it was measured on: its record's id, its local day (YYYY-MM-DD), its first fix (ms, 0: no clock). */
  fp: string; date: string | null; startMs: number
  lapTotal: number; rotation: number; verified: boolean; degraded: boolean
}
export type TodayCorner = readonly [enter: number, exit: number, direction: number]
export interface Ctx {
  listTrack: string | null; track: string | null; fp: string; date: string | null; startMs: number; lapTotal: number
  corners: readonly TodayCorner[] | null; rotation: number; verified: boolean; degraded: boolean; untrusted: string
}

// ---- measuring ----------------------------------------------------------------------------------------------------------
/** np.percentile of a sorted list, linear. */
function pct(v: readonly number[], q: number): number {
  const at = (v.length - 1) * q, k = Math.floor(at), t = at - k, a = v[k]!, b = v[Math.min(k + 1, v.length - 1)]!
  return t >= 0.5 ? b - (b - a) * (1 - t) : a + (b - a) * t
}
export function sampleOf(times: readonly number[], of: number): Sample | null {
  const v = times.filter(Number.isFinite).sort((a, b) => a - b), k = v.length >> 1
  if (!v.length) return null
  return { median: v.length % 2 ? v[k]! : (v[k - 1]! + v[k]!) / 2, iqr: v.length > 1 ? pct(v, 0.75) - pct(v, 0.25) : 0, n: v.length, of, best: v[0]! }
}
export const lapRotation = (s: Session): number => {
  const net = (s.corners?.list ?? []).reduce((a, c) => a + (c.direction === 'left' ? c.turnDeg : -c.turnDeg), 0)
  return Math.abs(net) < MIN_ROTATION_DEG ? 0 : Math.sign(net)
}
export const todayCorners = (s: Session): TodayCorner[] | null => {
  const c = s.corners
  return c && c.refDistM > 0 ? c.list.map((x) => [x.startDist / c.refDistM, x.endDist / c.refDistM, x.direction === 'left' ? 1 : -1]) : null
}

/** A lap's line with the two crossings on their chords, as the core's lap columns have them. */
function traceOf(s: Session, k: number, d: Float64Array): Trace {
  const { startIdx: a, endIdx: b } = s.laps[k]!, x = new Float64Array(d.length), y = new Float64Array(d.length), on = (i: number, j: number, m: number): [number, number] => {
    const dx = s.x[j]! - s.x[i]!, dy = s.y[j]! - s.y[i]!, u = m / (Math.hypot(dx, dy) || 1)
    return [s.x[i]! + dx * u, s.y[i]! + dy * u]
  }
  x.set(s.x.subarray(a, b), 1); y.set(s.y.subarray(a, b), 1)
  ;[x[0], y[0]] = on(a, Math.max(0, a - 1), s.lapEdges![4 * k]!)
  ;[x[d.length - 1], y[d.length - 1]] = on(b - 1, Math.min(b, s.x.length - 1), s.lapEdges![4 * k + 1]!)
  return { x, y, d }
}

/** Session.focus_samples: each window's time over the clean laps matched on track at both its edges. */
export function samples(s: Session, windows: readonly (readonly [number, number])[]): (Sample | null)[] {
  const c = s.corners, best = s.laps.findIndex((l) => l.n === c?.refLapN)
  if (!c?.list.length || best < 0 || !windows.length) return windows.map(() => null)
  const total = c.refDistM, frame = c.list.flatMap((x) => [x.startDist, x.endDist]), own = new Set(frame)
  const place = (f: number): number => { const d = f * total, near = frame.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a)); return Math.abs(near - d) <= 1e-6 ? near : d }
  const edges = windows.map(([a, b]) => [place(a), place(b)] as const)
  // Edges that are no corner's of today are matched on the lines themselves, by the search, the geometry and the gate a corner's are.
  const off = [...new Set(edges.flat().filter((d) => !own.has(d)))].sort((a, b) => a - b)
  const mixed = [...new Set([...off, ...edges.filter(([a, b]) => own.has(a) !== own.has(b)).flat()])].sort((a, b) => a - b)
  const clean = s.laps.flatMap((l, k) => (l.valid && l.clean && likeBest(s, l) ? [k] : [])), cols = new Map(s.laps.map((l, k) => [k, lapColumnsOf(s, l)]))
  const align = off.length ? aligner(s, best, clean, cols) : null
  const times: number[][] = windows.map(() => []), of = windows.map(() => 0)
  for (const k of clean) {
    const L = cols.get(k), w = s.laps[k]!.warpToBest
    if (!L || L.dist.length < 2 || !(L.dist[L.dist.length - 1]! > 0)) continue
    const full: Alignment = k === best ? [Float64Array.from([0, ...frame, total]), Float64Array.from([0, ...frame, total])] : w ? [w.best, w.lap] : null
    const alone = align && align(k, off), one = align && (mixed.length === off.length ? alone : align(k, mixed))
    edges.forEach(([d0, d1], i) => {
      of[i]!++
      const on = Number(own.has(d0)) + Number(own.has(d1)), a = on === 2 ? full : on === 0 ? alone : one
      if (!a || !a[0].includes(d0) || !a[0].includes(d1)) return // interpolated, not matched: counted, never timed
      const at = (d: number): number => interpAt(interpAt(d, a[0], a[1], { j: 0 }), L.dist, L.elapsed, { j: 0 })
      times[i]!.push(at(d1) - at(d0))
    })
  }
  return times.map((t, i) => sampleOf(t, of[i]!))
}
/** CornerModel.lap_alignment on other boundaries than the corners'. */
function aligner(s: Session, best: number, clean: number[], cols: Map<number, ReturnType<typeof lapColumnsOf>>): (k: number, at: number[]) => Alignment {
  const traces = new Map<number, Trace>()
  for (const k of [...new Set([...clean, best])]) { const L = cols.get(k); if (L && L.dist.length > 1 && L.dist[L.dist.length - 1]! > 0) traces.set(k, traceOf(s, k, L.dist)) }
  const ref = traces.get(best)
  if (!ref) return () => null
  const g = sessionGeometry(ref, traces), total = ref.d[ref.d.length - 1]!
  return (k, at) => {
    const lap = traces.get(k) ?? null
    if (!lap) return null
    const mine = g && (g.shift.get(k) ?? fitShift(g, lap)), its = g?.shift.get(best) ?? [0, 0]
    return lapAlignment(at, total, lap.d[lap.d.length - 1]!, ref, lap, k === best || !mine ? [0, 0] : [mine[0] - its[0]!, mine[1] - its[1]!], k === best ? null : anchorOffsets(at, g, best, ref))
  }
}

/** Session.focus_context. `fp`: the recording's record here. */
export function contextOf(s: Session, fp: string, track = s.track.name): Ctx {
  const startMs = s.stats?.report?.wall ?? 0, low = !!s.timing && degraded(s.timing)
  return { listTrack: track, track: s.track.name, fp, date: isoDay(startMs), startMs, lapTotal: s.corners?.refDistM ?? 0, corners: todayCorners(s), rotation: lapRotation(s),
    verified: !s.track.provisional, degraded: low, untrusted: low ? untrusted(s.timing!) : '' }
}
const two = (n: number): string => String(n).padStart(2, '0')
/** The LOCAL day a recording began on, as the desktop's session_date. */
export const isoDay = (ms: number): string | null => { if (!(ms > 0)) return null; const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }

/** Session.focus_items: corners of this session with what they measure on it; one that no clean lap measured is left out. */
export function itemsOf(s: Session, cids: readonly number[], ctx: Ctx): Item[] {
  const at = cids.flatMap((n) => { const k = s.corners?.list.findIndex((c) => c.n === n) ?? -1, c = ctx.corners?.[k]; return c ? [{ n, c }] : [] })
  if (!at.length || !(ctx.lapTotal > 0)) return []
  const got = samples(s, at.map(({ c }) => [c[0], c[1]]))
  return at.flatMap(({ n, c }, i): Item[] => {
    const m = got[i]
    return m ? [{ cid: n, direction: c[2], enter: c[0], exit: c[1], ...m, fp: ctx.fp, date: ctx.date, startMs: ctx.startMs, lapTotal: ctx.lapTotal, rotation: ctx.rotation, verified: ctx.verified, degraded: ctx.degraded }] : []
  }).slice(0, MAX_ITEMS)
}

// ---- which corners of today a stored stretch is -------------------------------------------------------------------------
export function cornersOver(i: Item, corners: Ctx['corners']): number[] | null {
  if (!corners) return null
  const span = i.exit - i.enter
  return corners.flatMap(([a, b], k) => { const o = Math.min(b, i.exit) - Math.max(a, i.enter); return o > 0 && (o >= COVER_SHARE * (b - a) || o >= COVER_SHARE * span) ? [k + 1] : [] })
}
function labelOf(i: Item, today: readonly number[] | null): string {
  if (!today) return `C${i.cid}`
  if (!today.length) return `C${i.cid}${OLD}`
  const runs: [number, number][] = []
  for (const c of today) { const r = runs[runs.length - 1]; if (r && c === r[1] + 1) r[1] = c; else runs.push([c, c]) }
  return runs.map(([a, b]) => (a === b ? `C${a}` : `C${a}–C${b}`)).join(', ')
}
/** The items as a save writes them: under today's number where the stretch is exactly one corner of today's, on the same lap. */
export function todayIds(items: readonly Item[], x: Ctx): Item[] {
  if (!x.corners?.length || (x.track || null) !== (x.listTrack || null)) return [...items]
  return items.map((i) => {
    const drift = i.lapTotal > 0 && x.lapTotal > 0 && Math.abs(x.lapTotal / i.lapTotal - 1) > MAX_LAP_TOTAL_DRIFT, on = drift || layoutCheck(i, x.corners, x.rotation) ? null : cornersOver(i, x.corners)
    return on?.length === 1 ? { ...i, cid: on[0]! } : i
  })
}
/** Today's corners the list is about already. */
export const covered = (items: readonly Item[], corners: Ctx['corners']): Set<number> => new Set(items.flatMap((i) => cornersOver(i, corners) ?? [i.cid]))

// ---- the verdict --------------------------------------------------------------------------------------------------------
export type Block = '' | 'track' | 'older' | 'unverified' | 'degraded' | 'geometry' | 'layout' | 'no_record' | 'conditions' | 'few_laps' | 'place'
/** Why a stretch has no place on this session's laps (compare/sameEdges.ts, WEB-320; not the desktop's, which takes the same share of the lap). */
export type Unplaced = '' | 'gone' | 'recut' | 'track' | 'line' | 'corner' | 'road'
export interface Outcome {
  item: Item; kind: 'improved' | 'slower' | 'unchanged' | 'no_verdict' | 'set_here'; now: Sample | null
  /** now − then, seconds; null whenever there is no verdict. */
  delta: number | null
  /** Under this many seconds the two are level. */
  level: number
  block: Block; detail: string; karts: [string, string] | null; sameDay: boolean; day: string; then: string; today: number[] | null; label: string
}
export interface Report { outcomes: Outcome[]; /** The sessions a verdict waits for the record of: [recording, its day]. */ unrecorded: [string, string][]; refusal: string; fp: string; day: string; kept: boolean }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayOf = (d: string | null): string | null => {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d ?? '')
  return m && +m[2]! >= 1 && +m[2]! <= 12 && +m[3]! >= 1 && +m[3]! <= new Date(Date.UTC(+m[1]!, +m[2]!, 0)).getUTCDate() ? m[0] : null
}
const when = (d: string | null): string => { const v = dayOf(d); return v ? `${+v.slice(8)} ${MONTHS[+v.slice(5, 7) - 1]}` : 'last time' }
const named = (d: string | null, today: string, undated = 'last time'): string => { const v = dayOf(d); return !v ? undated : v === today ? 'today' : when(d) }
const onDay = (l: string): string => (l === 'today' ? l : l === THIS ? 'in this session' : `on ${l}`)
const and = (v: readonly string[]): string => (v.length < 2 ? v[0] ?? '' : `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`)
/** The same day and month of two years gets its year. */
const yearApart = (v: readonly [string, string | null][]): string[] => v.map(([l, d]) => { const y = dayOf(d); return y && v.some(([m, e]) => m === l && dayOf(e) !== y) ? `${l} ${+y.slice(0, 4)}` : l })
const said = (words: string, day: string): string => words.replaceAll("today's", `${day}'s`).replaceAll('today', onDay(day))

function recordedBefore(x: Ctx, i: Item): boolean {
  if (i.fp && i.fp === x.fp) return false
  if (i.startMs > 0 && x.startMs > 0) return i.startMs > x.startMs
  const a = dayOf(i.date), b = dayOf(x.date)
  return !!a && !!b && a > b
}
const setOn = (items: readonly Item[]): string => and([...new Set(items.map((i) => when(i.date)))])
/** baseline_refusal: why no corner of this session can go on the list, '' when one can. */
export function refusal(x: Ctx, items: readonly Item[] = []): string {
  if (!x.verified) return "this session's start line is provisional, so its corners can't be a baseline"
  if (x.degraded) return `${x.untrusted || "this session's timing is estimated"}, so this session's corners can't be a baseline`
  const newer = items.filter((i) => recordedBefore(x, i))
  return newer.length ? `this session is older than your focus list (from ${setOn(newer)}), so its corners can't join or replace it` : ''
}
type Layout = '' | 'other_way' | 'no_corner' | 'reversed'
function layoutCheck(i: Item, corners: Ctx['corners'], rotation: number): Layout {
  if (rotation && i.rotation && rotation !== i.rotation) return 'reversed'
  if (!corners?.length || !i.direction) return ''
  let best = 0, hand = 0
  for (const [a, b, d] of corners) { const o = Math.min(b, i.exit) - Math.max(a, i.enter); if (o > best) { best = o; hand = d } }
  return !best ? 'no_corner' : hand === i.direction ? '' : 'other_way'
}
type Records = Record<string, Diary | null | undefined>
function blocker(i: Item, x: Ctx, then: Diary | null | undefined, now: Diary | null | undefined, today: string, byPlace = false): [Block, string] {
  if ((x.track || null) !== (x.listTrack || null)) return ['track', x.track || 'an unknown track']
  if (recordedBefore(x, i)) return ['older', when(i.date)]
  if (!i.verified || !x.verified) return ['unverified', '']
  if (i.degraded || x.degraded) return ['degraded', '']
  if (!byPlace && i.lapTotal > 0 && x.lapTotal > 0 && Math.abs(x.lapTotal / i.lapTotal - 1) > MAX_LAP_TOTAL_DRIFT) return ['geometry', `${pyFixed(i.lapTotal, 0)} m vs ${pyFixed(x.lapTotal, 0)} m`]
  const layout = layoutCheck(i, x.corners, x.rotation)
  if (layout) return ['layout', layout]
  if (!then || !now) {
    const on = sameDay(i, x, today)
    if (on) return ['no_record', !then && !now ? `either session ${on}` : !then ? `the earlier session ${on}` : 'this session']
    const miss: [string, string | null][] = []
    if (!then) miss.push([when(i.date), i.date])
    if (!now) miss.push([named(x.date, today, THIS), x.date])
    return ['no_record', yearApart(miss).join(' and ')]
  }
  const differ = comparable(then, now)
  return differ.length ? ['conditions', differ.join(', ')] : ['', '']
}
const sameDay = (i: Item, x: Ctx, today: string): string => { const d = dayOf(i.date); return d && d === dayOf(x.date) ? onDay(named(i.date, today)) : '' }
/** Measured on this very heat under another file's name, or by a second camera on it: there is no earlier session to compare with. */
const thisHeat = (i: Item, x: Ctx): boolean => {
  const a = dayOf(i.date), b = dayOf(x.date)
  return !(a && b && a !== b) && !!x.track && x.listTrack === x.track && !(i.rotation && x.rotation && i.rotation !== x.rotation) && i.startMs > 0 && x.startMs > 0 && Math.abs(i.startMs - x.startMs) <= SAME_HEAT_MS
}
/** focus.verdict. `today`: the calendar day (YYYY-MM-DD) the lines call today. `of`: of each item, why it could not be
 *  measured between the same edges, or what GPS can tell of it between two sessions (compare/sameEdges.ts), where the road itself is asked and not the
 *  length of a lap (WEB-326); without, the desktop's step and rule. */
export function verdict(items: readonly Item[], x: Ctx, now: readonly (Sample | null)[], records: Records, today: string, kept = true, of: readonly { lost?: Unplaced; levelS?: number }[] = []): Report {
  const day = named(x.date, today, THIS), mine = records[x.fp], waits = new Map<string, string>(), dates = new Map<string, string | null>([[x.fp, x.date]])
  const outcomes = items.map((item, k): Outcome => {
    const s = now[k] ?? null, lost = of[k]?.lost, level = of[k]?.levelS ?? LEVEL_STEP_S, o: Outcome = { item, kind: 'no_verdict', now: s, delta: null, level, block: '', detail: '', karts: null, sameDay: false, day, then: '', today: null, label: '' }
    if ((item.fp && item.fp === x.fp) || thisHeat(item, x)) return { ...o, kind: 'set_here' }
    const then = records[item.fp], [block, detail] = blocker(item, x, then, mine, today, !!(lost || of[k]?.levelS))
    // Of a start line that moved, today's corners are other shares of the lap: that is why they do not agree.
    if (lost && (!block || (block === 'layout' && lost === 'line'))) return { ...o, block: 'place', detail: lost }
    if (block) {
      if (block === 'no_record' && item.fp && !then && !waits.has(item.fp)) { waits.set(item.fp, named(item.date, today)); if (!dates.has(item.fp)) dates.set(item.fp, item.date) }
      return { ...o, block, detail, sameDay: block === 'no_record' && !!sameDay(item, x, today) }
    }
    if (!s || s.n < MIN_CORNER_LAPS) return { ...o, block: 'few_laps', detail: plural(s?.n ?? 0, 'clean lap') }
    const delta = s.median - item.median, d = dayOf(item.date), t = new Date(item.startMs)
    const kind = Math.abs(delta) < SPREAD_MARGIN * Math.max(item.iqr, s.iqr) || Math.abs(delta) < level ? 'unchanged' : delta < 0 ? 'improved' : 'slower'
    return { ...o, kind, delta, karts: kartPair(then, mine), then: d && d === dayOf(x.date) && item.startMs > 0 ? `your ${two(t.getHours())}:${two(t.getMinutes())} session` : '' }
  })
  if (outcomes.some((o) => o.block === 'no_record') && x.fp && !mine && !waits.has(x.fp)) waits.set(x.fp, day)
  const ids = [...waits.keys()], names = yearApart(ids.map((f) => [waits.get(f)!, dates.get(f) ?? null]))
  for (const o of outcomes) { o.today = o.block === 'layout' ? null : cornersOver(o.item, x.corners); o.label = labelOf(o.item, o.today) }
  return { outcomes, unrecorded: ids.map((f, k) => [f, names[k]!]), refusal: refusal(x, items), fp: x.fp, day, kept }
}

// ---- the words ----------------------------------------------------------------------------------------------------------
const BLOCKED: Partial<Record<Block, string>> = {
  track: 'this is a different track', older: 'this session is older than its baseline',
  unverified: "one of the two sessions has a provisional start line, so the two lap odometers don't line up",
  degraded: "one of the two sessions has ESTIMATED timing, so the clock itself isn't solid enough to difference",
  geometry: 'the two laps measure different lengths', layout: 'the layout looks different today', no_record: 'no session record for',
  conditions: "the two sessions weren't alike", few_laps: 'too few clean laps through it today',
  place: "it can't be measured between the same two places",
}
const PLACE: Record<string, string> = { gone: "the earlier recording isn't kept whole in this browser any more; open it once more", recut: 'the earlier recording has been timed anew since; pick again from it',
  track: "today's laps don't lie on the earlier one", line: 'the start line is in another place today', corner: "where it began and ended then isn't found on today's best lap", road: "today's laps don't run as they did then, here or just before: another layout, or GPS too poor to say" }
const ONE = { other_way: 'the corner there today turns the other way', no_corner: 'no corner was picked out there today', reversed: "today's laps run the other way round" } as Record<string, string>
const ALL = { other_way: 'the corners there today turn the other way', no_corner: 'no corners were picked out there today', reversed: "today's laps run the other way round" } as Record<string, string>
const noRecord = (detail: string, same: boolean, n = 2): string =>
  `There's no session record for ${detail}, so nothing says ${same ? (n === 2 ? 'the two sessions' : `the ${n} sessions`) : 'the two days'} were comparable; a coach will put up to 4 s a lap on conditions alone.`
const count = (i: Item): string => (i.of && i.of !== i.n ? `${i.n} of ${plural(i.of, 'lap')}` : plural(i.n, 'lap'))
const spreadOf = (o: Outcome): number => Math.max(o.item.iqr, o.now!.iqr)

export function sentence(o: Outcome, kept = true): string {
  const c = o.label, i = o.item
  if (o.kind === 'set_here') return `${c} — on your focus list from this session (${pyFixed(i.median, 2)} s over ${count(i)}).${kept ? " Next time you're here, Pacer will say whether it moved." : ''}`
  if (o.kind === 'no_verdict') switch (o.block) {
    case 'older': return `${c} — no verdict: its baseline is from ${o.detail}, after this session; verdicts compare later sessions.`
    case 'no_record': return `${c} — can't say. ${noRecord(o.detail, o.sameDay)}`
    case 'conditions': return `${c} — can't say: ${o.detail}.`
    case 'few_laps': return said(`${c} — can't say: ${o.detail} through it today.`, o.day)
    case 'layout': return `${c} — can't say: ${said(ONE[o.detail]!, o.day)} — a different layout?`
    case 'place': return `${c} — can't say: ${said(PLACE[o.detail]!, o.day)}.`
    default: return `${c} — can't say: ${said(BLOCKED[o.block] ?? 'not comparable', o.day)}${o.block === 'geometry' && o.detail ? ` (${o.detail})` : ''}.`
  }
  const s = o.now!, d = Math.abs(o.delta!), step = o.kind === 'unchanged' && d >= SPREAD_MARGIN * spreadOf(o)
  let k = 2
  // the two figures printed are never further apart than the step they are said to be under
  if (step) for (k = 3; k < 6 && !(Math.abs(Number(pyFixed(s.median, k)) - Number(pyFixed(i.median, k))) < o.level);) k++
  const body = `${pyFixed(i.median, k)} → ${pyFixed(s.median, k)} s, ${i.n} → ${s.n} laps${o.karts ? `, kart ${o.karts[0]} → ${o.karts[1]}` : ''}`
  if (step) return `${c} — no change you can act on: under ${pyFixed(o.level, 2)} s apart, within timing precision (${body}).`
  if (o.kind === 'unchanged') return `${c} — no change you can act on: ${pyFixed(d, 2)} s apart, inside the corner's own ${pyFixed(spreadOf(o), 2)} s spread (${body}).`
  return `${c} — ${pyFixed(d, 2)} s ${o.kind === 'improved' ? 'faster' : 'slower'} than ${o.then || when(i.date)} (${body}).`
}
const cornerList = (v: readonly Outcome[]): string => {
  const l = v.map((o) => o.label)
  return l.length > 1 && l.every((x) => x.endsWith(OLD)) ? and(l.map((x) => x.slice(0, -OLD.length))) + OLD : and(l)
}
function mixedLayout(d: Set<string>, day: string): string {
  const c = [d.has('other_way') ? 'turn the other way' : '', d.has('no_corner') ? "weren't picked out" : ''].filter(Boolean)
  return [d.has('reversed') ? said(ALL.reversed!, day) : '', c.length ? said('the corners there today ', day) + c.join(' or ') : ''].filter(Boolean).join(', or ')
}
function sameDayDetail(r: Report, v: readonly Outcome[]): string {
  const on = onDay(r.day), waits = new Set(r.unrecorded.map(([f]) => f)), bases = new Set(v.map((o) => o.item.fp)), n = bases.size, blank = [...bases].filter((f) => waits.has(f)).length, has = !waits.has(r.fp)
  if (blank === n && !has) return n === 1 ? `either session ${on}` : `any of the ${n + 1} sessions ${on}`
  return [blank === n ? (n === 1 ? `the earlier session ${on}` : `the earlier sessions ${on}`) : blank ? `${blank} of the ${n} earlier sessions ${on}` : '', has ? '' : 'this session'].filter(Boolean).join(' and ')
}
/** report_lines: a line a corner, or one for all of them where one reason holds for all. `how`: where a session record is written. */
export function reportLines(r: Report, how = 'File ▸ Session record… writes one.'): string[] {
  const v = r.outcomes, a = v[0]
  if (!a) return []
  const one = <T,>(f: (o: Outcome) => T): boolean => v.every((o) => f(o) === f(a)), who = cornerList(v)
  if (one((o) => o.block) && a.block === 'older') return [`This session is older than your focus list (from ${setOn(v.map((o) => o.item))}); verdicts compare later sessions.`]
  if (v.length > 1 && one((o) => o.kind) && a.kind === 'no_verdict' && one((o) => o.block)) {
    if (a.block === 'no_record') {
      const n = new Set(v.map((o) => o.item.fp)).size, many = v.every((o) => o.sameDay) && n > 1
      return [`${who} — can't say. ${noRecord(many ? sameDayDetail(r, v) : a.detail, a.sameDay, many ? n + 1 : 2)} ${how}`]
    }
    if (a.block === 'conditions') return [`${who} — can't say: ${a.detail}.`]
    if (a.block === 'layout') return [`${who} — can't say: ${one((o) => o.detail) ? said(ALL[a.detail]!, r.day) : mixedLayout(new Set(v.map((o) => o.detail)), r.day)} — a different layout of the track?`]
    if (a.block === 'place' && !one((o) => o.detail)) return v.map((o) => sentence(o, r.kept))
    return [`${who} — can't say: ${said((a.block === 'place' ? PLACE[a.detail] : BLOCKED[a.block]) ?? 'not comparable', r.day)}.`]
  }
  if (v.length > 1 && one((o) => o.kind) && a.kind === 'set_here') {
    const t = (o: Outcome): string => `${pyFixed(o.item.median, 2)} s`, measured = one((o) => count(o.item)) ? `${v.map(t).join(', ')} over ${count(a.item)}` : v.map((o) => `${t(o)} over ${count(o.item)}`).join(', ')
    return [`${who} — baselines measured on this session (${measured}).${r.kept ? " Next time you're at this track, Pacer measures the same stretches again and says whether they moved." : ''}`]
  }
  return v.map((o) => sentence(o, r.kept))
}
/** report_headline, less its "Focus list · ". */
export function headline(r: Report): string {
  const v = r.outcomes, n = v.length
  if (!n) return ''
  const what = plural(n, 'corner'), refused = v.filter((o) => o.kind === 'no_verdict'), done = v.filter((o) => o.delta !== null).length
  if (v.every((o) => o.kind === 'set_here')) return `${what}, set from this session`
  if (v.every((o) => o.block === 'older')) return `${what} · no verdict on an older session`
  if (v.every((o) => o.block === 'layout')) return `${what} · no verdict — ${said(v.every((o) => o.detail === 'no_corner') ? (n === 1 ? ONE : ALL).no_corner! : BLOCKED.layout!, r.day)}`
  if (done) return `${done} of ${what} re-measured${refused.length ? `, ${refused.length} without enough evidence` : ''}`
  const times = (b: Block): number => refused.filter((o) => o.block === b).length, top = refused.map((o) => o.block).reduce<Block>((a, b) => (times(b) > times(a) ? b : a), '')
  const why = top === '' ? 'nothing to compare yet' : top === 'older' ? 'this session is older than the list' : top === 'no_record' ? 'these sessions have no record of their conditions'
    : top === 'few_laps' ? said('too few clean laps through them today', r.day) : said(BLOCKED[top]!, r.day)
  return `${what} · no verdict yet — ${why}`
}
/** mark_dry_prompt: [the question, the button]; null where nothing waits for a record. */
export function dryPrompt(r: Report): [string, string] | null {
  const v = r.unrecorded, a = v[0]?.[1]
  if (!a) return null
  if (v.length === 1) return [a === 'today' ? 'Dry today?' : a === THIS ? 'Dry this session?' : `Dry on ${a}?`, `Mark ${a} dry`]
  return v.length === 2 ? ['Both dry?', 'Mark both dry'] : [`All ${v.length} dry?`, `Mark all ${v.length} dry`]
}
/** replace_offer: today's top corners, once the list has had its verdict and they are not it already. */
export function replaceOffer(r: Report, top: readonly number[]): number[] | null {
  const v = r.outcomes
  if (!v.length || !top.length || r.unrecorded.length || r.refusal || v.every((o) => o.kind === 'set_here') || v.some((o) => o.block === 'older')) return null
  const on = new Set(v.flatMap((o) => o.today ?? [o.item.cid]))
  return on.size === new Set(top).size && top.every((c) => on.has(c)) ? null : top.slice(0, MAX_ITEMS)
}
export const replaceLabel = (cids: readonly number[], day: string): string => `Replace with ${day}'s ${cids.length === 1 ? 'top corner' : `top ${cids.length}`} (${cids.map((c) => `C${c}`).join(', ')})`
