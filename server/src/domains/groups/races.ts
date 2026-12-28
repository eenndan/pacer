// A club's race days (SRV-98, migrations/0110_race.sql). Who made the club writes them; who is in it reads them, from the moment they are to the moment they leave; to anybody else there is none: most of those who stand
// there have no account and were never asked. What a step does is said once, in web/src/clubs/race.ts, for the page does the same with what it could not send yet.
import { DRIVER, RACE, RACE_ID, goodOp, type Race, type RaceHead, type RaceOp } from '../../../../web/src/clubs/race'
import { SocialError, type Conditions, type Page } from '../../../../web/src/social/contracts'
import { plainText } from '../../../../web/src/social/outside'
import { cursorIn, cursorOf, lost, mayNot, need, no, wordIn, type Ctx } from '../../ctx'
import { limit } from '../../limit'
import { tell } from '../../live'
import { inSight } from '../../see'
import { and, sql, Sql } from '../../sql'
import { clubRow, membersOf } from '../groups'
import type { Table } from '../table'

const of = (s: string): Sql => new Sql(s, []), PAGE = 6, HOUR = 36e5
/** So many a club keeps. */
const HOLDS = 1000
interface Row { id: string; club_id: string; at: number; title: string; on_date: string; heats: string; final_at: number | null; by_id: string | null; name: string | null; handle: string | null }
/** In it, or the club has nothing of the kind to show. */
async function member(c: Ctx, id: unknown) { need(c); const k = await clubRow(c, id); if (!k.member) throw mayNot('Join the club first.'); return k }
const rowAt = async (c: Ctx, id: unknown): Promise<Row | null> => c.one<Row>(sql`SELECT r.id, r.club_id, r.at, r.title, r.on_date, r.heats, r.final_at, r.by_id, u.name, u.handle FROM races r LEFT JOIN users u ON u.id = r.by_id WHERE r.id = ${wordIn(id)}`)
/** A race of a club the reader is in; of another it is not said that there is one. */
async function raceAt(c: Ctx, id: unknown): Promise<Row> {
  need(c)
  const r = await rowAt(c, id)
  if (!r || !(await clubRow(c, r.club_id).catch(() => null))?.member) throw lost('That race day')
  return r
}
async function whole(c: Ctx, r: Row): Promise<Race> {
  const [drivers, times] = await Promise.all([
    c.all<{ id: string; kart: string; name: string; u: string | null }>(sql`SELECT d.id, d.kart, d.name, CASE WHEN ${inSight(c, of('d.user_id'))} THEN d.user_id END AS u FROM race_drivers d WHERE d.race_id = ${r.id}`),
    c.all<{ driver_id: string; heat: number; ms: number; at: number; struck_at: number | null; why: string | null }>(sql`SELECT driver_id, heat, ms, at, struck_at, why FROM race_times WHERE race_id = ${r.id}`)])
  return { id: r.id, club: r.club_id, title: r.title, on: r.on_date, heats: JSON.parse(r.heats) as Conditions[], ...(r.final_at ? { final: r.final_at } : {}), ...(r.by_id && r.name ? { by: { id: r.by_id, name: r.name, handle: r.handle! } } : {}), ...(r.by_id === c.who ? { mine: true as const } : {}),
    drivers: drivers.map((d) => ({ id: d.id, kart: d.kart, name: d.name, ...(d.u ? { user: d.u } : {}) })), times: times.map((t) => ({ driver: t.driver_id, heat: t.heat, ms: t.ms, at: t.at, ...(t.struck_at ? { struck: { at: t.struck_at, why: t.why ?? '' } } : {}) })) }
}

