// The drivers somebody looks after (SRV-97.9): a list of their own, kept as a tie (`mine`), told to nobody, them included. A block takes it away like a following; closing either account does so by itself.
import { shift } from '../../clock'
import { MINE_MAX, type MyBest, type MyDriver, type MyTold } from '../../../../web/src/community/types'
import type { Conditions, User, VehicleClass } from '../../../../web/src/social/contracts'
import { mayNot, need, no, type Ctx } from '../../ctx'
import { peopleOf } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { ASKS, inSight, seesAsk, seesLap, shownOf } from '../../see'
import { and, list, sql, Sql } from '../../sql'
import type { Table } from '../table'
import { someone } from './ties'

interface Best { who: string; cls: VehicleClass; track: string; name: string; id: string; s: number; at: number; weather: Conditions; level: number | null; open: number | null }
/** A quarter of an hour: every clock in the world is off by a whole number of these, so no two days of anybody's calendar are in one. Of six hours each, Berlin's late evening and the hour after midnight were. */
const QUARTER = 15 * 6e4

interface Said { id: string; at: number; first: number; lap: string; who: string; track: string; cls: VehicleClass; began: number; dry: Conditions; since: string | null; other: Conditions | null; notes: string; summary: string }
/** Of several notes it is not known here which is of the first corner. The reader's own words. */
const wordsOf = (t: Said): string => { const all = JSON.parse(t.notes) as { kind: string; text: string }[]; return ((all.length === 1 && all[0]!.kind === 'try' && all[0]!.text) || t.summary).replace(/^(?:@\S+\s+)+/, '').slice(0, 240) }
/** What the reader told each of these last, two corners of every track and class, each once and against the lap it was named for first, and the lap that came of it: driven since where the day is known (half a day off: the day is the driver's own), which is asked here so
 *  that the day itself is not told. And whom they reviewed at all, also where the lap is out of their sight now: of nobody it is said that they never did, who did. */
async function toldOf(c: Ctx, ids: readonly string[]): Promise<{ by: Map<string, MyTold[]>; ever: Map<string, Record<string, number>> }> {
  const came = (weather: Sql): Sql => sql`l.author_id = x.who AND l.track_id = x.track AND l.vehicle_class = x.cls AND ${weather} AND l.created_at > x.began AND (l.drove_on IS NULL OR l.drove_on >= date(x.began / 1000 + ${shift(c)}, 'unixepoch')) AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND l.id <> x.lap AND ${seesLap(c)}`
  const since = (weather: Sql, what: Sql): Sql => sql`(SELECT ${what} FROM laps l WHERE ${came(weather)} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1)`
  const [all, ever] = await Promise.all([
    c.all<Said>(sql`SELECT x.*, ${since(sql`l.conditions = x.dry`, new Sql('l.id', []))} AS since, ${since(sql`l.conditions <> x.dry`, new Sql('l.conditions', []))} AS other FROM (SELECT y.*, ROW_NUMBER() OVER (PARTITION BY who, track, cls ORDER BY at DESC, id) AS n FROM (SELECT v.id, v.at, v.first, v.notes, v.summary, k.by_id AS who, l.track_id AS track, l.vehicle_class AS cls, FIRST_VALUE(l.id) OVER told AS lap, FIRST_VALUE(l.conditions) OVER told AS dry, FIRST_VALUE(v.at) OVER told AS began,
      ROW_NUMBER() OVER (PARTITION BY k.by_id, l.track_id, l.vehicle_class, v.first ORDER BY v.at DESC, v.id) AS again FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE ${and(sql`v.by_id = ${c.who}`, sql`k.by_id IN ${list(ids)}`, sql`v.gone_at IS NULL`, shownOf(c, 'v'), seesAsk(c))} WINDOW told AS (PARTITION BY k.by_id, l.track_id, l.vehicle_class, v.first ORDER BY v.at, v.id)) y WHERE y.again = 1) x WHERE x.n <= 2 ORDER BY x.at DESC, x.id`),
    c.all<{ who: string; place: string | null; at: number }>(sql`SELECT k.by_id AS who, l.track_id || ' ' || l.vehicle_class AS place, MAX(v.at) AS at FROM reviews v JOIN review_asks k ON k.id = v.ask_id LEFT JOIN laps l ON l.id = k.lap_id WHERE v.by_id = ${c.who} AND v.gone_at IS NULL GROUP BY 1, 2`),
  ])
  const by = new Map<string, MyTold[]>()
  for (const t of all) by.set(t.who, [...by.get(t.who) ?? [], { id: t.id, at: t.at, first: t.first, lap: t.lap, from: t.began, weather: t.dry, track: t.track, vehicleClass: t.cls, ...(t.since ? { since: t.since } : t.other ? { other: t.other } : {}), words: wordsOf(t) }])
  const spoke = new Map<string, Record<string, number>>(); for (const e of ever) spoke.set(e.who, { ...spoke.get(e.who), ...(e.place ? { [e.place]: e.at } : {}) })
  return { by, ever: spoke }
}
/** Who is on the reader's list, in the order they were put there. `ties.to_id` by its whole name: inside `inSight` a bare one is another table's. */
const idsOf = async (c: Ctx): Promise<string[]> => (c.me ? (await c.all<{ id: string }>(sql`SELECT ties.to_id AS id FROM ties WHERE ties.kind = 'mine' AND ties.by_id = ${c.who} AND ${inSight(c, new Sql('ties.to_id', []))} ORDER BY ties.at, ties.to_id`)).map((t) => t.id) : [])

