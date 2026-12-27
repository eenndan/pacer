// What was shared and said at each track in the last 30 days, as this reader finds it: what the store counts of everybody's (migrations/0072_lately.sql), without what has
// grown older since the sweep and what they do not see, and with the laps that are theirs to see and do not rank.
import type { Ctx } from '../../ctx'
import { allApart, cut, ranks } from '../../see'
import { sql, Sql } from '../../sql'

export const RECENT_MS = 30 * 864e5
const FROM = sql`(SELECT at FROM lately_from)`, STANDS = sql`m.gone_at IS NULL AND m.hidden_at IS NULL`

export async function lately(c: Ctx): Promise<Map<string, number>> {
  const since = c.now - RECENT_MS, off = cut(c), out = new Map<string, number>()
  const less = (n: Sql) => sql`SELECT track_id, -COUNT(*) AS n FROM (${n}) GROUP BY 1`
  const rows = await Promise.all([
    c.all<{ track_id: string; n: number }>(sql`SELECT track_id, laps + said AS n FROM lately`),
    c.all<{ track_id: string; n: number }>(less(sql`SELECT l.track_id FROM laps l WHERE l.created_at >= ${FROM} AND l.created_at < ${since} AND ${ranks()}`)),
    c.all<{ track_id: string; n: number }>(less(sql`SELECT l.track_id FROM comments m CROSS JOIN laps l ON l.id = m.lap_id WHERE m.created_at >= ${FROM} AND m.created_at < ${since} AND ${STANDS} AND ${ranks()}`)),
    // Of those there is a block with: their laps, what they said, and what others said under their laps.
    c.all<{ track_id: string; n: number }>(less(sql`SELECT l.track_id FROM laps l WHERE l.author_id IN ${off} AND l.created_at >= ${since} AND ${ranks()}
      UNION ALL SELECT l.track_id FROM comments m CROSS JOIN laps l ON l.id = m.lap_id WHERE m.author_id IN ${off} AND m.created_at >= ${since} AND ${STANDS} AND ${ranks()}
      UNION ALL SELECT l.track_id FROM laps l CROSS JOIN comments m ON m.lap_id = l.id WHERE l.author_id IN ${off} AND ${ranks()} AND m.created_at >= ${since} AND ${STANDS} AND m.author_id NOT IN ${off}`)),
    // One that is older and has no comment, not even a deleted one with answers (`laps.comments` leaves those out), counts for nothing; what is left is added up here, for the database would lay each on a heap first.
    c.all<{ track_id: string; n: number }>(sql`SELECT l.track_id, (l.created_at >= ${since}) + (SELECT COUNT(*) FROM comments m WHERE m.lap_id = l.id AND m.created_at >= ${since} AND ${STANDS} AND m.author_id NOT IN ${off}) AS n FROM ${allApart(c, sql`(a.created_at >= ${since} OR EXISTS (SELECT 1 FROM comments m WHERE m.lap_id = a.id))`)}`),
  ])
  rows.at(-1)!.sort((a, b) => (a.track_id < b.track_id ? -1 : 1))   // Explore looks at sixty that are level, in this order
  for (const r of rows.flat()) out.set(r.track_id, (out.get(r.track_id) ?? 0) + r.n)
  for (const [id, n] of out) if (n <= 0) out.delete(id)
  return out
}
/** What falls due (cron.ts): the beginning moves on, and what lies before it is taken off. */
export function later(c: Ctx): Promise<unknown> {
  const to = c.now - RECENT_MS, off = (what: 'laps' | 'said', from: Sql) => sql`UPDATE lately SET ${new Sql(what, [])} = ${new Sql(what, [])} - x.n FROM (SELECT l.track_id, COUNT(*) AS n FROM ${from} AND ${ranks()} GROUP BY 1) x WHERE lately.track_id = x.track_id`
  return c.batch([
    off('laps', sql`laps l WHERE l.created_at >= ${FROM} AND l.created_at < ${to}`),
    off('said', sql`comments m CROSS JOIN laps l ON l.id = m.lap_id WHERE m.created_at >= ${FROM} AND m.created_at < ${to} AND ${STANDS}`),
    sql`UPDATE lately_from SET at = MAX(at, ${to})`,
  ])
}
