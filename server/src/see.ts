// Who may see what. Every query that shows somebody a lap or a person has one of these in it, and nowhere else is it decided.
import { SocialError, type Commenters, type Messagers, type Visibility } from '../../web/src/social/contracts'
import { Ctx } from './ctx'
import { and, sql, Sql } from './sql'

/** Neither has blocked the other. `whom`: a column with a user's id, as SQL. Two looks into an index that find nothing for nearly everybody, and what is not found is no row read; as one with OR in it, it was two rows a time (SRV-99). With its table, if that has a `by_id`, a `to_id`, a `kind` or an `at` too: else it is taken for the one in here. */
export const unblocked = (c: Ctx, whom: Sql): Sql => sql`(NOT EXISTS (SELECT 1 FROM ties cut WHERE cut.kind = 'block' AND cut.by_id = ${c.who} AND cut.to_id = ${whom}) AND NOT EXISTS (SELECT 1 FROM ties cut WHERE cut.kind = 'block' AND cut.by_id = ${whom} AND cut.to_id = ${c.who}))`
export const unmuted = (c: Ctx, whom: Sql): Sql => sql`NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'mute' AND by_id = ${c.who} AND to_id = ${whom})`
export const followed = (c: Ctx, whom: Sql): Sql => sql`EXISTS (SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${c.who} AND to_id = ${whom})`
/** By a row's `by_id` and `visibility`. `met`: that neither has blocked the other, where the question has asked it already, once for all of somebody's. */
export const open = (c: Ctx, by: Sql, visibility: Sql, met = unblocked(c, by)): Sql => sql`(${by} = ${c.who} OR ((${visibility} = 'public' OR (${visibility} = 'followers' AND ${followed(c, by)})) AND ${met}))`
/** Laps the reader may see: `FROM laps l WHERE ${seesLap(c)}`. A lap out of a file is its keeper's alone; one hidden by staff its author's. */
export const seesLap = (c: Ctx, l = 'l', met?: Sql): Sql => { const t = (x: string) => new Sql(`${l}.${x}`, []); return and(sql`${t('gone_at')} IS NULL`, sql`(${t('kept_by')} IS NULL OR ${t('kept_by')} = ${c.who})`, sql`(${t('hidden_at')} IS NULL OR ${t('author_id')} = ${c.who})`, sql`(${t('kept_by')} = ${c.who} OR ${open(c, t('author_id'), t('visibility'), met)})`) }
/** Laps that are ranked, the same for every reader: public, there, not out of a file, not of the demo, not hidden. */
export const ranks = (l = 'l'): Sql => new Sql(`(${l}.visibility = 'public' AND ${l}.gone_at IS NULL AND ${l}.kept_by IS NULL AND ${l}.demo = 0 AND ${l}.hidden_at IS NULL)`, [])
/** The laps that count as one's own best for oneself, whoever else sees them (SRV-102.9): all one drove and shared here, also for followers or oneself alone. For the reader's own view and no other: nobody else is to
 *  learn that there is such a lap. In the words of `laps_own` (0005_tracks_own.sql). */
export const counts = (l = 'l'): Sql => new Sql(`(${l}.gone_at IS NULL AND ${l}.kept_by IS NULL AND ${l}.demo = 0)`, [])
/** Whom the reader blocked, and who blocked them: `unblocked` read once, for a question about many people. */
export const barred = (c: Ctx): Sql => sql`(SELECT to_id FROM ties WHERE kind = 'block' AND by_id = ${c.who} UNION ALL SELECT by_id FROM ties WHERE kind = 'block' AND to_id = ${c.who})`
/** Not shut out by staff. `whom`: a column with a user's id. Looked for among those who are, in an index of these alone: of anybody else nothing is found there, and so no row is read, however many were ever shut out. */
export const stays = (whom: Sql): Sql => sql`NOT EXISTS (SELECT 1 FROM users ban INDEXED BY users_banned WHERE ban.id = ${whom} AND ban.banned_at IS NOT NULL)`
/** Whom this reader finds, and whose laps count for them: neither blocked either way nor shut out (SRV-99). For `NOT IN ${away}`, which read all who were ever shut out, twice a question, and more with each. */
export const inSight = (c: Ctx, whom: Sql): Sql => sql`(${unblocked(c, whom)} AND ${stays(whom)})`
/** Whose laps count for nothing for this reader, all of them: only for a question that goes through them. Whether somebody is one of them says `inSight`. */
export const away = (c: Ctx): Sql => sql`(SELECT id FROM users WHERE banned_at IS NOT NULL UNION ALL SELECT to_id FROM ties WHERE kind = 'block' AND by_id = ${c.who} UNION ALL SELECT by_id FROM ties WHERE kind = 'block' AND to_id = ${c.who})`
/** Whom the reader blocked and who blocked them, as `away` has them: for `NOT IN` where `unblocked` would ask at each of many rows. */
export const cut = (c: Ctx): Sql => sql`(SELECT to_id FROM ties WHERE kind = 'block' AND by_id = ${c.who} UNION ALL SELECT by_id FROM ties WHERE kind = 'block' AND to_id = ${c.who})`
/** The laps that rank, as this reader finds them: `ranks` without those of whom they do not see. */
export const ranksFor = (c: Ctx, l = 'l'): Sql => sql`${ranks(l)} AND ${inSight(c, new Sql(`${l}.author_id`, []))}`
/** `seesLap` of the laps that do NOT rank, for counting many: with `ranksFor` it is all a reader sees. At a track or a few; at all of them `allApart`. */
export const apartFor = (c: Ctx, l = 'l'): Sql => { const t = (x: string) => new Sql(`${l}.${x}`, []); return sql`(${t('visibility')} <> 'public' OR ${t('kept_by')} IS NOT NULL OR ${t('demo')} <> 0 OR ${t('hidden_at')} IS NOT NULL) AND ${seesLap(c, l)} AND (${t('kept_by')} IS NOT NULL OR ${inSight(c, t('author_id'))})` }
/** Those laps at every track there is: `FROM ${allApart(c)}`, as `l`. Found by whose they are (their own, kept by them, for the
 *  followers of whom they follow, the demo's), not among all of them; that they may see each is asked as ever. UNION ALL: for a
 *  plain UNION each part is read in the order of ids, which is the whole table. `also`: about `a`. */
