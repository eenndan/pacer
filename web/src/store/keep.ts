// The session view's side of persistence (WEB-20): after a session is shown, save it to the
// Recent list and put the track's PB into the store for the summary strip. Off the critical
// path: it runs after the view has mounted, and a failure only means nothing is kept.

import type { Session } from '../contracts'
import { store } from '../app/store'
import { loadCached, remember, type CachedSession } from './sessions'
import { updatePb } from './pbs'

export interface BootOptions {
  /** The folder the files came from, when the user picked or dropped one. */
  dir?: FileSystemDirectoryHandle
  /** A Recent entry being reopened with unchanged files: show its cached Session. */
  cachedId?: string
}

export const cachedFor = (opts: BootOptions): Promise<CachedSession | undefined> =>
  opts.cachedId ? loadCached(opts.cachedId) : Promise.resolve(undefined)

export function keep(session: Session, opts: BootOptions): void {
  // After the view's first frame: cloning the Session into IndexedDB must not delay it.
  requestAnimationFrame(() => setTimeout(() => save(session, opts)))
}

function save(session: Session, opts: BootOptions): void {
  const s = store.get()
  void remember(session, s.files, { dir: opts.dir, video: s.video, otherRecordings: s.otherRecordings })
    .then(async (rec) => {
      if (!rec) return
      const pb = await updatePb(session, rec.id, rec.date)
      if (store.get().session === session) store.set({ pb })
    })
    .catch((e) => console.warn('[recent] not saved:', e))
}
