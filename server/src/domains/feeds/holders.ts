// How many records each driver holds (migrations/0088_order.sql) is moved by one as the book changes. Should it ever be wrong, it is for a day at most: the clean-up counts them all once more, and writes only what differs.
import type { Ctx } from '../../ctx'
import { readOf, wrote } from '../../health'
import { sql } from '../../sql'

const DAY = 864e5
export async function recount(c: Ctx): Promise<void> {
  if (((await readOf<object>(c, 'holders'))?.at ?? 0) > c.now - DAY) return
  const [put, off] = await c.batch([
    sql`INSERT INTO holders SELECT author_id, COUNT(*) FROM held WHERE steps IS NOT NULL GROUP BY author_id ON CONFLICT DO UPDATE SET n = excluded.n WHERE n <> excluded.n`,
    sql`DELETE FROM holders WHERE NOT EXISTS (SELECT 1 FROM held WHERE author_id = holders.author_id AND steps IS NOT NULL)`,
  ])
  await c.run(wrote('holders', { mended: put! + off! }, c.now))
}
