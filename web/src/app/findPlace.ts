import type { Session } from '../contracts'
import { openSlots } from '../compare/storeLaps'
import { api } from '../social/api'
import { savePlace } from '../store/sessions'
import { store } from './store'

/** What a track is called that nobody has named. */
const NONE = /^(My|Unnamed) track( \d+)?$/
/** The track that an unnamed recording was driven on, if one here has its line (WEB-308): beside the lap out of a friend's file it was "Unknown track". */
async function find(s: Session): Promise<void> {
  if (s.videoOnly || s.summary.fastestN === null) return
  // SRV-100: of one that the driver calls otherwise too: the others' laps are found by what they call it.
  const { trackId, slots } = await openSlots(s.summary.fastestN), at = trackId ?? slots[0]?.post.track.id, t = at ? (await api.tracks()).find((x) => x.id === at) ?? slots[0]!.post.track : undefined
  // Not the name an unnamed one was given to be sent (keepLap.ts named): it is nobody's.
  if (t?.id && !NONE.test(t.name) && store.get().session === s) {
    store.set({ place: { s, name: t.name, id: t.id } })
    if (s.track.name) return
    // For the library, once it is closed. It may not be kept yet: that takes a moment.
    const { files, demo } = store.get(), keep = (): void => void savePlace(s, files, t.name).catch(console.warn)
    if (!demo && !(await savePlace(s, files, t.name))) addEventListener('pacer-kept', keep, { once: true })
  }
}
/** SRV-100: a lap of it was posted at a track, by its name: it was driven there. Home called the same drive "My track" the next day. */
export async function placed(of: Session, name: string): Promise<void> {
  const { files, demo, session: s } = store.get()
  if (demo || !s || s.track.name || s.raw !== of.raw || NONE.test(name)) return   // by what was read: the sheet may have another view of it
  const keep = await import('./keepNext'), was = keep.nameOf(s)
  store.set({ place: { s, name } })
  if (!(await savePlace(s, files, name))) addEventListener('pacer-kept', () => void savePlace(s, files, name).catch(console.warn), { once: true })
  await keep.renamed(s, was, name)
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
