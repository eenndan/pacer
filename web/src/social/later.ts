// The sample's laps that are held back (WEB-331): two or three a day for four weeks after the first look, so that tomorrow has something new, and
// then no more: nothing is shown twice as new. Which laps they are is fixed; only the clock says how many are out. Fetched once the first is due.
import { threadsOn } from '../community/scenes/threads'
import type { Comment, LapPost } from './contracts'
import { rankLaps } from './maths'
import { settled, writeClock, type Clock } from './sampleEpoch'
import { HOMES, ROUNDS, rng, toldOf, type Told, type World } from './synthetic'

const DAYS = 28, HOUR = 36e5
/** When in a day of 24 h from the first look; a day of two has no middle one. The first is not before sampleEpoch.ts FIRST. */
const HOURS = [[4, 8], [11, 14], [17, 21]] as const
/** After `from`, ms, in order. */
export const PLAN: readonly number[] = (() => {
  const r = rng(331), out: number[] = []
  for (let d = 0; d < DAYS; d++) { const two = r() < 0.5; HOURS.forEach(([a, b], i) => { const at = a + (b - a) * r(); if (!two || i !== 1) out.push(Math.round((24 * d + at) * HOUR)) }) }
  return out
})()
export const outAt = ({ from, early }: Pick<Clock, 'from' | 'early'>, i: number): number => {
  const at = from + PLAN[i]!, was = early?.find(([n, then]) => i < n && at > then)
  return was ? was[1] - was[0] + i : at   // one after another, just before it
}
const outBy = (k: Clock, now: number): number => { let n = 0; while (n < PLAN.length && outAt(k, n) <= now) n++; return n }

/** Each once; the other laps say nothing. */
const WORDS: readonly ((l: Told) => string)[] = [
  () => 'Same corner, third plan. This one I keep.',
  (l) => `${l.top} km/h at the end of the straight, and a very long breath.`,
  () => 'Looked further ahead. That was all I changed.',
  () => 'Borrowed gloves, own line.',
  (l) => `The ${l.quick} sector finally feels like mine.`,
  () => 'First out, nobody in the way.',
  () => 'Tell me where you would brake.',
  (l) => `Slowest point: ${l.min} km/h. I want five more there.`,
  () => 'Quiet morning, loud kart.',
  () => 'I stopped fighting the wheel and it stopped fighting me.',
  (l) => `All that work and the ${l.third} sector still gives it back.`,
  () => 'Not pretty. Counts anyway.',
  () => 'New chain, no other excuses left.',
  () => 'Short session. Long smile.',
  (l) => `From ${l.top} to ${l.min} km/h in one press. Most of the time.`,
  () => 'Went in slower on purpose. Try it.',
  () => 'Somebody waved from the fence. Hello back.',
  () => 'The last corner and I are talking again.',
  (l) => `If I could do the ${l.quick} sector three times, I would.`,
  () => 'Gloves off, notes written, back on Saturday.',
  () => 'One clean one is enough for today.',
  () => 'Same kart, same tyres, another head.',
  (l) => `${l.min} km/h there. Any slower and I would be parked.`,
  () => 'Put yours beside it. I am curious.',
  () => 'Rolled out of the throttle earlier. Felt wrong, was right.',
  () => 'Nobody talks to me before the second coffee. This was before.',
  (l) => `${l.top} km/h is what this gearing has. It is not much. It is enough.`,
  () => 'The kerb is a friend if you ask first.',
  () => 'Two hands, one line, no drama.',
  () => 'I know where the next bit is. Not today.',
]
const DAMP: readonly ((l: Told) => string)[] = [
  () => 'Dark patches all over. Drove around what I could see.',
  (l) => `${l.min} km/h in the slowest one, and that was brave.`,
  () => 'Steam coming off everything, me included.',
  () => 'No grip, no hurry, no spin.',
]

