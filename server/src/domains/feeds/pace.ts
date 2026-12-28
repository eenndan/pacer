// Laps by how near they are to the record of their class at their track, whatever the track (Home by pace, Explore).
import type { LapPost } from '../../../../web/src/social/contracts'
import type { Ctx } from '../../ctx'
import { laps } from '../../dress'
import { allApart, inSight, ranks } from '../../see'
import { and, sql, Sql } from '../../sql'
import { classes, unsure } from '../../held'

const NO_RECORD = 1e9
export interface Paced { id: string; created_at: number; off: number }
/** Laps by how near the record they are: within a class that is the order of their times, so the first few of each are enough. Those of a class without a record come last, the newest first. */
export async function paces(c: Ctx, on: Sql, at: (string | number)[] | null, n: number, track?: string, cls?: string, boards?: Sql): Promise<Paced[]> {
  if (track === undefined && !boards && (!at || (typeof at[0] === 'number' && at[0] <= 1))) {
    const quick = await records(c, on, at, n, cls)
    if (quick) return quick
  }
  const [off, day, id] = at ?? [], from = typeof off === 'number' ? off : 0
  const some = (which: Sql, ratio: Sql, near: Sql, order: Sql, most: number) => c.all<Paced>(sql`WITH g AS MATERIALIZED (${classes(c, track, cls, boards)}) SELECT l.id, l.created_at, ${ratio} AS off FROM g CROSS JOIN laps l ON l.id IN (SELECT l.id FROM laps l WHERE l.track_id = g.track_id AND l.vehicle_class = g.cls AND ${near} AND ${on}
    ${at ? sql`AND (${ratio} > ${off} OR (${ratio} = ${off} AND (l.created_at < ${day} OR (l.created_at = ${day} AND l.id < ${id}))))` : sql``} ORDER BY ${order} l.created_at DESC, l.id DESC LIMIT ${most}) WHERE ${which} ORDER BY off, l.created_at DESC, l.id DESC LIMIT ${most}`)
  let out: Paced[] = []
  // First only a little beyond where the page begins: mostly that is a page already, and then nothing further off is read.
  if (off !== NO_RECORD) for (const more of [1.003, 1.03, 0]) {
    out = await some(sql`g.best IS NOT NULL`, sql`l.lap_time_s / g.best`, sql`l.lap_time_s >= g.best * ${from * (1 - 1e-9)}${more ? sql` AND l.lap_time_s <= g.best * ${Math.max(1, from) * more}` : sql``}`, sql`l.lap_time_s,`, n)
    if (out.length >= n) return out
  }
  return [...out, ...await some(sql`g.best IS NULL`, sql`${NO_RECORD} + 0`, sql`1`, sql``, n - out.length)]
}
/** The first pages of all of them are the records themselves, thousands: these are kept (held.ts), and before them come only the reader's own quicker laps that do not rank. Null: that is
 *  not a page full. Of what is not kept for this reader only what is no slower than a record counts: between two slower ones may be others' laps, which are not looked for here. */
