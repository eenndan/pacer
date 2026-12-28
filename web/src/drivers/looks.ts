// Who looks after drivers (SRV-97.13): whoever has some on their list, or does what a coach does: reviewed somebody's lap, was asked for a review by two, or held other people's laps against each other, three
// pairs of them. To these the way to the list is in plain sight, on their own page, on Compare and over a track's ranking; to anybody else it is nowhere but behind the dots of a driver's page, where a list
// begins. Of two coaches neither found it in a menu, and seven who look after nobody named it as in the way (SRV-101). Worked out here of what is the reader's own; nobody is told, the server neither.
import { beside } from '../community/api/beside'
import { DRIVERS, myPeople } from '../community/api/drivers'
import { lapsOf, whoReads } from '../community/reader'
import { collection } from '../community/store'
import type { User } from '../community/types'
import { recents } from '../compare/storeLaps'
import { isSample } from '../world/poster'
import { does } from './does'

const not = collection<{ id: string }>('~drivers-not'), HELD = 60_000
export const LOOKS = [...DRIVERS, '~drivers-not', 'reviews', 'review-asks']
async function pairsOf(me: string): Promise<number> {
  const two = recents().map((r) => r.ids.slice(0, 2)).filter((ids) => !ids.some((i) => /^(open-|rec:|~)/.test(i))), laps = await lapsOf(two.flat())
  return new Set(two.flatMap(([a, b]) => { const p = laps.get(a!), q = laps.get(b!); return p && q && p.author.id !== q.author.id && ![p, q].some((x) => x.author.id === me || isSample(x)) ? [[p.author.id, q.author.id].sort().join()] : [] })).size
}
let last: { me: string; at: number; is: Promise<boolean> } | null = null
/** Those on the list; none, for whoever might want one; null: for this reader it is nowhere. */
export async function looksAfter(): Promise<User[] | null> {
  const r = await whoReads()
  if (!r.me) return null
  const mine = await myPeople()
  if (mine.length) return mine
  if ((await not.list()).length) return null
  if (!last || last.me !== r.id || Date.now() - last.at > HELD) { const is = Promise.all([beside(), pairsOf(r.id)]).then(([rows, pairs]) => does(rows, pairs)); last = { me: r.id, at: Date.now(), is }; is.catch(() => { last = null }) }
  return (await last.is) ? [] : null
}
/** "Not for me", on the page with nobody on it: with this browser. */
export const wantsNone = (): Promise<void> => not.put({ id: 'no' })
export const wantsAgain = (): Promise<void> => not.remove('no')
