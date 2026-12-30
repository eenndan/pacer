// Where somebody is a regular (SRV-99): the tracks where nobody was on more days since `from`. Asked only about tracks where they were on two days or more, and there only about drivers with
// more laps than that, which the store counts (migrations/0022_many.sql): every lap at each of their tracks was gone through for it, 14,000 for one who has been to many.
import type { Ctx } from './ctx'
import { ranks } from './see'
import { sql, Sql } from './sql'

/** Days by the clock of who looks, as the page has it (badges/earn.ts): an afternoon at a track in California has the world's midnight in it, and was two. */
const daysBy = (c: Ctx): Sql => sql`COUNT(DISTINCT CAST((l.created_at + ${(c.zone ?? 0) * 6e4}) / 86400000 AS INTEGER))`
export const regularAt = async (c: Ctx, id: string, from: number): Promise<string[]> => { const days = daysBy(c); return (await c.all<{ t: string }>(sql`WITH m AS MATERIALIZED (SELECT l.track_id AS t, ${days} AS n FROM laps l WHERE l.author_id = ${id} AND l.created_at > ${from} AND ${ranks()} GROUP BY 1 HAVING n > 1)
  SELECT m.t FROM m WHERE NOT EXISTS (SELECT 1 FROM (SELECT d.author_id AS a FROM drove d WHERE d.track_id = m.t GROUP BY d.author_id HAVING SUM(d.n) > m.n) o
    WHERE (SELECT ${days} FROM drove d CROSS JOIN laps l ON l.track_id = d.track_id AND l.vehicle_class = d.vehicle_class AND l.author_id = d.author_id WHERE d.track_id = m.t AND d.author_id = o.a AND l.created_at > ${from} AND ${ranks()}) > m.n) ORDER BY m.t`)).map((x) => x.t) }