async function records(c: Ctx, on: Sql, at: (string | number)[] | null, n: number, cls?: string): Promise<Paced[] | null> {
  const its = and(sql`h.steps IS NOT NULL AND ${inSight(c, new Sql('h.author_id', []))}`, cls !== undefined && sql`h.vehicle_class = ${cls}`), ratio = sql`l.lap_time_s / h.best_s`, order = sql`ORDER BY off, l.created_at DESC, l.id DESC LIMIT ${n}`
  const [off, day, id] = at ?? [], after = at ? sql`(${ratio} > ${off} OR (${ratio} = ${off} AND (l.created_at < ${day} OR (l.created_at = ${day} AND l.id < ${id}))))` : sql`1`
  const all = (await Promise.all([
    c.all<Paced>(sql`SELECT l.id, l.created_at, 1 AS off FROM held h CROSS JOIN laps l ON l.id = h.lap_id WHERE ${and(its, at && off === 1 && sql`h.at <= ${day}`, after, on)} ORDER BY h.at DESC, h.lap_id DESC LIMIT ${n}`),
    c.all<Paced>(sql`SELECT l.id, l.created_at, 1 AS off FROM held h CROSS JOIN laps l ON l.track_id = h.track_id AND l.vehicle_class = h.vehicle_class AND l.lap_time_s = h.best_s WHERE ${and(its, sql`h.level > 0 AND l.id <> h.lap_id AND ${ranks()}`, after, on)} ${order}`),
    c.all<Paced>(sql`SELECT l.id, l.created_at, ${ratio} AS off FROM ${allApart(c, sql`a.lap_time_s <= (SELECT best_s FROM held WHERE track_id = a.track_id AND vehicle_class = a.vehicle_class)`)} JOIN held h ON h.track_id = l.track_id AND h.vehicle_class = l.vehicle_class WHERE ${and(its, after, on)} ${order}`),
    paces(c, on, at, n, undefined, cls, unsure(c))])).flat().filter((r) => r.off <= 1)
  // A board whose second the reader does not see is in the first of these and in the last: its record is one lap, and stood on the page twice.
  const once = [...new Map(all.map((r) => [r.id, r])).values()]
  return once.length >= n ? once.sort((a, b) => a.off - b.off || b.created_at - a.created_at || (a.id < b.id ? 1 : -1)).slice(0, n) : null
}
/** The same of certain people (`people`: `SELECT ... AS id`; `on` as the feed has it, `theirs`: that a lap `l` is one of theirs): from their laps, and of the boards those are on the records. Board by board all laps there are
 *  were gone through and each asked whose it is: a million rows for a club's by pace. */
export async function pacesOf(c: Ctx, people: Sql, on: Sql, theirs: Sql, at: (string | number)[] | null, n: number, many: boolean, cls?: string): Promise<Paced[]> {
  const [off] = at ?? []
  // Many hold a page of records between them, and those are kept: then not a lap of theirs is read.
  if (many && (!at || (typeof off === 'number' && off <= 1))) { const quick = await records(c, and(on, theirs), at, n, cls); if (quick) return quick }
  return among(c, sql`(${people}) p CROSS JOIN laps l ON l.author_id = p.id WHERE ${on}`, at, n)
}
/** And of the laps since a while ago, by an index of their own. The records set since are looked at first, as above. */
export async function pacesSince(c: Ctx, on: Sql, at: (string | number)[] | null, n: number, kept: boolean, cls?: string): Promise<Paced[]> {
  if (kept && (!at || (typeof at[0] === 'number' && at[0] <= 1))) { const quick = await records(c, on, at, n, cls); if (quick) return quick }
  return among(c, sql`laps l INDEXED BY laps_newest WHERE ${on}`, at, n)
}
function among(c: Ctx, from: Sql, at: (string | number)[] | null, n: number): Promise<Paced[]> {
  const [off, day, id] = at ?? []
  return c.all<Paced>(sql`WITH its AS MATERIALIZED (SELECT l.id, l.created_at, l.track_id, l.vehicle_class, l.lap_time_s FROM ${from}), g AS MATERIALIZED (${classes(c, undefined, undefined, sql`SELECT track_id, vehicle_class FROM its`)})
    SELECT id, created_at, off FROM (SELECT i.id, i.created_at, COALESCE(i.lap_time_s / g.best, ${NO_RECORD} + 0) AS off FROM its i JOIN g ON g.track_id = i.track_id AND g.cls = i.vehicle_class)
    ${at ? sql`WHERE off > ${off} OR (off = ${off} AND (created_at < ${day} OR (created_at = ${day} AND id < ${id})))` : sql``} ORDER BY off, created_at DESC, id DESC LIMIT ${n}`)
}
/** With `offRecord`, but where the class has no record. */
export const offs = async (c: Ctx, rows: readonly Paced[]): Promise<LapPost[]> => { const off = new Map(rows.map((r) => [r.id, r.off])); return (await laps(c, rows.map((r) => r.id))).map((p) => { const o = off.get(p.id)!; return o === NO_RECORD ? p : { ...p, offRecord: Math.round((o - 1) * 1e6) / 1e6 } }) }
