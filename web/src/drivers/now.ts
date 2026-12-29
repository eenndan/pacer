// Whom a coach looks at first (SRV-97.33): who drove since they last said something, the last first. By the quickest lap, as the list went, "who drove yesterday?" took three pages to find out, and two cards had no day at all. Pure.
import type { MyDriver } from '../community/types'
import { dayOf } from '../social/dayOf'
import type { Told } from './told'

/** An older lap waits for no word any more. */
const LATELY = 21 * 864e5
export interface Now { d: MyDriver; /** `<track> <class>`, as words.ts names it. */ key: string; /** Their newest lap there, 0 with none. */ at: number; /** The one to look at: the quickest of that day among those the reader has not answered yet. */ lap: string | null; /** There is one since the reader's last review there, and they take reviews. */ due: boolean }
export function nowOf(d: MyDriver, key: string, now: number): Now {
  const all = [...d.bests.find((b) => `${b.track.id} ${b.vehicleClass}` === key)?.laps ?? []].sort((a, b) => b.createdAt - a.createdAt), last = all[0]
  if (!last) return { d, key, at: 0, lap: null, due: false }
  // Also of a review whose lap is gone since, which is not among what was told.
  const spoke = Math.max(d.spoke?.[key] ?? 0, ...(d.told ?? []).filter((t) => `${t.track} ${t.vehicleClass}` === key).map((t) => t.at)), day = dayOf(last).on, fresh = last.createdAt > spoke
  const best = all.filter((l) => dayOf(l).on === day && (!fresh || l.createdAt > spoke)).sort((a, b) => a.lapTimeS - b.lapTimeS)[0]!
  return { d, key, at: last.createdAt, lap: d.closed ? null : best.id, due: fresh && !d.closed && now - last.createdAt < LATELY }
}
/** Those who wait for a word first, the last driven first in either half; who has no lap last of all. */
export const byLast = (all: readonly Now[]): Now[] => [...all].sort((a, b) => Number(b.due) - Number(a.due) || b.at - a.at)
/** At every place they drive at: a review at one track answers nothing at another. */
export const dueOf = (all: readonly MyDriver[], now: number): Now[] => byLast(all.flatMap((d) => d.bests.map((b) => nowOf(d, `${b.track.id} ${b.vehicleClass}`, now)))).filter((x) => x.due)
/** The day by the reader's calendar. A lap has the day it was shared on (dayOf.ts), so it is a lap that is new, and not somebody who drove. */
export function daySaid(at: number, now: number): string {
  const days = Math.round((new Date(now).setHours(12, 0, 0, 0) - new Date(at).setHours(12, 0, 0, 0)) / 864e5)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `on ${dayOf({ createdAt: at }).on}`
}
/** What came of it, in one word ("no lap since", and not "not driven": they may have kept it to themselves): what did not help is as plain as what did. Not that it was wrong, nor that it was tried, which no lap tells. */
export const headOf = (t: Told): { word: string; tone: 'gain' | 'loss' | '' } => (t.waits ? { word: 'No lap since', tone: '' } : t.state === 'moved' ? { word: 'Helped', tone: 'gain' } : t.state === 'none' || t.state === 'worse' ? { word: 'No gain', tone: 'loss' } : { word: 'Not known yet', tone: '' })
export const and = (v: readonly string[]): string => (v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v.at(-1)}` : v[0] ?? '')
