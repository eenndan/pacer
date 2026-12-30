// A race day as who runs the club writes it down (SRV-98): karts and names, times by heat, what is struck out and why. Pure, and one for both sides: the server keeps what these steps make, and the page lays
// those that were not sent yet over what the server said last. So each step can be done twice, and in the order it was done in: a time is its driver, its heat and itself, and pasted again it is the same.
import { digits } from '../kit/digits'
import { CONDITIONS, type Conditions, type User } from '../social/contracts'
import { plainText } from '../social/outside'
import { isDay } from './rules'

export const RACE = { title: 60, name: 60, why: 80, heats: 12, drivers: 300, times: 4000, ops: 400 } as const
export interface RaceDriver { id: string; kart: string; name: string; /** Who that is in the app. */ user?: string; /** To themselves alone: known by a name that was typed, and they did not say yet that it is them. */ guess?: true; /** They wanted their name out: the kart alone, and no list brings it back. */ bare?: true }
export interface RaceTime { driver: string; heat: number; ms: number; at: number; struck?: { at: number; why: string }; /** Who typed it, and who struck it out or let it count again, where that is not who runs the club: their place in `hands`; -1: they are gone. */ by?: number; cut?: number; /** When it was let count again last; it stays though it is struck out once more. */ back?: number; /** Somebody protests against it, and why: it counts till that is decided. */ doubt?: string; /** The number that was typed: a phone that had not heard of a change of karts meant another driver by it. */ kart?: string }
export interface RaceKart { driver: string; heat: number; kart: string }
export interface RaceHand { id: string; name: string; /** They were let type, and are not any more. */ off?: true }
export interface Race {
  id: string; club: string; title: string; /** 2026-12-28 */ on: string; heats: Conditions[]; /** When it was said to be final. */ final?: number; /** And when it was so first, where that was taken back after people had read it: what changed is counted from there. */ first?: number; /** So many were taken out of it since, the last one `at`. */ out?: { n: number; at: number }
  drivers: RaceDriver[]; times: RaceTime[]
  /** Who has another kart, from which heat on. */ karts: RaceKart[]
  /** Who may type besides who runs the club, and who could. */ hands: RaceHand[]
  /** Who keeps it; absent: they left. */ by?: Pick<User, 'id' | 'name' | 'handle'>; /** The reader runs it. */ mine?: true; /** They may type. */ may?: true
}
export type RaceHead = Pick<Race, 'id' | 'title' | 'on' | 'final'> & { /** When something that counts was changed after it was final. */ fixed?: number }
/** `ahead`: those still to come, the next one first; with the first page alone. */
export interface RaceHeads { items: RaceHead[]; next: string | null; ahead?: RaceHead[] }
export type RaceOp =
  | { k: 'day'; title: string; on: string; heats: number }
  | { k: 'heat'; heat: number; is: Conditions }
  /** `bare`: their name goes, and stays away; false: it is given back. */
  | { k: 'driver'; id: string; kart: string; name: string; bare?: boolean }
  | { k: 'out'; id: string }
  /** From that heat on. */
  | { k: 'kart'; driver: string; heat: number; kart: string }
  | { k: 'time'; driver: string; heat: number; ms: number; kart?: string }
  /** `why` null: it counts again. */
  | { k: 'strike'; driver: string; heat: number; ms: number; why: string | null }
  /** Not settled yet; null: it is, and it counts. */
  | { k: 'doubt'; driver: string; heat: number; ms: number; why: string | null }
  | { k: 'final'; on: boolean }