export const allApart = (c: Ctx, also: Sql = sql`1`): Sql => {
  const not = (l: string) => new Sql(`(${l}.visibility <> 'public' OR ${l}.kept_by IS NOT NULL OR ${l}.demo <> 0 OR ${l}.hidden_at IS NOT NULL)`, [])
  return sql`(SELECT l.* FROM (SELECT DISTINCT row FROM (SELECT a.rowid AS row FROM laps a WHERE a.author_id = ${c.who} AND ${not('a')} AND ${also} UNION ALL SELECT a.rowid FROM laps a WHERE a.kept_by = ${c.who} AND a.kept_by IS NOT NULL AND ${also}
      UNION ALL SELECT a.rowid FROM ties f CROSS JOIN laps a ON a.author_id = f.to_id AND a.visibility = 'followers' AND ${not('a')} WHERE f.kind = 'follow' AND f.by_id = ${c.who} AND ${also} UNION ALL SELECT a.rowid FROM laps a WHERE a.demo <> 0 AND ${also})) x
    CROSS JOIN laps l ON l.rowid = x.row WHERE ${not('l')} AND ${seesLap(c)} AND (l.kept_by IS NOT NULL OR ${inSight(c, new Sql('l.author_id', []))})) l`
}
/** Those laps at these tracks (`at`: `(SELECT ...)`), as `l`, whoever's they are: of others' private ones not a row is read, and nothing of what the reader or whom they follow drove elsewhere. Each index by its name: left to itself the database looked for the demo's among all.
 *  `few`: whom they follow have so few for their followers that those are gone through, and not all there are at the tracks. */
export const apartAt = (c: Ctx, at: Sql, few: boolean): Sql => {
  const not = (l: string) => new Sql(`(${l}.visibility <> 'public' OR ${l}.kept_by IS NOT NULL OR ${l}.demo <> 0 OR ${l}.hidden_at IS NOT NULL)`, [])
  return sql`(SELECT l.* FROM (SELECT DISTINCT row FROM (SELECT a.rowid AS row FROM laps a INDEXED BY laps_apart_at WHERE a.track_id IN ${at} AND a.visibility IN ('public', 'followers', 'private') AND a.author_id = ${c.who} AND ${not('a')}
      UNION ALL ${few ? sql`SELECT a.rowid FROM ties f CROSS JOIN laps a INDEXED BY laps_apart_by ON a.author_id = f.to_id AND a.visibility = 'followers' AND a.visibility <> 'public' WHERE f.kind = 'follow' AND f.by_id = ${c.who} AND +a.track_id IN ${at}`
        : sql`SELECT a.rowid FROM laps a INDEXED BY laps_apart_at WHERE a.track_id IN ${at} AND a.visibility = 'followers' AND a.visibility <> 'public' AND ${followed(c, new Sql('a.author_id', []))}`}
      UNION ALL SELECT a.rowid FROM laps a INDEXED BY laps_kept WHERE a.kept_by = ${c.who} AND a.kept_by IS NOT NULL AND a.track_id IN ${at} UNION ALL SELECT a.rowid FROM laps a INDEXED BY laps_demo WHERE a.demo <> 0 AND a.track_id IN ${at})) x
    CROSS JOIN laps l ON l.rowid = x.row WHERE ${not('l')} AND ${seesLap(c)} AND (l.kept_by IS NOT NULL OR ${inSight(c, new Sql('l.author_id', []))})) l`
}