/** The laps that are out, and what is said under them. */
export class Later {
  readonly laps: LapPost[] = []
  /** Also those to come. */
  readonly said: Comment[] = []
  /** When the next one comes out. */
  next = Infinity
  private readonly made: Generator<LapPost, void>
  private readonly w: World
  private readonly clock: Clock
  constructor(w: World, clock: Clock) { this.w = w; this.clock = clock; this.made = this.make() }
  /** Lets out what is due, and answers with it, the newest last. */
  upTo(now: number): LapPost[] {
    const fresh: LapPost[] = []
    for (let i = this.laps.length; i < PLAN.length && outAt(this.clock, i) <= now; i++) { const p = this.made.next().value!; this.laps.push(p); fresh.push(p) }
    this.next = this.laps.length < PLAN.length ? outAt(this.clock, this.laps.length) : Infinity
    return fresh
  }
  private *make(): Generator<LapPost, void> {
    const { w } = this, r = rng(332), n = w.users.length, all = [...w.posts]
    let deck: number[] = [], dry = 0, damp = 0, last = -1
    const kits = new Map<string, LapPost['setup']>(w.posts.map((p) => [p.author.id, p.setup]))
    for (let i = 0; i < PLAN.length; i++) {
      // Everybody in turn, in another order each time, and nobody twice in a row.
      if (!deck.length) { deck = w.users.map((_, k) => k); for (let k = n - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [deck[k], deck[j]] = [deck[j]!, deck[k]!] } if (deck[n - 1] === last) deck.reverse() }
      const d = deck.pop()!, cls = w.users[d]!.vehicleClass!, at = outAt(this.clock, i), rounds = ROUNDS[cls]!, id = `s${9001 + i}`, lapSeed = 331_000 + i, wet = r()
      last = d
      let q = r() < 0.4 ? HOMES[d]! : rounds[Math.floor(r() * rounds.length)]!, p: LapPost
      if (i % 11 === 5) {
        // Now and then a record falls: at the track where this driver is nearest to somebody else's, by a little and clearly.
        const near = rounds.flatMap((t) => { const rows = rankLaps(all.filter((x) => x.track.id === w.tracks[t]!.id), cls), own = rows.find((x) => x.post.author.id === w.users[d]!.id); return own && own.rank > 1 ? [{ t, gap: own.gapS, best: rows[0]!.post.lapTimeS }] : [] }).sort((a, b) => a.gap - b.gap)[0]
        q = near?.t ?? q
        let form = 0.985
        do p = w.lap(id, d, q, 'Dry', (form += 0.0015), rng(lapSeed), at); while (near && p.lapTimeS > near.best - 0.09 && form < 1.06)
      } else {
        const dryHere = w.tracks[q]!.id === 'lantern-yard' || wet < 0.84
        p = w.lap(id, d, q, dryHere ? 'Dry' : 'Damp', 0.968 + 0.028 * r(), rng(lapSeed), at)
      }
      const told = toldOf(p.trace, p.sectorsS), speaks = r() < 0.6, kit = kits.get(p.author.id)
      p.caption = speaks ? (p.conditions === 'Dry' ? WORDS[dry++] : DAMP[damp++])?.(told) ?? '' : ''
      p.likeCount = 2 + Math.floor(r() ** 2 * 30)
      if (kit) p.setup = kit
      // Under every other one somebody asks, and is answered, over the hours after it.
      if (i % 2 === 0) this.said.push(...threadsOn(all, [p], i >> 1))
      all.push(p)
      yield p
    }
  }
}

/** A restored backup brings the days its owner had already seen (backup.ts): what they liked, saved or wrote about is to be there. */
export function joinClock(theirs: Clock, ours: Clock, now: number): void {
  // A browser just opened for it takes the file's days over; one that has been in use keeps its own, and what the file had seen joins them.
  const fresh = !ours.held && now - ours.from < 864e5, is = fresh ? { ...settled({ ...theirs, held: false }, now), held: true } : ours, other = fresh ? ours : theirs, n = outBy(other, other.high)
  writeClock(n > outBy(is, Math.max(now, is.high)) ? { ...is, early: [...is.early ?? [], [n, now]] } : is)
}
/** What a file says of it, if that holds. */
export function readClock(v: unknown): Clock | null {
  const k = v as Clock | null, sound = (x: unknown): x is number => typeof x === 'number' && x > 0 && x < 8e15
  if (!k || typeof k !== 'object' || !sound(k.at) || !sound(k.from) || !sound(k.high) || k.from < k.at) return null
  const early = Array.isArray(k.early) ? k.early.filter((e): e is [number, number] => Array.isArray(e) && e.length === 2 && Number.isInteger(e[0]) && e[0] > 0 && e[0] <= PLAN.length && sound(e[1])).slice(0, 20) : []
  return { at: k.at, from: k.from, high: k.high, ...(early.length ? { early } : {}) }
}
