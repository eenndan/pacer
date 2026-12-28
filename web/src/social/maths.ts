// The arithmetic behind the social views (WEB-98), pure and free of the DOM so check.mjs can hold
// it: a lap resampled to its shareable trace, its thirds, the Δ between two traces, a leaderboard.

import { type Between, NONE } from '../boards/lined'
import { linesOf, showLine } from '../compare/apart'
import { keptOf, placeFor } from '../compare/level'
import { VEHICLE_CLASSES, type FeedQuery, type Honour, type LapPost, type LapRef, type LapTrace, type LeaderboardEntry, type RecordStep, type TrackRecords, type VehicleClass } from './contracts'

/** Samples per shared lap: ~5 m apart on a 1 km track, ~4 KB as JSON. */
export const TRACE_N = 201
/** Samples of a lap in full (WEB-102): four to a step of the trace, ~1.3 m apart on a 1 km track, about as
 *  dense as an 18 Hz GPS at speed. Every fourth is the trace's own sample. */
export const TELEMETRY_N = 4 * (TRACE_N - 1) + 1
export const SECTORS = 3

const round = (v: number, p: number) => Math.round(v * p) / p

/** Linear interpolation of `v` over non-decreasing `at`, read at ascending `q`. */
function sampleAt(at: ArrayLike<number>, v: ArrayLike<number>, q: Float64Array): Float64Array {
  const out = new Float64Array(q.length)
  let j = 0
  for (let i = 0; i < q.length; i++) {
    while (j < at.length - 2 && at[j + 1]! < q[i]!) j++
    const d = at[j + 1]! - at[j]!
    const f = d > 0 ? Math.min(1, Math.max(0, (q[i]! - at[j]!) / d)) : 0
    out[i] = v[j]! + (v[j + 1]! - v[j]!) * f
  }
  return out
}

/** A lap's columns (its own odometer, elapsed time, speed, local x/y) as the trace a post carries:
 *  equal distance steps, re-centred on the lap's own middle, rounded to what the views can show. */
export function makeTrace(c: { dist: ArrayLike<number>; t: ArrayLike<number>; speed: ArrayLike<number>
  x: ArrayLike<number>; y: ArrayLike<number> }, lapTimeS: number, n = TRACE_N): LapTrace | null {
  const m = c.dist.length
  if (m < 2) return null
  const d0 = c.dist[0]!, len = c.dist[m - 1]! - d0
  const t0 = c.t[0]!, dur = c.t[m - 1]! - t0
  if (!(len > 0) || !(dur > 0) || !(lapTimeS > 0)) return null
  const q = new Float64Array(n)
  for (let i = 0; i < n; i++) q[i] = d0 + (len * i) / (n - 1)
  // Plain loops: Home makes a hundred of these before its first card (WEB-116).
  let sound = true
  const column = (v: ArrayLike<number>, centred: boolean, p: number, from = 0, times = 1, by = 1): number[] => {
    const a = sampleAt(c.dist, v, q), out = new Array<number>(n)
    if (centred) { const [lo, hi] = ends(a); from = (lo + hi) / 2 }
    for (let i = 0; i < n; i++) sound = Number.isFinite((out[i] = round(((a[i]! - from) * times) / by, p))) && sound
    return out
  }
  const speed = column(c.speed, false, 100), [minSpeed, maxSpeed] = ends(speed)
  const out: LapTrace = {
    lengthM: round(len, 10),
    // Scaled onto the printed lap time, so the trace, its thirds and the headline agree.
    t: column(c.t, false, 1000, t0, lapTimeS, dur),
    speed,
    x: column(c.x, true, 10),
    y: column(c.y, true, 10),
    minSpeed,
    maxSpeed,
  }
  return sound ? out : null
}
/** The least and the greatest. */
function ends(a: ArrayLike<number>): [number, number] {
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < a.length; i++) { const v = a[i]!; if (v < lo) lo = v; if (v > hi) hi = v }
  return [lo, hi]
}