export const drivers = {
  /** Them alone, for a way to the list. */
  myPeople: async (c): Promise<User[]> => { const ids = await idsOf(c), all = await peopleOf(c, ids); return ids.flatMap((id) => all.get(id) ?? []) },
  /** Each with the days they drove, at every track, as this reader may see laps: of a quarter of an hour and one weather the quickest. The page makes days of them, by its own calendar. */
  myDrivers: async (c): Promise<MyDriver[]> => {
    const ids = await idsOf(c)
    if (!ids.length) return []
    // By its own index, named: left to choose, the store went through the board of every track, 957,445 rows for thirty drivers. None out of files, nor of the demo. SQLite takes the other columns from the row that has the MIN; and a number that is bound comes as a real one, so the quarter is cut to a whole one.
    const [people, told, shut, all] = await Promise.all([peopleOf(c, ids), toldOf(c, ids), c.all<{ id: string }>(sql`SELECT u.id FROM users u WHERE u.id IN ${list(ids)} AND (u.comments_for = 'nobody' OR (u.comments_for = 'followers' AND NOT EXISTS (SELECT 1 FROM ties t WHERE t.kind = 'follow' AND t.by_id = ${c.who} AND t.to_id = u.id)))`) /* as every lap of theirs says (dress.ts) */, c.all<Best>(sql`SELECT l.author_id AS who, l.vehicle_class AS cls, l.track_id AS track, t.name, l.id, MIN(l.lap_time_s) AS s, l.created_at AS at, l.conditions AS weather, l.level_s AS level, l.open_ms AS open
      FROM laps l INDEXED BY laps_own JOIN tracks t ON t.id = l.track_id WHERE l.author_id IN ${list(ids)} AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND ${seesLap(c)} GROUP BY l.author_id, l.track_id, l.vehicle_class, l.conditions, CAST(l.created_at / ${QUARTER} AS INTEGER) ORDER BY at`)])
    const by = new Map<string, Map<string, MyBest>>()
    for (const l of all) {
      const mine = by.get(l.who) ?? new Map<string, MyBest>(), key = `${l.track} ${l.cls}`, b = mine.get(key) ?? { track: { id: l.track, name: l.name }, vehicleClass: l.cls, laps: [] }
      b.laps.push({ id: l.id, lapTimeS: l.s, createdAt: l.at, conditions: l.weather, ...(l.level ? { levelS: l.level } : {}), ...(l.open ? { openMs: l.open } : {}) })
      by.set(l.who, mine.set(key, b))
    }
    return ids.flatMap((id): MyDriver[] => { const user = people.get(id); return user ? [{ user, bests: [...by.get(id)?.values() ?? []], ...(told.by.has(id) ? { told: told.by.get(id)! } : {}), reviewed: told.ever.has(id), ...(Object.keys(told.ever.get(id) ?? {}).length ? { spoke: told.ever.get(id)! } : {}), ...(shut.some((u) => u.id === id) ? { closed: true as const } : {}) }] : [] })
  },
  keepDriver: async (c, handle: unknown, on?: unknown): Promise<void> => {
    const me = need(c).id, u = await someone(c, handle), yes = on === undefined || on === null ? true : on
    if (typeof yes !== 'boolean') throw no('That could not be read.')
    if (u.id === me) throw no("You can't be on your own list.")
    if (yes && (await c.one(sql`SELECT 1 FROM ties WHERE kind = 'block' AND by_id = ${me} AND to_id = ${u.id}`))) throw mayNot(`You blocked ${u.name}: unblock them first.`)
    await limit(c, 'tie', 300, 36e5)
    if (!yes) await c.run(sql`DELETE FROM ties WHERE kind = 'mine' AND by_id = ${me} AND to_id = ${u.id}`)
    else {
      await c.run(sql`INSERT INTO ties (kind, by_id, to_id, at) SELECT 'mine', ${me}, ${u.id}, ${c.now} WHERE ${inSight(c, sql`${u.id}`)} AND (SELECT COUNT(*) FROM ties t JOIN users r ON r.id = t.to_id WHERE t.kind = 'mine' AND t.by_id = ${me} AND r.banned_at IS NULL) < ${MINE_MAX} ON CONFLICT DO NOTHING`)
      if (!(await c.one(sql`SELECT 1 FROM ties WHERE kind = 'mine' AND by_id = ${me} AND to_id = ${u.id}`))) throw no(`${MINE_MAX} drivers at most: take one off first.`)
    }
    tell(c, [me], { names: ['my-drivers'] })
  },
} satisfies Table
