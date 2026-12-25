// What happened around the user's own laps (WEB-105). What a reader is told of it is items.ts's. `trickle` is
// this browser's stand-in for other people: the sample drivers react to a shared lap over the minutes and days
// after it. The same lap gets the same reactions at the same moments, and none is there before its time.

import type { Comment, LapPost, LapTrace, User } from './contracts'
import type { Wrote, answersTo } from '../community/scenes/answers'
import { seedOf, threadsOn } from '../community/scenes/threads'
import { sectorsOf } from './maths'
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
 *  that they could no longer see it (WEB-111); `sample` are the sample laps there from the start, `later` those that came out since, which choose nobody anew (WEB-331), `answers` who answers what was written, `wrote` what the user said on any (WEB-219: it is answered). */
export function* trickle(mine: readonly LapPost[], sample: readonly LapPost[], users: readonly User[], now: number, ends?: ReadonlyMap<string, number>, wrote: readonly Wrote[] = [], later: { laps: readonly LapPost[]; said: readonly Comment[] } = { laps: [], said: [] }, answers?: typeof answersTo | null): Generator<void, Reactions> {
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
  for (const p of [...later.laps, ...all]) groupOf(p).came.push(p)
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
  const threads = [...threadsOn(sample), ...later.said], laps = new Map([...sample, ...later.laps, ...mine].map((p) => [p.id, p]))
  for (const c of [...threads, ...(answers ? answers(wrote, laps, [...out.comments, ...threads], sample, users) : [])]) { out.comments.push(c); wait(c.createdAt) }
  const by = <T,>(all: T[], when: (x: T) => number) => all.filter((x) => when(x) <= now)
  return { likes: by(out.likes, (x) => x.at), comments: by(out.comments, (x) => x.createdAt), follows: by(out.follows, (x) => x.at), laps: by(out.laps, (x) => x.createdAt), next: out.next }
}

/** Where `me` is named (WEB-117), and since when. */
export interface NamedIn { postId: string; commentId?: string; at: number }
