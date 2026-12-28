// How far somebody came at a track (SRV-97.11), said from here alone: on one's own page, in Progress, in the season, on the coach's list and beside a review. Each had a rule of its own, and of one driver and
// one month they said 0.871 s (from the slower lap of the first evening), 0.544 s and 0.205 s, and 3.257 s where it had rained the first time.
// The rule: day by day the quickest lap, in the weather of the best one; the first day against the best since, and the last against what was best before it. No trend, no score, no "stuck", and not why: what
// a driver learned is not told from what the day gave (studio/docs/refused-2026-09.md §8, §10). Pure, no DOM.
import { FAR_S, knownLines } from '../compare/apart'
import { isLevel, lapLevel } from '../compare/level'
import type { ProgressLap } from './contracts'
import { dayOf } from './dayOf'
import { secs } from './quicker'

export type DayLap = Pick<ProgressLap, 'id' | 'lapTimeS' | 'createdAt' | 'conditions' | 'levelS' | 'openMs' | 'droveOn'>
export interface Day { at: number; /** As it is called: "Dec 3". */ on: string; best: DayLap; n: number }
export interface Way {
  /** Oldest first, all in one weather. */
  days: Day[]; first: Day; /** With the best lap. */ top: Day; last: Day
  /** There were days in other weather, which are held against none of these. */
  others: boolean; /** One of them was before the first of these: "Dec 3 was wet". */ rained: string; /** And one after the last. */ since: boolean
}
const quicker = (a: DayLap, b: DayLap): number => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt
/** Day by day the quickest, the oldest first. */
export function daysOf(laps: readonly DayLap[]): Day[] {
  const by = new Map<string, Day>()
  for (const l of laps) { const { at, on } = dayOf(l), d = by.get(on); if (!d) by.set(on, { at, on, best: l, n: 1 }); else { d.n++; d.at = Math.min(d.at, at); if (quicker(l, d.best) < 0) d.best = l } }
  return [...by.values()].sort((a, b) => a.at - b.at)
}
export function wayOf(laps: readonly DayLap[]): Way | null {
  if (!laps.length) return null
  const best = [...laps].sort(quicker)[0]!, days = daysOf(laps.filter((l) => l.conditions === best.conditions))
  return { days, first: days[0]!, top: days.find((d) => d.best === best)!, last: days.at(-1)!, others: laps.some((l) => l.conditions !== best.conditions), rained: ((l) => (l ? `${dayOf(l).on} was ${l.conditions.toLowerCase()}` : ''))(laps.filter((l) => l.conditions !== best.conditions && dayOf(l).at < days[0]!.at && dayOf(l).on !== days[0]!.on).sort((a, b) => dayOf(a).at - dayOf(b).at)[0]), since: laps.some((l) => l.conditions !== best.conditions && dayOf(l).at > days.at(-1)!.at && dayOf(l).on !== days.at(-1)!.on) }
}
/** Those in other weather. */
export const otherDays = (laps: readonly DayLap[], w: Way): Day[] => { const by = new Map<string, DayLap[]>(); for (const l of laps) if (l.conditions !== w.top.best.conditions) by.set(l.conditions, [...by.get(l.conditions) ?? [], l]); return [...by.values()].flatMap(daysOf) }
/** The best day before this one, or none. */
export const before = (w: Way, d: Day): Day | null => w.days.slice(0, w.days.indexOf(d)).sort((a, b) => quicker(a.best, b.best))[0] ?? null
export type Two = readonly [DayLap, DayLap]
/** The laps that are held against each other here, whose lines are to be read before (cameLines.ts). `days`: so many of the last days, each against the best before it. */
export function heldIn(w: Way, days = 6): Two[] {
  const out: Two[] = w.days.map((d): Two => [w.first.best, d.best])
  return [...(w.days.length > 60 ? [[w.first.best, w.top.best] as Two] : out), ...w.days.slice(-days).flatMap((d): Two[] => { const was = before(w, d); return was ? [[was.best, d.best]] : [] })].filter(([a, b]) => a !== b)
}
/** Whether GPS leaves open which was quicker. Of two whose lines are not read it does: nobody is called quicker on a guess (compare/apart.ts). */
export const near = (a: DayLap, b: DayLap): boolean => Math.abs(a.lapTimeS - b.lapTimeS) < FAR_S && (!knownLines(a, b) || isLevel(a.lapTimeS - b.lapTimeS, lapLevel(a, b)))
/** The best day that is surely quicker than the first; the very best may be of a poor clock. */
export const risen = (w: Way): Day | null => w.days.filter((d) => d.best.lapTimeS < w.first.best.lapTimeS && !near(w.first.best, d.best)).sort((a, b) => quicker(a.best, b.best))[0] ?? null
const FAR = ', as far as GPS can tell'
/** From the first day to the best one. `moved`: by more than GPS leaves open. */
export function sinceSaid(w: Way): { says: string; moved: boolean } {
  const day = w.rained ? `first ${w.top.best.conditions.toLowerCase()} day (${w.rained})` : 'first day', then = `${w.first.on}, the ${day}`
  if (w.days.length < 2) return { says: w.others ? `Only one day here in the ${w.top.best.conditions.toLowerCase()} so far` : 'One day here so far', moved: false }
  if (w.top === w.first) return { says: `No quicker since ${then}`, moved: false }
  const up = risen(w)
  return !up ? { says: `No quicker than on ${then}${FAR}`, moved: false } : { says: `${up === w.top ? 'Best day, ' : ''}${up.on}: ${secs(w.first.best.lapTimeS - up.best.lapTimeS)} quicker than on ${then}`, moved: true }
}
/** A day against the best before it. `whole`: in the middle of a sentence. */
export function daySaid(d: Day, was: Day, whole = true): string {
  const s = d.best.lapTimeS - was.best.lapTimeS
  return near(d.best, was.best) ? `${whole ? 'as' : 'As'} quick as on ${was.on}${FAR}` : `${secs(s)} ${s < 0 ? 'quicker' : 'slower'} than on ${was.on}`
}
/** What the last of these days is called: where it has rained since it is not the last time. */
export const lastCalled = (w: Way): string => (w.since ? `Last ${w.top.best.conditions.toLowerCase()} day` : 'Last time')
/** The last day; nothing where the line before has said it. */
export function lastSaid(w: Way): string | null {
  const was = before(w, w.last)
  return !was || w.days.length < 3 ? null : `${lastCalled(w)}, ${w.last.on}: ${daySaid(w.last, was)}`
}
/** A day is that of sharing, but where its driver told the day it was driven, which they alone are shown. */
export const sharedNote = (w: Way): string => (w.days.every((d) => d.best.droveOn) ? '' : 'A day is the one a lap was shared on.')
/** The lap the best one is told against: the quickest of the first day in the same weather; nothing where that one was no slower. */
export function firstAlike<L extends DayLap>(laps: readonly L[]): L | null { const w = wayOf(laps); return w && w.first !== w.top ? w.first.best as L : null }
