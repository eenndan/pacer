// Who was quicker over the whole lap, by how much, and how sure that is (SRV-104.17): the one sentence a comparison begins with, in Compare, in a post, in a message, on the page of whoever was
// sent one. A press on a name in a ranking asks just that, and was answered by the gap so far, by one corner's, and by the lap's a screen further down. Pure, no DOM; held by `npm run check -- told`.
import type { LapPost } from '../social/contracts'
import { isLevel, lapLevel, ownLevel } from './level'
import { nameOf } from './names'

export interface Result { /** With a name and one figure. */ says: string; level: boolean; /** Under it, once: how sure. */ sure: string }
/** As the two are numbered where they stand: two laps of one driver have one name. */
export const called = (ref: LapPost, lap: LapPost, name: (p: LapPost) => string = nameOf): [string, string] => (ref.author.id === lap.author.id ? ['Lap 1', 'Lap 2'] : [name(ref), name(lap)])
/** Between two people, and of one driver, what GPS can tell. */
export const limitOf = (a: LapPost, b: LapPost): number => (a.author.id === b.author.id ? ownLevel(a, b) : lapLevel(a, b))
/** `ref` is the first of the two. `than`: more laps than two are there. `limit`: s, where the page knows it better (its answer). */
export function resultOf(ref: LapPost, lap: LapPost, o: { names?: readonly [string, string]; limit?: number; than?: boolean } = {}): Result {
  const [one, two] = o.names ?? called(ref, lap), ms = Math.round(1000 * (lap.lapTimeS - ref.lapTimeS)), by = `${(Math.abs(ms) / 1000).toFixed(3)}\u00a0s`, limit = o.limit ?? limitOf(ref, lap), from = `${limit.toFixed(2)}\u00a0s`
  const [quick, slow] = ms > 0 ? [one, two] : [two, one], you = quick === 'You'
  if (!ms) return { says: 'The same time, to the thousandth', level: true, sure: '' }
  if (isLevel(ms / 1000, limit)) return { says: `Level: ${by} apart`, level: true, sure: `${quick} by the clock. GPS can't tell under ${from}.` }
  return { says: `${quick} ${you ? 'are' : 'is'} ${by} quicker${o.than ? ` than ${slow.replace(/^You/, 'you')}` : ''}`, level: false, sure: `Over the whole lap.${limit > 0.001 ? ` Sure: GPS can tell from ${from}.` : ''}` }
}
