// Home's two lists, kept outside the views (WEB-98): Back finds it, and its scroll, as it was left; a
// share, a delete or a rename starts it over; a like, a comment or a finished video changes one card in place.

import type { FeedScope, LapPost } from './contracts'

export interface Kept { items: LapPost[]; next: string | null; done: boolean; y: number }
export const nothing = (): Kept => ({ items: [], next: null, done: false, y: 0 })

const home: Record<FeedScope, Kept> = { everyone: nothing(), following: nothing() }
export const homeList = (scope: FeedScope): Kept => home[scope]
export function refreshFeed(): void {
  home.everyone = nothing()
  home.following = nothing()
}
/** Someone was followed or unfollowed: the one list that changes. */
export const refreshFollowing = (): void => void (home.following = nothing())
export function patchFeed(id: string, p: Partial<LapPost>): void {
  for (const k of Object.values(home)) {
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
