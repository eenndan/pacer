// Who was quicker over the whole lap, by how much, and how sure that is, of two laps that stand beside each other (SRV-104.17): what a comparison begins with, in Compare, in a post, in a message, on the page of
// whoever was sent one. The words are those of the whole app (social/quicker.ts); here is what the two are called, and under what GPS cannot tell them apart. Pure, no DOM; held by `npm run check -- told`.
import { lapTime } from '../app/format'
import type { LapPost } from '../social/contracts'
import { clockSaid, sureSaid } from '../social/quicker'
import { lapLevel } from './level'
import { day, nameOf } from './names'

export interface Result { /** With a name and one figure. */ says: string; /** GPS cannot tell: `sure` is to stand under it. */ level: boolean; /** Under it, once: how sure. */ sure: string }
/** Two laps of one driver by the days they were driven, or were shared where that is not known of both; null: of one day, or out of a file. "Lap 1 was quicker than Lap 2" stood over laps of two days (SRV-104.29). */
const daysOf = (a: LapPost, b: LapPost): [string, string, string] | null => {
  const on = a.droveOn && b.droveOn, of = (x: LapPost) => day(on ? Date.parse(`${x.droveOn}T12:00`) : x.createdAt), p = of(a), q = of(b)
  return a.author.id !== b.author.id || a.source || b.source || p === q ? null : [p, q, on ? 'of' : 'shared']
}
/** Beside its time, with the other one next to it: of two laps of one driver the day too, as the sentence over them goes by it. */
export const nameBeside = (p: LapPost, other: LapPost | undefined, name = nameOf(p)): string => { const d = other && daysOf(p, other); return d ? `${name}, ${d[0]}` : name }
/** Two laps of one driver have one name: they go by their days, of one day by their numbers where they are numbered (`no`), else by their times. */
export const called = (ref: LapPost, lap: LapPost, name: (p: LapPost) => string = nameOf, no?: readonly [number, number]): [string, string] => {
  const d = daysOf(ref, lap)
  return ref.author.id !== lap.author.id ? [name(ref), name(lap)] : d ? [0, 1].map((k) => `the lap ${d[2]} ${d[k]}`) as [string, string] : no ? [`Lap ${no[0]}`, `Lap ${no[1]}`] : [lapTime(ref.lapTimeS), lapTime(lap.lapTimeS)]
}
/** `ref` is the first of the two. `whom`: as in `clockSaid`. `limit`: s, where the page knows it better (its answer). */
export function resultOf(ref: LapPost, lap: LapPost, o: { names?: readonly [string, string]; limit?: number; whom?: boolean } = {}): Result {
  const [one, two] = (o.names ?? called(ref, lap)).map((n) => n.replace(/^You/, 'you')) as [string, string], s = ref.lapTimeS - lap.lapTimeS, limit = o.limit ?? lapLevel(ref, lap), { says, near } = clockSaid(one, two, s, limit, { whom: o.whom ?? true })
  return { says, level: near, sure: sureSaid(s, limit) }
}
