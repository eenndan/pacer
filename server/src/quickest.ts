// The quickest lap of each of the first drivers of a board (SRV-99): from the quickest on, until there are enough, where all of the board's laps were gone through and put into order. Explore, a driver's page and
// one's own ask for four boards each time they are opened: of all the database had to do in a visit it was the largest part.
import type { Ctx } from './ctx'
import { ranks } from './see'
import { and, sql, type Sql } from './sql'

/** `at`: about `laps l`, with the track in it. Laps of whom the reader does not see, or who does not see them, are passed over. */
export async function quickestOf(c: Ctx, at: Sql, most: number): Promise<string[]> {
  const who = new Map<string, string>(), may = and(at, ranks(), sql`l.author_id NOT IN (SELECT to_id FROM ties WHERE kind = 'block' AND by_id = ${c.who} UNION ALL SELECT by_id FROM ties WHERE kind = 'block' AND to_id = ${c.who})`)
  let last: { id: string; author_id: string; lap_time_s: number; created_at: number } | undefined
  // Of most boards the first few laps are enough, or are all there are.
  for (const n of [3 * most, 12 * most]) {
    const rows: NonNullable<typeof last>[] = await c.all(sql`SELECT l.id, l.author_id, l.lap_time_s, l.created_at FROM laps l WHERE ${and(may, last && sql`(l.lap_time_s, l.created_at, l.id) > (${last.lap_time_s}, ${last.created_at}, ${last.id})`)} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT ${n}`)
    for (const r of rows) { if (!who.has(r.author_id)) who.set(r.author_id, r.id); if (who.size === most) return [...who.values()] }
    if (rows.length < n) return [...who.values()]
    last = rows.at(-1)
  }
  // Few drivers with very many laps each: all of them are gone through once, in the database, rather than brought here a piece at a time.
  return (await c.all<{ id: string }>(sql`SELECT id FROM (SELECT l.id, l.lap_time_s, l.created_at, ROW_NUMBER() OVER (PARTITION BY l.author_id ORDER BY l.lap_time_s, l.created_at, l.id) AS n FROM laps l WHERE ${may}) WHERE n = 1 ORDER BY lap_time_s, created_at, id LIMIT ${most}`)).map((r) => r.id)
}
