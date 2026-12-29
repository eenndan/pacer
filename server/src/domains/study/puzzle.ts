// "Where is the time?": the day's two laps (web/src/community/api/puzzle.ts), here out of the public laps of everybody, the same for everybody. It is worked
// out once, at the first ask or by the clean-up, and kept with its answer; a reader gets the answer after their guess.
import { type CompareAnswer, partLevel } from '../../../../web/src/compare/types'
import { slotLevel } from '../../../../web/src/compare/level'
import type { Puzzle } from '../../../../web/src/community/types'
import type { LapTrace, VehicleClass } from '../../../../web/src/social/contracts'
import { rng } from '../../../../web/src/social/synthetic'
import { Ctx, lost, need, no } from '../../ctx'
import { refs } from '../../dress'
import { ranks } from '../../see'
import { list, sql } from '../../sql'
import type { Table } from '../table'
import { comparedHere } from './compared'
import { idIn, only } from './typed'

const DAY_MS = 864e5, FIRST = Date.UTC(2026, 10, 30), DAYS = 7
/** The laps it is chosen among, how many pairs of them are looked at, and when a day without a pair is looked at again. Of the sample's pairs one in three makes a puzzle: with ten
 *  looks two days in sixty had none (SRV-77). It is looked for once a day, and three looks are enough on most. */
const POOL = 600, LOOKS = 40, AGAIN_MS = 36e5
const today = (now: number): number => Math.floor((now - FIRST) / DAY_MS), dayFrom = (day: number): number => FIRST + day * DAY_MS
type Data = Pick<Puzzle, 'a' | 'b' | 'corners'> & { answer: Omit<NonNullable<Puzzle['answer']>, 'laps'> }
interface Row { day: number; a_id: string; b_id: string; data: string }
const none = () => { const e = lost(); return Object.assign(e, { message: 'No two laps make a puzzle today.' }) }

