// Reactions on a whole thing: 'message:<id>', 'story:<id>', 'comment:<id>'. Whoever asks has made sure that the reader may see it.
import type { Reacted, Reaction } from '../../../../web/src/community/types'
import type { Ctx } from '../../ctx'
import { unblocked } from '../../see'
import { list, sql, type Sql } from '../../sql'

export async function reactedTo(c: Ctx, of: readonly string[]): Promise<Map<string, Reacted>> {
  const out = new Map<string, Reacted>()
  if (!of.length) return out
  const rows = await c.all<{ of_id: string; what: Reaction; n: number; mine: number }>(sql`SELECT of_id, what, COUNT(*) AS n, MAX(by_id = ${c.who}) AS mine FROM reactions WHERE of_id IN ${list(of)} AND ${unblocked(c, sql`reactions.by_id`)} GROUP BY of_id, what`)
  for (const r of rows) { const x = out.get(r.of_id) ?? { counts: {} }; x.counts[r.what] = r.n; if (r.mine) x.mine = r.what; out.set(r.of_id, x) }
  return out
}
/** For a batch; null takes it back. `where`: that it may still be done. */
export const react = (c: Ctx, of: string, what: Reaction | null, where: Sql, atM: number | null = null): Sql => (what === null ? sql`DELETE FROM reactions WHERE of_id = ${of} AND by_id = ${c.who}`
  : sql`INSERT INTO reactions (of_id, by_id, what, at_m, at) SELECT ${of}, ${c.who}, ${what}, ${atM}, ${c.now} WHERE ${where} ON CONFLICT (of_id, by_id) DO UPDATE SET what = excluded.what, at_m = excluded.at_m, at = excluded.at`)
