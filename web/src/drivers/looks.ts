// Who looks after drivers (SRV-97.13): whoever has some on their list, or does what a coach does: reviewed somebody's lap, was asked for a review by two, or held other people's laps against each other, three
// pairs of them. To these the way to the list is in plain sight, on their own page, on Compare and over a track's ranking; to anybody else it is nowhere but behind the dots of a driver's page, where a list
// begins. Of two coaches neither found it in a menu, and seven who look after nobody named it as in the way (SRV-101). Worked out here of what is the reader's own; nobody is told, the server neither.
import { beside } from '../community/api/beside'
import { DRIVERS, myPeople } from '../community/api/drivers'
import { lapsOf, whoReads, type Self } from '../community/reader'
import { collection, onKept } from '../community/store'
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
// A first review sent, and the way is there with the next page: what was held said that they do not.
onKept((all) => { if (all.some((n) => n === 'reviews' || n === 'review-asks')) last = null })
let drawn: { id: string; all: User[] | null } | null = null
/** What it was a page ago, for the same reader alone: drawn at once, it pushes nothing down under a finger. */
export const lookedAfter = async (): Promise<User[] | null> => { const was = drawn; return was && (await whoReads()).id === was.id ? was.all : null }
/** Those on the list; none, for whoever might want one; null: for this reader it is nowhere. */
export async function looksAfter(): Promise<User[] | null> {
  const r = await whoReads(), all = await now(r)
  drawn = { id: r.id, all }
  return all
}
async function now(r: Self): Promise<User[] | null> {
  if (!r.me) return null
  const mine = await myPeople()
  if (mine.length) return mine
  if ((await not.list()).length) return null
  const me = `${r.id} ${recents().map((x) => x.ids.join()).join(' ')}`
  if (!last || last.me !== me || Date.now() - last.at > HELD) { const is = Promise.all([beside(), pairsOf(r.id)]).then(([rows, pairs]) => does(rows, pairs)); last = { me, at: Date.now(), is }; is.catch(() => { last = null }) }
  return (await last.is) ? [] : null
}
/** "Not for me", on the page with nobody on it: with this browser. */
export const wantsNone = async (): Promise<void> => { await not.put({ id: 'no' }); drawn = null }
export const wantsAgain = (): Promise<void> => not.remove('no')