const slim = ({ lengthM, t, speed, x, y, minSpeed, maxSpeed }: LapTrace): LapTrace => { const r = (v: number[], by: number) => v.map((n) => Math.round(n * by) / by); return { lengthM, t: r(t, 1e4), speed: r(speed, 1e3), x: r(x, 1e3), y: r(y, 1e3), minSpeed, maxSpeed } }
function made(w: CompareAnswer): Data | null {
  const [a, b] = w.laps.map((l) => slim(l.lap)) as [LapTrace, LapTrace], lead = Math.round((b.t.at(-1)! - a.t.at(-1)!) * 1000), aWins = lead > 0, totalMs = Math.abs(lead)
  const gains = w.corners.map((k) => { const p = w.parts[k.part]!, [ma, mb] = p.ms as [number, number]; return { n: k.n, ms: aWins ? mb - ma : ma - mb, level: partLevel(p) } }), [top, next] = [...gains].sort((p, q) => q.ms - p.ms)
  // The corner to find stands out from the second.
  if (!top || !next || totalMs < Math.round(1000 * slotLevel(w, 0, 1)) || top.ms < top.level || top.ms - next.ms < Math.max(top.level, next.level)) return null
  const through = w.corners.find((k) => k.n === top.n)!.laps.slice(0, 2) as NonNullable<Data['answer']['through']>
  return { a, b, corners: w.corners.map(({ n, enter, apex, exit }) => ({ n, enter, apex, exit })), answer: { quicker: aWins ? 'a' : 'b', corner: top.n, ms: top.ms, gains, through, totalMs, parts: w.parts } }
}
async function pick(c: Ctx, day: number): Promise<{ a: string; b: string; data: Data } | null> {
  interface Lap { id: string; author_id: string; track_id: string; vehicle_class: string; conditions: string; lap_time_s: number }
  const pool = (before: number) => c.all<Lap>(sql`SELECT l.id, l.author_id, l.track_id, l.vehicle_class, l.conditions, l.lap_time_s FROM laps l JOIN users u ON u.id = l.author_id WHERE ${ranks()} AND u.banned_at IS NULL AND l.created_at < ${before} ORDER BY l.created_at DESC, l.id LIMIT ${POOL}`)
  const two = (a: string, b: string) => [a, b].sort().join(' '), had = new Set((await c.all<Row>(sql`SELECT day, a_id, b_id, '' AS data FROM puzzles WHERE a_id IS NOT NULL ORDER BY day DESC LIMIT 400`)).map((p) => two(p.a_id, p.b_id)))
  // Near each other: with seconds between them there is nothing to look for.
  const pairsOf = (all: Lap[]) => all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.track_id === b.track_id && a.vehicle_class === b.vehicle_class && a.conditions === b.conditions && a.author_id !== b.author_id && Math.abs(a.lap_time_s - b.lap_time_s) < 0.04 * a.lap_time_s && !had.has(two(a.id, b.id))).map((b) => [a.id, b.id] as const))
  // A lap shared in the course of the day does not change its puzzle.
  const before = pairsOf(await pool(dayFrom(day))), pairs = before.length ? before : pairsOf(await pool(c.now + 1)), dice = rng(330 + day)
  for (let k = 0; k < LOOKS && pairs.length; k++) {
    const [p, q] = pairs.splice(Math.floor(dice() * pairs.length), 1)[0]!, [a, b] = dice() < 0.5 ? [p, q] : [q, p], data = await comparedHere(c, a, b).then(made, () => null)
    if (data) return { a, b, data }
  }
  return null
}
const STANDS = sql`(SELECT COUNT(*) FROM laps l WHERE l.id IN (p.a_id, p.b_id) AND ${ranks()}) = 2`
/** One whose laps are not both public any more is another's place: it goes, with what was guessed about it. */
const over = (day = sql`1`) => { const gone = sql`SELECT p.day FROM puzzles p WHERE ${day} AND p.a_id IS NOT NULL AND NOT ${STANDS}`; return [sql`DELETE FROM guesses WHERE day IN (${gone})`, sql`DELETE FROM puzzles WHERE day IN (${gone})`] }
const kept = (c: Ctx, day: number) => c.one<Row>(sql`SELECT p.* FROM puzzles p WHERE p.day = ${day} AND ${STANDS}`)
async function rowOf(c: Ctx, day: unknown): Promise<Row> {
  if (!Number.isInteger(day) || (day as number) < 0 || (day as number) > today(c.now)) throw Object.assign(lost(), { message: 'There is no puzzle for that day.' })
  const d = day as number, was = await kept(c, d)
  if (was) return was
  if (d <= today(c.now) - DAYS) throw Object.assign(lost(), { message: 'There is no puzzle for that day.' })
  await c.batch(over(sql`p.day = ${d}`))
  const empty = await c.one<{ data: string }>(sql`SELECT data FROM puzzles WHERE day = ${d} AND a_id IS NULL`)
  if (empty && (JSON.parse(empty.data) as { at: number }).at > c.now - AGAIN_MS) throw none()
  const p = await pick(c, d)
  // Two who ask at once find the same; the first is kept.
  await c.run(sql`INSERT INTO puzzles (day, a_id, b_id, data) VALUES (${d}, ${p?.a}, ${p?.b}, ${JSON.stringify(p?.data ?? { at: c.now })}) ON CONFLICT (day) DO UPDATE SET a_id = excluded.a_id, b_id = excluded.b_id, data = excluded.data WHERE puzzles.a_id IS NULL`)
  const now = await kept(c, d)
  if (!now) throw none()
  return now
}
/** The two clocks part no further after the first half: how each ends is the question. The page needs a clock to run them by. */
function asked(a: LapTrace, b: LapTrace): [LapTrace, LapTrace] {
  const cut = Math.ceil(a.t.length * 0.55), mean = a.t.map((t, i) => (t + b.t[i]!) / 2), of = (l: LapTrace): LapTrace => ({ ...l, t: l.t.map((t, i) => (i <= cut ? t : Math.round((l.t[cut]! + mean[i]! - mean[cut]!) * 1e4) / 1e4)) })
  return [of(a), of(b)]
}
type Tried = { quicker: 'a' | 'b'; corner: number | null }
/** `tried`: by somebody signed out, for this once. */
async function said(c: Ctx, p: Row, tried?: Tried): Promise<Puzzle> {
  // Whoever may not see one of the two gets none: they are not told why.
  const who = await refs(c, [p.a_id, p.b_id]), laps = [who.get(p.a_id), who.get(p.b_id)]
  if (!laps[0] || !laps[1]) throw none()
  const [lap, own] = await Promise.all([c.one<{ id: string; name: string; country: string; length_m: number; vehicle_class: string }>(sql`SELECT t.id, t.name, t.country, t.length_m, l.vehicle_class FROM laps l JOIN tracks t ON t.id = l.track_id WHERE l.id = ${p.a_id}`),
    c.one<Tried>(sql`SELECT quicker, corner FROM guesses WHERE day = ${p.day} AND user_id = ${c.who}`)]), mine = own ?? tried
  if (!lap) throw none()
  const d = JSON.parse(p.data) as Data, [a, b] = mine ? [d.a, d.b] : asked(d.a, d.b), out: Puzzle = { id: `d${p.day}`, day: p.day, track: { id: lap.id, name: lap.name, country: lap.country, lengthM: lap.length_m }, vehicleClass: lap.vehicle_class as VehicleClass, a, b, corners: d.corners }
  if (!mine) return out
  const all = await c.all<{ quicker: string; corner: number | null; n: number }>(sql`SELECT quicker, corner, COUNT(*) AS n FROM guesses WHERE day = ${p.day} GROUP BY quicker, corner`), sum = (f: (g: typeof all[0]) => boolean) => all.reduce((n, g) => n + (f(g) ? g.n : 0), 0), { quicker, corner } = d.answer
  return { ...out, mine: { quicker: mine.quicker, ...(mine.corner ? { corner: mine.corner } : {}) }, answer: { ...d.answer, laps: [laps[0], laps[1]] },
    guesses: { right: sum((g) => g.quicker === quicker && g.corner === corner), quicker: sum((g) => g.quicker === quicker), of: sum(() => true), byCorner: Object.fromEntries(d.corners.flatMap(({ n }) => { const k = sum((g) => g.corner === n); return k ? [[n, k]] : [] })) } }
}

