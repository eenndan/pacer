// SRV-40: the receiver's drift, worked out where it is needed and kept with the recording: by the Laps page once it has nothing to do (Steadier.tsx), and by
// Compare before it says anything of the open recording's laps, which takes it a few seconds the first time.
import { wanderLevel } from '../analysis/wander'
import type { Session } from '../contracts'
import { saveSteadier } from '../store/sessions'
import { store } from './store'

/** One of before SRV-40 has the passes, and not the drift. */
export const unsettled = (s: Session): boolean => !s.videoOnly && !!s.stats?.trust && wanderLevel(s) > 0 && (s.steady === undefined || (!!s.steady && !(s.steady as Partial<typeof s.steady>).drift))
export const keep = (s: Session): void => { const { demo, files } = store.get(); if (!demo) void saveSteadier(s, files).catch((e) => console.warn('[steadier] not saved:', e)) }

const asked = new WeakMap<Session['laps'], Promise<boolean>>()
/** Whether the open recording has it now. */
export function settle(s: Session): Promise<boolean> {
  if (!unsettled(s)) return Promise.resolve(s.steady !== undefined)
  const { laps } = s, had = asked.get(laps)
  if (had) return had
  const now = work(s)
  asked.set(laps, now)
  now.then((ok) => { if (!ok) asked.delete(laps) }, () => asked.delete(laps))
  return now
}
async function work(s: Session): Promise<boolean> {
  const is = await (await import('./Sectors')).steadied(s)
  if (is === undefined || store.get().session !== s) return false
  s.steady = is
  keep(s)
  if (is && !store.get().demo) await import('../store/pbs').then((m) => m.updateOpen(s)).catch((e) => console.warn('[pb] not brought up to date:', e))
  if (store.get().session === s) store.set({ late: (store.get().late ?? 0) + 1 })   // how far GPS wanders is known better now
  return true
}
