// What a lap on the table is called; for the page, and for what is made of its laps without the page (cards/DuoClip.tsx).
import { LANG } from '../kit/lang'
import { lapTime } from '../app/format'
import type { LapPost } from '../social/contracts'
import type { Slot } from './store'

export const nameOf = (p: LapPost): string => (p.mine ? 'You' : p.author.name)
/** "Ann's film", "Your film": never "You's" (SRV-105). */
export const ofName = (name: string, what: string): string => `${name === 'You' ? 'Your' : `${name}'s`} ${what}`
export const filmOf = (name: string): string => ofName(name, 'film')
/** Whose figures follow, and against whom: "Dan, against you" (WEB-306). */
export const againstOf = (lap: LapPost, ref: LapPost): string => `${nameOf(lap)}, against ${lap.author.id === ref.author.id ? (lap.mine ? 'your other lap' : 'their other lap') : ref.mine ? 'you' : ref.author.name}`
/** Its name among the laps on the table: two of one's own are told apart, a lap of a recording by its number (WEB-233). */
export const nameIn = (slots: readonly Slot[], x: Slot, focus?: Slot): string => (x.local && !x.post.mine ? byDriver(slots, x) : x.local && slots.some((o) => o !== x && o.post.mine) ? numbered(slots, x)
  : x.post.mine && !x.local && slots.some((o) => o.local && o.post.mine) ? `Your posted lap${((d) => (d ? ` (${d})` : ''))(mineBy(slots, x))}` /* beside "Lap 3" it was "You", and Lap 3 is one's own as well (SRV-104.30) */
  : x.post.mine && focus && x !== focus && focus.post.mine ? 'Your other lap' : x.post.mine ? 'You' : ofOne(slots, x))

