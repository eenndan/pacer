// Home's list, kept outside the views (WEB-98): Back finds it, and its scroll, as it was left; a
// share, a delete or a rename starts it over; a like or a comment changes one card in place.

import type { LapPost } from './contracts'

export interface Kept { items: LapPost[]; next: string | null; done: boolean; y: number }
export const nothing = (): Kept => ({ items: [], next: null, done: false, y: 0 })

let home = nothing()
export const homeList = (): Kept => home
export const refreshFeed = (): void => void (home = nothing())
export function patchFeed(id: string, p: Partial<LapPost>): void {
  const q = home.items.find((i) => i.id === id)
  if (q) Object.assign(q, p)
}
