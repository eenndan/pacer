// The laps since an advice (SRV-97.11): of those its reader may see, a follower's among them, in the class and weather of the lap it was about, and driven after it where the day is known. The server's own
// (`after`) is counted from the first answer and of public laps alone: of a second advice it said that nobody had driven since. Pure.
import { hundredths } from '../app/format'
import type { MyDriver, MyTold, Review } from '../community/types'
import { isoOf } from '../days/when'
import { type DayLap, daysOf } from '../social/came'
import type { ProgressLap } from '../social/contracts'

/** The last days are taken together, so many of them at most. By the quickest lap since alone, "0.16 s quicker there" was taken back a week later, by a newer lap a few hundredths slower in that corner (SRV-97.23). */
export const DAYS = 5
/** Of late: what was learned in the third week is not hidden by the first two. */
const LATE = 2
/** Which laps say what became of it: the one it was about, and the best of the last days since in the same weather. Where there is none of that weather (it was said of a lap in the rain, or it has rained since), in
 *  the other one: the last day before it, and the last ones since. `at`: when it was said first. `rest`: all the driver's laps there in that class. */
/** Driven after it, where the day is known: on that day here, or later. Of the day before it a lap was "since", for whoever was told something in the morning (SRV-99.39). */
export function sinceIts<T extends DayLap>(rest: readonly T[], id: string, at: number): T[] { const from = isoOf(at); return rest.filter((l) => l.id !== id && l.createdAt > at && (!l.droveOn || l.droveOn >= from)) }
export function heldTo<T extends DayLap>(rest: readonly T[], lap: { id: string; conditions: string }, at: number, /** So many of the last days; all of them for the story. */ most = DAYS): { was: string; since: T[]; /** Of so many days in that weather. */ n: number; other?: T['conditions'] } {
  const after = sinceIts(rest, lap.id, at), last = (of: readonly T[]) => { const all = daysOf(of); return { since: all.slice(-most).map((d) => d.best as T), n: all.length } }, same = after.filter((l) => l.conditions === lap.conditions)
  if (same.length) return { was: lap.id, ...last(same) }
  for (const other of [...new Set(after.map((l) => l.conditions))]) { const was = daysOf(rest.filter((l) => l.conditions === other && !after.includes(l) && l.id !== lap.id)).at(-1); if (was) return { was: was.best.id, ...last(after.filter((l) => l.conditions === other)), other } }
  return { was: lap.id, since: [], n: 0, ...(after.length ? { other: after[0]!.conditions } : {}) }
}
/** For the list of one's drivers: by the rule and the laps that Progress has (heldTo), so that no two pages say another thing of one corner. Whether there is any at all the server knows: a lap may have been driven before and shared since, which is
 *  not told, but the quickest that counts is, and what is quicker still does not. */
export function heldOf(t: MyTold, bests: MyDriver['bests']): { was: string; since: string[]; n: number } {
  const all = bests.find((b) => b.track.id === t.track && b.vehicleClass === t.vehicleClass)?.laps ?? [], at = t.from ?? t.at, is = all.find((l) => l.id === t.since)
  if (t.since && (!is || !t.weather)) return { was: t.lap, since: [t.since], n: 1 }
  const laps = all.filter((l) => l.createdAt <= at || (is ? l.conditions !== t.weather || l.lapTimeS >= is.lapTimeS : t.other && l.conditions !== t.weather)), h = heldTo(laps, { id: t.lap, conditions: t.weather }, at)
  return { was: h.was, since: h.since.map((l) => l.id), n: h.n }
}
/** One corner on several days against the one lap: the middle of them, and what GPS leaves open of that. The one lap errs in all of them alike, so it falls to 0.87 of it and not to 0.71. */
export function across(rows: readonly { dMs: number; levelMs: number }[]): { dMs: number; levelMs: number } | undefined {
  const n = rows.length, mean = (k: 'dMs' | 'levelMs') => rows.reduce((s, r) => s + r[k], 0) / n
  return n ? { dMs: Math.round(mean('dMs')), levelMs: mean('levelMs') * Math.sqrt((1 + 1 / n) / 2) } : undefined
}
/** One is no pattern, two are chance: from the third day on it is said that nothing came of it (SRV-97.26). Not that it was tried, which no lap tells. */
const NONE_AFTER = 3
export type State = 'moved' | 'worse' | 'none' | 'unsure' | 'unknown'
type Gap = { dMs: number; levelMs: number }
const sure = (r: Gap): boolean => Math.abs(r.dMs) >= r.levelMs
/** The last two days where they are sure by themselves, else all of them: three days of 0.12 s each are a gain, though no two of them are (SRV-97.26). */
export function verdictOf(rows: readonly Gap[]): Gap | undefined { const late = across(rows.slice(-LATE)); return late && sure(late) ? late : across(rows) }
/** One day, or what several come to, with how sure it is. What is not sure is cut and not rounded: "0.15 s, not sure: from 0.15 s" says nothing. */
const cut = (ms: number): string => hundredths(Math.floor(Math.abs(ms) / 10) * 10), from = (r: Gap): string => `GPS can tell from ${hundredths(Math.ceil(r.levelMs / 10) * 10)}\u00a0s there`
const roughly = (r: Gap): string => (Math.abs(r.dMs) < 10 ? 'as quick as before' : `${cut(r.dMs)}\u00a0s ${r.dMs < 0 ? 'quicker' : 'slower'}`)
export const gapSaid = (r: Gap): string => (sure(r) ? `${hundredths(r.dMs)}\u00a0s ${r.dMs < 0 ? 'quicker' : 'slower'}` : `${roughly(r)}, not sure: ${from(r)}`)
/** What became of an advice, in words: its corner in the last days since against the lap it was about. Not whether they tried it. Where it is not sure the figure is said all the same, from how much on GPS can tell, and what
 *  would settle it: "no quicker there yet" was read as "it did not help" (five of the 14 dear halts of five track days). */
