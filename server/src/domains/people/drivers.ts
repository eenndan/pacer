// The drivers somebody looks after (SRV-97.9): a list of their own, kept as a tie (`mine`), told to nobody, them included. A block takes it away like a following; closing either account does so by itself.
import { MINE_MAX, type MyBest, type MyDriver } from '../../../../web/src/community/types'
import type { User, VehicleClass } from '../../../../web/src/social/contracts'
import { mayNot, need, no, type Ctx } from '../../ctx'
import { peopleOf } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { inSight, seesLap } from '../../see'
import { and, list, sql, Sql } from '../../sql'
import type { Table } from '../table'
import { someone } from './ties'

interface Best { who: string; cls: VehicleClass; track: string; name: string; now: string | null; was: string | null }
interface Lap { id: string; s: number; at: number; level: number | null }
const WEEK = 7 * 864e5

/** Who is on the reader's list, in the order they were put there. `ties.to_id` by its whole name: inside `inSight` a bare one is another table's. */
const idsOf = async (c: Ctx): Promise<string[]> => (c.me ? (await c.all<{ id: string }>(sql`SELECT ties.to_id AS id FROM ties WHERE ties.kind = 'mine' AND ties.by_id = ${c.who} AND ${inSight(c, new Sql('ties.to_id', []))} ORDER BY ties.at, ties.to_id`)).map((t) => t.id) : [])

export const drivers = {
  /** Them alone, for a way to the list. */
  myPeople: async (c): Promise<User[]> => { const ids = await idsOf(c), all = await peopleOf(c, ids); return ids.flatMap((id) => all.get(id) ?? []) },
  /** Each with their quickest lap at every track, as this reader may see laps, and what it was a week ago. */
  myDrivers: async (c): Promise<MyDriver[]> => {
    const ids = await idsOf(c)
    if (!ids.length) return []
    // By its own index, named: left to choose, the store went through the board of every track, 957,445 rows for thirty drivers. Where they drove, by the index alone, and then of each the first by time: not all laps of thirty drivers. None out of files, nor of the demo; of two alike the earlier.
    const first = (more: Sql | false = false): Sql => sql`(SELECT l.id FROM laps l INDEXED BY laps_own WHERE ${and(sql`l.author_id = g.author_id AND l.track_id = g.track_id AND l.vehicle_class = g.vehicle_class AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0`, more, seesLap(c))} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1)`
    const [people, all] = await Promise.all([peopleOf(c, ids), c.all<Best>(sql`SELECT g.author_id AS who, g.vehicle_class AS cls, g.track_id AS track, t.name, ${first()} AS now, ${first(sql`l.created_at < ${c.now - WEEK}`)} AS was
      FROM (SELECT DISTINCT author_id, track_id, vehicle_class FROM laps INDEXED BY laps_own WHERE author_id IN ${list(ids)} AND gone_at IS NULL AND kept_by IS NULL AND demo = 0) g JOIN tracks t ON t.id = g.track_id`)])
    const laps = new Map((await c.all<Lap>(sql`SELECT id, lap_time_s AS s, created_at AS at, level_s AS level FROM laps WHERE id IN ${list(new Set(all.flatMap((b) => [b.now, b.was].flatMap((x) => x ?? []))))}`)).map((l) => [l.id, { id: l.id, lapTimeS: l.s, createdAt: l.at, ...(l.level ? { levelS: l.level } : {}) }]))
    return ids.flatMap((id): MyDriver[] => { const user = people.get(id); return user ? [{ user, bests: all.flatMap((b): MyBest[] => { const lap = b.who === id && laps.get(b.now ?? ''), was = laps.get(b.was ?? ''); return lap ? [{ track: { id: b.track, name: b.name }, vehicleClass: b.cls, lap, ...(was ? { was } : {}) }] : [] }) }] : [] })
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
