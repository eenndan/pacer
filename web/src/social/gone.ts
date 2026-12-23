// Laps that a reader may see no more (WEB-138): their author was unfollowed, muted or blocked, or closed or deleted them,
// here or in another tab. What the pages keep, and show before the store is asked again, is told at once, in the same
// task as the change here and by a message from another tab. A backend would tell it as it pushes (docs/social/BACKEND.md).

import type { LapPost } from './contracts'

/** Home's lists, which are without the muted, and the one of whom the reader follows; any other page has neither rule. */
export type Where = 'feed' | 'following'
/** Whether this lap may be gone for the reader. */
export type Gone = (p: LapPost, from?: Where) => boolean
const heard = new Set<(gone: Gone, here: boolean) => void>()
let told = 0

/** `here`: it was done in this tab, whose page shows it already. */
export function onGone(f: (gone: Gone, here: boolean) => void): () => void {
  heard.add(f)
  return () => void heard.delete(f)
}
export const tellGone = (gone: Gone, here: boolean): void => { told++; for (const f of [...heard]) f(gone, here) }

/** An answer that was on its way when a lap went may still hold it: it is asked for again. */
export async function standing<T>(ask: () => Promise<T>): Promise<T> {
  for (;;) {
    const was = told, answer = await ask()
    if (was === told) return answer
  }
}
