// A club's race days (SRV-98, migrations/0110_race.sql). Who made the club writes them; who is in it reads them, from the moment they are to the moment they leave; to anybody else there is none: most of those who stand
// there have no account and were never asked. What a step does is said once, in web/src/clubs/race.ts, for the page does the same with what it could not send yet.
import { DRIVER, RACE, RACE_ID, STOOD, dayOf, goodOp, heatOf, heatsIn, tidy, type OwnRace, type Race, type RaceHead, type RaceHeads, type RaceOp } from '../../../../web/src/clubs/race'
import { KEY_RE, SocialError, type Conditions } from '../../../../web/src/social/contracts'
import { cursorIn, cursorOf, lost, mayNot, need, no, wordIn, type Ctx } from '../../ctx'
import { isDay } from '../../../../web/src/clubs/rules'
import { counted, limit } from '../../limit'
import { tell } from '../../live'
import { inSight } from '../../see'
import { NONE, and, list, sql, Sql } from '../../sql'
import { clubRow, membersOf } from '../groups'
import type { Table } from '../table'
import { alike } from './names'

const of = (s: string): Sql => new Sql(s, []), PAGE = 6, AHEAD = 30, HOUR = 36e5
/** So many a club keeps. */
const HOLDS = 1000, HANDS = 10, DAY = 864e5
/** "For that day alone" (SRV-98.18): till the end of the third day after it, or after it was begun where it is written down later. Whoever helps can neither move the day nor lengthen it. */
const isOver = (r: { on_date: string; at: number }, now: number): boolean => now > Math.max(Date.parse(r.on_date) + 4 * DAY, r.at + 3 * DAY)
/** So often whoever keeps the day says of somebody that it is not them, before they can say it no more themselves: once may be a slip. */
const NOES = 2
/** `looked` of who said themselves that it is them. With 1 it is a name that was typed, and of two called Max one never came (SRV-98). */
const SAID = 2, OWN = 3
interface Row { id: string; club_id: string; at: number; title: string; on_date: string; heats: string; final_at: number | null; first_at: number | null; fixed_at?: number | null; out_n: number; out_at: number | null; sees: number; by_id: string | null; name: string | null; handle: string | null }
/** In it, or the club has nothing of the kind to show. */
async function member(c: Ctx, id: unknown) { need(c); const k = await clubRow(c, id); if (!k.member) throw mayNot('Join the club first.'); return k }
const rowAt = async (c: Ctx, id: unknown): Promise<Row | null> => c.one<Row>(sql`SELECT r.id, r.club_id, r.at, r.title, r.on_date, r.heats, r.final_at, r.first_at, r.out_n, r.out_at, r.by_id, ${inSight(c, of('r.by_id'))} AS sees, u.name, u.handle FROM races r LEFT JOIN users u ON u.id = r.by_id WHERE r.id = ${wordIn(id)}`)
/** A race of a club the reader is in; of another it is not said that there is one. */
async function raceAt(c: Ctx, id: unknown): Promise<Row> {
  need(c)
  const r = await rowAt(c, id)
  if (!r || !(await clubRow(c, r.club_id).catch(() => null))?.member) throw lost('That race day')
  return r
}
async function whole(c: Ctx, r: Row): Promise<Race> {
  const [hands, karts, drivers, times] = await Promise.all([
    c.all<{ id: string; name: string | null; off: number }>(sql`SELECT h.user_id AS id, (SELECT name FROM users u WHERE u.id = h.user_id AND ${inSight(c, of('h.user_id'))}) AS name, h.off FROM race_hands h WHERE h.race_id = ${r.id}`),
    c.all<{ driver_id: string; heat: number; kart: string }>(sql`SELECT driver_id, heat, kart FROM race_karts WHERE race_id = ${r.id}`),
    c.all<{ id: string; kart: string; name: string; u: string | null; left: string | null; bare: number; guess: number }>(sql`SELECT d.id, d.kart, d.name, d.bare, d.user_id = ${c.who} AND d.looked <> ${SAID} AS guess, (SELECT name FROM users WHERE id = d.user_id AND leaves_at IS NOT NULL) AS left, CASE WHEN ${inSight(c, of('d.user_id'))} AND (d.bare = 0 OR d.user_id = ${c.who} OR ${r.by_id === c.who ? 1 : 0} = 1) THEN d.user_id END AS u FROM race_drivers d WHERE d.race_id = ${r.id}`),
    c.all<{ driver_id: string; heat: number; ms: number; at: number; struck_at: number | null; why: string | null; back_at: number | null; by_id: string | null; struck_by: string | null; kart: string | null; doubt: string | null }>(sql`SELECT driver_id, heat, ms, at, struck_at, why, back_at, by_id, struck_by, kart, doubt FROM race_times WHERE race_id = ${r.id}`)])
  const seen = hands.filter((h) => h.name !== null), nth = (id: string | null) => (id === null ? {} : { n: seen.findIndex((h) => h.id === id) })
  return { id: r.id, club: r.club_id, title: r.title, on: r.on_date, heats: JSON.parse(r.heats) as Conditions[], ...(r.final_at ? { final: r.final_at } : {}), ...(r.first_at ? { first: r.first_at } : {}), ...((r.final_at || r.first_at) && r.out_at ? { out: { n: r.out_n, at: r.out_at } } : {}), ...(r.by_id && r.name && r.sees ? { by: { id: r.by_id, name: r.name, handle: r.handle! } } : {}), ...(r.by_id === c.who ? { mine: true as const } : {}), ...(r.by_id === c.who || (r.sees && hands.some((h) => h.id === c.who && !h.off) && !isOver(r, c.now)) ? { may: true as const } : {}),
    hands: seen.map((h) => ({ id: h.id, name: h.name!, ...(h.off ? { off: true as const } : {}) })), karts: karts.map((k) => ({ driver: k.driver_id, heat: k.heat, kart: k.kart })),
    drivers: drivers.map((d) => ({ id: d.id, kart: d.kart, name: d.left !== null && alike(d.name, d.left) ? '' : d.name, ...(d.u ? { user: d.u } : {}), ...(d.u && d.guess ? { guess: true as const } : {}), ...(d.bare ? { bare: true as const } : {}) })), times: times.map((t) => ({ driver: t.driver_id, heat: t.heat, ms: t.ms, at: t.at, ...(t.struck_at ? { struck: { at: t.struck_at, why: t.why ?? '' } } : {}), ...(t.back_at ? { back: t.back_at } : {}), ...by('by', nth(t.by_id)), ...by('cut', nth(t.struck_by)), ...(t.kart ? { kart: t.kart } : {}), ...(t.doubt && !t.struck_at ? { doubt: t.doubt } : {}) })) }
}

