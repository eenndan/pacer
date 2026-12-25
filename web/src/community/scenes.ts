// What the sample drivers do in the community (WEB-204, community.md §6). Pure and seeded: from the moment, the laps there are and what the user
// did, each scene (one file in scenes/) says what has happened by now. A reload gives the same answer, nothing shows before its time, nothing of
// it is kept. A scene names laps by id and holds no figure: words with figures come from facts.ts, worked out from the two laps themselves.
import type { LapPost, User } from '../social/contracts'
import { ranked } from '../social/maths'
import { fromStart, sampleNow } from '../social/sampleEpoch'
import { rng } from '../social/synthetic'
import { visible, type Reader, type Seen } from './reader'
import { collection, touch } from './store'

export const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR

export interface SceneWorld {
  now: number
  /** When this browser first looked at the community: what is addressed to the user begins then. */
  since: number
  /** The sample drivers. */
  people: readonly User[]
  /** Their public laps that were there from the start, newest first: what is made of these stays as it is. */
  laps: readonly LapPost[]
  /** Those that came since, newest first: held ones that are out (WEB-331), and answers to the user's own (reactions.ts). A scene takes them as of a moment (`lapsBy`), or what it said would change. */
  later: readonly LapPost[]
  /** The user's own laps that they can see, newest first; a demo lap or a friend's file is not among them. */
  mine: readonly LapPost[]
  me: User | null
}
/** All that were out at that moment. */
export const lapsBy = (w: SceneWorld, at: number): LapPost[] => [...w.later.filter((p) => p.createdAt <= at), ...w.laps]
/** Who was next quicker than this lap of the user's when it was shared, or else answered it since. */
export const aheadOf = (w: SceneWorld, p: LapPost): LapPost | undefined => boards(lapsBy(w, p.createdAt)).get(`${p.track.id}|${p.vehicleClass}`)?.filter((q) => q.lapTimeS < p.lapTimeS).pop() ?? w.later.find((q) => q.id === `s-${p.id}`)
/** One thing done: by whom (a user's id), when. `it`: whatever the feature says. */
export interface Moment<T> { id: string; at: number; by: string; it: T; /** For reader.ts `visible`. */ with?: string[]; laps?: string[] }
/** `acts`: what the user did that is to be answered. All moments, also those to come: `play` holds them back. */
export type Scene<T, A = void> = (w: SceneWorld, acts: A) => Moment<T>[]

const seedOf = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
/** Dice of its own for each thing they are thrown for, so that one more scene changes no other. */
export function dice(name: string): { (): number; int: (from: number, to: number) => number; pick: <T>(a: readonly T[]) => T; some: <T>(a: readonly T[], n: number) => T[] } {
  const r = rng(seedOf(name)), int = (from: number, to: number) => from + Math.floor(r() * (to - from + 1))
  return Object.assign(() => r(), { int, pick: <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!,
    some: <T,>(a: readonly T[], n: number) => { const left = [...a], out: T[] = []; while (left.length && out.length < n) out.push(left.splice(Math.floor(r() * left.length), 1)[0]!); return out } })
}
/** For what is always there, whatever the date: the last start of a round of `period`, and its number. */
export function round(now: number, period: number, offset = 0): { at: number; n: number } {
  const n = Math.floor((now - offset) / period)
  return { at: n * period + offset, n }
}

/** Each driver's best lap in every class at every track, the quickest first, by `track|class`. */
export function boards(laps: readonly LapPost[]): Map<string, LapPost[]> {
  const best = new Map<string, Map<string, LapPost>>()
  for (const p of laps) if (ranked(p)) {
    const k = `${p.track.id}|${p.vehicleClass}`, m = best.get(k) ?? new Map<string, LapPost>(), was = m.get(p.author.id)
    if (!was || p.lapTimeS < was.lapTimeS) m.set(p.author.id, p)
    best.set(k, m)
  }
  return new Map([...best].map(([k, m]) => [k, [...m.values()].sort((a, b) => a.lapTimeS - b.lapTimeS)]))
}
/** Pairs worth a comparison, a the slower: two drivers, one track, one class, the same conditions, 0.15 to 2.5 s apart. In a fixed order. */
export function pairs(laps: readonly LapPost[]): [a: LapPost, b: LapPost][] {
  const out: [LapPost, LapPost][] = []
  for (const row of boards(laps).values()) row.forEach((b, i) => { for (const a of row.slice(i + 1)) { const d = a.lapTimeS - b.lapTimeS; if (a.conditions === b.conditions && d >= 0.15 && d <= 2.5) out.push([a, b]) } })
  return out.sort(([a, b], [c, d]) => (`${a.id} ${b.id}` < `${c.id} ${d.id}` ? -1 : 1))
}

// ---- playing one -----------------------------------------------------------------------------------------

const notes = collection<{ id: string; at: number }>('~first')
let first: Promise<number> | null = null
const since = (): Promise<number> => (first ??= notes.change('first', (was) => was ?? { id: 'first', at: Date.now() }).then((r) => r!.at, () => Date.now()))

export async function worldOf(r: Reader): Promise<SceneWorld> {
  const people = r.people.filter((u) => r.sample(u.id))
  const all = r.posts.filter((p) => r.sample(p.author.id) && ranked(p))
  return { now: Date.now(), since: await since(), people, laps: all.filter(fromStart), later: all.filter((p) => !fromStart(p)), mine: r.posts.filter((p) => p.author.id === r.id && ranked(p)), me: r.me }
}
/** With `?social-scale=0` nobody has shared anything, so nobody has done anything either. */
export async function play<T, A = void>(r: Reader, scene: Scene<T, A>, acts: A, where: 'list' | 'page' = 'list'): Promise<Moment<T>[]> {
  const w = await worldOf(r)
  if (!w.laps.length) return []
  const all = scene(w, acts), now = sampleNow()
  soonest(Math.min(...all.flatMap((m) => (m.at > now ? [m.at] : []))))
  return all.filter((m) => m.at <= now && visible(r, m satisfies Seen, where)).sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
}

let next = Infinity, timer: ReturnType<typeof setTimeout> | undefined
/** Pages ask again (use.ts) when something is about to have happened. */
export function soonest(at: number): void {
  if (!(at < next)) return
  next = at
  clearTimeout(timer)
  timer = setTimeout(() => { next = Infinity; touch('~scenes') }, Math.min(2 ** 31 - 1, Math.max(250, at - Date.now() + 50)))
}
