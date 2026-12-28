// Reasons to come back (WEB-119): a driver's progress, their goals and what their rivals did, counted from the laps there are.
// Facts of the laps alone: no forecast, no score, no trend (studio/docs/refused-2026-09.md §8, §10, §38). Pure, no DOM;
// check.mjs holds it. The reference for a backend, in a chunk fetched only for a reader who has or opens any of it.

import { digits, LANG } from '../kit/lang'
import { linesOf } from '../compare/apart'
import { keptOf, placeFor } from '../compare/level'
import type { ActivityItem, Goal, LapPost, ProgressLap, Track, TrackProgress, User } from './contracts'
import type { KeptGoal } from './localApi'
import type { Compared } from './learn'
import { driven, ranked, refOf } from './maths'

const ms = (s: number): number => Math.round(s * 1000)
const inTime = (a: LapPost, b: LapPost): number => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)
const quickest = (laps: readonly LapPost[]): LapPost | null => laps.reduce<LapPost | null>((b, p) => (!b || p.lapTimeS < b.lapTimeS ? p : b), null)

/** `posts`: those of one driver that the reader may see. */
export function progressOf(posts: readonly LapPost[]): TrackProgress[] {
  const by = new Map<string, TrackProgress>()
  for (const p of posts.filter((q) => !q.demo).sort(inTime)) {
    const key = `${p.track.id}|${p.vehicleClass}`, t = by.get(key) ?? { track: p.track, vehicleClass: p.vehicleClass, laps: [] }
    t.laps.push({ id: p.id, lapTimeS: p.lapTimeS, createdAt: p.createdAt, conditions: p.conditions, timed: p.session?.laps.length ?? 1, ...keptOf(p) })
    by.delete(key)         // the last shared is the last put
    by.set(key, t)
  }
  return [...by.values()].reverse()
}

/** What the page says of one track: `steps` are the laps that were the best when they were shared. */
export interface Climb { first: ProgressLap; best: ProgressLap; steps: ProgressLap[]; gainedMs: number; days: number; timed: number }
export function climbOf(laps: readonly ProgressLap[]): Climb {
  const steps: ProgressLap[] = []
  for (const l of laps) if (!steps.length || ms(l.lapTimeS) < ms(steps[steps.length - 1]!.lapTimeS)) steps.push(l)
  const first = steps[0]!, best = steps[steps.length - 1]!
  return { first, best, steps, gainedMs: ms(first.lapTimeS) - ms(best.lapTimeS), days: new Set(laps.map((l) => new Date(l.createdAt).toDateString())).size, timed: laps.reduce((n, l) => n + l.timed, 0) }
}

/** Each lap with the best so far when it was shared, the newest first. */
export function* bestThen(laps: readonly ProgressLap[], { steps }: Climb): Generator<[lap: ProgressLap, best: ProgressLap]> {
  for (let i = laps.length - 1, k = steps.length - 1; i >= 0; i--) {
    yield [laps[i]!, steps[k]!]
    if (laps[i] === steps[k]) k--
  }
}