const flat = (x: string): string => x.toLowerCase().replace(/\s+/g, ' ').trim()
const by = (as: 'by' | 'cut', x: { n?: number }): { by?: number; cut?: number } => (x.n === undefined ? {} : { [as]: x.n })

/** A name that goes: another time may say whose it was. */
export const unsaid = (race: string, driver: string, more: Sql = NONE): Sql[] => ['why', 'doubt'].map((x) => sql`UPDATE race_times SET ${of(x)} = (SELECT replace(race_times.${of(x)}, d.name, 'kart ' || d.kart) FROM race_drivers d WHERE d.race_id = ${race} AND d.id = ${driver}) WHERE race_id = ${race} AND EXISTS (SELECT 1 FROM race_drivers d WHERE d.race_id = ${race} AND d.id = ${driver} AND d.name <> '' AND instr(race_times.${of(x)}, d.name) > 0) ${more}`)
/** Two names put right about are two results, also where no time was touched. */
const renamed = (id: string, all: string, now: number, late: Sql): Sql => sql`UPDATE races SET fixed_at = ${now} WHERE id = ${id} AND EXISTS (SELECT 1 FROM json_each(${all}) o JOIN race_drivers d ON d.race_id = ${id} AND d.id = o.value ->> '$.id' WHERE d.name <> '' AND d.bare = 0 AND o.value ->> '$.name' NOT IN ('', d.name) AND EXISTS (SELECT 1 FROM race_times t WHERE t.race_id = d.race_id AND t.driver_id = d.id)) ${late}`
/** Times that were put in, struck out or let count again by these very steps. */
const touched = (id: string, ops: readonly RaceOp[], now: number): Sql => sql`UPDATE races SET fixed_at = ${now} WHERE id = ${id} AND EXISTS (SELECT 1 FROM json_each(${JSON.stringify(ops)}) o JOIN race_times t ON t.race_id = ${id} AND t.driver_id = o.value ->> '$.driver' AND t.heat = o.value ->> '$.heat' AND t.ms = o.value ->> '$.ms' WHERE ${now} IN (t.at, t.struck_at, t.back_at))`
/** What some steps of one kind come to in the database, all in one statement. */
function laid(id: string, k: RaceOp['k'], ops: readonly RaceOp[], now: number, /** Who does it, where that is not who runs the club. */ hand: string | null): Sql[] {
  const all = JSON.stringify(ops), v = (s: string): Sql => of(`o.value ->> '$.${s}'`), late = hand === null ? NONE : sql`AND EXISTS (SELECT 1 FROM races WHERE id = ${id} AND final_at IS NULL)`
  switch (k) {
    // A name that goes, or is given back, is said so; any other step leaves one alone that went (`bare`).
    case 'driver': return [...ops.flatMap((o) => { const x = o as Extract<RaceOp, { k: 'driver' }>; return x.bare === undefined ? [] : [...(x.bare ? unsaid(id, x.id, late) : []), sql`UPDATE race_drivers SET kart = ${x.kart}, name = ${x.name}, bare = ${x.bare ? 1 : 0}, user_id = ${x.bare ? sql`user_id` : null}, looked = ${x.bare ? sql`MAX(looked, 1)` : 0} WHERE race_id = ${id} AND id = ${x.id} ${late}`] }), renamed(id, all, now, late), sql`INSERT INTO race_drivers (race_id, id, kart, name) SELECT ${id}, ${v('id')}, ${v('kart')}, ${v('name')} FROM json_each(${all}) o WHERE ${v('bare')} IS NULL ORDER BY o.key
      ON CONFLICT (race_id, id) DO UPDATE SET kart = excluded.kart, name = excluded.name, user_id = CASE WHEN name = excluded.name COLLATE NOCASE THEN user_id END, looked = CASE WHEN name = excluded.name COLLATE NOCASE THEN looked ELSE 0 END WHERE excluded.name <> '' AND race_drivers.bare = 0 ${hand === null ? NONE : sql`AND (race_drivers.name IN ('', excluded.name) OR EXISTS (SELECT 1 FROM races WHERE id = ${id} AND final_at IS NULL))`}`]   // two names changed about is two results: not by who helps, once it is final
    case 'out': {
      // With a driver go their times, without a trace. Whoever helps takes out nobody who has a name: only a kart without one, once each of its times, struck out ones too, stands with somebody who has one (`joined`). Else it comes to nothing (SRV-102).
      const out = sql`(SELECT ${v('id')} FROM json_each(${all}) o)`, twin = sql`SELECT 1 FROM race_times w JOIN race_drivers e ON e.race_id = w.race_id AND e.id = w.driver_id WHERE w.race_id = t.race_id AND w.heat = t.heat AND w.ms = t.ms AND e.name <> '' AND e.id NOT IN ${out}`
      const may = hand === null ? sql`1` : sql`(name = '' AND NOT EXISTS (SELECT 1 FROM race_times t WHERE t.race_id = race_drivers.race_id AND t.driver_id = race_drivers.id AND NOT EXISTS (${twin})))`
      return [sql`UPDATE races SET out_n = out_n + x.n, out_at = ${now} FROM (SELECT COUNT(*) AS n FROM race_drivers WHERE race_id = ${id} AND id IN (SELECT ${v('id')} FROM json_each(${all}) o) AND ${may}) x WHERE id = ${id} AND COALESCE(first_at, final_at) IS NOT NULL AND x.n > 0`, sql`UPDATE races SET fixed_at = ${now} WHERE id = ${id} AND EXISTS (SELECT 1 FROM race_drivers JOIN race_times t ON t.race_id = race_drivers.race_id AND t.driver_id = race_drivers.id WHERE race_drivers.race_id = ${id} AND race_drivers.id IN (SELECT ${v('id')} FROM json_each(${all}) o) AND ${may})`, sql`DELETE FROM race_drivers WHERE race_id = ${id} AND id IN (SELECT ${v('id')} FROM json_each(${all}) o) AND ${may}`]
    }
    case 'time': return [sql`INSERT INTO race_times (race_id, driver_id, heat, ms, at, by_id, kart) SELECT d.race_id, d.id, ${v('heat')}, ${v('ms')}, ${now}, ${hand}, ${v('kart')} FROM json_each(${all}) o JOIN race_drivers d ON d.race_id = ${id} AND d.id = ${v('driver')} WHERE 1 ON CONFLICT DO UPDATE SET kart = excluded.kart WHERE excluded.kart IS NOT NULL`]
    case 'kart': return [sql`INSERT INTO race_karts (race_id, driver_id, heat, kart) SELECT d.race_id, d.id, ${v('heat')}, ${v('kart')} FROM json_each(${all}) o JOIN race_drivers d ON d.race_id = ${id} AND d.id = ${v('driver')} WHERE 1 ORDER BY o.key ON CONFLICT DO UPDATE SET kart = excluded.kart`]
    case 'strike': return ops.map((o) => { const x = o as Extract<RaceOp, { k: 'strike' }>; return sql`UPDATE race_times SET back_at = ${x.why === null ? sql`CASE WHEN struck_at IS NULL THEN back_at ELSE ${now} END` : sql`back_at`}, struck_at = ${x.why === null ? null : sql`COALESCE(struck_at, ${now})`}, why = ${x.why}, struck_by = ${hand}, doubt = NULL WHERE race_id = ${id} AND driver_id = ${x.driver} AND heat = ${x.heat} AND ms = ${x.ms} AND CASE WHEN struck_at IS NOT NULL THEN why END IS NOT ${x.why} ${hand === null || x.why === null ? NONE : sql`AND (struck_at IS NULL OR struck_by IS ${hand})`}` })
    case 'doubt': return ops.map((o) => { const x = o as Extract<RaceOp, { k: 'doubt' }>; return sql`UPDATE race_times SET doubt = ${x.why} WHERE race_id = ${id} AND driver_id = ${x.driver} AND heat = ${x.heat} AND ms = ${x.ms} AND struck_at IS NULL` })
    case 'heat': return ops.map((o) => { const x = o as Extract<RaceOp, { k: 'heat' }>; return sql`UPDATE races SET heats = (SELECT json_group_array(COALESCE(CASE WHEN n = ${x.heat} THEN ${x.is} END, json_extract(heats, '$[' || (n - 1) || ']'), 'Dry')) FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < MAX(${x.heat}, json_array_length(heats))) SELECT n FROM s)) WHERE id = ${id}` })
    case 'day': return ops.map((o) => { const x = o as Extract<RaceOp, { k: 'day' }>; return sql`UPDATE races SET title = ${x.title}, on_date = ${x.on}, heats = (SELECT json_group_array(COALESCE(json_extract(heats, '$[' || (n - 1) || ']'), 'Dry')) FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < MAX(${x.heats}, json_array_length(heats))) SELECT n FROM s)) WHERE id = ${id}` })
    // Taken back after it had stood for a while, it was read: what was changed since the first time stays said, and is said after the next one too.
    case 'final': return ops.flatMap((o) => ((o as Extract<RaceOp, { k: 'final' }>).on ? [sql`UPDATE races SET final_at = COALESCE(final_at, ${now}) WHERE id = ${id}`] : [sql`UPDATE races SET first_at = COALESCE(first_at, CASE WHEN final_at < ${now - STOOD} THEN final_at END), final_at = NULL WHERE id = ${id}`, sql`UPDATE races SET out_n = 0, out_at = NULL WHERE id = ${id} AND first_at IS NULL`]))
  }
}
const heard = async (c: Ctx, club: string): Promise<void> => tell(c, await membersOf(c, club), { names: ['races'] })