export const KART = /^[0-9A-Z]{1,6}$/, DRIVER = /^[0-9A-Za-z-]{1,12}$/, RACE_ID = /^rc-[0-9a-z-]{10,40}$/
const int = (v: unknown, from: number, to: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= from && v <= to
const text = (v: unknown, most: number, empty = false): v is string => typeof v === 'string' && v === v.trim() && v.length <= most && (empty || v.length > 0)
const tidied = (v: unknown): unknown => (typeof v === 'string' ? plainText(v).replace(/\s+/g, ' ').trim() : v)
/** What is typed, as it is kept: here before it is written down and there before it is read, so that neither has a name the other would not. */
export function tidy(o: unknown): unknown {
  const x = o as Record<string, unknown> | null
  return x?.k === 'day' ? { ...x, title: tidied(x.title) } : x?.k === 'driver' ? { ...x, name: tidied(x.name) } : x?.k === 'strike' || x?.k === 'doubt' ? { ...x, why: tidied(x.why) } : o
}
/** Whether it can be read: the same question here and there, so that nothing is typed that will be refused later. */
export function goodOp(o: unknown): o is RaceOp {
  const x = o as Record<string, unknown> | null
  if (!x || typeof x !== 'object') return false
  const lap = () => typeof x.driver === 'string' && DRIVER.test(x.driver) && int(x.heat, 1, RACE.heats) && int(x.ms, 1000, 36e5)
  switch (x.k) {
    case 'day': return text(x.title, RACE.title) && typeof x.on === 'string' && isDay(x.on) && int(x.heats, 1, RACE.heats)
    case 'heat': return int(x.heat, 1, RACE.heats) && (CONDITIONS as readonly unknown[]).includes(x.is)
    case 'driver': return typeof x.id === 'string' && DRIVER.test(x.id) && typeof x.kart === 'string' && KART.test(x.kart) && text(x.name, RACE.name, true) && (x.bare === undefined || (typeof x.bare === 'boolean' && x.bare === !x.name))
    case 'out': return typeof x.id === 'string' && DRIVER.test(x.id)
    case 'kart': return typeof x.driver === 'string' && DRIVER.test(x.driver) && int(x.heat, 1, RACE.heats) && typeof x.kart === 'string' && KART.test(x.kart)
    case 'time': return lap() && (x.kart === undefined || (typeof x.kart === 'string' && KART.test(x.kart)))
    case 'strike': case 'doubt': return lap() && (x.why === null || text(x.why, RACE.why))
    case 'final': return typeof x.on === 'boolean'
    default: return false
  }
}

/** Final for so long, and somebody has read it; before that it was pressed too early. */
export const STOOD = 10 * 60_000
/** From when on a change is one that is said. */
export const sinceOf = (r: Pick<Race, 'final' | 'first'>): number | undefined => r.first ?? r.final
const isLap = (t: Pick<RaceTime, 'driver' | 'heat' | 'ms'>, o: Pick<RaceTime, 'driver' | 'heat' | 'ms'>): boolean => t.driver === o.driver && t.heat === o.heat && t.ms === o.ms
const struckAs = (t: RaceTime): string | null => t.struck?.why ?? null
/** The sheet after one more step. What it names and is not there changes nothing. */
export function step(r: Race, o: RaceOp, now: number, /** Who does it, by their place in `hands`; absent: who runs the club. */ hand?: number): Race {
  switch (o.k) {
    case 'day': return { ...r, title: o.title, on: o.on, heats: [...r.heats, ...Array<Conditions>(Math.max(0, o.heats - r.heats.length)).fill('Dry')] }
    case 'heat': return { ...r, heats: Array.from({ length: Math.max(r.heats.length, o.heat) }, (_, i) => (i === o.heat - 1 ? o.is : r.heats[i] ?? 'Dry')) }
    case 'driver': {
      // Without a name it only says that there is such a kart: another phone that was not told the names wiped one.
      const was = r.drivers.find((d) => d.id === o.id)
      if (o.bare === undefined ? was && (!o.name || was.bare) : !was) return r
      // Another time may say whose it was.
      if (o.bare && was?.name) r = { ...r, times: r.times.map((t) => ({ ...t, ...(t.struck ? { struck: { ...t.struck, why: t.struck.why.replaceAll(was.name, `kart ${was.kart}`) } } : {}), ...(t.doubt ? { doubt: t.doubt.replaceAll(was.name, `kart ${was.kart}`) } : {}) })) }
      const is: RaceDriver = { id: o.id, kart: o.kart, name: o.name, ...(o.bare ? { bare: true } : {}), ...(was?.user && (was.name.toLowerCase() === o.name.toLowerCase() || o.bare) ? { user: was.user, ...(was.guess ? { guess: was.guess } : {}) } : {}) }
      return { ...r, drivers: was ? r.drivers.map((d) => (d === was ? is : d)) : [...r.drivers, is] }
    }
    case 'out': return !r.drivers.some((d) => d.id === o.id) ? r : { ...r, ...(sinceOf(r) ? { out: { n: (r.out?.n ?? 0) + 1, at: now } } : {}), drivers: r.drivers.filter((d) => d.id !== o.id), times: r.times.filter((t) => t.driver !== o.id), karts: r.karts.filter((t) => t.driver !== o.id) }
    case 'kart': return !r.drivers.some((d) => d.id === o.driver) ? r : { ...r, karts: [...r.karts.filter((x) => x.driver !== o.driver || x.heat !== o.heat), { driver: o.driver, heat: o.heat, kart: o.kart }] }
    case 'time': return !r.drivers.some((d) => d.id === o.driver) ? r : r.times.some((t) => isLap(t, o)) ? (o.kart ? { ...r, times: r.times.map((t) => (isLap(t, o) ? { ...t, kart: o.kart! } : t)) } : r) : { ...r, times: [...r.times, { driver: o.driver, heat: o.heat, ms: o.ms, at: now, ...(o.kart ? { kart: o.kart } : {}), ...(hand === undefined ? {} : { by: hand }) }] }
    case 'strike': return { ...r, times: r.times.map((t) => { if (!isLap(t, o) || (struckAs(t) === o.why)) return t; const { struck, cut, doubt, ...is } = t; const by = hand === undefined ? {} : { cut: hand }; return o.why === null ? { ...is, ...by, back: now } : { ...is, ...by, struck: { at: struck?.at ?? now, why: o.why } } }) }
    case 'doubt': return { ...r, times: r.times.map((t) => { if (!isLap(t, o) || t.struck) return t; const { doubt, ...is } = t; return o.why === null ? is : { ...is, doubt: o.why } }) }
    case 'final': { const { final, ...is } = r; if (o.on) return final ? r : { ...is, final: now }; if (r.first || (final && now - final > STOOD)) return { ...is, first: r.first ?? final! }; const { out, ...bare } = is; return bare }
  }
}
export const blank = (id: string, club: string): Race => ({ id, club, title: '', on: '', heats: [], drivers: [], times: [], karts: [], hands: [], mine: true, may: true })
/** The kart somebody has in a heat: the last one they were given till then. */
export const kartAt = (r: Pick<Race, 'karts'>, d: Pick<RaceDriver, 'id' | 'kart'>, heat: number): string => r.karts.filter((x) => x.driver === d.id && x.heat <= heat).sort((a, b) => b.heat - a.heat)[0]?.kart ?? d.kart
/** Whose kart that is in a heat; without one, at the start. Of two, whoever has a name: another phone may have typed the number before it heard of the change. */
export function withKart(r: Pick<Race, 'karts' | 'drivers'>, kart: string, heat: number | null): RaceDriver | undefined { const all = r.drivers.filter((d) => (heat ? kartAt(r, d, heat) : d.kart) === kart); return all.find((d) => d.name) ?? all[0] }
/** Times that were typed for a kart somebody else has in that heat: before a change was known, on this phone or on another. Which of the two drove it nobody but a person can say. */
export const strays = (r: Race, heat: number): { t: RaceTime; is: RaceDriver; other: RaceDriver }[] => r.times.flatMap((t) => { const is = t.heat === heat && !t.struck && t.kart ? r.drivers.find((d) => d.id === t.driver) : undefined, other = is && t.kart !== kartAt(r, is, heat) ? withKart(r, t.kart!, heat) : undefined; return is && other && other !== is ? [{ t, is, other }] : [] })
/** Two who have one kart in a heat; who has a name first. */
export const doubles = (r: Race, heat: number): { kart: string; all: RaceDriver[] }[] => { const by = new Map<string, RaceDriver[]>(); for (const d of r.drivers) { const k = kartAt(r, d, heat); by.set(k, [...(by.get(k) ?? []), d]) } return [...by].flatMap(([kart, all]) => (all.length > 1 ? [{ kart, all: all.sort((a, b) => Number(!a.name) - Number(!b.name)) }] : [])) }
/** It is the other's time after all: here it is struck out, and says whose it was. */
export const moved = (t: RaceTime, to: RaceDriver): RaceOp[] => [{ k: 'strike', driver: t.driver, heat: t.heat, ms: t.ms, why: `It was kart ${to.kart}’s` }, { k: 'time', driver: to.id, heat: t.heat, ms: t.ms, ...(t.kart ? { kart: t.kart } : {}) }]
/** A kart that was typed before anybody knew whose it was now is put with its driver, with what was struck out of it and why: nothing goes without a trace. */
export const joined = (r: Race, bare: RaceDriver, to: RaceDriver): RaceOp[] => [...r.times.filter((t) => t.driver === bare.id).flatMap((t): RaceOp[] => [{ k: 'time', driver: to.id, heat: t.heat, ms: t.ms, kart: kartAt(r, to, t.heat) }, ...(t.struck ? [{ k: 'strike' as const, driver: to.id, heat: t.heat, ms: t.ms, why: t.struck.why }] : [])]), { k: 'out', id: bare.id }]
/** Times that count beside a quicker one of the same driver: two who typed, or a slip. */
export const besides = (r: Pick<Race, 'times'>, driver: string, heat: number): RaceTime[] => r.times.filter((t) => t.driver === driver && t.heat === heat && !t.struck).sort((a, b) => a.ms - b.ms).slice(1)

// ---- who came where ----------------------------------------------------------------------------------------

export interface HeatRow { d: RaceDriver; ms: number; place: number }
/** By each one's quickest lap that counts; as quick to the thousandth is the same place. */
export function heatOf(r: Pick<Race, 'drivers' | 'times'>, heat: number): HeatRow[] {
  const best = new Map<string, number>()
  for (const t of r.times) if (t.heat === heat && !t.struck) best.set(t.driver, Math.min(best.get(t.driver) ?? Infinity, t.ms))
  const rows = r.drivers.flatMap((d) => { const ms = best.get(d.id); return ms === undefined ? [] : [{ d, ms }] }).sort((a, b) => a.ms - b.ms || byKart(a.d, b.d))
  return rows.map((x) => ({ ...x, place: 1 + rows.findIndex((y) => y.ms === x.ms) }))
}
/** Of a heat: one that is so much quicker than all others that it is rather a slip. A timekeeper's 34 for a 43 won a heat, and was final before anybody looked. */
export function oddOnes(r: Pick<Race, 'drivers' | 'times'>, heat: number): HeatRow[] { const all = heatOf(r, heat), mid = all[all.length >> 1]; return all.length > 3 ? all.filter((x) => x.ms < mid!.ms * 0.88) : [] }
export const byKart = (a: Pick<RaceDriver, 'kart' | 'id'>, b: Pick<RaceDriver, 'kart' | 'id'>): number => (parseInt(a.kart, 10) || 0) - (parseInt(b.kart, 10) || 0) || (a.kart < b.kart ? -1 : a.kart > b.kart ? 1 : a.id < b.id ? -1 : 1)
/** `places`: of each heat that was driven, in order; null: no lap of theirs counts there, and it adds one more than the last place. */
export interface DayRow { d: RaceDriver; places: (number | null)[]; /** What each counts for, also without a lap. */ counts: number[]; sum: number; place: number }
export const heatsIn = (r: Pick<Race, 'heats' | 'times'>): number[] => r.heats.map((_, i) => i + 1).filter((h) => r.times.some((t) => t.heat === h && !t.struck))
/** A race as its driver has it on their own page. `is`: how the track was in that heat. */
export interface OwnRace { /** Known by the name alone that was typed, and nobody said that it is them: the driver there. */ guess?: string; id: string; title: string; on: string; final?: number; club: string; of: number; place: number; heats: { heat: number; ms: number; place: number; is: Conditions }[] }
/** "Quickest in heat 3, 1.292 s quicker than in heat 1": what nobody told them who were 9th three times (SRV-101). Of heats on one surface alone, and with nothing to say where the first was the best. */
export function cameOn(heats: readonly { heat: number; ms: number; is: Conditions }[]): string {
  const same = heats.filter((h) => h.is === heats[0]?.is), first = same[0], top = [...same].sort((a, b) => a.ms - b.ms)[0]
  return first && top && top.ms < first.ms ? `${((first.ms - top.ms) / 1000).toFixed(3)} s quicker in heat ${top.heat} than in heat ${first.heat}` : ''
}
/** The places added up, the fewest first; level, whoever has the better single place, then the next, then the better last heat. Times are never held against those of another heat: it may have rained. */
export function dayOf(r: Race): DayRow[] {
  const heats = heatsIn(r).map((h) => heatOf(r, h)), rows = r.drivers.map((d) => {
    const places = heats.map((h) => h.find((x) => x.d.id === d.id)?.place ?? null), all = places.map((p, i) => p ?? heats[i]!.length + 1)
    return { d, places, all, sorted: [...all].sort((a, b) => a - b), sum: all.reduce((a, b) => a + b, 0) }
  }).filter((x) => x.places.some((p) => p !== null))
  const apart = (a: (typeof rows)[number], b: (typeof rows)[number]): number => a.sum - b.sum || a.sorted.map((p, i) => p - b.sorted[i]!).find((n) => n) || a.all.map((p, i) => p - b.all[i]!).reverse().find((n) => n) || 0
  rows.sort((a, b) => apart(a, b) || byKart(a.d, b.d))
  return rows.map(({ d, places, all, sum }, i) => ({ d, places, counts: all, sum, place: 1 + rows.findIndex((y) => apart(y, rows[i]!) === 0) }))
}
/** What was put in, struck out or let count again since it was final. */
export const sinceFinal = (r: Race, from = sinceOf(r)): RaceTime[] => { return from ? r.times.filter((t) => changedAt(t) > from) : [] }
/** What counted at `from`, in as far as it can be known: with a driver go their times, and one that counts again since does not say whether it did then (`unsure`). */
const counted = (t: RaceTime, from: number): boolean => t.at <= from && !(t.struck && t.struck.at <= from)
const unsure = (r: Race, driver: string, heat: number, from: number): boolean => r.times.some((t) => t.driver === driver && t.heat === heat && (t.back ?? 0) > from)
const asOf = (r: Race, from: number): Race => ({ ...r, times: r.times.filter((t) => counted(t, from)).map(({ struck, ...t }) => t) })
export interface Change { d: RaceDriver; heat: number; /** What counted then and what counts now; null: nothing. */ was: number | null; is: number | null; /** Why the other one does not. */ why: string; at: number; by?: number }
/** The same a driver and a heat: what they had then, and have now, since it was final or since `from`. "34.238 struck out" and "43.238 put in" were two lines apart. What cannot be known is not in it (`sinceFinal` has each step). */
export function changed(r: Race, from = sinceOf(r)): Change[] {
  if (!from) return []
  const then = asOf(r, from), out: Change[] = [], seen = new Set<string>()
  for (const t of sinceFinal(r, from)) {
    const key = `${t.driver} ${t.heat}`
    if (seen.has(key) || unsure(r, t.driver, t.heat, from)) continue
    seen.add(key)
    const all = r.times.filter((x) => x.driver === t.driver && x.heat === t.heat), of = (x: Race): number | null => heatOf(x, t.heat).find((y) => y.d.id === t.driver)?.ms ?? null, was = of(then), is = of(r), last = all.filter((x) => changedAt(x) > from).sort((a, b) => changedAt(b) - changedAt(a))[0]!, cut = all.find((x) => x.ms === was && x.struck)
    if (was !== is) out.push({ d: r.drivers.find((d) => d.id === t.driver)!, heat: t.heat, was, is, why: cut?.struck?.why ?? '', at: changedAt(last), ...((cut ? cut.cut : last.by) === undefined ? {} : { by: cut ? cut.cut! : last.by! }) })
  }
  return out.sort((a, b) => a.heat - b.heat || byKart(a.d, b.d))
}
/** Who stands elsewhere on the day than then: `was` null, they had no place. Nothing is said where it cannot be known: somebody was taken out since, or a time counts again. */
export function movedOn(r: Race, from = sinceOf(r)): { d: RaceDriver; was: number | null; place: number }[] {
  if (!from || (r.out && r.out.at > from) || r.times.some((t) => (t.back ?? 0) > from)) return []
  const had = dayOf(asOf(r, from))
  return !had.length ? [] : dayOf(r).flatMap((x) => { const was = had.find((y) => y.d.id === x.d.id)?.place ?? null; return was === x.place ? [] : [{ d: x.d, was, place: x.place }] })
}
/** When a time was touched last. */
export const changedAt = (t: RaceTime): number => Math.max(t.at, t.struck?.at ?? 0, t.back ?? 0)

// ---- what somebody types or pastes -------------------------------------------------------------------------

/** "43.512", "43,5", "1:03.250", "1.03.25": in ms. Whole seconds alone are no lap time: "43" may be a kart. */
export function msOf(s: string): number | null {
  const m = /^(?:(\d{1,2})[:.,'])?(\d{1,3})[.,](\d{1,3})$/.exec(digits(s).trim())
  if (!m || (m[1] !== undefined && Number(m[2]) > 59)) return null
  const ms = (Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000 + Number(m[3]!.padEnd(3, '0'))
  return ms >= 1000 && ms <= 36e5 ? ms : null
}
export const kartOf = (s: string): string | null => { const k = digits(s).trim().replace(/^#/, '').toUpperCase().replace(/^0+(?=.)/, ''); return KART.test(k) ? k : null }
export interface Line { kart: string; name: string; ms?: number }
const TIME = /(?:^|[\s;,|])((?:\d{1,2}[:.'])?\d{1,3}[.,]\d{1,3})\s*s?$/
/** A list as it comes out of a mail or a table: a kart, a name, a time, with whatever stands between them. A place in front of the kart is known by its counting 1, 2, 3 down the list; how far behind somebody was, at the end, is left
 *  out. `bad`: what could be read in two ways or in none, as it stood: a time that is taken for another wins a heat. */
export function linesOf(s: string, /** Which of the times in a line, or which of the lists, is meant, from 1; 0: none, the names are what is wanted. Not said, nothing of a table is read. */ col?: number): Listed {
  const text = s.replace(/[\p{Nd}٫．，：]/gu, digits).split(/\r\n?|\n/).filter((x) => x.trim())
  // Lists under each other, each with its heat over it.
  const heads = text.flatMap((x, i) => (/^\W*(?:heat|run|race|session|lauf|manche)\W*\d+\W*$/i.test(x) ? [i] : []))
  if (heads.length > 1) {
    const parts = heads.map((at, i) => ({ name: flat(text[at]!), is: text.slice(at + 1, heads[i + 1]) })), table: Table = { lists: true, cols: parts.map((p) => ({ name: p.name, eg: '' })) }
    if (col === undefined) return { rows: [], bad: text.map(flat), table }
    return col ? { ...read(parts[col - 1]?.is.map(plain) ?? []), table } : { ...read(parts.flatMap((p) => p.is.map((x) => { const l = plain(x), m = ROW.exec(l.was) ?? LAST.exec(l.was); return { was: l.was, is: m ? m[1]! : l.was } }))), table }
  }
  const t = cellsIn(text) ?? tokensIn(text)
  if (!t) return read(text.map(plain))
  const one = t.table.cols.length === 1, which = one ? col ?? 1 : col
  if (which === undefined) return { rows: [], bad: text.map(flat), table: t.table }
  return { ...read(t.lines.map((l) => { const c = which ? l.at[which - 1] : ''; return { was: l.was, is: c === undefined ? null : `${l.head} ${NONE.test(c) ? '' : c}`.trim() } })), ...(one ? {} : { table: t.table }) }
}
/** Several times in a line, a heat each, or several lists: what there is to choose from, by its heading where it has one, with the first time that stands there. */
export interface Table { cols: { name?: string; eg: string }[]; lists?: true }
export interface Listed { rows: Line[]; bad: string[]; table?: Table }
interface Raw { was: string; /** What is to be read of it; null: of which heat its time is nobody can say. */ is: string | null }
const flat = (x: string): string => x.replace(/\s+/g, ' ').trim(), plain = (x: string): Raw => ({ was: flat(x), is: flat(x) })
const CLOCK = "(?:\\d{1,2}[:.'])?\\d{1,3}[.,]\\d{1,3}", NOT = 'DN[SFQ]|DSQ|DQ|N[CT]'
/** In place of a time: nothing, a dash, or why there is none. */
const NONE = new RegExp(`^(?:|[-–—]+|${NOT})$`, 'i'), SKIP = new RegExp(`[\\s;,|](?:${NOT})$`)   // in capitals: "Kim Dq" is somebody
const ROW = new RegExp(`^(.*?)((?:[\\s;,|]+(?:${CLOCK}(?:\\s?s)?|${NOT}|[-–—])(?=[\\s;,|]|$)){2,})$`), LAST = new RegExp(`^(.*?)[\\s;,|]+${CLOCK}\\s*s?$`)
const lapIn = (c: string): boolean => msOf(c.replace(/\s*s$/, '')) !== null
/** A table whose cells are parted by something: then a cell is where it is, also after an empty one. */
function cellsIn(all: readonly string[]): { lines: { was: string; head: string; at: (string | undefined)[] }[]; table: Table } | null {
  let text = all
  // A comma is between cells only where times have a point.
  const by = ['\t', ';', '|', ','].find((d) => text.filter((x) => x.includes(d)).length * 2 > text.length && (d !== ',' || text.some((x) => /\d\.\d/.test(x))))
  if (!by) return null
  const cut = text.map((x) => x.split(by).map((c) => flat(c))), wide = Math.max(...cut.map((c) => c.length)), at = Array.from({ length: wide }, (_, k) => k).filter((k) => k > 0 && cut.some((c) => lapIn(c[k] ?? '')))
  if (!at.length) return null
  const head = cut.find((c) => !c.some(lapIn) && at.every((k) => c[k] && !/^[-–—+\d]/.test(c[k]!)))
  // Its headings stand on the choices; among what could not be read they looked like a mistake.
  if (head && !/^#?\d/.test(head[0]!)) { const i = cut.indexOf(head); cut.splice(i, 1); text = text.filter((_, k) => k !== i) }
  return { table: { cols: at.map((k) => ({ ...(head ? { name: head[k]!.slice(0, 24) } : {}), eg: cut.find((c) => lapIn(c[k] ?? ''))![k]! })) },
    lines: cut.map((c, i) => ({ was: flat(text[i]!), head: c.slice(0, at[0]).filter(Boolean).join(' '), at: at.map((k) => { const v = c[k] ?? ''; return lapIn(v) || NONE.test(v) ? v : undefined }) })) }
}
/** Without anything between them but spaces: as many as the longest line has, or it cannot be said which one is missing. One line of a list that has two is an odd line, and no table. */
function tokensIn(text: readonly string[]): ReturnType<typeof cellsIn> {
  const raw = text.map((x) => { const was = flat(x), l = was.replace(GAP, ''), m = ROW.exec(l), at = m ? [...m[2]!.matchAll(new RegExp(`(?:${CLOCK}|${NOT}|[-–—])(?=\\s?s?(?:[\\s;,|]|$))`, 'g'))].map((c) => c[0]) : [], laps = at.filter(lapIn).length; return { was, head: m ? m[1]! : l, at, laps, holes: /[;,|]\s*[;,|]/.test(x), more: laps > 1 || (laps > 0 && at.some((c) => new RegExp(`^(?:${NOT})$`).test(c))) } })
  const more = raw.filter((x) => x.more), timed = raw.filter((x) => x.laps || LAST.test(x.head))
  if (!more.length || more.length * 2 < timed.length || (more.length === 1 && timed.length > 1)) return null
  const n = Math.max(...more.map((x) => x.at.length)), whole = more.find((x) => x.at.length === n && x.laps === n) ?? more.find((x) => x.at.length === n)!
  return { table: { cols: whole.at.map((eg) => ({ eg })) }, lines: raw.map((x) => ({ was: x.was, head: x.head, at: x.at.length === n && !x.holes ? x.at : Array<string | undefined>(n).fill(x.at.length || LAST.test(x.head) ? undefined : '') })) }
}
const GAP = /[\s;,|]+\+\s?(?:\d{1,2}[:.'])?\d{1,3}(?:[.,]\d{1,3})?\s*s?$/
function read(all: readonly Raw[]): { rows: Line[]; bad: string[] } {
  const rows: Line[] = [], bad: string[] = []
  const TWO = /^(\d{1,3})[\s;,.)|]+(#?\d{1,4}[A-Za-z]?)(?=[\s;,|]+\p{L})/u, two = all.filter((l) => TWO.test(l.was)), placed = two.length > 1 && two.every((l, i) => Number(TWO.exec(l.was)![1]) === i + 1)
  for (const { was, is: line } of all) {
    if (line === null) { bad.push(was); continue }
    const l = (placed && TWO.test(line) ? line.replace(/^\d+[\s;,.)|]+/, '') : line).replace(GAP, '')
    // "1:03.250" is a time on a line of its own, and no kart 1; "12,43.512" is a table's.
    const k = /^\d+(?:[:.]\d|,\d+$)/.test(l) ? null : /^#?(\d{1,4}[A-Za-z]?)(?!\w)[\s,;:.)\-–|]*(.*)$/.exec(l), t = k && TIME.exec(k[2]!), ms = t ? msOf(t[1]!) : null
    const name = k ? (t ? k[2]!.slice(0, t.index) : k[2]!).replace(/^[\s,;|]+|[\s,;|]+$/g, '').slice(0, RACE.name).trim() : ''
    if (!k || (name && t && SKIP.test(` ${name}`)) || (t && ms === null) || (name && (!/^\P{N}*\p{L}/u.test(name) || /\d[.,:]\d|\+\s?\d/.test(name))) || (!name && ms === null)) { bad.push(was); continue }
    rows.push({ kart: kartOf(k[1]!)!, name, ...(ms === null ? {} : { ms }) })
  }
  return { rows, bad }
}
const same = (a: string, b: string): boolean => plainText(a).toLowerCase() === b.toLowerCase()
/** Whose a line of a list is: by the kart, as it is in that heat; where nobody has it, by the very name, for a list that was printed before the karts were changed has the old number. */
const whose = (r: Pick<Race, 'karts' | 'drivers'>, x: Line, heat: number | null): RaceDriver | undefined => {
  const by = withKart(r, x.kart, heat)
  if (by || !x.name) return by
  const all = r.drivers.filter((d) => d.name && same(x.name, d.name))
  // Whose name is out of it has no other mark than the kart they began with: the list would have made another driver of them, with the name.
  return all.length === 1 ? all[0] : r.drivers.find((d) => d.bare && d.kart === x.kart)
}
/** Where the kart and the name in the list are not of one driver here: what is done is said. */
export const otherNames = (r: Pick<Race, 'karts' | 'drivers'>, rows: readonly Line[], heat: number | null): { kart: string; list: string; /** Whose the time is. */ to: string; toKart: string }[] => rows.flatMap((x) => { const d = whose(r, x, heat), k = d && (heat ? kartAt(r, d, heat) : d.kart); return d?.name && x.name && (k !== x.kart || !same(x.name, d.name)) ? [{ kart: x.kart, list: x.name, to: d.name, toKart: k! }] : [] })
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
    let d = whose(now, x, heat)
    if (!d || (!d.name && x.name && !d.bare)) { const id = d?.id ?? driverId(now, x.kart), kart = d?.kart ?? x.kart; add({ k: 'driver', id, kart, name: x.name }); d = { id, kart, name: x.name } }
    if (heat && x.ms !== undefined && !now.times.some((t) => isLap(t, { driver: d.id, heat, ms: x.ms! }))) add({ k: 'time', driver: d.id, heat, ms: x.ms, ...(x.name && same(x.name, d.name) ? {} : { kart: x.kart }) })   // where the name says who drove it, nothing is left to ask
  }
  return out
}

// ---- a list that comes again, put right ----------------------------------------------------------------------

/** Why a time does not count any more that a later list has otherwise. */
export const FIXED = 'Corrected by a later list'
export interface Otherwise { d: RaceDriver; heat: number; had: number[]; /** What the list says; null: no time. */ ms: number | null }
/** Where a list says otherwise than the heat does. The quickest time counts, so a wrong one stayed the best under each list that was to put it right. Not where the time of the list was struck out here for a reason of its
 *  own. Of who is not in the list at all it is said only where three in four of those who have a time are, for half a list is not the other half, and where each line of it could be read (`bad`: how many could not): one that
 *  could not may be theirs. `had` empty: a time that an earlier list took away stands in this one. */
export function otherwise(r: Race, rows: readonly Line[], heat: number, bad = 0): Otherwise[] {
  const mine = new Map<string, number[]>(), none = new Set<string>()
  for (const x of rows) { const d = whose(r, x, heat); if (!d) continue; if (x.ms === undefined) none.add(d.id); else mine.set(d.id, [...(mine.get(d.id) ?? []), x.ms]) }
  if (!rows.some((x) => x.ms !== undefined)) return []   // the drivers alone say nothing of their times
  const had = r.drivers.map((d) => ({ d, all: r.times.filter((t) => t.driver === d.id && t.heat === heat) })).map((x) => ({ ...x, on: x.all.filter((t) => !t.struck).map((t) => t.ms) })).filter((x) => x.on.length || x.all.some((t) => t.struck?.why === FIXED && mine.get(x.d.id)?.includes(t.ms))), most = !bad && had.filter((x) => mine.has(x.d.id)).length * 4 >= had.length * 3
  return had.flatMap(({ d, all, on }): Otherwise[] => {
    const says = mine.get(d.id)
    if (!says) return most || none.has(d.id) ? [{ d, heat, had: on, ms: null }] : []
    if (says.some((ms) => all.some((t) => t.ms === ms && t.struck && t.struck.why !== FIXED))) return []
    const old = on.filter((ms) => !says.includes(ms))
    return old.length || !on.length ? [{ d, heat, had: old, ms: Math.min(...says) }] : []
  }).sort((a, b) => byKart(a.d, b.d))
}
/** The list is right: what it has counts, also where it was struck out by an earlier one, and what it has otherwise does not. */
export function fixOps(r: Race, rows: readonly Line[], heat: number, bad = 0): RaceOp[] {
  const back = rows.flatMap((x): RaceOp[] => { const d = whose(r, x, heat), t = d && r.times.find((y) => y.driver === d.id && y.heat === heat && y.ms === x.ms); return t?.struck?.why === FIXED ? [{ k: 'strike', driver: t.driver, heat, ms: t.ms, why: null }] : [] })
  return [...otherwise(r, rows, heat, bad).flatMap((x): RaceOp[] => x.had.map((ms) => ({ k: 'strike', driver: x.d.id, heat, ms, why: FIXED }))), ...back, ...opsOf(r, rows, heat)]
}
const HEAT = /^\W*(?:heat|run|race|session|lauf|manche)\W*(\d+)(?!\d)/i
/** Which heat each time of a line is of, where there are as many as heats: by its heading, which has to say so, for a best lap, a sector or a total is none; in their order only where there are no headings. */
export function heatsOf(t: Table, heats: number): number[] | null {
  if (t.lists || heats < 2 || t.cols.length !== heats) return null
  const n = t.cols.map((c, i) => (t.cols.some((x) => x.name) ? Number(HEAT.exec(c.name ?? '')?.[1]) : i + 1))
  return [...n].sort((a, b) => a - b).every((x, i) => x === i + 1) ? n : null
}
