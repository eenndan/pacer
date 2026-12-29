// What a coach told each of their drivers here, and what became of it, on the list itself (SRV-97.14): two of two opened all ten, one after the other, to say whom it had helped. Of the corner a review says to
// begin with alone, and no word of whether it was tried: that no lap tells. Which lap came since is said with the list (api/drivers.ts), which knows the day it was driven; here the two are held against each other.
import { factsOf } from '../community/facts'
import { lapsOf } from '../community/reader'
import type { MyDriver, MyTold } from '../community/types'
import { becameSaid } from '../reviews/since'

export interface Told { id: string; at: number; n: number; says: string; moved: boolean }
async function one(t: MyTold): Promise<Told> {
  const base = { id: t.id, at: t.at, n: t.first }
  if (!t.since) return { ...base, moved: false, says: becameSaid({ since: false, other: t.other }).says.replace(' here', '') }
  try {
    const laps = await lapsOf([t.lap, t.since]), was = laps.get(t.lap), is = laps.get(t.since)
    // What did not come is no fault of anybody's GPS.
    if (!was || !is) throw new Error('gone')
    const { says, moved } = becameSaid({ since: true, row: (await factsOf(is, was)).compared.rows.find((r) => r.n === t.first) })
    return { ...base, says: says.replace(' there', ''), moved }
  } catch { return { ...base, says: 'could not be compared just now', moved: false } }
}
/** By driver, at this place alone, as words.ts names it. */
export async function toldAt(all: readonly MyDriver[], key: string): Promise<Map<string, Told[]>> {
  return new Map(await Promise.all(all.map(async (d) => [d.user.id, await Promise.all((d.told ?? []).filter((t) => `${t.track} ${t.vehicleClass}` === key).map(one))] as const)))
}
