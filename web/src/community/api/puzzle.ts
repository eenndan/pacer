// 9 "Where is the time?" (community.md §4.9): two laps of the sample drivers, without their names, and where one gains most on the other.
// One a day (WEB-330; it was one a week): the day's number picks them out of the laps there were when it began, so it is one puzzle for everybody, but
// for a pair the reader has guessed before. Collection: `guesses`, one a reader and day; its `week` is the day.
import { lapMs } from '../../compare/say'
import { askCompare } from '../../compare/ask'
import { type CompareAnswer, partLevel } from '../../compare/types'
import { api } from '../../social/api'
import { SocialError, type LapPost, type LapTelemetry } from '../../social/contracts'
import { ranked, refOf } from '../../social/maths'
import { rng } from '../../social/synthetic'
import { reader, visible, type Reader } from '../reader'
import { collection } from '../store'
import type { Puzzle, PuzzleGuess } from '../types'

const DAY_MS = 864e5, FIRST = Date.UTC(2026, 10, 30), DAYS = 7
/** Days since the first, UTC. */
export const today = (now = Date.now()): number => Math.floor((now - FIRST) / DAY_MS)
export const dayFrom = (day: number): number => FIRST + day * DAY_MS

interface Guessed { quicker: 'a' | 'b'; /** 0: none was asked. */ corner: number; id: string; by: string; week: number; /** The laps it was about. */ a: string; b: string }
const guesses = collection<Guessed>('guesses')

interface Pair { day: number; a: LapPost; b: LapPost; la: LapTelemetry; lb: LapTelemetry; w: CompareAnswer; quicker: 'a' | 'b'; totalMs: number; corner: number; ms: number; gains: { n: number; ms: number; level: number }[] }

async function look(day: number, a: LapPost, b: LapPost, r: Reader): Promise<Pair | null> {
  const [la, lb] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id)]), w = await askCompare({ laps: [la, lb], ref: 0, outline: r.track(a.track.id)!.outline })
  // Of the quicker lap, against the other.
  const lead = Math.round((lb.t.at(-1)! - la.t.at(-1)!) * 1000), aWins = lead > 0, totalMs = Math.abs(lead)
  const gains = w.corners.map((c) => { const [ma, mb] = w.parts[c.part]!.ms as [number, number]; return { n: c.n, ms: aWins ? mb - ma : ma - mb, level: partLevel(w.parts[c.part]!) } }), [top, next] = [...gains].sort((p, q) => q.ms - p.ms)
  if (!top || !next || totalMs < lapMs(w) || top.ms < top.level || top.ms - next.ms < Math.max(top.level, next.level)) return null   // the corner to find stands out from the second
  return { day, a, b, la, lb, w, quicker: aWins ? 'a' : 'b', totalMs, corner: top.n, ms: top.ms, gains }
}

const idOf = (day: number) => `d${day}`, two = (a: string, b: string) => [a, b].sort().join(' ')
const found = new Map<string, Promise<Pair>>()
/** `mine`: the reader's guess of that day. Its laps are the puzzle's for as long as they are there, whatever has been shared since. */
async function pairOf(day: number, r: Reader, mine: Guessed | undefined): Promise<Pair> {
  if (!Number.isInteger(day) || day < 0 || day > today()) throw new SocialError('not-found', 'There is no puzzle for that day.')
  const own = mine && there(r, mine) ? mine : undefined, may = r.posts.filter((p) => r.sample(p.author.id) && ranked(p) && visible(r, { by: p.author.id, laps: [p.id] })).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  const had = own ? new Set<string>() : new Set((await guesses.list()).filter((g) => g.by === r.id && g.id !== `${r.id} ${idOf(day)}`).map((g) => two(g.a, g.b)))
  const key = own ? `${day} ${own.a} ${own.b}` : `${day} ${may.map((p) => p.id).join(' ')} ${[...had].join('|')}`
  let p = found.get(key)
  if (!p) {
    p = own ? look(day, r.lap(own.a)!, r.lap(own.b)!, r).then((x) => x ?? pick(day, may, had, r)) : pick(day, may, had, r)
    found.set(key, p)
    p.catch(() => found.delete(key))
  }
  return p
}
const there = (r: Reader, g: Guessed): boolean => [g.a, g.b].every((id) => { const p = r.lap(id); return !!p && visible(r, { by: p.author.id, laps: [id] }, 'page') })
async function pick(day: number, may: LapPost[], had: ReadonlySet<string>, r: Reader): Promise<Pair> {
  const like = (a: LapPost, b: LapPost) => a.track.id === b.track.id && a.vehicleClass === b.vehicleClass && a.conditions === b.conditions && a.author.id !== b.author.id
  // Near each other: with seconds between them there is nothing to look for.
  const pairsOf = (pool: LapPost[]) => pool.flatMap((a, i) => pool.slice(i + 1).filter((b) => like(a, b) && Math.abs(a.lapTimeS - b.lapTimeS) < 0.04 * a.lapTimeS && !had.has(two(a.id, b.id))).map((b) => [a, b] as const))
  // A lap shared in the course of the day does not change its puzzle.
  const before = pairsOf(may.filter((p) => p.createdAt < dayFrom(day))), pairs = before.length ? before : pairsOf(may), dice = rng(330 + day)
  for (let left = pairs.map((x) => ({ x, k: dice() })).sort((p, q) => p.k - q.k); left.length; left = left.slice(1)) {
    const [a, b] = left[0]!.x, p = dice() < 0.5 ? await look(day, a, b, r) : await look(day, b, a, r)
    if (p) return p
  }
  throw new SocialError('not-found', 'No two laps make a puzzle today.')
}

