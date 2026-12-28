// What the page of one's own drivers says (SRV-97.9). Pure.
import { LEVEL_S } from '../compare/types'
import { isLevel } from '../compare/level'
import type { MyBest, MyDriver } from '../community/types'
import { secs } from '../social/quicker'

export interface Place { key: string; name: string; vehicleClass: string; n: number; at: number }
const keyOf = (b: MyBest): string => `${b.track.id} ${b.vehicleClass}`
/** Where they drive: first where most of them do, then where one was last. A class of its own is a board of its own. */
export function placesOf(all: readonly MyDriver[]): Place[] {
  const out = new Map<string, Place>()
  for (const d of all) for (const b of d.bests) { const p = out.get(keyOf(b)) ?? { key: keyOf(b), name: b.track.name, vehicleClass: b.vehicleClass, n: 0, at: 0 }; p.n++; p.at = Math.max(p.at, b.lap.createdAt); out.set(p.key, p) }
  return [...out.values()].sort((a, b) => b.n - a.n || b.at - a.at)
}
export interface Row { d: MyDriver; best: MyBest | null }
/** The quickest first; who has no lap there after them, as they were put on the list. */
export const rowsAt = (all: readonly MyDriver[], key: string): Row[] => all.map((d): Row => ({ d, best: d.bests.find((b) => keyOf(b) === key) ?? null })).sort((a, b) => (a.best?.lap.lapTimeS ?? Infinity) - (b.best?.lap.lapTimeS ?? Infinity) || 0)
const levelOf = (...l: readonly { levelS?: number }[]): number => Math.max(LEVEL_S, ...l.map((x) => x.levelS ?? 0))
/** What the last seven days brought there. */
export function weekSaid(b: MyBest): { says: string; news: boolean } {
  if (!b.was) return { says: 'First lap here this week', news: true }
  if (b.was.id === b.lap.id) return { says: 'No quicker lap in 7 days', news: false }
  const by = b.lap.lapTimeS - b.was.lapTimeS, near = isLevel(by, levelOf(b.lap, b.was))
  return { says: `${secs(by)} quicker than a week ago${near ? ', too close for GPS to be sure' : ''}`, news: !near }
}
/** How old the lap is, with the word for it: a bare "2 d" said nothing to anybody. */
export const sharedSaid = (ago: string): string => (ago === 'now' ? 'shared just now' : `shared ${ago} ago`).replaceAll(' ', '\u00a0')
/** How far behind the quickest of them, with a name; none for the first. */
export function behindSaid(b: MyBest, first: MyBest, name: string): string {
  const by = b.lap.lapTimeS - first.lap.lapTimeS, level = levelOf(b.lap, first.lap)
  return Math.round(by * 1000) ? `${secs(by)} behind ${name}${isLevel(by, level) ? ', too close for GPS to be sure' : ''}` : `The same time as ${name}`
}
