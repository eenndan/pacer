// Whose open page may hear of a lap (SRV-102.24): whoever may see it, and nobody else, not even that something moved. The live line carries ids alone, and an id of a lap one may not see still says that there is one.
import type { Ctx } from './ctx'
import { sql, Sql } from './sql'

/** What of somebody's laps another has on their page at the most: none out of a file, none that staff hid. `follows`: they follow whose it is. */
export const shown = (l: { visibility: string; kept_by: string | null; hidden_at: number | null }, follows: boolean): boolean => l.kept_by === null && l.hidden_at === null && (l.visibility === 'public' || (follows && l.visibility === 'followers'))
/** `l`, for a person who is a row and not the reader. */
const seenBy = (u: Sql): Sql => sql`(${u} = l.author_id OR (l.gone_at IS NULL AND l.kept_by IS NULL AND l.hidden_at IS NULL AND (l.visibility = 'public' OR (l.visibility = 'followers' AND EXISTS (SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${u} AND to_id = l.author_id)))
  AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND by_id = ${u} AND to_id = l.author_id) AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND by_id = l.author_id AND to_id = ${u})))`
/** Of these people those who may see this lap, and whose it is. */
export const whoSee = async (c: Ctx, lap: string, who: Iterable<string>): Promise<string[]> => (await c.all<{ id: string }>(sql`SELECT j.value AS id FROM json_each(${JSON.stringify([...new Set(who)])}) j CROSS JOIN laps l ON l.id = ${lap} WHERE ${seenBy(new Sql('j.value', []))}`)).map((r) => r.id)
/** Those to whom something was truly told by this question. News of a lap somebody may not see is laid down all the same, for the day it is opened to them (news.ts `say`): till then their page hears nothing. */
export async function toldNow(c: Ctx): Promise<Set<string>> {
  const all = [...c.told].filter((id) => !c.surely.has(id))
  return new Set([...c.surely, ...(all.length ? (await c.all<{ id: string }>(sql`SELECT j.value AS id FROM json_each(${JSON.stringify(all)}) j WHERE EXISTS (SELECT 1 FROM news n WHERE n.user_id = j.value AND n.at = ${c.now}
    AND (json_extract(n.data, '$.lap') IS NULL OR EXISTS (SELECT 1 FROM laps l WHERE l.id = json_extract(n.data, '$.lap') AND ${seenBy(new Sql('j.value', []))})))`)).map((r) => r.id) : [])])
}