/** What the other sample drivers guess: the more a corner gives, the more of them name it. Each their own, always the same. */
function others(p: Pair, r: Reader): Guessed[] {
  const worth = p.gains.map((g) => Math.max(8, g.ms) ** 1.5), sum = worth.reduce((a, b) => a + b, 0)
  return r.people.filter((u) => r.sample(u.id) && u.id !== p.a.author.id && u.id !== p.b.author.id && !r.blocked(u.id)).map((u) => {
    const dice = rng(p.day * 7919 + Math.floor(u.avatarSeed % 1e6)), right = dice() < 0.74
    let at = dice() * sum, i = 0
    while (i < worth.length - 1 && (at -= worth[i]!) > 0) i++
    return { id: u.id, by: u.id, week: p.day, a: p.a.id, b: p.b.id, quicker: right ? p.quicker : p.quicker === 'a' ? 'b' : 'a', corner: p.gains[i]!.n }
  })
}

function said(p: Pair, r: Reader, mine: Guessed | undefined): Puzzle {
  const { w } = p, out: Puzzle = { id: idOf(p.day), day: p.day, track: p.a.track, vehicleClass: p.a.vehicleClass, a: w.laps[0]!.lap, b: w.laps[1]!.lap,
    corners: w.corners.map(({ n, enter, apex, exit }) => ({ n, enter, apex, exit })) }
  if (!mine) return out
  const all = [...others(p, r), mine], byCorner: Record<number, number> = {}, lap = all.filter((g) => g.quicker === p.quicker)
  for (const g of all) if (g.corner) byCorner[g.corner] = (byCorner[g.corner] ?? 0) + 1
  const through = w.corners.find((c) => c.n === p.corner)!.laps as [CompareAnswer['corners'][0]['laps'][0], CompareAnswer['corners'][0]['laps'][0]]
  return { ...out, mine: { quicker: mine.quicker, ...(mine.corner ? { corner: mine.corner } : {}) }, guesses: { right: lap.filter((g) => g.corner === p.corner).length, quicker: lap.length, of: all.length, byCorner },
    answer: { quicker: p.quicker, corner: p.corner, ms: p.ms, laps: [refOf(p.a), refOf(p.b)], gains: p.gains, through, totalMs: p.totalMs, parts: w.parts } }
}
const kept = (r: Reader, day: number) => guesses.get(`${r.id} ${idOf(day)}`)
/** One about laps that are not the puzzle's any more counts for nothing. */
const about = (p: Pair, g: Guessed | undefined | null): Guessed | undefined => (g && g.a === p.a.id && g.b === p.b.id ? g : undefined)

/** Whether that day's is still to be guessed. */
export async function waiting(day = today()): Promise<boolean> {
  const r = await reader(), g = await kept(r, day)
  return !g || !there(r, g)
}
/** Without a day: today's. */
export async function puzzle(day = today()): Promise<Puzzle> {
  const r = await reader(), g = await kept(r, day) ?? undefined, p = await pairOf(day, r, g)
  return said(p, r, about(p, g))
}
/** The first guess stands. Nobody has to be signed in: it is this browser's own. */
export async function guess(id: string, g: PuzzleGuess): Promise<Puzzle> {
  const r = await reader(), day = Number(id.slice(1)), p = await pairOf(day, r, await kept(r, day) ?? undefined)
  if ((g.quicker !== 'a' && g.quicker !== 'b') || (g.corner !== undefined && !p.gains.some((c) => c.n === g.corner))) throw new SocialError('invalid', 'Pick a lap and a corner.')
  const now = await guesses.change(`${r.id} ${id}`, (was) => about(p, was) ?? { id: `${r.id} ${id}`, by: r.id, week: day, a: p.a.id, b: p.b.id, quicker: g.quicker, corner: g.corner ?? 0 })
  return said(p, r, now)
}
/** The last days, the newest first, and which of them the reader has guessed. */
export async function puzzleDays(): Promise<{ day: number; done: boolean }[]> {
  const r = await reader(), had = new Set((await guesses.list()).filter((g) => g.by === r.id).map((g) => g.id))
  return Array.from({ length: Math.min(DAYS, today() + 1) }, (_, i) => today() - i).map((day) => ({ day, done: had.has(`${r.id} ${idOf(day)}`) }))
}