/** `v` at the fraction `f` (0..1) of its lap. */
export function atFraction(v: readonly number[], f: number): number {
  const p = Math.min(1, Math.max(0, f)) * (v.length - 1)
  const i = Math.min(v.length - 2, Math.floor(p))
  return v[i]! + (v[i + 1]! - v[i]!) * (p - i)
}

/** The inverse: the fraction of the lap at which the non-decreasing `v` reaches `x`, 0..1. */
export function fractionAt(v: readonly number[], x: number): number {
  let lo = 0, hi = v.length - 1
  if (!(x > v[0]!)) return 0
  if (x >= v[hi]!) return 1
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (v[m]! <= x) lo = m
    else hi = m
  }
  return (lo + (x - v[lo]!) / (v[hi]! - v[lo]!)) / (v.length - 1)
}

/** `at` read at `n` equal steps of the odometer `dist`: the clock a clip is tied to its trace by. */
export function alongLap(dist: ArrayLike<number>, at: ArrayLike<number>, n = TRACE_N): Float64Array {
  const d0 = dist[0]!, len = dist[dist.length - 1]! - d0
  return sampleAt(dist, at, Float64Array.from({ length: n }, (_, i) => d0 + (len * i) / (n - 1)))
}

/** The lap's time in each of `n` equal parts of its distance; they sum to its time exactly (ms). */
export function sectorsOf(trace: LapTrace, n = SECTORS): number[] {
  const ms = Array.from({ length: n + 1 }, (_, i) => Math.round(atFraction(trace.t, i / n) * 1000))
  return ms.slice(1).map((v, i) => (v - ms[i]!) / 1000)
}

/** Lap minus reference at each of the lap's samples, equal fractions of the two laps paired:
 *  above zero the lap is behind. The last is the difference of the two lap times. */
export function deltaTo(lap: LapTrace, ref: LapTrace): number[] {
  const n = lap.t.length
  return lap.t.map((t, i) => t - atFraction(ref.t, i / (n - 1)))
}

/** Driven by whoever shared it here, so that it can be a best of theirs: not a copy out of a file, nor a lap of the demo (WEB-181). */
export const driven = (p: LapPost): boolean => !p.source && !p.demo
/** Whether records, honours and leaderboards are of this lap (WEB-111): what only some may see ranks nowhere, and nor does what nobody drove here. */
export const ranked = (p: LapPost): boolean => p.visibility === 'public' && driven(p)
const ranks = (posts: readonly LapPost[]): LapPost[] => posts.filter(ranked)

/** Each driver's best public lap, quickest first; the earlier of two equal laps stands. */
export function rankLaps(posts: readonly LapPost[], vehicleClass?: VehicleClass): LeaderboardEntry[] {
  const best = new Map<string, LapPost>()
  for (const p of ranks(posts)) {
    if (vehicleClass && p.vehicleClass !== vehicleClass) continue
    const b = best.get(p.author.id)
    if (!b || p.lapTimeS < b.lapTimeS || (p.lapTimeS === b.lapTimeS && p.createdAt < b.createdAt)) best.set(p.author.id, p)
  }
  const rows = [...best.values()].sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt)
  let rank = 0
  return rows.map((post, i) => {
    if (i === 0 || post.lapTimeS !== rows[i - 1]!.lapTimeS) rank = i + 1
    return { rank, gapS: round(post.lapTimeS - rows[0]!.lapTimeS, 1000), post }
  })
}

// ---- the feed's filters, its order and its pages (WEB-105) ------------------------------------------

/** Letters only, so "bjorn" finds "Björn". */
export const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
/** Letters that are no letter with a mark on it, as they are typed without them. */
const TYPED: Record<string, string> = { ß: 'ss', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', æ: 'ae', œ: 'oe', ı: 'i', ħ: 'h', ς: 'σ' }
/** A name as it is looked for: "strasse" finds "Straße", "lukasz" "Łukasz", "@mika" the handle. Only for that: what makes a name one of its kind goes by `plain`. */
export const sought = (s: string): string => plain(s.normalize('NFKD')).replace(/[ßøłđðþæœıħς]/g, (x) => TYPED[x]!).replace(/^@ */, '')
const SPELT: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ø: 'oe', å: 'aa' }
/** Every way a name is typed: "Müller" as "muller" and as "mueller", "Ødegård" as "odegard", "oedegaard" and "odegaard". All are kept: were "ue" read as "u" everywhere, "el" would not find "Manuel". The first is the
 *  name's own. */
