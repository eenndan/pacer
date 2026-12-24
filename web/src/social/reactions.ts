// What happened around the user's own laps (WEB-105). `itemsOf` is the feature: likes, comments, followers and
// records lost, newest first, out of the laps and what was said of them, as a backend would answer. `trickle` is
// this browser's stand-in for other people: the sample drivers react to a shared lap over the minutes and days
// after it. The same lap gets the same reactions at the same moments, and none is there before its time.

import { levelFor } from '../compare/level'
import type { ActivityItem, Comment, LapPost, LapTrace, User } from './contracts'
import { answersTo, seedOf, threadsOn, type Wrote } from '../community/scenes/threads'
import { honoursOf, sectorsOf } from './maths'
import { rng } from './synthetic'

const MIN = 60_000
// Said under a real lap by nobody who has looked at it: they ask, and claim nothing of its sectors or its braking (WEB-262).
const SAID = ['Tidy lap. What are you running for gearing?', 'Which corner took you longest to get right?', 'What tyre pressures did you run?',
  'Nice one. Was it windy?', 'Where do you brake for turn one?', 'Saving this one to learn from.']
/** Two of them follow from the start, so the page has something to show before a lap is shared. */
const FIRST_FOLLOWERS = Date.UTC(2026, 11, 20, 18, 40)

export interface Liked { postId: string; user: User; at: number }
export interface Followed { user: User; at: number }
/** `next`: when there will be more (WEB-148). */
export interface Reactions { likes: Liked[]; comments: Comment[]; follows: Followed[]; laps: LapPost[]; next: number }

const paced = (t: LapTrace, k: number): LapTrace => ({ ...t, t: t.t.map((v) => v * k), speed: t.speed.map((v) => v / k), minSpeed: t.minSpeed / k, maxSpeed: t.maxSpeed / k })

/** What the sample drivers have done by `now` about `mine`, the user's own laps, each from its `createdAt` until `ends` says
 *  that they could no longer see it (WEB-111); `sample` are the sample laps, `wrote` what the user said on any (WEB-219: it is answered). */
export function* trickle(mine: readonly LapPost[], sample: readonly LapPost[], users: readonly User[], now: number, ends?: ReadonlyMap<string, number>, wrote: readonly Wrote[] = []): Generator<void, Reactions> {
  const out: Reactions = { likes: [], comments: [], follows: [], laps: [], next: Infinity }
  if (!users.length) return out
  const fans = [...users]
  const wait = (at: number) => { if (at > now && at < out.next) out.next = at }
  const follow = (user: User | undefined, at: number) => { if (user) { out.follows.push({ user, at }); wait(at) } }
  follow(fans.pop(), FIRST_FOLLOWERS)
  follow(fans.pop(), FIRST_FOLLOWERS + 47 * MIN)
  const inTime = (a: LapPost, b: LapPost) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1), classOf = (p: LapPost) => `${p.track.id}|${p.vehicleClass}`, all = [...mine].sort(inTime)
  // Of each class at each track, the laps as they came and the quickest two so far: the laps are gone through once, not once for each of mine (WEB-148).
  const groups = new Map<string, { sample: LapPost[]; came: LapPost[]; i: number; first?: LapPost; second?: LapPost }>()
  const groupOf = (p: LapPost) => { const k = classOf(p); let g = groups.get(k); if (!g) groups.set(k, (g = { sample: [], came: [], i: 0 })); return g }
  for (const p of sample) { const g = groupOf(p); g.sample.push(p); g.came.push(p) }
  for (const p of all) groupOf(p).came.push(p)
  for (const g of groups.values()) g.came.sort(inTime)
  let step = 0
  for (const p of all) {
    if (!(++step % 64)) yield
    const r = rng(seedOf(p.id)), left = [...users], ended = ends?.get(p.id), end = ended ?? now, soon = (at: number) => { if (ended === undefined) wait(at) }
    const someone = () => left.splice(Math.floor(r() * left.length), 1)[0]
    for (let i = 0, n = 3 + Math.floor(r() * 4), at = p.createdAt + 2 * MIN; i < n; i++, at += (4 + 90 * r() * i) * MIN) {
      const user = someone()
      if (user && at <= end) out.likes.push({ postId: p.id, user, at })
      soon(at)
    }
    const user = someone()
    if (user && p.createdAt + 5 * MIN <= end) out.comments.push({ id: `~${p.id}`, postId: p.id, author: user, text: SAID[Math.floor(r() * SAID.length)]!, createdAt: p.createdAt + 5 * MIN })
    const fan = fans.splice(Math.floor(r() * fans.length), 1)[0]
    if (p.createdAt + 8 * MIN <= end) follow(fan, p.createdAt + 8 * MIN)
    // A record on one of the sample tracks is answered: by a driver of that class there, in their own lap driven
    // a little quicker. Never on a track the user added: a record there is theirs.
    const at = p.createdAt + 12 * MIN
    for (const min of [5, 8, 12]) soon(p.createdAt + min * MIN)
    const g = groupOf(p), rival = g.sample[Math.floor(r() * g.sample.length)]
    for (let q; (q = g.came[g.i]) && q.createdAt < at; g.i++) {
      if (!g.first || q.lapTimeS < g.first.lapTimeS) { g.second = g.first; g.first = q } else if (!g.second || q.lapTimeS < g.second.lapTimeS) g.second = q
    }
    const other = g.first === p ? g.second : g.first
    if (rival && at <= end && !(other && other.lapTimeS <= p.lapTimeS)) {
      const lapTimeS = Math.round(p.lapTimeS * (0.995 + 0.003 * r()) * 1000) / 1000, trace = paced(rival.trace, lapTimeS / rival.trace.t[rival.trace.t.length - 1]!)
      const answer: LapPost = { ...rival, id: `s-${p.id}`, createdAt: at, lapTimeS, trace, sectorsS: sectorsOf(trace), caption: 'Had to answer that one.',
        likeCount: 3 + Math.floor(r() * 20), commentCount: 0, likedByMe: false, honour: undefined, media: undefined, session: undefined }
      out.laps.push(answer)
      let i = g.i
      while (i < g.came.length && inTime(g.came[i]!, answer) < 0) i++
      g.came.splice(i, 0, answer)
    }
  }
  yield
  const threads = threadsOn(sample), laps = new Map([...sample, ...mine].map((p) => [p.id, p]))
  for (const c of [...threads, ...(wrote.length ? answersTo(wrote, laps, [...out.comments, ...threads], sample, users) : [])]) { out.comments.push(c); wait(c.createdAt) }
  const by = <T,>(all: T[], when: (x: T) => number) => all.filter((x) => when(x) <= now)
  return { likes: by(out.likes, (x) => x.at), comments: by(out.comments, (x) => x.createdAt), follows: by(out.follows, (x) => x.at), laps: by(out.laps, (x) => x.createdAt), next: out.next }
}

