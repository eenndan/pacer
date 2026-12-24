// What sample drivers say and drop at places of laps (WEB-219), as `trickle` does it (social/reactions.ts): pure, seeded, the same after a
// reload, nothing before its time. Every figure in a text is read off the laps' own traces here, never typed by hand.
import type { Comment, LapPost, LapTrace, User } from '../../social/contracts'
import { rng } from '../../social/synthetic'
import type { PlaceReaction, Reaction } from '../types'

const MIN = 60_000, SEC = 1000
export const seedOf = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

// ---- figures ---------------------------------------------------------------------------------------------

const kmh = (v: number) => Math.round(v * 3.6)
/** Two laps are never quite at one fraction at one corner: the slowest within so many metres of it is compared. */
const NEAR_M = 40
const stepOf = (t: LapTrace) => t.lengthM / (t.speed.length - 1)
function slowest(t: LapTrace, i: number): number {
  const w = Math.round(NEAR_M / stepOf(t)), to = Math.min(t.speed.length - 1, i + w)
  let at = Math.max(0, i - w)
  for (let k = at; k <= to; k++) if (t.speed[k]! < t.speed[at]!) at = k
  return at
}
/** The local slowest points, slowest first, each at least 60 m from the others: the corners, as the lap itself has them. */
export function slowPoints(t: LapTrace): number[] {
  const n = t.speed.length, w = Math.max(2, Math.round(30 / stepOf(t))), out: number[] = []
  for (let i = w; i < n - w; i++) {
    let low = true
    for (let k = i - w; low && k <= i + w; k++) if (t.speed[k]! < t.speed[i]! || (k < i && t.speed[k] === t.speed[i])) low = false
    if (low) out.push(i)
  }
  return out.sort((a, b) => t.speed[a]! - t.speed[b]!)
}
/** How far before `i` the speed was last at its peak: from there on it falls, but for less than a GPS can tell. */
function lift(t: LapTrace, i: number): number {
  let top = i
  for (let k = i - 1; k >= 0; k--) {
    if (t.speed[k]! > t.speed[top]!) top = k
    else if (t.speed[top]! - t.speed[k]! > 0.5) break
  }
  return Math.round((i - top) * stepOf(t))
}
const fastest = (t: LapTrace) => { let at = 0; for (let k = 1; k < t.speed.length - 5; k++) if (t.speed[k]! > t.speed[at]!) at = k; return at }
const metresOf = (t: LapTrace, i: number) => Math.round(i * stepOf(t) * 10) / 10

// ---- threads on the sample laps --------------------------------------------------------------------------