export const isBlocked = async (c: Ctx, whom: string): Promise<boolean> => whom !== c.who && !!(await c.one(sql`SELECT 1 FROM ties WHERE kind = 'block' AND ((by_id = ${c.who} AND to_id = ${whom}) OR (by_id = ${whom} AND to_id = ${c.who})) LIMIT 1`))
const ties = async (c: Ctx, by: string, to: string): Promise<boolean> => !!(await c.one(sql`SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${by} AND to_id = ${to}`))
/** Whether the reader may comment to, write to or compare with `whom`, by that person's own rule. Throws 'forbidden'. */
export async function reach(c: Ctx, whom: string, rule: 'comments' | 'compare' | 'messages'): Promise<void> {
  if (whom === c.who) return
  if (await isBlocked(c, whom)) throw new SocialError('not-found', "They aren't here any more.")
  const r = (await c.one<{ r: Commenters | Messagers }>(sql`SELECT ${new Sql(`${rule}_for`, [])} AS r FROM users WHERE id = ${whom}`))?.r
  const may = r === 'everyone' || (r === 'followers' && (await ties(c, c.who, whom))) || ((r === 'following' || r === 'only') && (await ties(c, whom, c.who)))
  if (!may) throw new SocialError('forbidden', 'They do not take this from everybody.')
}

const col = (x: string): Sql => new Sql(x, [])
/** Comparisons the reader may see: `FROM ${ANALYSES} WHERE ${seesAnalysis(c)}`, no wider than either of its laps. One hidden by staff is its author's alone. */
export const ANALYSES = col('analyses x JOIN laps a ON a.id = x.a_id JOIN laps b ON b.id = x.b_id')
/** Not taken out of sight by staff, but for who wrote it. `x`: the table's name in the question. */
export const shownOf = (c: Ctx, x: string, by = 'by_id'): Sql => sql`(${new Sql(`${x}.hidden_at`, [])} IS NULL OR ${new Sql(`${x}.${by}`, [])} = ${c.who})`
export const seesAnalysis = (c: Ctx): Sql => and(seesLap(c, 'a'), seesLap(c, 'b'), sql`x.author_id = ${c.who} OR (x.hidden_at IS NULL AND 'private' NOT IN (x.visibility, a.visibility, b.visibility) AND a.kept_by IS NULL AND b.kept_by IS NULL
  AND ('followers' NOT IN (x.visibility, a.visibility, b.visibility) OR ${followed(c, col('x.author_id'))}) AND ${unblocked(c, col('x.author_id'))})`, stays(col('x.author_id')))
/** One that was offered (SRV-97.21) is there as long as its review is. Requests for a review: one's own, those to oneself, to a club one is in, to anyone; and only with the lap they are about. */
export const ASKS = col('review_asks k JOIN laps l ON l.id = k.lap_id')
export const seesAsk = (c: Ctx): Sql => and(seesLap(c), sql`k.offered = 0 OR EXISTS (SELECT 1 FROM reviews o WHERE o.ask_id = k.id AND o.gone_at IS NULL AND ${shownOf(c, 'o')} AND ${unblocked(c, col('o.by_id'))} AND ${stays(col('o.by_id'))})`, sql`k.by_id = ${c.who} OR k.anyone = 1 OR EXISTS (SELECT 1 FROM review_people WHERE ask_id = k.id AND user_id = ${c.who})
  OR EXISTS (SELECT 1 FROM club_members WHERE club_id = k.club_id AND user_id = ${c.who} AND left_at IS NULL)`, unblocked(c, col('k.by_id')), stays(col('k.by_id')))
/** `seesLap` for the laps of one driver, where all of theirs are asked about: how the two are tied is asked once and not at each lap. Without copies out of files. `kinds`: the visibilities there are
 *  for this reader, for an index that begins with it. Null: none of them. */
export async function seesLapsOf(c: Ctx, author: string): Promise<{ laps: Sql; kinds: readonly Visibility[] } | null> {
  const mine = author === c.who, [shut, follows] = mine ? [false, true] : await Promise.all([isBlocked(c, author), ties(c, c.who, author)]), kinds = (['public', 'followers', 'private'] as const).slice(0, mine ? 3 : follows ? 2 : 1)
  return shut ? null : { kinds, laps: new Sql(`(l.gone_at IS NULL AND l.kept_by IS NULL${mine ? '' : ` AND l.hidden_at IS NULL AND l.visibility IN (${kinds.map((k) => `'${k}'`).join()})`})`, []) }
}
