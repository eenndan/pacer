// What a lap says beside the others of its class at its track, and whose lap to learn it from (WEB-131). Pure, no DOM; check.mjs
// holds it. The reference for a backend, in a chunk of its own. The laps given are those the reader may see (localApi.ts), so
// nothing here names a lap of somebody blocked, or one that is not theirs to see; whom they muted is offered nowhere.

import type { Comment, LapPost, LapRef, LapPlace, LearnFrom } from './contracts'
import { driven, ranked } from './maths'

const ms = (s: number): number => Math.round(s * 1000)
const refOf = ({ id, author, lapTimeS, createdAt }: LapPost): LapRef => ({ id, author, lapTimeS, createdAt })
const inTime = (a: LapPost, b: LapPost): number => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)
const byTime = (a: LapPost, b: LapPost): number => a.lapTimeS - b.lapTimeS || inTime(a, b)
const beside = (p: LapPost) => (q: LapPost): boolean => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass
const own = (me: string) => (p: LapPost): boolean => p.author.id === me && driven(p)

/** How many laps are offered, and what "a little quicker" is, as a part of one's own time: 0.9 s on a lap of 47 s. */
export const OFFERED = 3
export const NEAR = 0.02

/** Each other driver's nearest quicker lap; the nearest of them all, however far, then those near it with a video or notes. */
export function learnFromOf(me: string, posts: readonly LapPost[], comments: readonly Comment[], hides: (userId: string) => boolean, lap?: LapPost): LearnFrom | null {
  const at = lap ?? posts.filter(own(me)).sort(inTime).pop()
  if (!at) return null
  const there = posts.filter(beside(at)), mine = there.filter(own(me)).sort(byTime)[0]
  if (!mine) return null
  const quicker = there.filter((p) => ranked(p) && p.author.id !== me && p.id !== lap?.id && !hides(p.author.id) && ms(p.lapTimeS) < ms(mine.lapTimeS)).sort((a, b) => byTime(b, a))
  const all = quicker.filter((p, i) => quicker.findIndex((q) => q.author.id === p.author.id) === i)
    .map((post) => ({ post, byS: (ms(mine.lapTimeS) - ms(post.lapTimeS)) / 1000, notes: comments.filter((c) => c.postId === post.id && c.author.id === post.author.id && c.atM !== undefined).length }))
  const worth = (t: (typeof all)[number]): number => +(t.post.media?.state === 'ready') + +(t.notes > 0)
  const more = all.slice(1).filter((t) => t.byS <= NEAR * mine.lapTimeS).sort((a, b) => worth(b) - worth(a) || a.byS - b.byS).slice(0, OFFERED - 1)
  return { track: at.track, vehicleClass: at.vehicleClass, mine: refOf(mine), laps: [...all.slice(0, 1), ...more].sort((a, b) => a.byS - b.byS) }
}

export function standingOf(p: LapPost, posts: readonly LapPost[]): Omit<LapPlace, 'goals'> {
  const there = posts.filter(beside(p)), open = there.filter(ranked), who = (l: readonly LapPost[]) => new Set(l.map((q) => q.author.id)).size
  const best = there.filter((q) => own(p.author.id)(q) && inTime(q, p) < 0).sort(byTime)[0], record = [...open].sort(byTime)[0]
  return { rank: ranked(p) ? 1 + who(open.filter((q) => q.author.id !== p.author.id && ms(q.lapTimeS) < ms(p.lapTimeS))) : null, drivers: who(open),
    best: best ? refOf(best) : null, record: record ? refOf(record) : null }
}
