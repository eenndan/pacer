// The corner a coach said to begin with, on the recording of the day before it: what the next recording is asked about (SRV-97.24). "Last time, corner 5 cost you most" stood in bold over the corner that had been
// worked on for a week. One's own requests alone, answered between the two days; by its place on the lap, for a corner may have another number there.
import type { Session } from '../contracts'
import { whoReads } from '../community/reader'
import { readMine } from '../reviews/mine'
import { spotsOf } from '../messages/places'

const WORDS = 160
/** The corner of a recording at a place of the lap, a part of it. Pure. */
export const numberAt = (c: NonNullable<Session['corners']>, f: number): number | undefined => c.list.find((x) => f * c.refDistM >= x.startDist - 5 && f * c.refDistM <= x.endDist + 5)?.n
export async function toldHere(then: Session, name: string | null, after: number, before: number): Promise<{ n: number; by: string; words: string } | null> {
  const who = await whoReads(), c = then.corners
  if (!who.me || !name || !c?.list.length || !(c.refDistM > 0)) return null
  const v = (await readMine()).filter((q) => q.lap.track.name === name).flatMap((q) => q.reviews.filter((v) => !v.sample && !who.muted(v.by.id) && v.at > after && v.at < before).map((v) => ({ v, lap: q.lap }))).sort((a, b) => b.v.at - a.v.at)[0]
  if (!v) return null
  // The review counts by the track, this recording by itself: the middle of that corner, on its lap.
  const spot = (await spotsOf([v.lap])).find((x) => x.n === v.v.first), n = spot && numberAt(c, ((spot.fromM + spot.toM) / 2) / v.lap.trace.lengthM), tip = spot && v.v.notes.find((x) => x.kind === 'try' && x.atM >= spot.fromM - 5 && x.atM <= spot.toM + 5)
  if (!n) return null
  const words = tip?.text ?? v.v.summary
  return { n, by: v.v.by.name, words: words.length > WORDS ? `${words.slice(0, WORDS).replace(/\s+\S*$/, '')} …` : words }
}
