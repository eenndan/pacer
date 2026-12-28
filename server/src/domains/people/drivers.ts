// The drivers somebody looks after (SRV-97.9): a list of their own, kept as a tie (`mine`), told to nobody, them included. A block takes it away like a following; closing either account does so by itself.
import { MINE_MAX, type MyBest, type MyDriver } from '../../../../web/src/community/types'
import type { Conditions, User, VehicleClass } from '../../../../web/src/social/contracts'
import { mayNot, need, no, type Ctx } from '../../ctx'
import { peopleOf } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { inSight, seesLap } from '../../see'
import { list, sql, Sql } from '../../sql'
import type { Table } from '../table'
import { someone } from './ties'

interface Best { who: string; cls: VehicleClass; track: string; name: string; id: string; s: number; at: number; weather: Conditions; level: number | null; open: number | null }
/** A quarter of an hour: every clock in the world is off by a whole number of these, so no two days of anybody's calendar are in one. Of six hours each, Berlin's late evening and the hour after midnight were. */
const QUARTER = 15 * 6e4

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
    const [people, all] = await Promise.all([peopleOf(c, ids), c.all<Best>(sql`SELECT l.author_id AS who, l.vehicle_class AS cls, l.track_id AS track, t.name, l.id, MIN(l.lap_time_s) AS s, l.created_at AS at, l.conditions AS weather, l.level_s AS level, l.open_ms AS open
      FROM laps l INDEXED BY laps_own JOIN tracks t ON t.id = l.track_id WHERE l.author_id IN ${list(ids)} AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND ${seesLap(c)} GROUP BY l.author_id, l.track_id, l.vehicle_class, l.conditions, CAST(l.created_at / ${QUARTER} AS INTEGER) ORDER BY at`)])
    const by = new Map<string, Map<string, MyBest>>()
    for (const l of all) {
      const mine = by.get(l.who) ?? new Map<string, MyBest>(), key = `${l.track} ${l.cls}`, b = mine.get(key) ?? { track: { id: l.track, name: l.name }, vehicleClass: l.cls, laps: [] }
      b.laps.push({ id: l.id, lapTimeS: l.s, createdAt: l.at, conditions: l.weather, ...(l.level ? { levelS: l.level } : {}), ...(l.open ? { openMs: l.open } : {}) })
      by.set(l.who, mine.set(key, b))
    }
    return ids.flatMap((id): MyDriver[] => { const user = people.get(id); return user ? [{ user, bests: [...by.get(id)?.values() ?? []] }] : [] })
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