/** Where `me` is named (WEB-117), and since when. */
export interface NamedIn { postId: string; commentId?: string; at: number }

/** Everything others did about `me`, newest first, on the laps they may see (`posts`). `sample`: who is an invented driver; `quiet`: who is
 *  muted, and is heard on one's own laps alone. One comment is one item: on my lap, or else an answer to me, or else a mention. */
export function itemsOf(me: string, posts: readonly LapPost[], comments: readonly Comment[], likes: readonly Liked[], follows: readonly Followed[], sample: (u: User) => boolean, named: readonly NamedIn[], quiet: (id: string) => boolean): ActivityItem[] {
  const mine = new Map(posts.filter((p) => p.author.id === me).map((p) => [p.id, p])), out: ActivityItem[] = []
  const lap = (p: LapPost) => ({ id: p.id, trackName: p.track.name, vehicleClass: p.vehicleClass, lapTimeS: p.lapTimeS })
  const add = (kind: ActivityItem['kind'], key: string, who: User, at: number, more: Partial<ActivityItem> = {}) => out.push({ id: `${kind}:${key}`, kind, who, at, sample: sample(who), ...more })
  for (const l of likes) if (mine.has(l.postId) && l.user.id !== me) add('like', `${l.postId}:${l.user.id}`, l.user, l.at, { lap: lap(mine.get(l.postId)!) })
  const seen = new Map(posts.map((p) => [p.id, p])), said = new Map(comments.map((c) => [c.id, c])), told = new Set<string>()
  for (const c of comments) {
    const p = seen.get(c.postId), kind = mine.has(c.postId) ? 'comment' : c.replyTo && said.get(c.replyTo)?.author.id === me ? 'reply' : null
    if (!p || !kind || c.author.id === me || (kind === 'reply' && quiet(c.author.id))) continue
    told.add(c.id)
    add(kind, c.id, c.author, c.createdAt, { lap: lap(p), text: c.text })
  }
  for (const n of named) {
    const p = seen.get(n.postId), c = n.commentId === undefined ? p && { id: p.id, author: p.author, text: p.caption } : said.get(n.commentId)
    if (p && c && c.author.id !== me && !told.has(c.id) && !quiet(c.author.id)) add('mention', c.id, c.author, n.at, { lap: lap(p), text: c.text })
  }
  for (const f of follows) add('follow', f.user.id, f.user, f.at)
  for (const steps of honoursOf(posts).book.values()) {
    steps.forEach((s, i) => {
      const by = steps[i - 1]?.lap
      if (by && s.lap.author.id === me && by.author.id !== me) add('beaten', s.lap.id, by.author, by.createdAt, { lap: lap(mine.get(s.lap.id)!), by: { id: by.id, lapTimeS: by.lapTimeS }, ...levelFor(by, s.lap) })
    })
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
}
