// 9 "Where is the time?" (community.md §4.9). Collection: `guesses`.
import type { LapPost, LapRef } from '../../social/contracts'
import { factsOf, type Facts } from '../facts'
import { lapsOf, lost, reader, signedIn, type Reader } from '../reader'
import { worldOf } from '../scenes'
import { candidates, guessesOf } from '../scenes/puzzle.scene'
import { collection } from '../store'
import { no } from '../text'
import type { Puzzle, PuzzleGuess } from '../types'

interface Kept extends PuzzleGuess { id: string; by: string; of: string; at: number }
const kept = collection<Kept>('guesses')
/** For useLive. */
export const PUZZLES = ['guesses']
const WEEK0 = Date.UTC(2026, 10, 30), WEEK = 7 * 864e5
/** Weeks since the first Monday, UTC. */
export const thisWeek = (now = Date.now()): number => Math.floor((now - WEEK0) / WEEK)

const ref = ({ id, author, lapTimeS, createdAt }: LapPost): LapRef => ({ id, author, lapTimeS, createdAt })
/** The first pair whose top corner is at least 0.05 s clear of the second. */
async function pick(r: Reader, week: number): Promise<{ a: LapPost; b: LapPost; f: Facts; right: PuzzleGuess }> {
  const w = await worldOf(r)
  for (const [x, y] of candidates(w.laps, week)) {
    const laps = await lapsOf([x.id, y.id], r), a = laps.get(x.id), b = laps.get(y.id)
    if (!a || !b) continue
    const slow = a.lapTimeS > b.lapTimeS ? a : b, f = await factsOf(slow, slow === a ? b : a), [top, second] = f.lost
    if (top && top.dMs - (second?.dMs ?? 0) >= 50) return { a, b, f, right: { quicker: slow === a ? 'b' : 'a', corner: top.n } }
  }
  throw lost('A puzzle for that week')
}
/** Without a week: this one's. The two are unnamed, and `answer` and `guesses` absent, until the reader has guessed. */
export async function puzzle(week = thisWeek()): Promise<Puzzle> {
  if (!(week >= 0) || week > thisWeek()) throw lost('That puzzle')
  const r = await reader(), id = `pz-${week}`, { a, b, f, right } = await pick(r, week), mine = await kept.get(`${r.id}|${id}`), corners = f.corners.map(({ n, enter, apex, exit }) => ({ n, enter, apex, exit }))
  const base: Puzzle = { id, week, track: a.track, vehicleClass: a.vehicleClass, a: a.trace, b: b.trace, corners }
  if (!mine) return base
  const all = [...guessesOf((await worldOf(r)).people.filter((u) => u.id !== a.author.id && u.id !== b.author.id), week, right, corners.map((c) => c.n)), mine], byCorner: Record<number, number> = {}
  for (const g of all) byCorner[g.corner] = (byCorner[g.corner] ?? 0) + 1
  return { ...base, mine: { quicker: mine.quicker, corner: mine.corner }, guesses: { right: all.filter((g) => g.quicker === right.quicker && g.corner === right.corner).length, of: all.length, byCorner }, answer: { ...right, ms: f.lost[0]!.dMs, laps: [ref(a), ref(b)] } }
}
/** Once. */
export async function guess(id: string, g: PuzzleGuess): Promise<Puzzle> {
  const r = await reader(), week = Number(/^pz-(\d+)$/.exec(id)?.[1] ?? NaN), key = `${r.id}|${id}`, p = await puzzle(week)
  signedIn(r)
  if (!p.corners.some((c) => c.n === g.corner)) throw no('Choose a corner.')
  await kept.change(key, (was) => was ?? { id: key, by: r.id, of: id, quicker: g.quicker, corner: g.corner, at: Date.now() })
  return puzzle(week)
}
