// 9 "Where is the time?" (community.md §4.9): two laps of the sample drivers, without their names, and where one gains most on the other.
// The week's number picks them, so it is one puzzle for everybody. Collection: `guesses`, one a reader and week.
import { askCompare } from '../../compare/ask'
import { LEVEL_S, type CompareAnswer, partLevel } from '../../compare/types'
import { api } from '../../social/api'
import { SocialError, type LapPost, type LapRef, type LapTelemetry } from '../../social/contracts'
import { ranked } from '../../social/maths'
import { rng } from '../../social/synthetic'
import { reader, visible, type Reader } from '../reader'
import { collection } from '../store'
import type { Puzzle, PuzzleGuess } from '../types'

const WEEK_MS = 7 * 864e5, FIRST = Date.UTC(2026, 10, 30)
/** Weeks since the first Monday, UTC. */
export const thisWeek = (now = Date.now()): number => Math.floor((now - FIRST) / WEEK_MS)
export const weekFrom = (week: number): number => FIRST + week * WEEK_MS

interface Guessed extends PuzzleGuess { id: string; by: string; week: number; /** The laps it was about. */ a: string; b: string }
const guesses = collection<Guessed>('guesses')

interface Pair { week: number; a: LapPost; b: LapPost; la: LapTelemetry; lb: LapTelemetry; w: CompareAnswer; quicker: 'a' | 'b'; totalMs: number; corner: number; ms: number; gains: { n: number; ms: number; level: number }[] }

async function look(week: number, a: LapPost, b: LapPost, r: Reader): Promise<Pair | null> {
  const [la, lb] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id)]), w = await askCompare({ laps: [la, lb], ref: 0, outline: r.track(a.track.id)!.outline })
  // Of the quicker lap, against the other.
  const lead = Math.round((lb.t.at(-1)! - la.t.at(-1)!) * 1000), aWins = lead > 0, totalMs = Math.abs(lead)
  const gains = w.corners.map((c) => { const [ma, mb] = w.parts[c.part]!.ms as [number, number]; return { n: c.n, ms: aWins ? mb - ma : ma - mb, level: partLevel(w.parts[c.part]!) } }), [top, next] = [...gains].sort((p, q) => q.ms - p.ms)
  if (!top || !next || totalMs < LEVEL_S * 1000 || top.ms < top.level || top.ms - next.ms < Math.max(top.level, next.level)) return null   // the corner to find stands out from the second
  return { week, a, b, la, lb, w, quicker: aWins ? 'a' : 'b', totalMs, corner: top.n, ms: top.ms, gains }
}

const found = new Map<string, Promise<Pair>>()
async function pairOf(week: number, r: Reader): Promise<Pair> {
  if (!Number.isInteger(week) || week < 0 || week > thisWeek()) throw new SocialError('not-found', 'There is no puzzle for that week.')
  const pool = r.posts.filter((p) => r.sample(p.author.id) && ranked(p) && visible(r, { by: p.author.id, laps: [p.id] }, 'page')).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  const key = `${week} ${pool.map((p) => p.id).join(' ')}`
  let p = found.get(key)
  if (!p) {
    p = pick(week, pool, r)
    found.set(key, p)
    p.catch(() => found.delete(key))
  }
  return p
}
async function pick(week: number, pool: LapPost[], r: Reader): Promise<Pair> {
  const like = (a: LapPost, b: LapPost) => a.track.id === b.track.id && a.vehicleClass === b.vehicleClass && a.conditions === b.conditions && a.author.id !== b.author.id
  // Near each other: with seconds between them there is nothing to look for.
  const pairs = pool.flatMap((a, i) => pool.slice(i + 1).filter((b) => like(a, b) && Math.abs(a.lapTimeS - b.lapTimeS) < 0.04 * a.lapTimeS).map((b) => [a, b] as const))
  const dice = rng(217 + week)
  for (let left = pairs.map((x) => ({ x, k: dice() })).sort((p, q) => p.k - q.k); left.length; left = left.slice(1)) {
    const [a, b] = left[0]!.x, p = dice() < 0.5 ? await look(week, a, b, r) : await look(week, b, a, r)
    if (p) return p
  }
  throw new SocialError('not-found', 'No two laps make a puzzle this week.')
}

