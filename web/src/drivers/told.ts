// What a coach told each of their drivers here, and what became of it, on the list itself (SRV-97.14): two of two opened all ten, one after the other, to say whom it had helped. Of the corner a review says to
// begin with alone, and no word of whether it was tried: that no lap tells. Which lap came since is said with the list (api/drivers.ts), which knows the day it was driven; here the two are held against each other.
import { factsOf } from '../community/facts'
import { lapsOf } from '../community/reader'
import type { MyDriver, MyTold } from '../community/types'
import { becameSaid, heldOf, type State, verdictOf } from '../reviews/since'

export interface Told { id: string; at: number; n: number; says: string; more: string; moved: boolean; state: State; /** When that corner was named first, if this was not the first time; and whether nothing was driven since it was said last: what came of it is of before. */ first?: number; fresh: boolean; /** Nothing at all since it was named first. */ waits: boolean; words: string }
async function one(t: MyTold, bests: MyDriver['bests']): Promise<Told> {
  const laps_ = bests.find((b) => b.track.id === t.track && b.vehicleClass === t.vehicleClass)?.laps ?? [], held = heldOf(t, bests), base = { id: t.id, at: t.at, n: t.first, words: t.words ?? '', ...(t.from < t.at ? { first: t.from } : {}), fresh: !held.since.some((id) => laps_.some((l) => l.id === id && l.createdAt > t.at)), waits: !t.since && !t.other }
  if (!held.since.length) return { ...base, moved: false, state: 'unknown', more: '', says: becameSaid({ since: false, other: t.other }).says }
  try {
    const laps = await lapsOf([held.was, ...held.since]), was = laps.get(held.was), then = held.since.flatMap((id) => laps.get(id) ?? [])
    // What did not come is no fault of anybody's GPS.
    if (!was || !then.length) throw new Error('gone')
    const rows = (await Promise.all(then.map((x) => factsOf(x, was)))).flatMap((f) => f.compared.rows.find((r) => r.n === t.first) ?? []), { says, more, moved, state } = becameSaid({ since: true, n: rows.length, weather: then[0]!.conditions, row: verdictOf(rows) })
    return { ...base, says, more, moved, state }
  } catch { return { ...base, says: 'could not be compared just now', more: '', moved: false, state: 'unknown' } }
}
/** By driver, at this place alone, as words.ts names it. */
export async function toldAt(all: readonly MyDriver[], key: string): Promise<Map<string, Told[]>> {
  return new Map(await Promise.all(all.map(async (d) => [d.user.id, await Promise.all((d.told ?? []).filter((t) => `${t.track} ${t.vehicleClass}` === key).map((t) => one(t, d.bests)))] as const)))
}