/** What some steps of one kind come to in the database, all in one statement. */
function laid(c: Ctx, id: string, k: RaceOp['k'], ops: readonly RaceOp[]): Sql[] {
  const all = JSON.stringify(ops), v = (s: string): Sql => of(`o.value ->> '$.${s}'`), lap = sql`(race_id, driver_id, heat, ms) IN (SELECT ${id}, ${v('driver')}, ${v('heat')}, ${v('ms')} FROM json_each(${all}) o)`
  switch (k) {
    case 'driver': return [sql`INSERT INTO race_drivers (race_id, id, kart, name) SELECT ${id}, ${v('id')}, ${v('kart')}, ${v('name')} FROM json_each(${all}) o WHERE 1 ORDER BY o.key
      ON CONFLICT (race_id, id) DO UPDATE SET kart = excluded.kart, name = excluded.name, user_id = CASE WHEN name = excluded.name THEN user_id END`]
    case 'out': return [sql`DELETE FROM race_drivers WHERE race_id = ${id} AND id IN (SELECT ${v('id')} FROM json_each(${all}) o)`]
    case 'time': return [sql`INSERT INTO race_times (race_id, driver_id, heat, ms, at) SELECT d.race_id, d.id, ${v('heat')}, ${v('ms')}, ${c.now} FROM json_each(${all}) o JOIN race_drivers d ON d.race_id = ${id} AND d.id = ${v('driver')} WHERE 1 ON CONFLICT DO NOTHING`]
    case 'strike': return ops.map((o) => { const x = o as Extract<RaceOp, { k: 'strike' }>; return sql`UPDATE race_times SET struck_at = ${x.why === null ? null : sql`COALESCE(struck_at, ${c.now})`}, why = ${x.why} WHERE race_id = ${id} AND driver_id = ${x.driver} AND heat = ${x.heat} AND ms = ${x.ms}` })
    case 'heat': return ops.map((o) => { const x = o as Extract<RaceOp, { k: 'heat' }>; return sql`UPDATE races SET heats = (SELECT json_group_array(COALESCE(CASE WHEN n = ${x.heat} THEN ${x.is} END, json_extract(heats, '$[' || (n - 1) || ']'), 'Dry')) FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < MAX(${x.heat}, json_array_length(heats))) SELECT n FROM s)) WHERE id = ${id}` })
    case 'day': return ops.map((o) => { const x = o as Extract<RaceOp, { k: 'day' }>; return sql`UPDATE races SET title = ${x.title}, on_date = ${x.on}, heats = (SELECT json_group_array(COALESCE(json_extract(heats, '$[' || (n - 1) || ']'), 'Dry')) FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < MAX(${x.heats}, json_array_length(heats))) SELECT n FROM s)) WHERE id = ${id}` })
    case 'final': return ops.map((o) => sql`UPDATE races SET final_at = ${(o as Extract<RaceOp, { k: 'final' }>).on ? sql`COALESCE(final_at, ${c.now})` : null} WHERE id = ${id}`)
  }
}
const heard = async (c: Ctx, club: string): Promise<void> => tell(c, await membersOf(c, club), { names: ['races'] })

