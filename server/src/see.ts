// Who may see what. Every query that shows somebody a lap or a person has one of these in it, and nowhere else is it decided.
import { SocialError, type Commenters, type Messagers } from '../../web/src/social/contracts'
import { Ctx } from './ctx'
import { and, sql, Sql } from './sql'

/** Neither has blocked the other. `whom`: a column with a user's id, as SQL. */
export const unblocked = (c: Ctx, whom: Sql): Sql => sql`NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND ((by_id = ${c.who} AND to_id = ${whom}) OR (by_id = ${whom} AND to_id = ${c.who})))`
export const unmuted = (c: Ctx, whom: Sql): Sql => sql`NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'mute' AND by_id = ${c.who} AND to_id = ${whom})`
export const followed = (c: Ctx, whom: Sql): Sql => sql`EXISTS (SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${c.who} AND to_id = ${whom})`
/** By a row's `by_id` and `visibility`. */
export const open = (c: Ctx, by: Sql, visibility: Sql): Sql => sql`(${by} = ${c.who} OR ((${visibility} = 'public' OR (${visibility} = 'followers' AND ${followed(c, by)})) AND ${unblocked(c, by)}))`
/** Laps the reader may see: `FROM laps l WHERE ${seesLap(c)}`. A lap out of a file is its keeper's alone; one hidden by staff its author's. */
export const seesLap = (c: Ctx, l = 'l'): Sql => { const t = (x: string) => new Sql(`${l}.${x}`, []); return and(sql`${t('gone_at')} IS NULL`, sql`(${t('kept_by')} IS NULL OR ${t('kept_by')} = ${c.who})`, sql`(${t('hidden_at')} IS NULL OR ${t('author_id')} = ${c.who})`, sql`(${t('kept_by')} = ${c.who} OR ${open(c, t('author_id'), t('visibility'))})`) }
/** Laps that are ranked, the same for every reader: public, there, not out of a file, not of the demo, not hidden. */
export const ranks = (l = 'l'): Sql => new Sql(`(${l}.visibility = 'public' AND ${l}.gone_at IS NULL AND ${l}.kept_by IS NULL AND ${l}.demo = 0 AND ${l}.hidden_at IS NULL)`, [])
/** Whose laps count for nothing for this reader: blocked either way, or banned. For a question about many laps: read once, where `unblocked` asks at each row. */
export const away = (c: Ctx): Sql => sql`(SELECT id FROM users WHERE banned_at IS NOT NULL UNION ALL SELECT to_id FROM ties WHERE kind = 'block' AND by_id = ${c.who} UNION ALL SELECT by_id FROM ties WHERE kind = 'block' AND to_id = ${c.who})`
/** The laps that rank, as this reader finds them: `ranks` without those of whom they do not see. */
export const ranksFor = (c: Ctx, l = 'l'): Sql => sql`${ranks(l)} AND ${new Sql(`${l}.author_id`, [])} NOT IN ${away(c)}`
/** `seesLap` of the laps that do NOT rank, for counting many: with `ranksFor` it is all a reader sees. */
export const apartFor = (c: Ctx, l = 'l'): Sql => { const t = (x: string) => new Sql(`${l}.${x}`, []); return sql`(${t('visibility')} <> 'public' OR ${t('kept_by')} IS NOT NULL OR ${t('demo')} <> 0 OR ${t('hidden_at')} IS NOT NULL) AND ${seesLap(c, l)} AND (${t('kept_by')} IS NOT NULL OR ${t('author_id')} NOT IN ${away(c)})` }

export const isBlocked = async (c: Ctx, whom: string): Promise<boolean> => whom !== c.who && !!(await c.one(sql`SELECT 1 FROM ties WHERE kind = 'block' AND ((by_id = ${c.who} AND to_id = ${whom}) OR (by_id = ${whom} AND to_id = ${c.who})) LIMIT 1`))
const ties = async (c: Ctx, by: string, to: string): Promise<boolean> => !!(await c.one(sql`SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${by} AND to_id = ${to}`))
/** Whether the reader may comment to, write to or compare with `whom`, by that person's own rule. Throws 'forbidden'. */
export async function reach(c: Ctx, whom: string, rule: 'comments' | 'compare' | 'messages'): Promise<void> {
  if (whom === c.who) return
  if (await isBlocked(c, whom)) throw new SocialError('not-found', "They aren't here any more.")
  const r = (await c.one<{ r: Commenters | Messagers }>(sql`SELECT ${new Sql(`${rule}_for`, [])} AS r FROM users WHERE id = ${whom}`))?.r
  const may = r === 'everyone' || (r === 'followers' && (await ties(c, c.who, whom))) || (r === 'following' && (await ties(c, whom, c.who)))
  if (!may) throw new SocialError('forbidden', 'They do not take this from everybody.')
}