export function becameSaid(o: { /** One's own laps: there is none that one may not see. */ own?: boolean; since: boolean; /** On so many days. */ n?: number; weather?: ProgressLap['conditions'] | undefined; other?: ProgressLap['conditions'] | undefined; row?: { dMs: number; levelMs: number } | undefined }): { says: string; more: string; moved: boolean; state: State } {
  const { row: r, n = 1 } = o, sky = o.weather ? `${o.weather.toLowerCase()} ` : ''
  if (!o.since) return { says: o.other ? `here since only in the ${o.other.toLowerCase()}` : o.own ? 'no lap here since' : 'no lap you can see here since', more: '', moved: false, state: 'unknown' }
  if (!r) return { says: 'no telling: GPS was not good enough there', more: '', moved: false, state: 'unknown' }
  if (sure(r)) return { says: `${gapSaid(r)} there since`, more: '', moved: r.dMs < 0, state: r.dMs < 0 ? 'moved' : 'worse' }
  const is = roughly(r), tells = from(r)
  if (n >= NONE_AFTER) return { says: `no gain there in ${n} ${sky}days since`, more: `${is[0]!.toUpperCase()}${is.slice(1)} on the whole; ${tells}.`, moved: false, state: 'none' }
  return { says: is === 'as quick as before' ? `${is} there so far` : `not sure yet: ${is} there`, more: `${tells}. One more ${sky}day says more.`, moved: false, state: 'unsure' }
}
/** A verdict that is another one than the day before says why, by the two days (SRV-97.26): "quicker" was taken back without a word. `rows`: day by day, the oldest first. `apart`: what was said to be otherwise on the last one. */
export function turned(rows: readonly { on: string; dMs: number; levelMs: number }[], apart: readonly string[] = []): string {
  const now = verdictOf(rows), was = verdictOf(rows.slice(0, -1)), by = (r: Gap) => (sure(r) ? Math.sign(r.dMs) : 0), a = rows.at(-2), b = rows.at(-1)
  if (!now || !was || !a || !b || by(now) === by(was)) return ''
  const were = by(was) < 0 ? 'quicker' : by(was) > 0 ? 'slower' : 'not sure'
  return `Until ${a.on} it was ${were === 'not sure' ? were : `said to be ${were}`}: ${roughly(a)} that day, and ${roughly(b)} on ${b.on}${apart.length ? `, with ${apart.join(', ')}` : ''}.`
}
/** What a review says of the corner to begin with: what to do there, or else its one line. The first tip of the whole lap stood there, wherever it was said: "let the kart run to the outside kerb", of C1, beside C2.
 *  `corner`: where that one is on the lap, as parts of it. */
export const saidThere = (v: Pick<Review, 'notes' | 'summary'>, corner: { enter: number; exit: number } | undefined, lengthM: number): string => (corner && v.notes.find((n) => n.kind === 'try' && n.atM / lengthM >= corner.enter && n.atM / lengthM <= corner.exit)?.text) || v.summary
/** What a figure of an advice is held against, for the page after a recording (SRV-97.31): of one evening it had 0.1, 0.22 and 0.30 s for one corner, each against another lap, and only one said which. `n`: of so many of the last days it is
 *  the middle; `today`: whether the lap of now is one of them; `by`: whose advice began with that very lap. */
export const againstSaid = (o: { n: number; today: boolean; sky: string; was: string; by?: string | undefined }): string => `${o.n > 1 ? `Your last ${o.n} ${o.sky.toLowerCase()} days here` : o.today ? 'Today' : `Your last ${o.sky.toLowerCase()} day here`} against your lap of ${o.was}${o.by ? `, which ${o.by} began with` : ''}.`
/** Of how many days `verdictOf` speaks. */
export const daysIn = (rows: readonly Gap[]): number => { const late = across(rows.slice(-LATE)); return late && sure(late) ? Math.min(LATE, rows.length) : rows.length }
/** The same, to be read on another day. */
export const dated = (t: string, on: string): string => t.replace(/\btoday\b/gi, (x) => `${x[0] === 'T' ? 'On' : 'on'} ${on}`)