export const spellings = (s: string): string[] => {
  const low = s.normalize('NFC').toLowerCase(), long = low.replace(/[äöüøå]/g, (x) => SPELT[x]!)
  return long === low ? [sought(s)] : [...new Set([sought(s), sought(long), sought(low.replace(/å/g, 'aa'))])]
}
/** How well `text` answers the question `q`: 2 a word begins so, 1 somewhere in it, 0 not at all. */
export const matches = (text: string, q: string): number => {
  const all = spellings(q)
  return Math.max(...spellings(text).flatMap((t) => all.map((w) => (!w || t.startsWith(w) || t.includes(` ${w}`) ? 2 : t.includes(w) ? 1 : 0))))
}

/** The laps a query asks for, in its order. Whose laps (`scope`) is the caller's to have settled. */
export function feedOf(posts: readonly LapPost[], q: FeedQuery): LapPost[] {
  const best = new Map<string, number>(), cls = (p: LapPost) => `${p.track.id}|${p.vehicleClass}`
  if (q.sort === 'pace') for (const p of ranks(posts)) best.set(cls(p), Math.min(best.get(cls(p)) ?? Infinity, p.lapTimeS))
  const out = posts.filter((p) => (!q.trackId || p.track.id === q.trackId) && (!q.vehicleClass || p.vehicleClass === q.vehicleClass) &&
    (!q.conditions || p.conditions === q.conditions) && (!q.video || p.media?.state === 'ready') && (!q.since || p.createdAt >= q.since))
  if (q.sort !== 'pace') return out.sort(inOrder)
  return out.map((p) => { const b = best.get(cls(p)); return b ? { ...p, offRecord: Math.round((p.lapTimeS / b - 1) * 1e6) / 1e6 } : p }).sort(inOrder)
}
type Place = Pick<LapPost, 'id' | 'createdAt' | 'offRecord'>
const LAST = Infinity   // no record to be off; two of them differ by NaN, which decides nothing
const inOrder = (a: Place, b: Place): number => (a.offRecord ?? LAST) - (b.offRecord ?? LAST) || b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)

/** Keyset paging: the cursor is the place of the last row shown, so a lap shared meanwhile shifts nothing. */
export function pageOf(rows: readonly LapPost[], cursor: string | null | undefined, size: number): { items: LapPost[]; next: string | null } {
  let from = 0
  if (cursor) {
    const [off, at, ...id] = cursor.split(':'), last: Place = { offRecord: Number(off), createdAt: Number(at), id: id.join(':') }
    from = rows.findIndex((p) => inOrder(p, last) > 0)
    if (from < 0) return { items: [], next: null }
  }
  const items = rows.slice(from, from + size), last = items[items.length - 1]
  return { items, next: last && from + size < rows.length ? `${last.offRecord ?? LAST}:${last.createdAt}:${last.id}` : null }
}

/** The lap nearest its record: of equals the newer. `posts`: the newest first. */
export const finest = <P extends Pick<LapPost, 'toRecordS' | 'lapTimeS' | 'createdAt'>>(posts: readonly P[]): P | undefined => [...posts].sort((a, b) => (a.toRecordS ?? 1e3) / a.lapTimeS - (b.toRecordS ?? 1e3) / b.lapTimeS || b.createdAt - a.createdAt)[0]

/** 1st, 2nd, 11th. */
export const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
/** A lap where only its facts are wanted. */
export const refOf = (p: LapPost): LapRef => { showLine(p.id, p.trace); return { id: p.id, author: p.author, lapTimeS: p.lapTimeS, createdAt: p.createdAt, ...keptOf(p) } }
const quicker = (than: number, s: number) => round(than - s, 1000)

