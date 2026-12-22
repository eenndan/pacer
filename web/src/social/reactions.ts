// What happened around the user's own laps (WEB-105). `itemsOf` is the feature: likes, comments, followers and
// records lost, newest first, out of the laps and what was said of them, as a backend would answer. `trickle` is
// this browser's stand-in for other people: the sample drivers react to a shared lap over the minutes and days
// after it. The same lap gets the same reactions at the same moments, and none is there before its time.

import type { ActivityItem, Comment, LapPost, LapTrace, User } from './contracts'
import { honoursOf, sectorsOf } from './maths'
import { rng } from './synthetic'

const MIN = 60_000
const SAID = ['Tidy lap. What are you running for gearing?', 'That last sector is quick!', 'I lose half a second to you before the hairpin alone.',
  'Nice one. Was it windy?', 'You brake so late into turn one.', 'Saving this one to learn from.']
/** Two of them follow from the start, so the page has something to show before a lap is shared. */
const FIRST_FOLLOWERS = Date.UTC(2026, 11, 20, 18, 40)

export interface Liked { postId: string; user: User; at: number }
export interface Followed { user: User; at: number }
export interface Reactions { likes: Liked[]; comments: Comment[]; follows: Followed[]; laps: LapPost[] }

const seedOf = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
const paced = (t: LapTrace, k: number): LapTrace => ({ ...t, t: t.t.map((v) => v * k), speed: t.speed.map((v) => v / k), minSpeed: t.minSpeed / k, maxSpeed: t.maxSpeed / k })

/** What the sample drivers have done by `now` about `mine`, the user's own laps, each from its `createdAt` until `ends` says
 *  that they could no longer see it (WEB-111); `sample` are the sample laps. */
export function trickle(mine: readonly LapPost[], sample: readonly LapPost[], users: readonly User[], now: number, ends?: ReadonlyMap<string, number>): Reactions {
  const out: Reactions = { likes: [], comments: [], follows: [], laps: [] }
  if (!users.length) return out
  const fans = [...users]
  const follow = (user: User | undefined, at: number) => { if (user) out.follows.push({ user, at }) }
  follow(fans.pop(), FIRST_FOLLOWERS)
  follow(fans.pop(), FIRST_FOLLOWERS + 47 * MIN)
  for (const p of [...mine].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))) {
    const r = rng(seedOf(p.id)), left = [...users], end = ends?.get(p.id) ?? now
    const someone = () => left.splice(Math.floor(r() * left.length), 1)[0]
    for (let i = 0, n = 3 + Math.floor(r() * 4), at = p.createdAt + 2 * MIN; i < n; i++, at += (4 + 90 * r() * i) * MIN) {
      const user = someone()
      if (user && at <= end) out.likes.push({ postId: p.id, user, at })
    }
    const user = someone()
    if (user && p.createdAt + 5 * MIN <= end) out.comments.push({ id: `~${p.id}`, postId: p.id, author: user, text: SAID[Math.floor(r() * SAID.length)]!, createdAt: p.createdAt + 5 * MIN })
    const fan = fans.splice(Math.floor(r() * fans.length), 1)[0]
    if (p.createdAt + 8 * MIN <= end) follow(fan, p.createdAt + 8 * MIN)
    // A record on one of the sample tracks is answered: by a driver of that class there, in their own lap driven
    // a little quicker. Never on a track the user added: a record there is theirs.
    const at = p.createdAt + 12 * MIN
    const rivals = sample.filter((q) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass)
    const stood = [...mine, ...sample, ...out.laps].filter((q) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass && q.createdAt < at)
    const rival = rivals[Math.floor(r() * rivals.length)]
    if (rival && at <= end && stood.every((q) => q === p || q.lapTimeS > p.lapTimeS)) {
      const lapTimeS = Math.round(p.lapTimeS * (0.995 + 0.003 * r()) * 1000) / 1000, trace = paced(rival.trace, lapTimeS / rival.trace.t[rival.trace.t.length - 1]!)
      out.laps.push({ ...rival, id: `s-${p.id}`, createdAt: at, lapTimeS, trace, sectorsS: sectorsOf(trace), caption: 'Had to answer that one.',
        likeCount: 3 + Math.floor(r() * 20), commentCount: 0, likedByMe: false, honour: undefined, media: undefined, session: undefined })
    }
  }
  const by = <T,>(all: T[], when: (x: T) => number) => all.filter((x) => when(x) <= now)
  return { likes: by(out.likes, (x) => x.at), comments: by(out.comments, (x) => x.createdAt), follows: by(out.follows, (x) => x.at), laps: by(out.laps, (x) => x.createdAt) }
}

/** Everything others did about the laps of `me`, newest first. `sample`: who is an invented driver. */
export function itemsOf(me: string, posts: readonly LapPost[], comments: readonly Comment[], likes: readonly Liked[], follows: readonly Followed[], sample: (u: User) => boolean): ActivityItem[] {
  const mine = new Map(posts.filter((p) => p.author.id === me).map((p) => [p.id, p])), out: ActivityItem[] = []
  const lap = (p: LapPost) => ({ id: p.id, trackName: p.track.name, vehicleClass: p.vehicleClass, lapTimeS: p.lapTimeS })
  const add = (kind: ActivityItem['kind'], key: string, who: User, at: number, more: Partial<ActivityItem> = {}) => out.push({ id: `${kind}:${key}`, kind, who, at, sample: sample(who), ...more })
  for (const l of likes) if (mine.has(l.postId) && l.user.id !== me) add('like', `${l.postId}:${l.user.id}`, l.user, l.at, { lap: lap(mine.get(l.postId)!) })
  for (const c of comments) if (mine.has(c.postId) && c.author.id !== me) add('comment', c.id, c.author, c.createdAt, { lap: lap(mine.get(c.postId)!), text: c.text })
  for (const f of follows) add('follow', f.user.id, f.user, f.at)
  for (const steps of honoursOf(posts).book.values()) {
    steps.forEach((s, i) => {
      const by = steps[i - 1]?.lap
      if (by && s.lap.author.id === me && by.author.id !== me) add('beaten', s.lap.id, by.author, by.createdAt, { lap: lap(mine.get(s.lap.id)!), by: { id: by.id, lapTimeS: by.lapTimeS } })
    })
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
}
