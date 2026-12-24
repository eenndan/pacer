// The reader's notes on a friend's earlier lap, found, and the new lap held against it there and nowhere else (moved.ts; WEB-288).
import { analyses } from '../community/api/analyses'
import { askCompare } from '../compare/ask'
import { fromPost, outlineFor, telemetryFor } from '../compare/storeLaps'
import { cornersOf, moved, type NotedCorner } from './moved'
import type { FriendLap } from './letters'

export interface Noted { analysis: string; at: number; /** The lap the notes are about. */ old: string; corners: NotedCorner[]; /** Why the two say nothing of it. */ not?: string }
/** The last thing the reader wrote about an earlier lap of this driver here, held against `now`. */
export async function notedBefore(theirs: readonly FriendLap[], now: FriendLap): Promise<Noted | null> {
  const before = theirs.slice(0, theirs.findIndex((f) => f.lap.id === now.lap.id)), all = (await Promise.all(before.map((f) => analyses({ lapId: f.lap.id }).then((p) => p.items, () => [])))).flat()
  const x = all.filter((a) => a.mine && a.notes.length && a.createdAt < now.at).sort((a, b) => b.createdAt - a.createdAt)[0]
  const old = x && [...before].reverse().find((f) => f.lap.id === x.a.id || f.lap.id === x.b.id)
  if (!x || !old) return null
  const is = { analysis: x.id, at: x.createdAt, old: old.lap.id, corners: [] }
  if (old.lap.conditions !== now.lap.conditions) return { ...is, not: `${old.lap.conditions} then, ${now.lap.conditions.toLowerCase()} now` }
  if (old.lap.vehicleClass !== now.lap.vehicleClass) return { ...is, not: `${old.lap.vehicleClass} then, ${now.lap.vehicleClass} now` }
  // The notes' places are on b, which stands first.
  const laps = [x.b, ...[x.a, old.lap, now.lap].filter((p, i, l) => p.id !== x.b.id && l.findIndex((q) => q.id === p.id) === i)], slots = laps.map(fromPost), at = (id: string) => laps.findIndex((p) => p.id === id)
  const cmp = await askCompare({ laps: await Promise.all(slots.map(telemetryFor)), ref: 0, outline: await outlineFor(slots) }), other = x.a.id === old.lap.id ? x.b.id : x.a.id
  const corners = moved(cmp, cornersOf(cmp, x.notes), { old: at(old.lap.id), now: at(now.lap.id), other: at(other) })
  return corners.length ? { ...is, corners } : null
}
