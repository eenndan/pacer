// A race day as who runs the club writes it down (SRV-98): karts and names, times by heat, what is struck out and why. Pure, and one for both sides: the server keeps what these steps make, and the page lays
// those that were not sent yet over what the server said last. So each step can be done twice, and in the order it was done in: a time is its driver, its heat and itself, and pasted again it is the same.
import { CONDITIONS, type Conditions, type User } from '../social/contracts'
import { isDay } from './rules'

export const RACE = { title: 60, name: 60, why: 80, heats: 12, drivers: 300, times: 4000, ops: 400 } as const
export interface RaceDriver { id: string; kart: string; name: string; /** Who that is in the app. */ user?: string }
export interface RaceTime { driver: string; heat: number; ms: number; at: number; struck?: { at: number; why: string } }
export interface Race {
  id: string; club: string; title: string; /** 2026-12-28 */ on: string; heats: Conditions[]; /** When it was said to be final. */ final?: number
  drivers: RaceDriver[]; times: RaceTime[]
  /** Who keeps it; absent: they left. */ by?: Pick<User, 'id' | 'name' | 'handle'>; mine?: true
}
export type RaceHead = Pick<Race, 'id' | 'title' | 'on' | 'final'>
export type RaceOp =
  | { k: 'day'; title: string; on: string; heats: number }
  | { k: 'heat'; heat: number; is: Conditions }
  | { k: 'driver'; id: string; kart: string; name: string }
  | { k: 'out'; id: string }
  | { k: 'time'; driver: string; heat: number; ms: number }
  /** `why` null: it counts again. */
  | { k: 'strike'; driver: string; heat: number; ms: number; why: string | null }
  | { k: 'final'; on: boolean }