export const day = (ms: number) => new Date(ms).toLocaleDateString(LANG, { day: 'numeric', month: 'short' }), hour = (ms: number) => new Date(ms).toLocaleTimeString(LANG, { hour: '2-digit', minute: '2-digit' })
/** The day it was driven, where that is known (WEB-306); of a lap out of a file that does not say, the day it was sent, called so. */
const dayOf = (x: Slot): string => { const on = x.drivenOn ?? x.post.droveOn; return on ? day(Date.parse(`${on}T12:00`)) : `${x.post.source ? 'sent ' : ''}${day(x.post.createdAt)}` }
/** Two of one day: by the hour, of laps out of files, which have none, by the lap time. */
const finer = (x: Slot): string => `${dayOf(x)}, ${x.post.source ? lapTime(x.post.lapTimeS) : hour(x.post.createdAt)}`
/** The first way of saying when that tells these laps apart. */
const told = (all: readonly Slot[]) => [dayOf, finer].find((f) => new Set(all.map(f)).size === all.length)
/** When each of a list of one's own laps was driven, to tell them apart in it: two of one day by the hour too, or out of files, which have none, by the lap time. */
export const whenIn = (all: readonly Slot[], x: Slot): string => { const d = dayOf(x); return all.filter((o) => dayOf(o) === d).length < 2 ? d : finer(x) }
/** Of two or more posted laps of one's own on the table: the day of this one, as each of them is "You"; else ''. */
export const mineBy = (slots: readonly Slot[], x: Slot): string => { const all = slots.filter((o) => o.post.mine && !o.local); return all.length > 1 && all.includes(x) ? whenIn(all, x) : '' }
/** On its chip over the page, where one's own laps of two recordings lie: when it was. Which of "Lap 6" and "Lap 4" is of the run just driven took up to nineteen seconds of ninety; in every sentence it was too much to read (SRV-104.47). "2:20" was read as a lap time: by twenty-four hours it is none. */
export function ranIn(slots: readonly Slot[], x: Slot): string {
  const of = (o: Slot) => o.key.replace(/[-.]\d+$/, ''), all = slots.filter((o, i) => o.local && o.post.mine && slots.findIndex((y) => of(y) === of(o)) === i)
  if (!x.local || !x.post.mine || all.length < 2) return ''
  const at = (o: Slot) => new Date(o.post.createdAt).toLocaleTimeString(LANG, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return [dayOf, at, (o: Slot) => `${dayOf(o)} ${at(o)}`].find((f) => new Set(all.map(f)).size === all.length)?.(x) ?? ''
}
/** Another driver's lap: their name, and with more of their laps on the table the day too, else the hour, else its place there (WEB-277). */
function ofOne(slots: readonly Slot[], x: Slot): string {
  const theirs = slots.filter((o) => !o.local && !o.post.mine && o.post.author.id === x.post.author.id)
  return x.local || theirs.length < 2 ? nameOf(x.post) : `${nameOf(x.post)} (${told(theirs)?.(x) ?? `lap ${slots.indexOf(x) + 1}`})`
}
/** A lap of a recording that somebody else drove (SRV-100.27): by who it was, and with more of theirs on the table by its number, or by when it was. It was "Lap 3" beside one's own Lap 8. */
function byDriver(slots: readonly Slot[], x: Slot): string {
  const theirs = slots.filter((o) => !o.post.mine && nameOf(o.post) === nameOf(x.post)) /* a lap they posted has another id */, same = theirs.filter((o) => o.local && o.post.caption === x.post.caption)
  return theirs.length < 2 ? nameOf(x.post) : `${nameOf(x.post)} (${same.length < 2 ? x.post.caption : told(same)?.(x) ?? slots.indexOf(x) + 1})`
}
/** One's own by its number; the same number out of two recordings by when it was, too (WEB-295). */
function numbered(slots: readonly Slot[], x: Slot): string {
  const same = slots.filter((o) => o.local && o.post.mine && o.post.caption === x.post.caption)
  return same.length < 2 ? x.post.caption : `${x.post.caption} (${told(same)?.(x) ?? slots.indexOf(x) + 1})`
}
/** What two laps are called on a picture that leaves here (WEB-266), where "You" and "Your other lap" tell nobody which is which: by the driver, and
 *  of one driver by the lap's number, else by the day, else by the hour. */
export function namesOf(slots: readonly [Slot, Slot]): [string, string] {
  const [a, b] = slots, of = (f: (x: Slot) => string): [string, string] | null => { const p = f(a), q = f(b); return p !== q ? [p, q] : null }
  if (!(a.post.mine && b.post.mine) && a.post.author.id !== b.post.author.id) return [a, b].map((x) => (x.local && !x.post.mine ? nameIn(slots, x, b) : x.post.author.name)) as [string, string]
  const num = (x: Slot) => (x.local ? x.post.caption : dayOf(x)), when = dayOf
  return of(num) ?? of((x) => `${num(x)}${x.local ? `, ${when(x)}` : ''}`) ?? of((x) => finer(x)) ?? [`${when(a)}, 1`, `${when(b)}, 2`]
}
// ---- whose laps are on the table, for what is said to me: here, as the page asks it before anything of the corners is there
/** Which lap on the table is mine, the one looked at before any other, and whose it is held against. */
export function sides(slots: readonly Slot[], focus: number): { own: number; vs: number } | null {
  const own = slots[focus]?.post.mine ? focus : slots.findIndex((x) => x.post.mine)
  return own < 0 || slots.length < 2 ? null : { own, vs: own ? 0 : focus || 1 }
}
/** Whether one of the two can show the other what to try. Another class or another weather is another way to drive the corner; what a recording was driven in and with nobody said yet. */
export function tryable(slots: readonly Slot[], focus: number): boolean {
  const who = sides(slots, focus), own = who && slots[who.own]!, vs = who && slots[who.vs]!
  return !!own && !!vs && (!!own.local || !!vs.local || (own.post.vehicleClass === vs.post.vehicleClass && own.post.conditions === vs.post.conditions))
}
