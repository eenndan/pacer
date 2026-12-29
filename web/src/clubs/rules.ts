// What a club works out of its laps (WEB-256; community.md §4.12): which days it drove together, and who holds the week's corner. Pure.
import { partLevel } from '../compare/types'
import type { VehicleClass } from '../social/contracts'

const DAY = 864e5
/** Laps that may be laid over each other: one track, one class, the same weather. */
export interface Ground { track: string; vehicleClass: string; conditions: string }
export interface DayLap extends Ground { id: string; who: string; s: number; /** The day, as the reader's calendar has it: 2026-12-20. */ on: string }
/** `from`, `to`: the first and the last day that count, both in. */
export interface Meet extends Ground { from: string; to: string }
/** So many days are still one meeting, where nobody drove on the same day. */
export const APART_DAYS = 14

const pad = (n: number): string => String(n).padStart(2, '0')
export const isoOf = (ms: number): string => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
/** Between two days, whatever the clocks did. */
const apart = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY)
const DATE = /^\d{4}-\d\d-\d\d$/
export const isDay = (s: string | undefined): s is string => !!s && DATE.test(s) && Number.isFinite(Date.parse(s))

export const groundOf = (g: Ground): string => `${g.track}~${g.vehicleClass}~${g.conditions}`
export const keyOf = (m: Meet): string => `${groundOf(m)}~${m.from}~${m.to}`
export function meetOf(key: string): Meet | null {
  const [track, vehicleClass, conditions, from, to, more] = key.split('~')
  return track && vehicleClass && conditions && more === undefined && isDay(from) && isDay(to) && from <= to ? { track, vehicleClass, conditions, from, to } : null
}
/** Of days planned (`keyOf`) those at one track that are not over since yesterday, the first first, and both ends of one that is longer: yesterday, for where it is still that day. */
export const daysOf = (track: string, all: readonly { day: string }[], now = Date.now()): string[] => { const from = new Date(now - DAY).toISOString().slice(0, 10); return [...new Set(all.flatMap((d) => { const m = meetOf(d.day); return m?.track === track && m.to >= from ? [m.from, m.to] : [] }))].sort() }
/** Each driver's quickest that counts, the quickest first. */
export function bestIn<T extends DayLap>(laps: readonly T[], m: Meet): T[] {
  const best = new Map<string, T>(), g = groundOf(m)
  for (const l of laps) if (groundOf(l) === g && l.on >= m.from && l.on <= m.to) { const was = best.get(l.who); if (!was || l.s < was.s) best.set(l.who, l) }
  return [...best.values()].sort((a, b) => a.s - b.s || (a.id < b.id ? -1 : 1))
}
/** The days two or more of them drove at one track, the newest first. Where nobody met on a day, the shortest stretch of at most two weeks with the most of
 *  them in it. A lap is in one meeting. */
export function meetsOf(laps: readonly DayLap[]): Meet[] {
  const out: Meet[] = [], by = new Map<string, DayLap[]>()
  for (const l of laps) by.set(groundOf(l), [...(by.get(groundOf(l)) ?? []), l])
  for (const all of by.values()) {
    const { track, vehicleClass, conditions } = all[0]!, days = [...new Set(all.map((l) => l.on))].sort().reverse(), who = (from: string, to: string) => new Set(all.filter((l) => l.on >= from && l.on <= to).map((l) => l.who)).size
    const same = days.filter((d) => who(d, d) > 1)
    for (const d of same) out.push({ track, vehicleClass, conditions, from: d, to: d })
    const free = days.filter((d) => !same.includes(d))
    for (let i = 0; i < free.length;) {
      let k = i, most = 1
      // No further back than a day they did meet on: that one is a meeting of its own.
      for (let j = i + 1; j < free.length && apart(free[j]!, free[i]!) < APART_DAYS && !same.some((d) => d > free[j]! && d < free[i]!); j++) { const n = who(free[j]!, free[i]!); if (n > most) { most = n; k = j } }
      if (most > 1) { out.push({ track, vehicleClass, conditions, from: free[k]!, to: free[i]! }); i = k + 1 } else i++
    }
  }
  return out.sort((a, b) => (a.to === b.to ? (keyOf(a) < keyOf(b) ? -1 : 1) : a.to < b.to ? 1 : -1))
}