/** What an Honour's two laps are level under, once it is read: it asks their lines, some 2 ms a pair, and of a store of laps a page shows a few. */
function levelled(h: Honour, p: LapPost, was: LapPost): Honour {
  let s: number | undefined | null = null
  return Object.defineProperty(h, 'levelS', { enumerable: true, configurable: true, get: () => (s === null ? (s = placeFor(p, was, linesOf(p, was)).levelS) : s) })
}

/** Every public lap's Honour, and every record's history, in one pass over the laps as they were shared. */
export function honoursOf(posts: readonly LapPost[], by: Between = NONE): { honours: Map<string, Honour>; book: Map<string, RecordStep[]> } {
  const honours = new Map<string, Honour>(), book = new Map<string, RecordStep[]>(), own = new Map<string, LapPost>(), holds = new Map<string, LapPost>()
  for (const p of ranks(posts).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))) {
    const key = `${p.track.id}|${p.vehicleClass}`, mine = `${key}|${p.author.id}`
    const steps = book.get(key) ?? [], stood = steps[0], best = own.get(mine)
    const pb = !best || p.lapTimeS < best.lapTimeS
    if (pb) own.set(mine, p)
    if (!stood || p.lapTimeS < stood.lap.lapTimeS) {
      const byS = stood ? quicker(stood.lap.lapTimeS, p.lapTimeS) : null
      if (stood) {
        stood.until = p.createdAt
        honours.get(stood.lap.id)!.stands = false
      }
      const lap = refOf(p), level = stood ? placeFor(lap, stood.lap, by(lap, stood.lap)) : {}
      book.set(key, [{ lap, byS, until: null, ...level }, ...steps])
      const last = holds.get(key), h: Honour = { kind: 'record', byS, stands: true }
      honours.set(p.id, last ? levelled(h, p, last) : h)
      holds.set(key, p)
    } else if (best && pb) honours.set(p.id, levelled({ kind: 'best', byS: quicker(best.lapTimeS, p.lapTimeS), stands: true }, p, best))
    const was = best && pb ? honours.get(best.id) : undefined
    if (was?.kind === 'best') was.stands = false
  }
  return { honours, book }
}

/** What a lap is marked with: a record is one over somebody (SRV-100: whoever named a new track had one, and was 1st of 1). Alone there, it is the driver's own best, once there was a lap before it. */
export const markOf = (p: Pick<LapPost, 'honour' | 'toRecordS' | 'alone' | 'demo'>): 'record' | 'pb' | null => {
  const h = p.honour?.stands ? p.honour : undefined
  return p.demo ? (h ? 'pb' : null) : p.toRecordS === 0 || h?.kind === 'record' ? (p.alone ? (h && h.byS !== null ? 'pb' : null) : 'record') : h ? 'pb' : null
}

/** `by`: what their lines say of two (boards/lined.ts). */
export function recordBook(posts: readonly LapPost[], by: Between = NONE): TrackRecords[] {
  const { book } = honoursOf(posts, by)
  const tracks = [...new Map(ranks(posts).map((p) => [p.track.id, p.track])).values()].sort((a, b) => a.name.localeCompare(b.name))
  return tracks.map((track) => {
    const here = posts.filter((p) => p.track.id === track.id)
    return { track, classes: VEHICLE_CLASSES.flatMap((vehicleClass) => {
      const history = book.get(`${track.id}|${vehicleClass}`)
      if (!history) return []
      const second = rankLaps(here, vehicleClass)[1]
      return [{ vehicleClass, lap: history[0]!.lap, marginS: second?.gapS ?? null, ...(second ? placeFor(history[0]!.lap, second.post, by(history[0]!.lap, second.post)) : {}), second: second?.post.author ?? null, history }]
    }) }
  })
}

/** A lap's column, or its clip's times, read at the places of another lap: `warp` is that lap's samples as fractions of this one (WEB-205, compare/align.ts). */
export const warped = (v: readonly number[], warp: readonly number[]): number[] => warp.map((f) => atFraction(v, f))