export const races = {
  /** The last ones first. */
  of: async (c, club: unknown, cursor?: unknown): Promise<Page<RaceHead>> => {
    const k = await member(c, club), at = cursorIn(cursor as string, 3), rows = await c.all<Row>(sql`SELECT id, title, on_date, at, final_at FROM races WHERE ${and(sql`club_id = ${k.id}`, at && sql`(on_date, at, id) < (${at[0]}, ${at[1]}, ${at[2]})`)} ORDER BY on_date DESC, at DESC, id DESC LIMIT ${PAGE + 1}`), on = rows.slice(0, PAGE), last = on.at(-1)
    return { items: on.map((r) => ({ id: r.id, title: r.title, on: r.on_date, ...(r.final_at ? { final: r.final_at } : {}) })), next: rows.length > PAGE && last ? cursorOf(last.on_date, last.at, last.id) : null }
  },
  at: async (c, id: unknown): Promise<Race> => whole(c, await raceAt(c, id)),
  /** The steps of who keeps it, in their order; the first of a new one says what day it is. Sent again they change nothing. */
  put: async (c, club: unknown, id: unknown, ops: unknown): Promise<Race> => {
    const k = await member(c, club), me = need(c)
    if (k.made_by !== me.id) throw mayNot('Only who made the club keeps its race days.')
    if (typeof id !== 'string' || !RACE_ID.test(id) || !Array.isArray(ops) || !ops.length || ops.length > RACE.ops || !ops.every(goodOp)) throw no('That could not be read.')
    const clean = (s: string, empty = false): string => { const t = plainText(s).replace(/\s+/g, ' ').trim(); if (!t && !empty) throw no('That could not be read.'); return t }
    const steps = (ops as RaceOp[]).map((o): RaceOp => (o.k === 'driver' ? { ...o, name: clean(o.name, true) } : o.k === 'day' ? { ...o, title: clean(o.title) } : o.k === 'strike' && o.why !== null ? { ...o, why: clean(o.why) } : o))
    await limit(c, 'race', 1200, HOUR)
    const had = await rowAt(c, id), first = steps[0]!
    if (had && had.club_id !== k.id) throw lost('That race day')
    if (!had && first.k !== 'day') throw lost('That race day')
    const make = !had && first.k === 'day' ? [sql`INSERT INTO races (id, club_id, by_id, at, title, on_date, heats) SELECT ${id}, ${k.id}, ${me.id}, ${c.now}, ${first.title}, ${first.on}, '[]' WHERE (SELECT COUNT(*) FROM races WHERE club_id = ${k.id}) < ${HOLDS} ON CONFLICT DO NOTHING`] : []
    // Neighbours of one kind go in one statement, unless they speak of the same driver twice.
    const runs: RaceOp[][] = []
    for (const o of steps) { const run = runs.at(-1), its = (x: RaceOp) => (x.k === 'driver' || x.k === 'out' ? x.id : ''); if (run && run[0]!.k === o.k && !(o.k === 'driver' && run.some((x) => its(x) === o.id))) run.push(o); else runs.push([o]) }
    const names = [...new Set(steps.flatMap((o) => (o.k === 'driver' && o.name ? [o.id] : [])))]
    await c.batch([...make, ...runs.flatMap((run) => laid(c, id, run[0]!.k, run)),
      // Who of the club has that very name, and no other in it has: that is them, unless they stand there already. They can say that it is not.
      ...(names.length ? [sql`UPDATE OR IGNORE race_drivers SET user_id = (SELECT MIN(u.id) FROM club_members m JOIN users u ON u.id = m.user_id WHERE m.club_id = ${k.id} AND m.left_at IS NULL AND u.name = race_drivers.name COLLATE NOCASE HAVING COUNT(*) = 1)
        WHERE race_id = ${id} AND user_id IS NULL AND id IN (SELECT value FROM json_each(${JSON.stringify(names)}))`] : []),
      sql`DELETE FROM race_drivers WHERE race_id = ${id} AND id IN (SELECT id FROM race_drivers WHERE race_id = ${id} ORDER BY id LIMIT -1 OFFSET ${RACE.drivers})`,
      sql`DELETE FROM race_times WHERE race_id = ${id} AND (driver_id, heat, ms) IN (SELECT driver_id, heat, ms FROM race_times WHERE race_id = ${id} ORDER BY at, driver_id, heat, ms LIMIT -1 OFFSET ${RACE.times})`])
    const now = await rowAt(c, id)
    if (!now) throw no('This club has no room for more race days.')
    await heard(c, k.id)
    return whole(c, now)
  },
  /** "That is me", by whoever is in the club, of one that is nobody's yet; `on` false: it is not. Who keeps the race sees it, and can say of anybody that it is not them. */
  me: async (c, id: unknown, driver: unknown, on: unknown): Promise<Race> => {
    const r = await raceAt(c, id), me = need(c)
    if (typeof driver !== 'string' || !DRIVER.test(driver) || typeof on !== 'boolean') throw no('That could not be read.')
    await limit(c, 'race-me', 60, HOUR)
    if (!on) await c.run(sql`UPDATE race_drivers SET user_id = NULL WHERE race_id = ${r.id} AND id = ${driver} AND (user_id = ${me.id} OR ${r.by_id === me.id ? 1 : 0})`)
    else {
      if (await c.one(sql`SELECT 1 FROM race_drivers WHERE race_id = ${r.id} AND user_id = ${me.id} AND id <> ${driver}`)) throw new SocialError('taken', 'You stand there already, with another kart.')
      if (!(await c.run(sql`UPDATE OR IGNORE race_drivers SET user_id = ${me.id} WHERE race_id = ${r.id} AND id = ${driver} AND (user_id IS NULL OR user_id = ${me.id})`))) throw new SocialError('taken', 'Somebody else says that is them. Ask who runs the club.')
    }
    await heard(c, r.club_id)
    return whole(c, r)
  },
  /** The whole day, with every name in it. */
  drop: async (c, id: unknown): Promise<void> => {
    const r = await raceAt(c, id)
    if (r.by_id !== c.who) throw mayNot()
    await c.run(sql`DELETE FROM races WHERE id = ${r.id}`)
    await heard(c, r.club_id)
  },
} satisfies Table