/** What the other sample drivers guess: the more a corner gives, the more of them name it. Each their own, always the same. */
function others(p: Pair, r: Reader): Guessed[] {
  const worth = p.gains.map((g) => Math.max(8, g.ms) ** 1.5), sum = worth.reduce((a, b) => a + b, 0)
  return r.people.filter((u) => r.sample(u.id) && u.id !== p.a.author.id && u.id !== p.b.author.id && !r.blocked(u.id)).map((u) => {
    const dice = rng(p.week * 7919 + Math.floor(u.avatarSeed % 1e6)), right = dice() < 0.74
    let at = dice() * sum, i = 0
    while (i < worth.length - 1 && (at -= worth[i]!) > 0) i++
    return { id: u.id, by: u.id, week: p.week, a: p.a.id, b: p.b.id, quicker: right ? p.quicker : p.quicker === 'a' ? 'b' : 'a', corner: p.gains[i]!.n }
  })
}

const refOf = ({ id, author, lapTimeS, createdAt }: LapPost): LapRef => ({ id, author, lapTimeS, createdAt })
const idOf = (week: number) => `w${week}`
function said(p: Pair, r: Reader, mine: Guessed | undefined): Puzzle {
  const { w } = p, out: Puzzle = { id: idOf(p.week), week: p.week, track: p.a.track, vehicleClass: p.a.vehicleClass, a: w.laps[0]!.lap, b: w.laps[1]!.lap,
    corners: w.corners.map(({ n, enter, apex, exit }) => ({ n, enter, apex, exit })) }
  if (!mine) return out
  const all = [...others(p, r), mine], byCorner: Record<number, number> = {}
  for (const g of all) byCorner[g.corner] = (byCorner[g.corner] ?? 0) + 1
  const through = w.corners.find((c) => c.n === p.corner)!.laps as [CompareAnswer['corners'][0]['laps'][0], CompareAnswer['corners'][0]['laps'][0]]
  return { ...out, mine: { quicker: mine.quicker, corner: mine.corner }, guesses: { right: all.filter((g) => g.quicker === p.quicker && g.corner === p.corner).length, of: all.length, byCorner },
    answer: { quicker: p.quicker, corner: p.corner, ms: p.ms, laps: [refOf(p.a), refOf(p.b)], gains: p.gains, through, totalMs: p.totalMs, parts: w.parts } }
}
/** The reader's guess of a week; one about laps that are not the puzzle's any more counts for nothing. */
const mineOf = async (r: Reader, p: Pair): Promise<Guessed | undefined> => {
  const g = await guesses.get(`${r.id} ${idOf(p.week)}`)
  return g && g.a === p.a.id && g.b === p.b.id ? g : undefined
}

/** Without a week: this one's. */
export async function puzzle(week = thisWeek()): Promise<Puzzle> {
  const r = await reader(), p = await pairOf(week, r)
  return said(p, r, await mineOf(r, p))
}
/** The first guess stands. Nobody has to be signed in: it is this browser's own. */
export async function guess(id: string, g: PuzzleGuess): Promise<Puzzle> {
  const r = await reader(), p = await pairOf(Number(id.slice(1)), r)
  if ((g.quicker !== 'a' && g.quicker !== 'b') || !p.gains.some((c) => c.n === g.corner)) throw new SocialError('invalid', 'Pick a lap and a corner.')
  const now = await guesses.change(`${r.id} ${id}`, (was) => (was && was.a === p.a.id && was.b === p.b.id ? was : { id: `${r.id} ${id}`, by: r.id, week: p.week, a: p.a.id, b: p.b.id, quicker: g.quicker, corner: g.corner }))
  return said(p, r, now)
}
/** The weeks there have been, the newest first, and how the reader did: null, not guessed. */
export async function puzzleWeeks(): Promise<{ week: number; done: boolean }[]> {
  const r = await reader(), had = new Set((await guesses.list()).filter((g) => g.by === r.id).map((g) => g.week))
  return Array.from({ length: Math.max(0, thisWeek() + 1) }, (_, i) => thisWeek() - i).slice(0, 12).map((week) => ({ week, done: had.has(week) }))
}