/** The day a lap of one's own is told with: the one it was driven where the driver said so, else the one it was shared, and called that. The year only where it is another than this one. */
export function dayOf(l: { createdAt: number; droveOn?: string }): { at: number; on: string; said: string } {
  const d = new Date(l.droveOn ? `${l.droveOn}T12:00` : l.createdAt), on = d.toLocaleDateString(LANG, { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
  return { at: d.getTime(), on, said: l.droveOn ? on : `Shared ${on}` }
}
/** The lap the best is told against: the first there in the same conditions, on another day; nothing where that one was no slower. */
export function firstAlike(laps: readonly ProgressLap[]): ProgressLap | null {
  const { best } = climbOf(laps), first = laps.filter((l) => l.conditions === best.conditions).sort((a, b) => dayOf(a).at - dayOf(b).at)[0]!
  return dayOf(first).on !== dayOf(best).on && first.lapTimeS > best.lapTimeS ? first : null
}

/** Which track's chart was pressed for in the first part of one's page: Progress opens at it (SRV-103). */
export const chartOf = { key: '' }
/** The step under which the app calls two lap times level (refused-2026-09.md §38, studio's timing step). */
export const LEVEL_MS = 70
const MOST = 5
/** Where one lap is quicker than the other, by part, the biggest difference first. A part that is level (compare/types.ts) is not named: it is
 *  in the rest, so the rows are the difference of the two laps exactly. */
export function partsBetween({ rows, straightsMs, straightsLevelMs, lapMs }: Compared): { name: string; ms: number }[] {
  const all = [...rows.map((r) => ({ name: `C${r.n}`, ms: r.dMs, level: r.levelMs })), { name: 'Straights', ms: straightsMs, level: straightsLevelMs }]
  const named = all.filter((p) => Math.abs(p.ms) >= p.level).sort((a, b) => Math.abs(b.ms) - Math.abs(a.ms)).slice(0, MOST).map(({ name, ms }) => ({ name, ms })), rest = all.length - named.length
  return rest ? [...named, { name: named.length ? 'The rest' : 'All of the lap', ms: lapMs - named.reduce((s, p) => s + p.ms, 0) }] : named
}

/** Of two laps that were not matched by place (WEB-320) only the lap time is known: a corner's figure would be of its moved edges. */
export const lapAlone = ({ lapMs, lapLevelMs }: Compared): Compared => ({ rows: [], straightsMs: 0, straightsLevelMs: Infinity, lapMs, lapLevelMs })
/** Of an answer of askCorners.ts for two laps: Progress, and Goals (null: they were not matched by place). */
type Laid = { compared: Compared | null; b: { real: boolean } | null }
export const partsFound = ({ compared, b }: Laid): { name: string; ms: number }[] => partsBetween(b!.real ? compared! : lapAlone(compared!))
export const lostIn = ({ compared, b }: Laid): { n: number; ms: number }[] | null => (b!.real ? cornersLost(compared!) : null)

/** The corners where lap a, my best, loses the most to b: at most three, none that is level. */
export const cornersLost = ({ rows }: Compared): { n: number; ms: number }[] => rows.filter((r) => r.dMs >= r.levelMs).sort((a, b) => b.dMs - a.dMs).slice(0, 3).map((r) => ({ n: r.n, ms: r.dMs }))

/** `posts`: what the reader may see. `hides`: whom they muted, whose laps are not offered to look at. */
export function goalsOf(goals: readonly KeptGoal[], me: string, posts: readonly LapPost[], tracks: readonly Track[], hides: (userId: string) => boolean): Goal[] {
  const out = goals.flatMap((g): Goal[] => {
    const track = tracks.find((t) => t.id === g.trackId), there = posts.filter((p) => p.track.id === g.trackId && p.vehicleClass === g.vehicleClass)
    if (!track) return []
    const own = there.filter((p) => p.author.id === me && driven(p)).sort(inTime), best = quickest(own), did = own.find((p) => p.createdAt >= g.setAt && ms(p.lapTimeS) < ms(g.targetS))
    const lap = g.lap ? there.find((p) => p.id === g.lap) : undefined   // changed to another class (WEB-117), it is not the one to beat
    const quicker = there.filter((p) => ranked(p) && p.author.id !== me && !hides(p.author.id) && ms(p.lapTimeS) < ms(g.targetS)).sort((a, b) => b.lapTimeS - a.lapTimeS || inTime(a, b))[0]
    const against = did ? null : lap && lap.author.id !== me ? lap : quicker
    return [{ id: g.id, track: { id: track.id, name: track.name, country: track.country, lengthM: track.lengthM }, vehicleClass: g.vehicleClass, targetS: g.targetS, setAt: g.setAt,
      ...(lap ? { lap: refOf(lap) } : {}), best: best && refOf(best), against: against ? refOf(against) : null, ...(did ? { reached: refOf(did) } : {}) }]
  })
  const last = (x: number, y: number, a: Goal, b: Goal) => y - x || (a.id < b.id ? 1 : -1)
  return [...out.filter((g) => !g.reached).sort((a, b) => last(a.setAt, b.setAt, a, b)), ...out.filter((g) => g.reached).sort((a, b) => last(a.reached!.createdAt, b.reached!.createdAt, a, b))]
}

/** The activity with the reader's reached goals and the laps their rivals (`rivals`: since when) and those they follow got ahead with. Public laps, as the
 *  head-to-head has them; a rival's lap that took a record of the reader's is told as that alone. */
export function withOwn(items: readonly ActivityItem[], me: User, posts: readonly LapPost[], goals: readonly KeptGoal[], rivals: ReadonlyMap<string, number>, sample: (u: User) => boolean, follows: ReadonlyMap<string, number> = new Map()): ActivityItem[] {
  const out = [...items], told = new Set(items.flatMap((i) => (i.kind === 'beaten' ? [i.by!.id] : [])))
  const lap = (p: LapPost) => ({ id: p.id, trackName: p.track.name, vehicleClass: p.vehicleClass, lapTimeS: p.lapTimeS }), order = [...posts].sort(inTime)
  for (const g of goals) {
    const p = order.find((q) => q.author.id === me.id && driven(q) && q.track.id === g.trackId && q.vehicleClass === g.vehicleClass && q.createdAt >= g.setAt && ms(q.lapTimeS) < ms(g.targetS))
    if (p) out.push({ id: `goal:${g.id}`, kind: 'goal', at: p.createdAt, who: me, lap: lap(p), targetS: g.targetS })
  }
  const best = new Map<string, LapPost>()      // of the reader and of each rival, per track and class, as the laps came
  for (const p of order) if (ranked(p) && (p.author.id === me.id || rivals.has(p.author.id) || follows.has(p.author.id))) {
    const key = (id: string) => `${p.track.id}|${p.vehicleClass}|${id}`, was = best.get(key(p.author.id)), mine = best.get(key(me.id)), pinned = p.createdAt >= (rivals.get(p.author.id) ?? Infinity)
    if (was && was.lapTimeS <= p.lapTimeS) continue
    best.set(key(p.author.id), p)
    if (p.author.id === me.id || !mine || !(pinned || p.createdAt >= (follows.get(p.author.id) ?? Infinity)) || told.has(p.id)) continue
    // A lap that was level with it was not ahead: the next that is, is told.
    if (p.lapTimeS < mine.lapTimeS && !(was && ms(was.lapTimeS) < ms(mine.lapTimeS) - (ms(p.lapTimeS) < ms(mine.lapTimeS) - LEVEL_MS ? LEVEL_MS : 0))) out.push({ id: `rival:${p.id}`, kind: 'rival', at: p.createdAt, who: p.author, lap: lap(mine), by: { id: p.id, lapTimeS: p.lapTimeS }, ...placeFor(p, mine, linesOf(p, mine)), ...(pinned ? {} : { followed: true as const }), sample: sample(p.author) })
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
}

/** A lap time as it is typed: 47.2, 47,2 or 1:02.345. Null: none. */
export function readTime(text: string): number | null {
  const m = /^(?:(\d{1,2}):(?=\d\d(?:\D|$)))?(\d{1,3})(?:[.,](\d{1,3}))?$/.exec(digits(text).trim())
  if (!m || (m[1] && +m[2]! > 59)) return null
  const t = Number(m[1] ?? 0) * 60 + Number(m[2]) + Number(`0.${m[3] ?? 0}`)
  return t > 0 ? ms(t) / 1000 : null
}
