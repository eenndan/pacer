// Home's lists, kept outside the views (WEB-98): Back finds it, and its scroll, as it was left; a
// share, a delete or a rename starts it over; a like, a comment or a finished video changes one card in place.

import type { LapPost } from './contracts'

export interface Kept { items: LapPost[]; next: string | null; done: boolean; y: number }
export const nothing = (): Kept => ({ items: [], next: null, done: false, y: 0 })

/** By address: whose laps, and the filters they are narrowed to. The last few looked at are kept. */
const home = new Map<string, Kept>()
const KEEP = 6
export function homeList(address: string): Kept {
  const k = home.get(address) ?? nothing()
  home.delete(address)
  home.set(address, k)
  if (home.size > KEEP) home.delete(home.keys().next().value!)
  return k
}
export const refreshFeed = (): void => home.clear()
/** Someone was followed or unfollowed: the lists that change. */
export const refreshFollowing = (): void => { for (const a of [...home.keys()]) if (a.startsWith('#/following')) home.delete(a) }
export function patchFeed(id: string, p: Partial<LapPost>): void {
  for (const k of home.values()) {
    const q = k.items.find((i) => i.id === id)
    if (q) Object.assign(q, p)
  }
}

/** A card's play button was pressed: the lap page plays the video (muted) as it opens. */
let play: string | null = null
export const playOnOpen = (id: string): void => void (play = id)
export function shouldPlay(id: string): boolean {
  const on = play === id
  play = null
  return on
}