// ---- the week's corner ----------------------------------------------------------------------------------

const WEEK = 7 * DAY, MONDAY = 4 * DAY   // UTC: the same week for every reader, as the clubs' own rounds (social/groups.ts)
export const weekOf = (now: number): number => Math.floor((now - MONDAY) / WEEK)
export const weekStart = (w: number): number => w * WEEK + MONDAY

export interface Pass { id: string; who: string; at: number; ms: number; /** compare/types.ts levelOf. */ level: number }
export interface Place extends Pass { rank: number; gapMs: number; /** Set in the week itself; `gainMs`: on their own best before it, if they had one. */ fresh: boolean; gainMs?: number }
/** Everybody's quickest pass that was shared before the week was over. */
export function standing(passes: readonly Pass[], w: number): Place[] {
  const from = weekStart(w), to = weekStart(w + 1), best = new Map<string, Pass>(), before = new Map<string, number>()
  for (const p of passes) {
    if (p.at >= to) continue
    const was = best.get(p.who)
    if (!was || p.ms < was.ms || (p.ms === was.ms && p.at < was.at)) best.set(p.who, p)
    if (p.at < from) before.set(p.who, Math.min(before.get(p.who) ?? Infinity, p.ms))
  }
  const rows = [...best.values()].sort((a, b) => a.ms - b.ms || a.at - b.at)
  return rows.map((p) => { const had = before.get(p.who), fresh = p.at >= from; return { ...p, rank: 1 + rows.filter((q) => q.ms < p.ms).length, gapMs: p.ms - rows[0]!.ms, fresh, ...(fresh && had !== undefined ? { gainMs: had - p.ms } : {}) } })
}
/** Who has it: more than one, when GPS cannot tell them apart. */
export const holders = (rows: readonly Place[]): Place[] => rows.filter((r, i) => !i || r.gapMs < partLevel({ level: [rows[0]!.level, r.level] }))

// ---- grounds: where the club drives, and where a week's corner is looked for -------------------------------

type Shared = DayLap & { post: { createdAt: number; track: { name: string }; vehicleClass: VehicleClass } }
export interface Where<L> { track: string; trackName: string; vehicleClass: VehicleClass; drivers: number; laps: L[] }
interface Driving<L> { club: { homeTrack?: { id: string } | null }; laps: readonly L[] }
/** The tracks and classes with the most of its drivers in the dry, home first among equals; `before`: by the laps there were by then. */
export function groundsOf<L extends Shared>(h: Driving<L>, before = Infinity): Where<L>[] {
  const by = new Map<string, Where<L>>()
  for (const l of h.laps) {
    if (l.conditions !== 'Dry' || l.post.createdAt >= before) continue
    const k = groundOf(l), w = by.get(k) ?? { track: l.track, trackName: l.post.track.name, vehicleClass: l.post.vehicleClass, drivers: 0, laps: [] }
    w.laps.push(l)
    w.drivers = new Set(w.laps.map((x) => x.who)).size
    by.set(k, w)
  }
  const home = h.club.homeTrack?.id
  return [...by.values()].sort((a, b) => b.drivers - a.drivers || Number(b.track === home) - Number(a.track === home) || (a.trackName < b.trackName ? -1 : a.trackName > b.trackName ? 1 : a.vehicleClass < b.vehicleClass ? -1 : 1))
}
/** Where two of them had met before the week. A club that had met nowhere by then: where two first did in the week itself, which nobody who comes later
 *  changes, and which is the same once the week is over. */
export function placesIn<L extends Shared>(h: Driving<L>, week: number): Where<L>[] {
  const met = (to: number) => groundsOf(h, to).filter((w) => w.drivers > 1), old = met(weekStart(week))
  if (old.length) return old
  const second = (w: Where<L>) => { const first = new Map<string, number>(); for (const l of w.laps) first.set(l.who, Math.min(first.get(l.who) ?? Infinity, l.post.createdAt)); return [...first.values()].sort((a, b) => a - b)[1]! }
  return met(weekStart(week + 1)).sort((a, b) => second(a) - second(b)).slice(0, 1)
}
