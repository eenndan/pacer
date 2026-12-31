// The session view's side of persistence (WEB-20): after a session is shown, save it to the
// Recent list and put the track's PB into the store for the summary strip. Off the critical
// path: it runs after the view has mounted, and a failure only means nothing is kept.

import type { Session } from '../contracts'
import { RULES } from '../analysis/rules'
import { driverOf } from '../app/notMe'
import { store } from '../app/store'
import { isOld } from './db'
import { loadCached, opened, remember, uncut, type CachedSession, type SessionRecord } from './sessions'

export interface BootOptions {
  /** The folder the files came from, when the user picked or dropped one. */
  dir?: FileSystemDirectoryHandle
  /** A Recent entry being reopened with unchanged files: show its cached Session. */
  cachedId?: string
  /** SRV-100: opened without its files: what is kept of it, and its record, which stands for them. */
  without?: { kept: CachedSession; rec: SessionRecord }
}

export const cachedFor = (opts: BootOptions): Promise<CachedSession | undefined> =>
  opts.without ? Promise.resolve(opts.without.kept) : opts.cachedId ? loadCached(opts.cachedId) : Promise.resolve(undefined)

/** One after the other: what was kept first is never written over what came after it. */
let last: Promise<unknown> = Promise.resolve()
/** `part`: its g-meter is still to come, and it is kept again with that. */
export function keep(session: Session, opts: BootOptions, part = false): void {
  const s = store.get()   // now: another may be open by its turn
  // After the view's first frame: cloning the Session into IndexedDB must not delay it.
  requestAnimationFrame(() => setTimeout(() => { last = last.then(() => save(session, s, opts, part)) }))
}

function save(session: Session, s: ReturnType<typeof store.get>, opts: BootOptions, part: boolean): Promise<void> {
  let short = false
  // SRV-103: it was said nowhere, and the next day the recording was not there. A store that a newer build holds says so itself.
  const tell = (unkept: 'laps' | 'all' | undefined): void => { if (store.get().session === session && !isOld() && store.get().unkept !== unkept) store.set({ unkept }) }
  return (opts.without ? opened(opts.without.rec.id) : remember(session, s.files, { part, dir: opts.dir, video: s.video, otherRecordings: s.otherRecordings, driver: opts.cachedId ? '' : driverOf(s.files[0]), short: () => (short = true) }))
    .then(async (rec) => {
      tell(!rec && (s.files.length || opts.without) ? 'all' : short ? 'laps' : undefined)
      if (part) return   // its best, and what is newer, once it is whole
      if (rec && !uncut(session, rec) && (rec.stale || Math.max(session.rules ?? 0, rec.asked ?? 0) < RULES)) void import('../app/Newer').then((m) => m.look(session, rec)).catch((e) => console.warn('[newer]', e))
      if (rec && store.get().session === session && store.get().driver !== rec.driver) store.set({ driver: rec.driver })
      if (!rec || uncut(session, rec)) return   // the best comes with the laps of its own line (Sectors.tsx)
      const pb = await import('./pbs').then((m) => m.updatePb(session, rec.id, rec.date)).catch((e) => (console.warn('[recent] no best:', e), undefined))
      if (pb !== undefined && store.get().session === session) store.set({ pb })
    })
    .catch((e) => { console.warn('[recent] not saved:', e); tell('all') })
}