const THREADS = 10
const made = new WeakMap<readonly LapPost[], Comment[]>()
/** Two or three pinned threads on each of ten laps: the ones Home opens with. The first question of each is answered by its driver. */
export function threadsOn(sample: readonly LapPost[]): Comment[] {
  const had = made.get(sample)
  if (had) return had
  const out: Comment[] = [], newest = [...sample].sort((a, b) => b.createdAt - a.createdAt)
  let laps = 0
  for (const p of newest) {
    if (laps === THREADS) break
    const { trace: t, author: driver } = p, corners = slowPoints(t), r = rng(seedOf(`places ${p.id}`))
    if (corners.length < 2) continue
    // Whoever asks has driven here: their own quickest lap of the class, else of any.
    const best = new Map<string, LapPost>()
    for (const q of sample) if (q.track.id === p.track.id && q.author.id !== driver.id) { const had = best.get(q.author.id); if (!had || (q.vehicleClass === p.vehicleClass) > (had.vehicleClass === p.vehicleClass) || (q.vehicleClass === had.vehicleClass && q.lapTimeS < had.lapTimeS)) best.set(q.author.id, q) }
    const rivals = [...best.values()].sort((a, b) => Number(b.vehicleClass === p.vehicleClass) - Number(a.vehicleClass === p.vehicleClass) || (a.id < b.id ? -1 : 1))
    if (!rivals.length) continue
    laps++
    let n = 0
    const say = (author: User, text: string, min: number, more: Partial<Comment> = {}) => { const c: Comment = { id: `~q.${p.id}.${n++}`, postId: p.id, author, text, createdAt: p.createdAt + Math.round(min * MIN), ...more }; out.push(c); return c }
    const i = corners[0]!, asker = rivals[Math.floor(r() * rivals.length)]!, here = kmh(t.speed[i]!), there = kmh(asker.trace.speed[slowest(asker.trace, i)]!), same = asker.vehicleClass === p.vehicleClass
    const vs = same ? { vs: asker.id } : {}
    const q1 = say(asker.author, here > there + 1 ? `You still carry ${here} km/h at the slowest point, I am down to ${there}. What do you do differently here?`
      : there > here + 1 ? `I get ${there} km/h through here and you ${here}, and you still look tidier. Is it the exit?`
        : `${here} km/h at the slowest point, and I have the same. So where do you find the rest of the time?`, 9 + 20 * r(), { atM: metresOf(t, i), answered: true, ...vs })
    const d = lift(t, i), how = [`My speed starts to fall ${d} m before the slowest point, and I wait with the throttle until the kart is straight.`, `Patience. From my top speed before it to the slowest point it is ${d} m, all in one go.`, `I begin to slow ${d} m before the slowest point. Earlier than it feels right, to be honest.`]
    say(driver, how[laps % 3]!, 40 + 30 * r(), { replyTo: q1.id })
    if (r() < 0.6) say(asker.author, ['Trying that next time out. Thanks!', 'Makes sense. I turn in too early then.', 'Saved. I will report back.'][laps % 3]!, 78 + 30 * r(), { replyTo: q1.id })
    const f = fastest(t), fan = rivals.find((q) => q !== asker), other = fan && kmh(fan.trace.maxSpeed)
    if (fan) {
      const q2 = say(fan.author, [`${kmh(t.maxSpeed)} km/h here, your quickest place. Mine is ${other}. What do you use as a marker?`, `This is your top speed, ${kmh(t.maxSpeed)} km/h. I see ${other} on mine. When do you lift?`][laps % 2]!, 60 + 90 * r(), { atM: metresOf(t, f) })
      if (r() < 0.5) say(driver, `I count from the line. My speed is highest ${Math.round(metresOf(t, f))} m after it, and then I am off the throttle.`, 190 + 60 * r(), { replyTo: q2.id })
    }
    const third = rivals.find((q) => q !== asker && q !== fan), j = corners[1 + Math.floor(r() * Math.min(3, corners.length - 1))]!
    if (third && r() < 0.75) {
      const back = Math.round(12 / stepOf(t)), a = Math.max(0, j - 2 * back), b = Math.min(t.speed.length - 1, j + 2 * back)
      say(third.author, [`One movement all the way: in at ${kmh(t.speed[a]!)}, ${kmh(t.speed[j]!)} at the slowest, out at ${kmh(t.speed[b]!)}. Lovely.`, `Look at this bit. ${kmh(t.speed[a]!)} in, ${kmh(t.speed[j]!)} at the slowest and ${kmh(t.speed[b]!)} on the way out.`][laps % 2]!, 150 + 200 * r(), { atM: metresOf(t, a), toM: metresOf(t, b) })
    }
  }
  made.set(sample, out)
  return out
}

// ---- answers to what the reader wrote ----------------------------------------------------------------------

export interface Wrote { id: string; postId: string; text: string; createdAt: number; atM?: number; replyTo?: string }
const ASKS = /\?|\b(why|how|where|what|when)\b/i

