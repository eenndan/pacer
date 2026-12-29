// What goes for good, with everything that hangs on it: at once or not at all. The files are only let go here; the clean-up takes the bytes (cron.ts).
import { need, type Ctx } from '../../ctx'
import { shown } from '../../hears'
import { tell } from '../../live'
import { unsayLap } from '../../news'
import { recountComments } from '../people/comments'
import { recountAnalyses } from '../study/counted'
import { list, sql, Sql } from '../../sql'
import { atOf, ownLap, type OwnRow } from './own'
import { rivalsOf } from '../talk/duels'
import { told } from './told'

/** Whose pages may show the lap: who follows its author, who did something about it, and, of a public one, who is in a day with its author at that track. Asked before it goes. `closed`: only those who may not see it once it is for followers. */
export async function shownTo(c: Ctx, id: string, closed = false): Promise<string[]> {
  const rows = await c.all<{ who: string }>(sql`SELECT DISTINCT who FROM (SELECT by_id AS who FROM marks WHERE what IN ('lap-like', 'lap-save') AND of_id = ${id} UNION ALL SELECT author_id FROM comments WHERE lap_id = ${id}
    UNION ALL SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${c.who}
    UNION ALL SELECT p.user_id FROM day_people i JOIN days d ON d.id = i.day_id JOIN day_people p ON p.day_id = d.id JOIN laps l ON l.id = ${id} WHERE i.user_id = ${c.who} AND i.in_at IS NOT NULL AND p.no_at IS NULL AND l.track_id = d.track_id AND l.visibility = 'public') ${closed ? sql`WHERE who NOT IN (SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${c.who})` : sql``} LIMIT 200`)
  return [...rows.map((r) => r.who), c.who]
}
const gone = (what: string, of: Sql): Sql => sql`DELETE FROM marks WHERE what = ${what} AND of_id IN (${of})`
const quiet = (of: Sql): Sql => sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE key IN (${of})`
/** All that no foreign key takes along, for the laps `ids`; then the laps, and with them their data, comments, comparisons and requests for a review. */
export function without(ids: readonly string[]): Sql[] {
  const laps = list(ids), said = sql`SELECT id FROM comments WHERE lap_id IN ${laps}`, compared = sql`SELECT id FROM analyses WHERE a_id IN ${laps} UNION SELECT id FROM analyses WHERE b_id IN ${laps}`
  const looked = sql`SELECT v.id FROM reviews v JOIN review_asks k ON k.id = v.ask_id WHERE k.lap_id IN ${laps}`
  return [
    quiet(sql`SELECT value FROM laps l, json_each(json_array(l.clip_key, l.poster_key, l.tele_key)) WHERE l.id IN ${laps} AND value IS NOT NULL
      UNION SELECT small_key FROM films WHERE small_key IS NOT NULL AND lap_id IN ${laps} UNION SELECT sound_key FROM analyses WHERE sound_key IS NOT NULL AND id IN (${compared}) UNION SELECT sound_key FROM reviews WHERE sound_key IS NOT NULL AND id IN (${looked})`),
    gone('lap-like', laps), gone('lap-save', laps), gone('comment-like', said), gone('analysis-like', compared), gone('review-helped', looked),
    sql`DELETE FROM reactions WHERE of_id IN (SELECT 'comment:' || id FROM comments WHERE lap_id IN ${laps})`,
    sql`DELETE FROM reactions WHERE (of_id, by_id) IN (SELECT r.of_id, r.by_id FROM json_each(${JSON.stringify(ids)}) j CROSS JOIN reactions r ON r.of_id >= 'place:' || j.value || ':' AND r.of_id < 'place:' || j.value || ';')`,
    unsayLap(ids),
    // These outlive the lap: a goal keeps its time, a request its question.
    sql`UPDATE goals SET lap_id = NULL WHERE lap_id IN ${laps}`, sql`UPDATE review_asks SET vs_id = NULL WHERE vs_id IN ${laps}`,
    sql`DELETE FROM laps WHERE id IN ${laps}`,
  ]
}

export async function remove(c: Ctx, postId: string): Promise<void> {
  const r = await ownLap(c, postId, 'Only its author can delete a lap.', true), who = !shown(r, true) ? [c.who] : await shownTo(c, r.id)
  await c.batch([...without([r.id]), ...(r.kept_by ? [] : told(c, atOf(r)))])
  tell(c, who, { names: ['activity'], gone: { all: [r.id] } })
  // Of one that does not rank a duel has nothing to say, nor is it anybody's to know that there was one (SRV-102).
  if (shown(r, false)) tell(c, await rivalsOf(c, r.track_id), { names: ['duels'] })
}

/** Who has one of these public laps before them without following whose it is, and is not parted from them. */
export const nearLaps = async (c: Ctx, ids: readonly string[], by = c.who): Promise<string[]> => (ids.length ? await c.all<{ id: string }>(sql`SELECT DISTINCT x.id FROM (SELECT by_id AS id FROM marks WHERE what IN ('lap-like', 'lap-save') AND of_id IN ${list(ids)} UNION SELECT author_id FROM comments WHERE lap_id IN ${list(ids)}) x
  WHERE x.id <> ${by} AND NOT EXISTS (SELECT 1 FROM ties WHERE kind IN ('follow', 'block') AND by_id = x.id AND to_id = ${by}) AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND by_id = ${by} AND to_id = x.id) LIMIT 200`) : []).map((r) => r.id)

/** Everything the reader shared or said, for good (WEB-111): their laps, comments, comparisons, stories, reviews, duels, messages, and the tracks they added where nobody else has anything. Their profile, likes of laps, follows, goals, shelf, and
 *  what others sent them in files stay. */
export async function removeAll(c: Ctx): Promise<{ laps: number; comments: number }> {
  need(c)
  const me = c.who, rivals = await rivalsOf(c), own = await c.all<OwnRow>(sql`SELECT * FROM laps WHERE author_id = ${me} AND kept_by IS NULL ORDER BY created_at, id`), ids = own.map((r) => r.id)
  const said = sql`SELECT id FROM comments WHERE author_id = ${me} UNION SELECT id FROM comments WHERE reply_to IN (SELECT id FROM comments WHERE author_id = ${me})`, compared = sql`SELECT id FROM analyses WHERE author_id = ${me}`
  const looked = sql`SELECT id FROM reviews WHERE by_id = ${me} UNION SELECT v.id FROM reviews v JOIN review_asks k ON k.id = v.ask_id WHERE k.by_id = ${me}`, stories = sql`SELECT 'story:' || id FROM stories WHERE by_id = ${me}`
  const [n, under, on, who] = await Promise.all([
    c.one<{ n: number }>(sql`SELECT COUNT(*) AS n FROM comments WHERE author_id = ${me} AND gone_at IS NULL`), c.all<{ id: string }>(sql`SELECT DISTINCT lap_id AS id FROM comments WHERE author_id = ${me}`),
    c.all<{ id: string }>(sql`SELECT DISTINCT analysis_id AS id FROM analysis_comments WHERE author_id = ${me}`), c.all<{ id: string }>(sql`SELECT by_id AS id FROM ties WHERE kind = 'follow' AND to_id = ${me} LIMIT 200`),
  ])
  // Of each class at each track the first lap: the record's history is told anew from there on.
  const first = new Map<string, OwnRow>()
  for (const r of own) { const k = `${r.track_id}|${r.vehicle_class}`; if (!first.has(k)) first.set(k, r) }
  const empty = sql`SELECT t.id FROM tracks t WHERE t.added_by = ${me} AND NOT EXISTS (SELECT 1 FROM laps WHERE track_id = t.id) AND NOT EXISTS (SELECT 1 FROM goals WHERE track_id = t.id AND user_id <> ${me})
    AND NOT EXISTS (SELECT 1 FROM challenges WHERE track_id = t.id AND made_by IS NOT ${me}) AND NOT EXISTS (SELECT 1 FROM duels WHERE track_id = t.id)`
  // Who does not follow and has one of them on a page of their own: they liked it, kept it, or said something under it.
  const near = await nearLaps(c, own.filter((r) => shown(r, false)).map((r) => r.id))
  await c.batch([
    ...without(ids),
    quiet(sql`SELECT sound_key FROM analyses WHERE author_id = ${me} AND sound_key IS NOT NULL UNION SELECT sound_key FROM reviews WHERE id IN (${looked}) AND sound_key IS NOT NULL UNION SELECT sound_key FROM messages WHERE by_id = ${me} AND sound_key IS NOT NULL`),
    gone('comment-like', said), gone('analysis-like', compared), gone('review-helped', looked),
    sql`DELETE FROM marks WHERE by_id = ${me} AND what IN ('review-helped', 'note-done')`,
    sql`DELETE FROM reactions WHERE of_id IN (SELECT 'comment:' || id FROM (${said})) OR of_id IN (SELECT 'message:' || id FROM messages WHERE by_id = ${me}) OR of_id IN (${stories}) OR by_id = ${me}`,
    sql`DELETE FROM comments WHERE author_id = ${me}`,
    recountComments(sql`id IN ${list(under.map((x) => x.id))}`),
    sql`DELETE FROM analysis_comments WHERE author_id = ${me}`,
    recountAnalyses(sql`id IN ${list(on.map((x) => x.id))}`),
    sql`DELETE FROM laid WHERE by_id = ${me}`, sql`DELETE FROM analyses WHERE author_id = ${me}`, sql`DELETE FROM review_asks WHERE by_id = ${me} OR (offered = 1 AND id IN (SELECT ask_id FROM reviews WHERE by_id = ${me}))`, sql`DELETE FROM reviews WHERE by_id = ${me}`,
    sql`DELETE FROM stories WHERE by_id = ${me}`, sql`DELETE FROM highlights WHERE by_id = ${me}`, sql`DELETE FROM collections WHERE owner_id = ${me}`, sql`DELETE FROM collection_looked WHERE user_id = ${me}`,
    sql`DELETE FROM duels WHERE from_id = ${me}`, sql`DELETE FROM duel_words WHERE by_id = ${me}`, sql`DELETE FROM club_posts WHERE by_id = ${me}`, sql`DELETE FROM club_answers WHERE user_id = ${me}`, sql`DELETE FROM day_words WHERE by_id = ${me}`, sql`DELETE FROM day_links WHERE by_id = ${me}`, sql`DELETE FROM day_people WHERE user_id = ${me}`, sql`DELETE FROM messages WHERE by_id = ${me}`,
    // What others were told of all this; who follows and who likes stays so.
    sql`DELETE FROM news WHERE who_id = ${me} AND user_id <> ${me} AND kind NOT IN ('follow', 'like')`,
    ...[...first.values()].flatMap((r) => told(c, atOf(r))),
    sql`DELETE FROM goals WHERE user_id = ${me} AND track_id IN (${empty})`, sql`DELETE FROM challenges WHERE made_by = ${me} AND track_id IN (${empty})`, sql`DELETE FROM tracks WHERE id IN (${empty})`,
    // A track of theirs with somebody else's lap stays, and is nobody's: whoever added it saw it with no lap on it, and knew that there is one they may not see (SRV-102).
    sql`UPDATE tracks SET added_by = NULL WHERE added_by = ${me} AND NOT EXISTS (SELECT 1 FROM goals WHERE track_id = tracks.id AND user_id = ${me})`,
  ])
  // Whoever follows is told of what they could see, not how many there were beside.
  const names = ['activity', 'stories', 'messages']
  tell(c, [me], { names, gone: { all: ids.slice(0, 2000) } })
  const of = (follows: boolean): string[] => own.filter((r) => shown(r, follows)).map((r) => r.id).slice(0, 2000)
  tell(c, who.map((x) => x.id), { names, gone: { all: of(true) } })
  tell(c, near, { names, gone: { all: of(false) } })
  tell(c, rivals, { names: ['duels'] })
  return { laps: ids.length, comments: n?.n ?? 0 }
}