/** What was guessed, if it is about that day's two. */
function triedIn(p: Row, v: unknown): Tried {
  const g = only(v, 'quicker', 'corner')
  if ((g.quicker !== 'a' && g.quicker !== 'b') || (g.corner !== undefined && !(JSON.parse(p.data) as Data).corners.some((k) => k.n === g.corner))) throw no('Pick a lap and a corner.')
  return { quicker: g.quicker, corner: (g.corner as number | undefined) ?? null }
}
const dayOf = (id: unknown): number | null => (/^d\d{1,6}$/.test(idIn(id)) ? Number((id as string).slice(1)) : null)

export const puzzle = {
  /** Whether that day has one, and it is still to be guessed. */
  waiting: async (c, day: unknown = today(c.now)): Promise<boolean> => (await rowOf(c, day).then(() => true, () => false)) && !(await c.one(sql`SELECT 1 FROM guesses g JOIN puzzles p ON p.day = g.day WHERE g.day = ${typeof day === 'number' ? day : -1} AND g.user_id = ${c.who} AND ${STANDS}`)),
  puzzle: async (c, day: unknown = today(c.now)): Promise<Puzzle> => said(c, await rowOf(c, day)),
  /** The first guess stands. */
  guess: async (c, id: unknown, v: unknown): Promise<Puzzle> => {
    need(c)
    const p = await rowOf(c, dayOf(id))
    await said(c, p)
    const g = triedIn(p, v)
    await c.run(sql`INSERT INTO guesses (day, user_id, quicker, corner, at) SELECT day, ${c.who}, ${g.quicker}, ${g.corner}, ${c.now} FROM puzzles WHERE day = ${p.day} AND a_id = ${p.a_id} AND b_id = ${p.b_id} ON CONFLICT DO NOTHING`)
    return said(c, p)
  },
  /** The same for somebody signed out: told, and kept nowhere, so it counts for nothing. Whoever is signed in guesses, or could look first. */
  answer: async (c, id: unknown, v: unknown): Promise<Puzzle> => {
    if (c.who) throw no('Guess it: you are signed in.')
    const p = await rowOf(c, dayOf(id))
    return said(c, p, triedIn(p, v))
  },
  /** The last days, the newest first, and which of them the reader has guessed. */
  puzzleDays: async (c): Promise<{ day: number; done: boolean }[]> => {
    const now = today(c.now), days = Array.from({ length: Math.min(DAYS, now + 1) }, (_, i) => now - i), had = new Set((await c.all<{ day: number }>(sql`SELECT day FROM guesses WHERE user_id = ${c.who} AND day IN ${list(days)}`)).map((g) => g.day))
    return days.map((day) => ({ day, done: had.has(day) }))
  },
} satisfies Table

/** The lines of a lap that is not public any more are not kept here either; and the day's pair is there before anybody asks. */
export const due = [(c: Ctx) => c.batch(over()), (c: Ctx) => rowOf(c, today(c.now)).catch(() => null)]
