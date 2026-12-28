// Who was quicker over the whole lap, by how much, and how sure that is (SRV-104.17): the one sentence a comparison begins with, in Compare, in a post, in a message, on the page of whoever was
// sent one. A press on a name in a ranking asks just that, and was answered by the gap so far, by one corner's, and by the lap's a screen further down. Pure, no DOM; held by `npm run check -- told`.
import type { LapPost } from '../social/contracts'
import { isLevel, lapLevel } from './level'
import { nameOf } from './names'

export interface Result { /** With a name and one figure. */ says: string; level: boolean; /** Under it, once: how sure. */ sure: string }
/** `no`: as the two are numbered where they stand; two laps of one driver have one name. */
export const called = (ref: LapPost, lap: LapPost, name: (p: LapPost) => string = nameOf, no: readonly [number, number] = [1, 2]): [string, string] => (ref.author.id === lap.author.id ? [`Lap ${no[0]}`, `Lap ${no[1]}`] : [name(ref), name(lap)])
/** `ref` is the first of the two. `than`: more laps than two are there. `limit`: s, where the page knows it better (its answer). */
export function resultOf(ref: LapPost, lap: LapPost, o: { names?: readonly [string, string]; limit?: number; than?: boolean } = {}): Result {
  const [one, two] = o.names ?? called(ref, lap), ms = Math.round(1000 * (lap.lapTimeS - ref.lapTimeS)), by = `${(Math.abs(ms) / 1000).toFixed(3)}\u00a0s`, limit = o.limit ?? lapLevel(ref, lap)
  // To the thousandth where two figures would put it on the other side of the gap: "0.342 s apart, can't tell under 0.34".
  const gap = Math.abs(ms) / 1000, from = `${limit.toFixed(isLevel(gap, limit) === isLevel(gap, Number(limit.toFixed(2))) ? 2 : 3)}\u00a0s`
  const [quick, slow] = ms > 0 ? [one, two] : [two, one], you = quick === 'You'
  if (!ms) return { says: 'The same time, to the thousandth', level: true, sure: '' }
  if (isLevel(ms / 1000, limit)) return { says: `Level: ${by} apart`, level: true, sure: `${quick} by the clock. GPS can't tell under ${from}.` }
  return { says: `${quick} ${you ? 'are' : 'is'} ${by} quicker${o.than ? ` than ${slow.replace(/^You/, 'you')}` : ''}`, level: false, sure: `Over the whole lap. Sure: GPS can tell from ${from}.` }
}