/** A sample driver answers what `me` wrote, 20 to 120 s after it: the lap's driver, whoever is named or was answered; once a comment, and twice a thread at most. */
export function answersTo(wrote: readonly Wrote[], laps: ReadonlyMap<string, LapPost>, before: readonly Comment[], sample: readonly LapPost[], users: readonly User[]): Comment[] {
  const out: Comment[] = [], said = new Map(before.map((c) => [c.id, c])), inThread = new Map<string, number>()
  for (const c of [...wrote].sort((a, b) => a.createdAt - b.createdAt)) {
    const p = laps.get(c.postId)
    if (!p) continue
    const top = c.replyTo ?? c.id, r = rng(seedOf(`answer ${c.id}`)), n = inThread.get(top) ?? 0
    if (n >= 2) continue
    const named = users.find((u) => new RegExp(`(^|[^\\w@.])@${u.handle}(?!\\w)`, 'i').test(c.text)), theirs = users.some((u) => u.id === p.author.id)
    const there = sample.filter((q) => q.track.id === p.track.id), other = there.length ? there[Math.floor(r() * there.length)]!.author : users[Math.floor(r() * users.length)]
    const thread = c.replyTo ? said.get(c.replyTo)?.author : undefined, who = named ?? (thread && users.find((u) => u.id === thread.id)) ?? (c.replyTo ? undefined : theirs ? p.author : other)
    if (!who) continue
    inThread.set(top, n + 1)
    out.push({ id: `~a.${c.id}`, postId: c.postId, author: who, createdAt: c.createdAt + Math.round((20 + 100 * r()) * SEC), replyTo: top, text: answer(c, said.get(top)?.atM ?? c.atM, p, who, there, r) })
  }
  return out
}
function answer(c: Wrote, atM: number | undefined, p: LapPost, who: User, there: readonly LapPost[], r: () => number): string {
  const pick = (all: string[]) => all[Math.floor(r() * all.length)]!
  // The answerer's own quickest lap there: what they can speak of.
  const own = p.author.id === who.id ? p : there.filter((q) => q.author.id === who.id).sort((a, b) => a.lapTimeS - b.lapTimeS)[0]
  if (atM === undefined || !own?.trace) return ASKS.test(c.text) ? pick(['Good question. Pin it to a corner and I can be more exact.', own ? `On my ${own.lapTimeS.toFixed(3)} it was the slow corners that decided it.` : 'Mostly by going slower in and earlier out.'])
    : pick(['Thanks! See you out there.', 'Cheers. Still time left in it.', 'Appreciated. Yours next?'])
  const t = own.trace, f = Math.min(1, atM / p.track.lengthM), at = Math.round(f * (t.speed.length - 1)), i = slowest(t, at), mine = p.id === own.id ? '' : 'On my lap '
  const v = kmh(t.speed[i]!), d = lift(t, i), low = (s: string) => (mine ? mine + s : s[0]!.toUpperCase() + s.slice(1))
  return ASKS.test(c.text)
    ? d >= 8 ? pick([low(`the speed falls for ${d} m before this, down to ${v} km/h. After that it is all patience.`), low(`it is ${v} km/h at the slowest around here, and I start to slow ${d} m earlier.`)]) : low(`it never drops under ${v} km/h around here. I try not to lift at all.`)
    : pick([`Thanks. ${low(`it is ${v} km/h at the slowest around here.`)}`, `You noticed! ${low(`it is ${v} km/h at the slowest around here, and it felt slower.`)}`])
}

// ---- reactions ---------------------------------------------------------------------------------------------

/** 6 to 14 on a sample lap, near its slowest and quickest places; on the reader's own lap (`since`: from when others saw it) one after another over the
 *  first half hour. `next`: when there will be another. */
export function reactionsOn(p: LapPost, users: readonly User[], now: number, since?: number): { list: PlaceReaction[]; next: number } {
  const t = p.trace, r = rng(seedOf(`react ${p.id}`)), corners = slowPoints(t), others = users.filter((u) => u.id !== p.author.id), list: PlaceReaction[] = []
  let next = Infinity, at = since ?? p.createdAt
  if (!others.length || !t) return { list, next }
  const n = since === undefined ? 6 + Math.floor(r() * 9) : 5 + Math.floor(r() * 5), left = [...others], best = kmh(t.maxSpeed)
  for (let k = 0; k < n && left.length; k++) {
    const user = left.splice(Math.floor(r() * left.length), 1)[0]!, quick = !corners.length || r() < 0.3
    const i = quick ? fastest(t) : corners[Math.floor(r() ** 1.7 * Math.min(4, corners.length))]!, off = (r() - 0.5) * 34
    const what: Reaction = quick ? (best > 90 || r() < 0.6 ? 'fire' : 'late') : (['clean', 'how', 'fire', 'late', 'clean', 'ouch'] as const)[Math.floor(r() * 6)]!
    at += since === undefined ? (2 + 50 * r()) * MIN : (0.4 + 4 * r() * (k + 1)) * MIN
    const one = { atM: Math.round(Math.min(t.lengthM, Math.max(0, metresOf(t, i) + off)) * 10) / 10, what, user: { id: user.id, handle: user.handle, name: user.name }, at: Math.round(at), sample: true }
    if (at <= now) list.push(one)
    else next = Math.min(next, at)
  }
  return { list: list.sort((a, b) => a.atM - b.atM), next }
}
