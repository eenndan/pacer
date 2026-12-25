// When the sample's laps were shared (WEB-207, WEB-331). Those there from the start: shortly before this browser first showed them, and never dated
// anew, so what was seen stays where it was. The held ones (later.ts) come out by themselves in the weeks after.
import type { LapPost } from './contracts'

const KEY = 'pacer.sampleWorld', DAY = 864e5, MIN = 6e4
export interface Clock {
  /** When the newest of the first ones was shared. */
  at: number
  /** The held ones are counted from here: the first look, or for whoever was here before WEB-331 the first one after it. */
  from: number
  /** The latest moment anybody looked. What was there by then stays, also when the clock is put back. */
  high: number
  /** A lap of one's own is here: which of two came first must not change any more. */
  held?: boolean
  /** A restored backup had seen the first n: those not out here yet came then (later.ts). */
  early?: [n: number, at: number][]
}
/** No held one is out before this after `from`: until then later.ts is not even fetched. */
export const FIRST = 4 * 36e5
const here = typeof localStorage !== 'undefined'
export const readKept = (): Clock | null => { try { const k = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Clock | null; return k && Number.isFinite(k.at) ? k : null } catch { return null } }
export const writeClock = (k: Clock): void => { try { localStorage.setItem(KEY, JSON.stringify(k)) } catch { /* no storage: the same again next time */ } }

/** A clock that had run days ahead was wrong: all of it moves back as one, and is as old as when it was last seen. */
export function settled(k: Clock, now: number): Clock {
  const by = k.high - now
  return k.held || by < DAY ? k : { ...k, at: k.at - by, from: k.from - by, high: now }
}
/** `otherwise`: where there is no page (a check, a server); there nothing is held. */
export function sampleClock(otherwise: number): Clock {
  const now = Date.now()
  if (!here) return { at: otherwise, from: Infinity, high: 0 }
  const start = Math.floor(now / MIN) * MIN, had = readKept() ?? { at: start - 50 * MIN, from: start, high: now }, high = had.high ?? Math.max(now, had.at)   // by the minute: two tabs that open at once say the same
  const k = settled({ ...had, high, from: had.from ?? start }, now)
  writeClock(k)
  return k
}
/** Now, or the latest moment anybody looked, if the clock has been put back since. */
export function sampleNow(): number {
  const now = Date.now(), k = here ? readKept() : null
  if (!k) return now
  if (now > k.high + 1000) writeClock({ ...k, high: now })
  return Math.max(now, k.high || 0)
}
/** Told at every look whether there is a lap of somebody's own. */
export function holdEpoch(own: boolean): void {
  const k = own && here ? readKept() : null
  if (k && !k.held) writeClock({ ...k, held: true })
}
/** One of the held laps. */
export const isLater = (id: string | undefined): boolean => /^s9\d{3}$/.test(id ?? '')
/** There from the start: what is made of these alone (a puzzle, a comparison) never changes under its reader. */
export const fromStart = (p: Pick<LapPost, 'id' | 'createdAt'>): boolean => !isLater(p.id) && (/^s\d+$/.test(p.id) || !here || p.createdAt <= (readKept()?.from ?? Infinity))
