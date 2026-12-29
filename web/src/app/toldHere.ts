// The corner a coach said to begin with, on the recording of the day before it: what the next recording is asked about (SRV-97.24). "Last time, corner 5 cost you most" stood in bold over the corner that had been
// worked on for a week. One's own requests alone, answered between the two days; by its place on the lap, for a corner may have another number there.
import type { Session } from '../contracts'
import { whoReads } from '../community/reader'
import { readMine } from '../reviews/mine'
import { nameOf } from './keepNext'

const WORDS = 160
export async function toldHere(then: Session, after: number, before: number): Promise<{ n: number; by: string; words: string } | null> {
  const who = await whoReads(), c = then.corners
  if (!who.me || !c?.list.length || !(c.refDistM > 0)) return null
  const v = (await readMine()).filter((q) => q.lap.track.name === nameOf(then)).flatMap((q) => q.reviews.filter((v) => !v.sample && !who.muted(v.by.id) && v.at > after && v.at < before).map((v) => ({ v, m: q.lap.trace.lengthM }))).sort((a, b) => b.v.at - a.v.at)[0]
  if (!v) return null
  // Its own tips say where that corner is; one without a tip there goes by its number.
  const at = (atM: number) => c.list.find((x) => { const d = (atM / v.m) * c.refDistM; return d >= x.startDist - 5 && d <= x.endDist + 5 }), tips = v.v.notes.filter((n) => n.kind === 'try'), tip = tips.find((n) => at(n.atM)?.n === v.v.first), n = tip ? at(tip.atM)!.n : c.list.find((x) => x.n === v.v.first)?.n
  if (n === undefined) return null
  const words = tip?.text ?? v.v.summary
  return { n, by: v.v.by.name, words: words.length > WORDS ? `${words.slice(0, WORDS).replace(/\s+\S*$/, '')} …` : words }
}
