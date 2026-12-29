// The quickest lap since an advice (SRV-97.11): of those its reader may see, a follower's among them, in the class and weather of the lap it was about, and driven after it where the day is known. The server's own
// (`after`) is counted from the first answer and of public laps alone: of a second advice it said that nobody had driven since. Pure.
import { hundredths } from '../app/format'
import type { Review } from '../community/types'
import type { ProgressLap, TrackProgress } from '../social/contracts'

export function sinceOf(all: readonly TrackProgress[], lap: { id: string; track: { id: string }; vehicleClass: string; conditions: string }, at: number): ProgressLap | null {
  const from = new Date(at - 432e5).toISOString().slice(0, 10)
  return (all.find((t) => t.track.id === lap.track.id && t.vehicleClass === lap.vehicleClass)?.laps ?? []).filter((l) => l.id !== lap.id && l.conditions === lap.conditions && l.createdAt > at && (!l.droveOn || l.droveOn >= from)).sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt)[0] ?? null
}

/** The weather of a lap since, where there is none in that of the lap it was about. */
export const otherOf = (all: readonly TrackProgress[], lap: Parameters<typeof sinceOf>[1], at: number): ProgressLap['conditions'] | undefined => (all.find((t) => t.track.id === lap.track.id && t.vehicleClass === lap.vehicleClass)?.laps ?? []).find((l) => l.createdAt > at && l.conditions !== lap.conditions)?.conditions
/** What became of an advice, in words: its corner in the quickest lap since against the one it was about. Not whether they tried it, which no lap tells. */
export function becameSaid(o: { /** One's own laps: there is none that one may not see. */ own?: boolean; since: boolean; other?: ProgressLap['conditions'] | undefined; row?: { dMs: number; levelMs: number } | undefined }): { says: string; moved: boolean } {
  const { row: r } = o
  if (!o.since) return { says: o.other ? `here since only in the ${o.other.toLowerCase()}` : o.own ? 'no lap here since' : 'no lap you can see here since', moved: false }
  if (!r) return { says: 'no telling: GPS was not good enough there', moved: false }
  if (Math.abs(r.dMs) < r.levelMs) return { says: 'no quicker there yet, as far as GPS can tell', moved: false }
  return { says: `${hundredths(r.dMs)}\u00a0s ${r.dMs < 0 ? 'quicker' : 'slower'} there since`, moved: r.dMs < 0 }
}
/** What a review says of the corner to begin with: what to do there, or else its one line. The first tip of the whole lap stood there, wherever it was said: "let the kart run to the outside kerb", of C1, beside C2.
 *  `corner`: where that one is on the lap, as parts of it. */
export const saidThere = (v: Pick<Review, 'notes' | 'summary'>, corner: { enter: number; exit: number } | undefined, lengthM: number): string => (corner && v.notes.find((n) => n.kind === 'try' && n.atM / lengthM >= corner.enter && n.atM / lengthM <= corner.exit)?.text) || v.summary
