// The laps since an advice (SRV-97.11): of those its reader may see, a follower's among them, in the class and weather of the lap it was about, and driven after it where the day is known. The server's own
// (`after`) is counted from the first answer and of public laps alone: of a second advice it said that nobody had driven since. Pure.
import { hundredths } from '../app/format'
import type { MyDriver, MyTold, Review } from '../community/types'
import { type DayLap, daysOf } from '../social/came'
import type { ProgressLap } from '../social/contracts'

/** So many of the last days are taken together. By the quickest lap since alone, "0.16 s quicker there" was taken back a week later, by a newer lap that was a few hundredths slower in that corner (SRV-97.23). */
const DAYS = 2
/** Which laps say what became of it: the one it was about, and the best of the last days since in the same weather. Where there is none of that weather (it was said of a lap in the rain, or it has rained since), in
 *  the other one: the last day before it, and the last ones since. `at`: when it was said first. `rest`: all the driver's laps there in that class. */
export function heldTo<T extends DayLap>(rest: readonly T[], lap: { id: string; conditions: string }, at: number): { was: string; since: T[]; other?: T['conditions'] } {
  const from = new Date(at - 432e5).toISOString().slice(0, 10), after = rest.filter((l) => l.id !== lap.id && l.createdAt > at && (!l.droveOn || l.droveOn >= from)), last = (of: readonly T[]) => daysOf(of).slice(-DAYS).map((d) => d.best as T), same = after.filter((l) => l.conditions === lap.conditions)
  if (same.length) return { was: lap.id, since: last(same) }
  for (const other of [...new Set(after.map((l) => l.conditions))]) { const was = daysOf(rest.filter((l) => l.conditions === other && !after.includes(l) && l.id !== lap.id)).at(-1); if (was) return { was: was.best.id, since: last(after.filter((l) => l.conditions === other)), other } }
  return { was: lap.id, since: [], ...(after.length ? { other: after[0]!.conditions } : {}) }
}
/** For the list of one's drivers: by the rule and the laps that Progress has (heldTo), so that no two pages say another thing of one corner. Whether there is any at all the server knows: a lap may have been driven before and shared since, which is
 *  not told, but the quickest that counts is, and what is quicker still does not. */
export function heldOf(t: MyTold, bests: MyDriver['bests']): { was: string; since: string[] } {
  const all = bests.find((b) => b.track.id === t.track && b.vehicleClass === t.vehicleClass)?.laps ?? [], at = t.from ?? t.at, is = all.find((l) => l.id === t.since)
  if (t.since && (!is || !t.weather)) return { was: t.lap, since: [t.since] }
  const laps = all.filter((l) => l.createdAt <= at || (is ? l.conditions !== t.weather || l.lapTimeS >= is.lapTimeS : t.other && l.conditions !== t.weather)), h = heldTo(laps, { id: t.lap, conditions: t.weather }, at)
  return { was: h.was, since: h.since.map((l) => l.id) }
}
/** One corner on several days against the one lap: the middle of them, and what GPS leaves open of that. The one lap errs in all of them alike, so it falls to 0.87 of it and not to 0.71. */
export function across(rows: readonly { dMs: number; levelMs: number }[]): { dMs: number; levelMs: number } | undefined {
  const n = rows.length, mean = (k: 'dMs' | 'levelMs') => rows.reduce((s, r) => s + r[k], 0) / n
  return n ? { dMs: Math.round(mean('dMs')), levelMs: mean('levelMs') * Math.sqrt((1 + 1 / n) / 2) } : undefined
}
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
