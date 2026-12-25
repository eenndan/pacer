import type { Session } from '../contracts'
import { openSlots } from '../compare/storeLaps'
import { savePlace } from '../store/sessions'
import { store } from './store'

/** The track that an unnamed recording was driven on, if one here has its line (WEB-308): beside the lap out of a friend's file it was "Unknown track". */
async function find(s: Session): Promise<void> {
  if (s.track.name || s.videoOnly || s.summary.fastestN === null) return
  const t = (await openSlots(s.summary.fastestN)).slots[0]?.post.track
  // Not the name an unnamed one was given to be sent (keepLap.ts named): it is nobody's.
  if (t?.id && !/^(My|Unnamed) track( \d+)?$/.test(t.name) && store.get().session === s) {
    store.set({ place: { s, name: t.name } })
    // For the library, once it is closed. It may not be kept yet: that takes a moment.
    const { files, demo } = store.get(), keep = (): void => void savePlace(s, files, t.name).catch(console.warn)
    if (!demo && !(await savePlace(s, files, t.name))) addEventListener('pacer-kept', keep, { once: true })
  }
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
