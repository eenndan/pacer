// What a lap on the table is called; for the page, and for what is made of its laps without the page (cards/DuoClip.tsx).
import type { LapPost } from '../social/contracts'
import type { Slot } from './store'

export const nameOf = (p: LapPost): string => (p.mine ? 'You' : p.author.name)
/** Its name among the laps on the table: two of one's own are told apart, a lap of a recording by its number (WEB-233). */
export const nameIn = (slots: readonly Slot[], x: Slot, focus?: Slot): string => (x.local && slots.some((o) => o !== x && o.post.mine) ? x.post.caption
  : x.post.mine && focus && x !== focus && focus.post.mine ? 'Your other lap' : nameOf(x.post))
