// What a lap on the table is called; for the page, and for what is made of its laps without the page (cards/DuoClip.tsx).
import type { LapPost } from '../social/contracts'
import type { Slot } from './store'

export const nameOf = (p: LapPost): string => (p.mine ? 'You' : p.author.name)
/** Its name among the laps on the table: two of one's own are told apart, a lap of a recording by its number (WEB-233). */
export const nameIn = (slots: readonly Slot[], x: Slot, focus?: Slot): string => (x.local && slots.some((o) => o !== x && o.post.mine) ? numbered(slots, x)
  : x.post.mine && focus && x !== focus && focus.post.mine ? 'Your other lap' : x.post.mine ? 'You' : ofOne(slots, x))

const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), hour = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
/** The first way of saying when that tells these laps apart: the day, else the hour. */
const told = (all: readonly Slot[]) => [day, (ms: number) => `${day(ms)}, ${hour(ms)}`].find((f) => new Set(all.map((o) => f(o.post.createdAt))).size === all.length)
/** Another driver's lap: their name, and with more of their laps on the table the day too, else the hour, else its place there (WEB-277). */
function ofOne(slots: readonly Slot[], x: Slot): string {
  const theirs = slots.filter((o) => !o.local && !o.post.mine && o.post.author.id === x.post.author.id)
  return x.local || theirs.length < 2 ? nameOf(x.post) : `${nameOf(x.post)} (${told(theirs)?.(x.post.createdAt) ?? `lap ${slots.indexOf(x) + 1}`})`
}
/** One's own by its number; the same number out of two recordings by when it was, too (WEB-295). */
function numbered(slots: readonly Slot[], x: Slot): string {
  const same = slots.filter((o) => o.local && o.post.caption === x.post.caption)
  return same.length < 2 ? x.post.caption : `${x.post.caption} (${told(same)?.(x.post.createdAt) ?? slots.indexOf(x) + 1})`
}
/** What two laps are called on a picture that leaves here (WEB-266), where "You" and "Your other lap" tell nobody which is which: by the driver, and
 *  of one driver by the lap's number, else by the day, else by the hour. */
export function namesOf(slots: readonly [Slot, Slot]): [string, string] {
  const [a, b] = slots, of = (f: (x: Slot) => string): [string, string] | null => { const p = f(a), q = f(b); return p !== q ? [p, q] : null }
  if (!(a.post.mine && b.post.mine) && a.post.author.id !== b.post.author.id) return [a, b].map((x) => (x.local ? nameIn(slots, x, b) : x.post.author.name)) as [string, string]
  const num = (x: Slot) => (x.local ? x.post.caption : day(x.post.createdAt)), when = (x: Slot) => day(x.post.createdAt)
  return of(num) ?? of((x) => `${num(x)}${x.local ? `, ${when(x)}` : ''}`) ?? of((x) => `${when(x)}, ${hour(x.post.createdAt)}`) ?? [`${when(a)}, 1`, `${when(b)}, 2`]
}
