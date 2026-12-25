// Laps by how near they are to the record of their class at their track, whatever the track (Home by pace, Explore).
import { VEHICLE_CLASSES, type LapPost } from '../../../../web/src/social/contracts'
import type { Ctx } from '../../ctx'
import { laps } from '../../dress'
import { ranksFor } from '../../see'
import { sql, Sql } from '../../sql'

const NO_RECORD = 1e9
/** Every class at every track with its record, which lap `holds` it and its time `best` (null: none that ranks): a row of an index each. */
export const classes = (c: Ctx, track?: string, cls?: string): Sql => sql`SELECT t.id AS track_id, k.value AS cls, (SELECT e.lap_time_s FROM laps e WHERE e.track_id = t.id AND e.vehicle_class = k.value AND ${ranksFor(c, 'e')} ORDER BY e.lap_time_s LIMIT 1) AS best,
  (SELECT e.id FROM laps e WHERE e.track_id = t.id AND e.vehicle_class = k.value AND ${ranksFor(c, 'e')} ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1) AS holds FROM tracks t CROSS JOIN json_each(${JSON.stringify(cls ? [cls] : VEHICLE_CLASSES)}) k ${track === undefined ? sql`` : sql`WHERE t.id = ${track}`}`
export interface Paced { id: string; created_at: number; off: number }
/** Laps by how near the record they are: within a class that is the order of their times, so the first few of each are enough. Those of a class without a record come last, the newest first. */
export async function paces(c: Ctx, on: Sql, at: (string | number)[] | null, n: number, track?: string, cls?: string): Promise<Paced[]> {
  const [off, day, id] = at ?? [], from = typeof off === 'number' ? off : 0
  const some = (which: Sql, ratio: Sql, near: Sql, order: Sql, most: number) => c.all<Paced>(sql`WITH g AS MATERIALIZED (${classes(c, track, cls)}) SELECT l.id, l.created_at, ${ratio} AS off FROM g CROSS JOIN laps l ON l.id IN (SELECT l.id FROM laps l WHERE l.track_id = g.track_id AND l.vehicle_class = g.cls AND ${near} AND ${on}
    ${at ? sql`AND (${ratio} > ${off} OR (${ratio} = ${off} AND (l.created_at < ${day} OR (l.created_at = ${day} AND l.id < ${id}))))` : sql``} ORDER BY ${order} l.created_at DESC, l.id DESC LIMIT ${most}) WHERE ${which} ORDER BY off, l.created_at DESC, l.id DESC LIMIT ${most}`)
  let out: Paced[] = []
  // First only a little beyond where the page begins: mostly that is a page already, and then nothing further off is read.
  if (off !== NO_RECORD) for (const more of [1.003, 1.03, 0]) {
    out = await some(sql`g.best IS NOT NULL`, sql`l.lap_time_s / g.best`, sql`l.lap_time_s >= g.best * ${from * (1 - 1e-9)}${more ? sql` AND l.lap_time_s <= g.best * ${Math.max(1, from) * more}` : sql``}`, sql`l.lap_time_s,`, n)
    if (out.length >= n) return out
  }
  return [...out, ...await some(sql`g.best IS NULL`, sql`${NO_RECORD} + 0`, sql`1`, sql``, n - out.length)]
}
/** With `offRecord`, but where the class has no record. */
export const offs = async (c: Ctx, rows: readonly Paced[]): Promise<LapPost[]> => { const off = new Map(rows.map((r) => [r.id, r.off])); return (await laps(c, rows.map((r) => r.id))).map((p) => { const o = off.get(p.id)!; return o === NO_RECORD ? p : { ...p, offRecord: Math.round((o - 1) * 1e6) / 1e6 } }) }
