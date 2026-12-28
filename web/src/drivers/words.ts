// What the page of one's own drivers says (SRV-97.9); how far each came is said by social/came.ts, as everywhere. Pure.
import type { MyBest, MyDriver } from '../community/types'
import { near, type Way, wayOf } from '../social/came'
import { secs } from '../social/quicker'

export interface Place { key: string; name: string; vehicleClass: string; n: number; at: number }
const keyOf = (b: MyBest): string => `${b.track.id} ${b.vehicleClass}`
/** Where they drive: first where most of them do, then where one was last. A class of its own is a board of its own. */
export function placesOf(all: readonly MyDriver[]): Place[] {
  const out = new Map<string, Place>()
  for (const d of all) for (const b of d.bests) { const p = out.get(keyOf(b)) ?? { key: keyOf(b), name: b.track.name, vehicleClass: b.vehicleClass, n: 0, at: 0 }; p.n++; p.at = Math.max(p.at, ...b.laps.map((l) => l.createdAt)); out.set(p.key, p) }
  return [...out.values()].sort((a, b) => b.n - a.n || b.at - a.at)
}
export interface Row { d: MyDriver; way: Way | null }
/** The quickest first; who has no lap there after them, as they were put on the list. */
export const rowsAt = (all: readonly MyDriver[], key: string): Row[] => all.map((d): Row => ({ d, way: wayOf(d.bests.find((b) => keyOf(b) === key)?.laps ?? []) })).sort((a, b) => (a.way?.top.best.lapTimeS ?? Infinity) - (b.way?.top.best.lapTimeS ?? Infinity) || 0)
/** How far behind the quickest of them, with a name. */
export function behindSaid(w: Way, first: Way, name: string): string {
  const by = w.top.best.lapTimeS - first.top.best.lapTimeS
  return Math.round(by * 1000) ? `${secs(by)} behind ${name}${near(w.top.best, first.top.best) ? ', too close for GPS to be sure' : ''}` : `The same time as ${name}`
}