export const KART = /^[0-9A-Z]{1,6}$/, DRIVER = /^[0-9A-Za-z-]{1,12}$/, RACE_ID = /^rc-[0-9a-z-]{10,40}$/
const int = (v: unknown, from: number, to: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= from && v <= to
const text = (v: unknown, most: number, empty = false): v is string => typeof v === 'string' && v === v.trim() && v.length <= most && (empty || v.length > 0)
/** Whether it can be read: the same question here and there, so that nothing is typed that will be refused later. */
export function goodOp(o: unknown): o is RaceOp {
  const x = o as Record<string, unknown> | null
  if (!x || typeof x !== 'object') return false
  const lap = () => typeof x.driver === 'string' && DRIVER.test(x.driver) && int(x.heat, 1, RACE.heats) && int(x.ms, 1000, 36e5)
  switch (x.k) {
    case 'day': return text(x.title, RACE.title) && typeof x.on === 'string' && isDay(x.on) && int(x.heats, 1, RACE.heats)
    case 'heat': return int(x.heat, 1, RACE.heats) && (CONDITIONS as readonly unknown[]).includes(x.is)
    case 'driver': return typeof x.id === 'string' && DRIVER.test(x.id) && typeof x.kart === 'string' && KART.test(x.kart) && text(x.name, RACE.name, true)
    case 'out': return typeof x.id === 'string' && DRIVER.test(x.id)
    case 'time': return lap()
    case 'strike': return lap() && (x.why === null || text(x.why, RACE.why))
    case 'final': return typeof x.on === 'boolean'
    default: return false
  }
}

const isLap = (t: Pick<RaceTime, 'driver' | 'heat' | 'ms'>, o: Pick<RaceTime, 'driver' | 'heat' | 'ms'>): boolean => t.driver === o.driver && t.heat === o.heat && t.ms === o.ms
/** The sheet after one more step. What it names and is not there changes nothing. */
export function step(r: Race, o: RaceOp, now: number): Race {
  switch (o.k) {
    case 'day': return { ...r, title: o.title, on: o.on, heats: [...r.heats, ...Array<Conditions>(Math.max(0, o.heats - r.heats.length)).fill('Dry')] }
    case 'heat': return { ...r, heats: Array.from({ length: Math.max(r.heats.length, o.heat) }, (_, i) => (i === o.heat - 1 ? o.is : r.heats[i] ?? 'Dry')) }
    case 'driver': {
      const was = r.drivers.find((d) => d.id === o.id), is: RaceDriver = { id: o.id, kart: o.kart, name: o.name, ...(was?.user && was.name === o.name ? { user: was.user } : {}) }
      return { ...r, drivers: was ? r.drivers.map((d) => (d === was ? is : d)) : [...r.drivers, is] }
    }
    case 'out': return { ...r, drivers: r.drivers.filter((d) => d.id !== o.id), times: r.times.filter((t) => t.driver !== o.id) }
    case 'time': return !r.drivers.some((d) => d.id === o.driver) || r.times.some((t) => isLap(t, o)) ? r : { ...r, times: [...r.times, { driver: o.driver, heat: o.heat, ms: o.ms, at: now }] }
    case 'strike': return { ...r, times: r.times.map((t) => { if (!isLap(t, o)) return t; const { struck, ...is } = t; return o.why === null ? is : { ...is, struck: { at: struck?.at ?? now, why: o.why } } }) }
    case 'final': { const { final, ...is } = r; return o.on ? { ...is, final: final ?? now } : is }
  }
}
export const blank = (id: string, club: string): Race => ({ id, club, title: '', on: '', heats: [], drivers: [], times: [], mine: true })

// ---- who came where ----------------------------------------------------------------------------------------

export interface HeatRow { d: RaceDriver; ms: number; place: number }
/** By each one's quickest lap that counts; as quick to the thousandth is the same place. */
export function heatOf(r: Pick<Race, 'drivers' | 'times'>, heat: number): HeatRow[] {
  const best = new Map<string, number>()
  for (const t of r.times) if (t.heat === heat && !t.struck) best.set(t.driver, Math.min(best.get(t.driver) ?? Infinity, t.ms))
  const rows = r.drivers.flatMap((d) => { const ms = best.get(d.id); return ms === undefined ? [] : [{ d, ms }] }).sort((a, b) => a.ms - b.ms || byKart(a.d, b.d))
  return rows.map((x) => ({ ...x, place: 1 + rows.findIndex((y) => y.ms === x.ms) }))
}
export const byKart = (a: Pick<RaceDriver, 'kart' | 'id'>, b: Pick<RaceDriver, 'kart' | 'id'>): number => (parseInt(a.kart, 10) || 0) - (parseInt(b.kart, 10) || 0) || (a.kart < b.kart ? -1 : a.kart > b.kart ? 1 : a.id < b.id ? -1 : 1)
/** `places`: of each heat that was driven, in order; null: no lap of theirs counts there, and it adds one more than the last place. */
export interface DayRow { d: RaceDriver; places: (number | null)[]; sum: number; place: number }
export const heatsIn = (r: Pick<Race, 'heats' | 'times'>): number[] => r.heats.map((_, i) => i + 1).filter((h) => r.times.some((t) => t.heat === h && !t.struck))
/** The places added up, the fewest first; level, whoever has the better single place, then the next, then the better last heat. Times are never held against those of another heat: it may have rained. */
export function dayOf(r: Race): DayRow[] {
  const heats = heatsIn(r).map((h) => heatOf(r, h)), rows = r.drivers.map((d) => {
    const places = heats.map((h) => h.find((x) => x.d.id === d.id)?.place ?? null), all = places.map((p, i) => p ?? heats[i]!.length + 1)
    return { d, places, all, sorted: [...all].sort((a, b) => a - b), sum: all.reduce((a, b) => a + b, 0) }
  }).filter((x) => x.places.some((p) => p !== null))
  const apart = (a: (typeof rows)[number], b: (typeof rows)[number]): number => a.sum - b.sum || a.sorted.map((p, i) => p - b.sorted[i]!).find((n) => n) || a.all.map((p, i) => p - b.all[i]!).reverse().find((n) => n) || 0
  rows.sort((a, b) => apart(a, b) || byKart(a.d, b.d))
  return rows.map(({ d, places, sum }, i) => ({ d, places, sum, place: 1 + rows.findIndex((y) => apart(y, rows[i]!) === 0) }))
}
/** What was put in or struck out since it was final. */
export const sinceFinal = (r: Race): RaceTime[] => (r.final ? r.times.filter((t) => t.at > r.final! || (t.struck && t.struck.at > r.final!)) : [])

// ---- what somebody types or pastes -------------------------------------------------------------------------

/** "43.512", "43,5", "1:03.250", "1.03.25": in ms. Whole seconds alone are no lap time: "43" may be a kart. */
export function msOf(s: string): number | null {
  const m = /^(?:(\d{1,2})[:.,'])?(\d{1,3})[.,](\d{1,3})$/.exec(s.trim())
  if (!m || (m[1] !== undefined && Number(m[2]) > 59)) return null
  const ms = (Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000 + Number(m[3]!.padEnd(3, '0'))
  return ms >= 1000 && ms <= 36e5 ? ms : null
}
export const kartOf = (s: string): string | null => { const k = s.trim().replace(/^#/, '').toUpperCase().replace(/^0+(?=.)/, ''); return KART.test(k) ? k : null }
export interface Line { kart: string; name: string; ms?: number }
/** A list as it comes out of a mail or a table: a kart, a name, a time, with whatever stands between them. `bad`: what could not be read, as it stood. */
export function linesOf(s: string): { rows: Line[]; bad: string[] } {
  const rows: Line[] = [], bad: string[] = []
  for (const line of s.split(/\r\n?|\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    const k = /^#?(\d{1,4}[A-Za-z]?)(?![\w])[\s,;:.)\-–|]*(.*)$/.exec(line), t = k && /(?:^|[\s,;|])((?:\d{1,2}[:.'])?\d{1,3}[.,]\d{1,3})\s*s?$/.exec(k[2]!), ms = t ? msOf(t[1]!) : null
    const name = k ? (t ? k[2]!.slice(0, t.index) : k[2]!).replace(/^[\s,;|]+|[\s,;|]+$/g, '').slice(0, RACE.name).trim() : ''
    if (!k || (t && ms === null) || (name && !/\p{L}/u.test(name)) || (!name && ms === null)) { bad.push(line); continue }
    rows.push({ kart: kartOf(k[1]!)!, name, ...(ms === null ? {} : { ms }) })
  }
  return { rows, bad }
}
/** Named by the kart, so that two phones of the same person mean the same driver by it; one who took over a number is another. */
export function driverId(r: Pick<Race, 'drivers'>, kart: string): string {
  for (let n = 1; ; n++) { const id = n === 1 ? kart : `${kart}-${n}`; if (!r.drivers.some((d) => d.id === id)) return id }
}
/** The steps a list comes to. Who is there keeps the name they have: a list that was printed in the morning does not undo what was put right since. */
export function opsOf(r: Race, rows: readonly Line[], heat: number | null): RaceOp[] {
  const out: RaceOp[] = []
  let now = r
  const add = (o: RaceOp): void => { out.push(o); now = step(now, o, 0) }
  for (const x of rows) {
    let d = now.drivers.find((y) => y.kart === x.kart)
    if (!d || (!d.name && x.name)) { const id = d?.id ?? driverId(now, x.kart); add({ k: 'driver', id, kart: x.kart, name: x.name }); d = { id, kart: x.kart, name: x.name } }
    if (heat && x.ms !== undefined && !now.times.some((t) => isLap(t, { driver: d.id, heat, ms: x.ms! }))) add({ k: 'time', driver: d.id, heat, ms: x.ms })
  }
  return out
}
