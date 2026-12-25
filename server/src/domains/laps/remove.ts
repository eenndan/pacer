// What goes for good, with everything that hangs on it: at once or not at all. The files are only let go here; the clean-up takes the bytes (cron.ts).
import { need, type Ctx } from '../../ctx'
import { tell } from '../../live'
import { unsayLap } from '../../news'
import { followed } from '../../see'
import { list, sql, Sql } from '../../sql'
import { atOf, ownLap } from './own'
import { told } from './told'

/** Whose pages may show the lap: who follows its author, and who did something about it. Asked before it goes. `closed`: only those who may not see it once it is for followers. */
export async function shownTo(c: Ctx, id: string, closed = false): Promise<string[]> {
  const rows = await c.all<{ who: string }>(sql`SELECT DISTINCT who FROM (SELECT by_id AS who FROM marks WHERE what IN ('lap-like', 'lap-save') AND of_id = ${id} UNION ALL SELECT author_id FROM comments WHERE lap_id = ${id}
    UNION ALL SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${c.who}) ${closed ? sql`WHERE who NOT IN (SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${c.who})` : sql``} LIMIT 200`)
  return [...rows.map((r) => r.who), c.who]
}
const gone = (what: string, of: Sql): Sql => sql`DELETE FROM marks WHERE what = ${what} AND of_id IN (${of})`
const quiet = (of: Sql): Sql => sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE key IN (${of})`
/** All that no foreign key takes along, for the laps `ids`; then the laps, and with them their data, comments, comparisons and requests for a review. */
function without(ids: readonly string[]): Sql[] {
  const laps = list(ids), said = sql`SELECT id FROM comments WHERE lap_id IN ${laps}`, compared = sql`SELECT id FROM analyses WHERE a_id IN ${laps} UNION SELECT id FROM analyses WHERE b_id IN ${laps}`
  const looked = sql`SELECT v.id FROM reviews v JOIN review_asks k ON k.id = v.ask_id WHERE k.lap_id IN ${laps}`
  return [
    quiet(sql`SELECT value FROM laps l, json_each(json_array(l.clip_key, l.poster_key, l.tele_key)) WHERE l.id IN ${laps} AND value IS NOT NULL
      UNION SELECT sound_key FROM analyses WHERE sound_key IS NOT NULL AND id IN (${compared}) UNION SELECT sound_key FROM reviews WHERE sound_key IS NOT NULL AND id IN (${looked})`),
    gone('lap-like', laps), gone('lap-save', laps), gone('comment-like', said), gone('analysis-like', compared), gone('review-helped', looked),
    sql`DELETE FROM reactions WHERE of_id IN (SELECT 'comment:' || id FROM comments WHERE lap_id IN ${laps})`,
    ...ids.map((id) => sql`DELETE FROM reactions WHERE of_id >= ${`place:${id}:`} AND of_id < ${`place:${id};`}`),
    ...ids.map(unsayLap),
    sql`DELETE FROM laps WHERE id IN ${laps}`,
  ]
}

export async function remove(c: Ctx, postId: string): Promise<void> {
  const r = await ownLap(c, postId, 'Only its author can delete a lap.', true), who = r.kept_by ? [c.who] : await shownTo(c, r.id)
  await c.batch([...without([r.id]), ...(r.kept_by ? [] : told(c, atOf(r)))])
  tell(c, who, { names: ['activity'], gone: { all: [r.id] } })
}
