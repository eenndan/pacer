import type { Session } from '../contracts'
import { openSlots } from '../compare/storeLaps'
import { store } from './store'

/** The track that an unnamed recording was driven on, if one here has its line (WEB-308): beside the lap out of a friend's file it was "Unknown track". */
async function find(s: Session): Promise<void> {
  if (s.track.name || s.videoOnly || s.summary.fastestN === null) return
  const t = (await openSlots(s.summary.fastestN)).slots[0]?.post.track
  // Not the name an unnamed one was given to be sent (keepLap.ts named): it is nobody's.
  if (t?.id && !/^(My|Unnamed) track( \d+)?$/.test(t.name) && store.get().session === s) store.set({ place: { s, name: t.name } })
}
/** Now, and on coming back to it: a file that names the track may have been opened meanwhile. */
export function findPlace(s: Session): void {
  const again = (): void => {
    if (store.get().session !== s) return removeEventListener('hashchange', again)
    if (location.hash === '#/analyse') void find(s).catch(console.warn)
  }
  addEventListener('hashchange', again)
  void find(s).catch(console.warn)
}
