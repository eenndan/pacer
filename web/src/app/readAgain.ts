// SRV-100: a recording kept before the rules of today were known is read again beside the one that is open. Where its laps would be others, that is said once, with what would change, and a press does it or leaves
// it (Newer.tsx): never by itself. Then the laps that were posted from it: they stand there with the time they had, and a post's time is never changed (social/contracts.ts PostEdit).
import type { Session } from '../contracts'
import { changes, type Old } from '../analysis/newer'
import { filmOf } from '../analysis/filmLaps'
import { RULES } from '../analysis/rules'
import { exporting } from '../exporting'
import { saveAsked, saveNewer, type SessionRecord } from '../store/sessions'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import type { ScanRequest, ScanWorkerMessage } from '../worker/scan.worker'
import { coreUrl, openAgain } from './boot'
import { store } from './store'

export interface Older { rec: SessionRecord; says: string; now: Session; /** The laps and lines it was read with. */ of: string; /** Laps were posted from it. */ posted: number }
export interface Stale { /** The recording's record. */ id: string; all: Posted[] }
interface Posted { id: string; timeS: number }

const stateOf = (s: Session): string => JSON.stringify([s.track.line, s.track.name, s.sectorLines, s.laps.length, s.summary.fastestS])
function read(s: Session): Promise<Session | null> {
  const { key, name, bytes, t, x, y, raw, track, kept, g, thetaB, gpsLagS, sectorLines, out } = s, older = { key, name, bytes, t, x, y, raw, track, kept, g, thetaB, gpsLagS, sectorLines, out } as Old
  return new Promise((ok) => {
    const w = new Worker(scanWorkerUrl, { type: 'module' }), end = (is: Session | null): void => { w.terminate(); ok(is) }
    w.onmessage = (e: MessageEvent<ScanWorkerMessage>) => { if (e.data.type === 'newer') end(e.data.session) }
    w.onerror = (e) => { console.warn('[newer]', e.message); end(null) }
    w.postMessage({ files: [], coreUrl: coreUrl(), older } satisfies ScanRequest)
  })
}
/** What was posted from it with a time that no lap of it has. */
async function staleOf(s: Session): Promise<Posted[] | null> {
  const [m, { api }] = await Promise.all([import('../social/mine'), import('../social/api')]), out: Posted[] = []
  for (const id of await m.postsFrom(s)) {
    const p = await api.post(id).catch(() => undefined)
    if (p === undefined) return null   // not known now: asked the next time
    if (p && !(await m.lapOf(s, p))) out.push({ id, timeS: p.lapTimeS })
  }
  return out
}

/** After it was opened, and kept. */
export async function look(s: Session, rec: SessionRecord): Promise<void> {
  const open = (): boolean => store.get().session === s
  if (rec.stale) {
    const all = await staleOf(s)
    if (all?.length && open()) store.set({ stale: { id: rec.id, all } })
    else if (all && !all.length) await saveAsked(rec.id, { stale: undefined })
  }
  if (Math.max(s.rules ?? 0, rec.asked ?? 0) >= RULES || store.get().older) return
  await new Promise((ok) => setTimeout(ok, 1000))   // the page first
  if (!open()) return
  const of = stateOf(s), now = await read(s)
  if (!now || !open() || of !== stateOf(s)) return
  const says = changes(s, now)
  if (!says) return saveAsked(rec.id, { asked: RULES })
  const posted = (await import('../social/mine').then((m) => m.postsFrom(s))).length
  if (open()) store.set({ older: { rec, says, now, of, posted } })
}

/** It stays as it is, and is not asked again; `not`: but it is. */
export async function leave(o: Older, not?: boolean): Promise<void> {
  await saveAsked(o.rec.id, { asked: not ? undefined : RULES })
  const { session: s } = store.get()
  if (!not || (s?.key === o.rec.key && stateOf(s) === o.of)) store.set({ older: not ? o : undefined })   // its lines moved meanwhile: other laps than it says
}
/** Why not; '': it is done, and open; null: another is open by now. */
export async function readAgain(o: Older): Promise<string | null> {
  const { session: was, files } = store.get()
  if (exporting()) return 'Export in progress: read it again when it is done.'
  if (!was) return null
  const of = stateOf(was), now = o.of === of ? o.now : await read(was)   // it was named or its lines were moved meanwhile
  if (store.get().session !== was) return null
  if (stateOf(was) !== of) return 'Its lines were moved meanwhile. Try again.'
  if (!now) return "It couldn't be read again. It stays as it was."
  for (const k of ['lineMode', 'steadier'] as const) if (was[k] !== undefined) (now as unknown as Record<string, unknown>)[k] = was[k]
  if (was.film && was.film.of === filmOf(now)) now.film = was.film
  const rec = await saveNewer(now, files, await import('./Sectors').then((m) => m.knownAt(was)))
  if (!rec) return "It couldn't be kept. It stays as it was."
  const { name } = was.track
  if (name && name !== now.track.name) await import('../store/pbs').then((m) => m.leavePb(rec, name)).catch((e) => console.warn('[newer] its best stays:', e))
  if (was.corners) await import('./keepNext').then((k) => k.moved(now, was.corners!)).catch((e) => console.warn('[newer] what was kept for the next session has its old place:', e))
  if (store.get().session !== was) return null
  await openAgain(rec)
  return ''
}
/** Those posts are left as they are. */
export async function leavePosts(id: string): Promise<void> {
  await saveAsked(id, { stale: undefined })
  store.set({ stale: undefined })
}
