// The quickest lap of each of the first drivers of a board (SRV-99): from the quickest on, until there are enough, where all of the board's laps were gone through and put into order. Explore, a driver's page and
// one's own ask for four boards each time they are opened: of all the database had to do in a visit it was the largest part.
import type { Ctx } from './ctx'
import { ranks } from './see'
import { and, sql, type Sql } from './sql'

/** `at`: about `laps l`, with the track in it. Laps of whom the reader does not see, or who does not see them, are passed over. */
export async function quickestOf(c: Ctx, at: Sql, most: number): Promise<string[]> {
  const who = new Map<string, string>()
  // Of most boards the first few laps are enough; where few drivers have very many laps more are read, and at last all.
  for (let last: [number, number, string] | null = null, n = 3 * most; ; n = Math.min(4 * n, 2000)) {
    const rows: { id: string; author_id: string; lap_time_s: number; created_at: number }[] = await c.all(sql`SELECT l.id, l.author_id, l.lap_time_s, l.created_at FROM laps l WHERE ${and(at, ranks(), last && sql`(l.lap_time_s, l.created_at, l.id) > (${last[0]}, ${last[1]}, ${last[2]})`)}
      AND l.author_id NOT IN (SELECT to_id FROM ties WHERE kind = 'block' AND by_id = ${c.who} UNION ALL SELECT by_id FROM ties WHERE kind = 'block' AND to_id = ${c.who}) ORDER BY l.lap_time_s, l.created_at, l.id LIMIT ${n}`)
    for (const r of rows) { if (!who.has(r.author_id)) who.set(r.author_id, r.id); if (who.size === most) return [...who.values()] }
    const end = rows.at(-1)
    if (rows.length < n || !end) return [...who.values()]
    last = [end.lap_time_s, end.created_at, end.id]
  }
}