export const races = {
  /** The last ones first. `today`, as the reader's calendar has it: those after it stand by themselves, the next one first, or a season that is planned would hide both the last race and the next. */
  of: async (c, club: unknown, cursor?: unknown, today?: unknown): Promise<RaceHeads> => {
    if (today !== undefined && today !== null && (typeof today !== 'string' || !isDay(today))) throw no('That could not be read.')
    const till = typeof today === 'string' ? today : null, head = (r: Row): RaceHead => ({ id: r.id, title: r.title, on: r.on_date, ...(r.final_at ? { final: r.final_at } : {}), ...(r.fixed_at ? { fixed: r.fixed_at } : {}) })
    const k = await member(c, club), at = cursorIn(cursor as string, 3), rows = await c.all<Row>(sql`SELECT id, title, on_date, at, final_at, fixed_at FROM races WHERE ${and(sql`club_id = ${k.id}`, till ? sql`on_date <= ${till}` : null, at && sql`(on_date, at, id) < (${at[0]}, ${at[1]}, ${at[2]})`)} ORDER BY on_date DESC, at DESC, id DESC LIMIT ${PAGE + 1}`), on = rows.slice(0, PAGE), last = on.at(-1)
    const ahead = !at && till ? await c.all<Row>(sql`SELECT id, title, on_date, at, final_at, fixed_at FROM races WHERE club_id = ${k.id} AND on_date > ${till} ORDER BY on_date, at, id LIMIT ${AHEAD}`) : null
    return { items: on.map(head), ...(ahead ? { ahead: ahead.map(head) } : {}), next: rows.length > PAGE && last ? cursorOf(last.on_date, last.at, last.id) : null }
  },
  at: async (c, id: unknown): Promise<Race> => whole(c, await raceAt(c, id)),
  /** Where the reader said "That is me", or was known: their places and times, for their own page, where they looked for them and found "Your laps go here" (SRV-101). Of clubs they are in, and where a time of theirs counts: a season that is planned hid what they had driven. A few at a time, the last first: `from` so many. */
  mine: async (c, from: unknown = 0): Promise<{ items: OwnRace[]; next: number | null }> => {
    if (typeof from !== 'number' || !Number.isInteger(from) || from < 0 || from > 1e5) throw no('That could not be read.')
    const me = need(c).id, last = await c.all<{ id: string; looked: number }>(sql`SELECT r.id, d.looked FROM race_drivers d JOIN races r ON r.id = d.race_id WHERE d.user_id = ${me} AND EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = r.club_id AND m.user_id = ${me} AND m.left_at IS NULL) AND EXISTS (SELECT 1 FROM race_times t WHERE t.race_id = d.race_id AND t.driver_id = d.id AND t.struck_at IS NULL) ORDER BY r.on_date DESC, r.at DESC, r.id DESC LIMIT ${OWN + 1} OFFSET ${from}`)
    const all = await Promise.all(last.slice(0, OWN).map(async ({ id, looked }): Promise<OwnRace | null> => {
      const row = await rowAt(c, id), k = row && (await clubRow(c, row.club_id).catch(() => null))
      if (!row || !k?.member) return null
      const r = await whole(c, row), own = r.drivers.find((d) => d.user === me), day = dayOf(r), at = own && day.find((x) => x.d.id === own.id)
      return own && at ? { id, title: r.title, on: r.on, ...(r.final ? { final: r.final } : {}), club: k.name, ...(looked === SAID ? {} : { guess: own.id }), of: day.length, place: at.place, heats: heatsIn(r).flatMap((h) => { const x = heatOf(r, h).find((y) => y.d.id === own.id); return x ? [{ heat: h, ms: x.ms, place: x.place, is: r.heats[h - 1]! }] : [] }) } : null
    }))
    return { items: all.filter((x) => x !== null), next: last.length > OWN ? from + OWN : null }
  },
  /** The steps of who keeps it, in their order; the first of a new one says what day it is. Sent again they change nothing. */
  put: async (c, club: unknown, id: unknown, ops: unknown, /** Of this sending: the same again does nothing. */ key?: unknown): Promise<Race> => {
    const k = await member(c, club), me = need(c)
    const runs_ = k.made_by === me.id, hand = runs_ ? null : me.id
    if (typeof id !== 'string' || !RACE_ID.test(id) || !Array.isArray(ops) || !ops.length || ops.length > RACE.ops || (key !== undefined && key !== null && (typeof key !== 'string' || !KEY_RE.test(key)))) throw no('That could not be read.')
    if (!runs_ && !(await c.one(sql`SELECT 1 FROM race_hands h JOIN races r ON r.id = h.race_id WHERE h.race_id = ${id} AND r.club_id = ${k.id} AND h.user_id = ${me.id} AND h.off = 0 AND ${inSight(c, of('r.by_id'))}`))) throw mayNot('Only who runs the club types here, and whom they let.')
    const steps = ops.map(tidy)
    if (!steps.every(goodOp)) throw no('That could not be read.')
    if (!runs_ && steps.some((o) => o.k === 'day' || (o.k === 'final' && !o.on))) throw mayNot('Only who runs the club changes the day itself.')
    await limit(c, 'race', 1200, HOUR)
    const had = await rowAt(c, id), first = steps[0]!
    if (had && had.club_id !== k.id) throw lost('That race day')
    if (!had && first.k !== 'day') throw lost('That race day')
    const been = async (): Promise<boolean> => typeof key === 'string' && !!(await c.one(sql`SELECT 1 FROM race_sent WHERE race_id = ${id} AND key = ${key}`))
    if (had && await been()) return whole(c, had)
    if (!runs_ && had && isOver(had, c.now)) throw mayNot('That race day is over. Who runs the club can still change it: ask them.')
    // Refused before anything is laid in: the page asks the same of itself, and none of those who are there make room for one more.
    if (had) {
      const news = JSON.stringify(steps.flatMap((o) => (o.k === 'driver' ? [o.id] : []))), n = (await c.one<{ d: number; t: number }>(sql`SELECT (SELECT COUNT(*) FROM race_drivers WHERE race_id = ${id} AND id NOT IN (SELECT value FROM json_each(${news}))) AS d, (SELECT COUNT(*) FROM race_times WHERE race_id = ${id}) AS t`))!
      if (n.d + new Set(JSON.parse(news) as string[]).size > RACE.drivers || n.t + steps.filter((o) => o.k === 'time').length > RACE.times + RACE.ops) throw no(`A race day holds ${RACE.drivers} drivers.`)
    } else if (new Set(steps.flatMap((o) => (o.k === 'driver' ? [o.id] : []))).size > RACE.drivers) throw no(`A race day holds ${RACE.drivers} drivers.`)
    const make = !had && first.k === 'day' ? [sql`INSERT INTO races (id, club_id, by_id, at, title, on_date, heats) SELECT ${id}, ${k.id}, ${me.id}, ${c.now}, ${first.title}, ${first.on}, '[]' WHERE (SELECT COUNT(*) FROM races WHERE club_id = ${k.id}) < ${HOLDS} ON CONFLICT DO NOTHING`] : []
    // Neighbours of one kind go in one statement, unless they speak of the same driver twice.
    const runs: RaceOp[][] = []
    for (const o of steps) { const run = runs.at(-1), its = (x: RaceOp) => (x.k === 'driver' || x.k === 'out' ? x.id : ''); if (run && run[0]!.k === o.k && !(o.k === 'driver' && run.some((x) => its(x) === o.id)) && !(o.k === 'out' && run.some((x) => its(x) === o.id))) run.push(o); else runs.push([o]) }
    // Each a moment after the one before, as they were done: what was struck out after "final" came after it, though both waited for a line.
    const named = steps.some((o) => o.k === 'driver' && o.name)
    // Another day is not the one they were let type for: whose right had ended would have had it again, and nobody noticed; and one put off for weeks kept it open all the while. A day put right by one or two changes nothing (SRV-102).
    const other = had && steps.some((o) => o.k === 'day' && o.on !== had.on_date && (isOver(had, c.now) || Date.parse(o.on) > Date.parse(had.on_date) + 3 * DAY))
    await c.batch([...make, ...(other ? [sql`UPDATE race_hands SET off = 1 WHERE race_id = ${id} AND off = 0`] : []), ...(typeof key === 'string' ? [sql`INSERT INTO race_sent (race_id, key) SELECT id, ${key} FROM races WHERE id = ${id}`] : []), ...runs.flatMap((run, i) => [...laid(id, run[0]!.k, run, c.now + i, hand), ...(run[0]!.k === 'time' || run[0]!.k === 'strike' ? [touched(id, run, c.now + i)] : [])]),
      // Who of the club has that very name, and no other in it has: that is them, unless they stand there already. They can say that it is not.
      ...(named ? [sql`UPDATE OR IGNORE race_drivers SET user_id = (SELECT MIN(u.id) FROM club_members m JOIN users u ON u.id = m.user_id WHERE m.club_id = ${k.id} AND m.left_at IS NULL AND u.banned_at IS NULL AND u.name = race_drivers.name COLLATE NOCASE HAVING COUNT(*) = 1)
        WHERE race_id = ${id} AND user_id IS NULL AND looked = 0 AND name <> ''`, sql`UPDATE race_drivers SET looked = 1 WHERE race_id = ${id} AND looked = 0`] : [])]).catch(async (e: unknown) => { if (!(await been())) throw e })   // twice at the same moment: the other one did it
    const now = await rowAt(c, id)
    if (!now) throw no('This club has no room for more race days.')
    await heard(c, k.id)
    return whole(c, now)
  },
  /** "That is me", by whoever is in the club, of one that is nobody's yet; `on` false: it is not; 'bare': it is, and their name is to go from it. Who keeps the race sees it, and can say of anybody that it is not them. */
  me: async (c, id: unknown, driver: unknown, on: unknown): Promise<Race> => {
    const r = await raceAt(c, id), me = need(c)
    if (typeof driver !== 'string' || !DRIVER.test(driver) || (typeof on !== 'boolean' && on !== 'bare')) throw no('That could not be read.')
    await limit(c, 'race-me', 60, HOUR)
    const said = (who: string): string => `${who}|${r.id}|${driver}`
    if (on === 'bare') {
      // Their own name, where they stand by themselves: under that of somebody else, who said "that is me" would have wiped the winner.
      const d = await c.one<{ name: string }>(sql`SELECT name FROM race_drivers WHERE race_id = ${r.id} AND id = ${driver} AND user_id = ${me.id}`)
      if (!d || !d.name || flat(d.name) !== flat(me.user.name)) throw mayNot('Only your own name can be taken out by you. Ask who runs the club.')
      await c.batch([...unsaid(r.id, driver), sql`UPDATE race_drivers SET name = '', bare = 1, looked = ${SAID} WHERE race_id = ${r.id} AND id = ${driver} AND user_id = ${me.id}`])
    } else if (!on) {
      // Of whoever keeps the day it is counted, and of nobody else: a helper could have kept somebody from their own place by it.
      const was = r.by_id === me.id ? (await c.one<{ u: string | null }>(sql`SELECT user_id AS u FROM race_drivers WHERE race_id = ${r.id} AND id = ${driver}`))?.u : null
      if (was && was !== me.id) await limit(c, 'race-no', 1e6, 30 * DAY, said(was))
      await c.run(sql`UPDATE race_drivers SET user_id = NULL, looked = 1 WHERE race_id = ${r.id} AND id = ${driver} AND (user_id = ${me.id} OR ${r.by_id === me.id ? 1 : 0} OR ${isOver(r, c.now) ? 0 : 1} = 1 AND EXISTS (SELECT 1 FROM race_hands WHERE race_id = ${r.id} AND user_id = ${me.id} AND off = 0))`)
    } else {
      if (await c.one(sql`SELECT 1 FROM race_drivers WHERE race_id = ${r.id} AND user_id = ${me.id} AND id <> ${driver}`)) throw new SocialError('taken', 'You stand there already, with another kart.')
      // Whoever keeps the day said that it is not them, and they said it again, as often as they liked (SRV-102).
      if ((await counted(c, 'race-no', 30 * DAY, said(me.id))) >= NOES) throw mayNot('Who runs the club said that it is not you. Ask them.')
      if (!(await c.run(sql`UPDATE OR IGNORE race_drivers SET user_id = ${me.id}, looked = ${SAID} WHERE race_id = ${r.id} AND id = ${driver} AND (user_id IS NULL OR user_id = ${me.id})`))) throw new SocialError('taken', 'Somebody else says that is them. Ask who runs the club.')
    }
    await heard(c, r.club_id)
    return whole(c, r)
  },
  /** Lets somebody who is in the club type as well, on this day alone, or not any more. What they typed stays. */
  hand: async (c, id: unknown, whom: unknown, on: unknown): Promise<Race> => {
    const r = await raceAt(c, id), me = need(c)
    if (r.by_id !== me.id) throw mayNot('Only who runs the club can let somebody type.')
    if (typeof whom !== 'string' || whom === me.id || typeof on !== 'boolean') throw no('That could not be read.')
    if (on && isOver(r, c.now)) throw mayNot('That race day is over: nobody can be let type any more. You can still change it.')
    await limit(c, 'race-hand', 60, HOUR)
    if (!on) await c.run(sql`UPDATE race_hands SET off = 1 WHERE race_id = ${r.id} AND user_id = ${whom}`)
    else if (!(await c.run(sql`INSERT INTO race_hands (race_id, user_id) SELECT ${r.id}, m.user_id FROM club_members m WHERE m.club_id = ${r.club_id} AND m.user_id = ${wordIn(whom)} AND m.left_at IS NULL AND ${inSight(c, of('m.user_id'))} AND (SELECT COUNT(*) FROM race_hands WHERE race_id = ${r.id} AND off = 0 AND user_id <> ${wordIn(whom)}) < ${HANDS} ON CONFLICT DO UPDATE SET off = 0`))) throw no('They are not in the club, or there are too many who type.')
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
/** Which of these told results that were changed since: a place of its own begins a line, and the way to the race stands under it (web/online/race.tsx). */
export async function oldNews(c: Ctx, said: readonly { id: string; text: string; at: number; changed_at?: number | null }[]): Promise<Set<string>> {
  const its = said.flatMap((p) => { const race = /^\d+\. /m.test(p.text) ? /#\/race\/(rc-[0-9a-z-]{10,40})/.exec(p.text)?.[1] : undefined; return race ? [{ id: p.id, race, at: p.changed_at ?? p.at }] : [] })
  const fixed = new Map((its.length ? await c.all<{ id: string; fixed_at: number }>(sql`SELECT id, fixed_at FROM races WHERE id IN ${list([...new Set(its.map((x) => x.race))])} AND fixed_at IS NOT NULL`) : []).map((x) => [x.id, x.fixed_at]))
  return new Set(its.filter((x) => (fixed.get(x.race) ?? 0) > x.at).map((x) => x.id))
}
