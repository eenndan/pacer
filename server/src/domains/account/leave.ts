// Everything about me, to take along; and the way out, which leaves nothing behind.
import type { User } from '../../../../web/src/social/contracts'
import { need, no, type Ctx } from '../../ctx'
import { charge, limit } from '../../limit'
import { tell } from '../../live'
import { filmClockIn, traceIn } from '../../short'
import { KNOWN } from '../../session'
import { list, sql, Sql } from '../../sql'
import { without } from '../laps/remove'
import { firsts, told } from '../laps/told'
import { listed } from '../talk/messages'
import { outOf } from './codes'
import { recountComments } from '../people/comments'

/** The columns that hold JSON; what a person typed stays the text it is. */
const JSONS = new Set(['mentions', 'drawing', 'setup', 'sectors', 'session', 'clip', 'clip_t', 'said_by', 'trace', 'corners', 'notes', 'stood', 'talk', 'attach', 'body', 'data', 'was', 'result', 'stories', 'transports', 'v', 'vs'])
const row = (r: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(r).map(([k, v]) => {
  if (typeof v !== 'string' || !JSONS.has(k) || !/^[[{]/.test(v)) return [k, v]
  try { return [k, JSON.parse(v) as unknown] } catch { return [k, v] }
}))
const handle = (col: string): Sql => new Sql(`(SELECT handle FROM users WHERE id = ${col})`, [])

/** One part after another, and of a long one a page at a time: with every lap's telemetry it is more than fits in a Worker at once. */
export async function takeOut(c: Ctx): Promise<Response> {
  const me = need(c).id
  await limit(c, 'take-out', 6, 36e5)
  const parts: [string, Sql][] = [
    ['account', sql`SELECT id, handle, name, avatar_seed, bio, home_track_id, vehicle_class, kart, email, created_at, visibility_first, comments_for, compare_for, messages_for, texts_at, texts_version, texts_age FROM users WHERE id = ${me}`],
    ['passkeys', sql`SELECT id, name, transports, made_at, used_at FROM passkeys WHERE user_id = ${me}`],
    ['sessions', sql`SELECT made_at, used_at, ends_at, device FROM sessions WHERE user_id = ${me}`],
    ['browsers', sql`SELECT at, at + ${KNOWN} AS until FROM known WHERE user_id = ${me}`],
    ['ties', sql`SELECT kind, to_id, CASE WHEN NOT EXISTS (SELECT 1 FROM ties o WHERE o.kind = 'block' AND o.by_id = ties.to_id AND o.to_id = ${me}) THEN ${handle('to_id')} END AS handle, at FROM ties WHERE by_id = ${me}`],
    ['marks', sql`SELECT what, of_id, at FROM marks WHERE by_id = ${me}`],
    ['comments', sql`SELECT * FROM comments WHERE author_id = ${me}`],
    ['tried', sql`SELECT * FROM tried WHERE user_id = ${me}`],
    ['goals', sql`SELECT * FROM goals WHERE user_id = ${me}`],
    ['reactions', sql`SELECT of_id, what, at_m, at FROM reactions WHERE by_id = ${me}`],
    ['tracks', sql`SELECT id, name, country, length_m, added_at FROM tracks WHERE added_by = ${me}`],
    ['clubs', sql`SELECT * FROM clubs WHERE made_by = ${me}`],
    ['memberships', sql`SELECT club_id, joined_at, left_at, quiet_at FROM club_members WHERE user_id = ${me}`],
    ['earlierMemberships', sql`SELECT club_id, joined_at, left_at FROM club_was WHERE user_id = ${me}`],
    ['clubThings', sql`SELECT * FROM club_things WHERE by_id = ${me}`],
    ['clubPosts', sql`SELECT * FROM club_posts WHERE by_id = ${me}`],
    ['clubAnswers', sql`SELECT * FROM club_answers WHERE user_id = ${me}`],
    // Those they keep, whole, with who stands in them; and where they stand themselves.
    ['races', sql`SELECT * FROM races WHERE by_id = ${me}`],
    ['raceDrivers', sql`SELECT d.race_id, d.id, d.kart, d.name, d.user_id IS ${me} AS me FROM races r CROSS JOIN race_drivers d ON d.race_id = r.id WHERE r.by_id = ${me} UNION SELECT race_id, id, kart, name, 1 FROM race_drivers WHERE user_id = ${me}`],
    ['raceTimes', sql`SELECT t.* FROM races r CROSS JOIN race_times t ON t.race_id = r.id WHERE r.by_id = ${me} UNION SELECT t.* FROM race_drivers d CROSS JOIN race_times t ON t.race_id = d.race_id AND t.driver_id = d.id WHERE d.user_id = ${me}`],
    ['challenges', sql`SELECT * FROM challenges WHERE made_by = ${me}`],
    ['hiddenGroups', sql`SELECT kind, id, at FROM hidden_groups WHERE user_id = ${me}`],
    ['reports', sql`SELECT id, kind, about_id, reason, at, words, name, mail, ref FROM reports WHERE by_id = ${me}`],
    ['objections', sql`SELECT id, at, text, done_at, back, answer FROM objections WHERE user_id = ${me}`],
    ['analyses', sql`SELECT * FROM analyses WHERE author_id = ${me}`],
    ['analysisComments', sql`SELECT * FROM analysis_comments WHERE author_id = ${me}`],
    // The name of a group that is before them, and when something was last said there, as in their list: not of one they left, nor where everybody they knew has blocked them (SRV-101).
    ['conversations', sql`SELECT t.id, CASE WHEN ${listed(c)} THEN t.name END AS name, t.made_at, CASE WHEN ${listed(c)} THEN t.last_at END AS last_at, p.seen_at, p.muted, p.left_at, p.request FROM thread_people p JOIN threads t ON t.id = p.thread_id WHERE p.user_id = ${me}`],
    ['messages', sql`SELECT * FROM messages WHERE by_id = ${me}`],
    ['duels', sql`SELECT * FROM duels WHERE from_id = ${me} OR to_id = ${me}`],
    ['duelWords', sql`SELECT * FROM duel_words WHERE by_id = ${me}`],
    ['days', sql`SELECT d.id, d.track_id, d.on_date, d.from_at, d.made_by = ${me} AS made_by_me, p.asked_at, p.in_at, p.no_at FROM day_people p JOIN days d ON d.id = p.day_id WHERE p.user_id = ${me}`],
    ['dayLaps', sql`SELECT x.day_id, x.lap_id, x.within FROM day_laps x JOIN laps l ON l.id = x.lap_id WHERE l.author_id = ${me}`],
    ['dayWords', sql`SELECT * FROM day_words WHERE by_id = ${me}`],
    ['dayLinks', sql`SELECT day_id, ends_at FROM day_links WHERE by_id = ${me}`],
    ['reviewRequests', sql`SELECT * FROM review_asks WHERE by_id = ${me}`],
    ['reviewsAskedOfMe', sql`SELECT ask_id, user_id FROM review_people WHERE user_id = ${me}`],
    ['reviews', sql`SELECT * FROM reviews WHERE by_id = ${me}`],
    ['stories', sql`SELECT * FROM stories WHERE by_id = ${me}`],
    ['storiesSeen', sql`SELECT story_id, at, vote FROM story_seen WHERE user_id = ${me}`],
    ['highlights', sql`SELECT * FROM highlights WHERE by_id = ${me}`],
    ['collections', sql`SELECT * FROM collections WHERE owner_id = ${me}`],
    ['collectionItems', sql`SELECT i.* FROM collection_items i JOIN collections k ON k.id = i.collection_id WHERE k.owner_id = ${me}`],
    ['guesses', sql`SELECT day, quicker, corner, at FROM guesses WHERE user_id = ${me}`],
    ['activity', sql`SELECT id, kind, who_id, ${handle('who_id')} AS handle, at, data FROM news WHERE user_id = ${me}`],
    ['records', sql`SELECT c, id, v, at FROM kept WHERE user_id = ${me}`],
    ['films', sql`SELECT f.lap_id, f.seen_at, f.keep, f.less, f.small FROM films f JOIN laps l ON l.id = f.lap_id WHERE l.author_id = ${me}`],
    ['laid', sql`SELECT * FROM laid WHERE by_id = ${me}`],
    ['files', sql`SELECT '/media/' || key AS address, size, type, at, used_by FROM blobs WHERE user_id = ${me}`],
  ]
  async function* text(): AsyncGenerator<string> {
    yield `{"value":{"from":"Pacer","at":${c.now}`
    for (const [name, q] of parts) {
      yield `,${JSON.stringify(name)}:[`
      for (let at = 0, n = 200; n === 200; at += n) {
        const rows = await c.all<Record<string, unknown>>(sql`${q} ORDER BY 1, 2 LIMIT 200 OFFSET ${at}`)
        n = rows.length
        if (n) yield (at ? ',' : '') + rows.map((r) => JSON.stringify(row(r))).join(',')
      }
      yield ']'
    }
    // One's own, and the ones kept out of somebody's file.
    yield ',"laps":['
    for (let last = '', some = false; ;) {
      const l = await c.one<Record<string, unknown> & { id: string }>(sql`SELECT l.*, d.trace, d.clip_t, d.corners FROM laps l LEFT JOIN lap_data d ON d.lap_id = l.id WHERE l.id > ${last} AND l.id IN (SELECT id FROM laps WHERE author_id = ${me} UNION SELECT id FROM laps WHERE kept_by = ${me}) ORDER BY l.id LIMIT 1`)
      if (!l) break
      const whole = typeof l.tele_key !== 'string' ? null : await (await c.env.MEDIA.get(l.tele_key))?.text().then((s) => JSON.parse(s) as unknown).catch(() => null)
      const long = { ...(typeof l.trace === 'string' ? { trace: traceIn(l.trace) } : {}), ...(typeof l.clip_t === 'string' ? { clip_t: filmClockIn(l.clip_t) } : {}) }
      yield (some ? ',' : '') + JSON.stringify({ ...row(l), ...long, ...(whole ? { telemetry: whole } : {}) })
      last = l.id
      some = true
    }
    yield ']}}'
  }
  const from = text(), utf8 = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    // What breaks off is no whole JSON: the page says that it did not come.
    pull: async (to) => { const n = await from.next(); if (n.done) { to.close(); charge(c) } else to.enqueue(utf8.encode(n.value)) },
    cancel: async () => { await from.return(undefined); charge(c) },
  })
  return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}

/** Who stands in a report about somebody who has left. */
const NOBODY: User = { id: 'gone', handle: 'gone', name: 'A closed account', avatarSeed: 0, homeTrackId: null, bio: '' }

/** So long the address of somebody staff had shut out opens no new account. */
const OUT = 180 * 864e5

/** The account and all it did, in one go: either everything is gone, or nothing is. Of one that staff has shut the hash of its address stays, and no more. `typed`: the handle once more. */
export async function close(c: Ctx, typed: unknown): Promise<void> {
  const me = need(c), id = me.id
  if (typeof typed !== 'string' || typed.trim().replace(/^@/, '').toLowerCase() !== me.user.handle) throw no(`Type @${me.user.handle} to close the account.`)
  const own = (await c.all<{ id: string }>(sql`SELECT id FROM laps WHERE author_id = ${id} OR kept_by = ${id} ORDER BY created_at DESC`)).map((r) => r.id), boards = await firsts(c, id)
  const near = (await c.all<{ id: string }>(sql`SELECT DISTINCT id FROM (SELECT by_id AS id FROM ties WHERE kind = 'follow' AND to_id = ${id} UNION ALL SELECT p.user_id FROM thread_people p WHERE p.thread_id IN (SELECT thread_id FROM thread_people WHERE user_id = ${id}) UNION ALL SELECT p.user_id FROM day_people p WHERE p.in_at IS NOT NULL AND p.day_id IN (SELECT day_id FROM day_people WHERE user_id = ${id})) LIMIT 200`)).map((r) => r.id).filter((x) => x !== id)
  const its = new Set(me.user.name.toLowerCase().split(/\s+/)), theirs = (await c.all<{ r: string; id: string; name: string }>(sql`SELECT race_id AS r, id, name FROM race_drivers WHERE user_id = ${id}`)).filter((d) => d.name.toLowerCase().split(/\s+/).some((w) => its.has(w))).map((d) => [d.r, d.id])
  const email = (await c.one<{ email: string | null }>(sql`SELECT email FROM users WHERE id = ${id}`))?.email, hash = email ? await outOf(c, email) : ''
  const laps = list(own), comments = sql`(SELECT id FROM comments WHERE author_id = ${id})`, analyses = sql`(SELECT id FROM analyses WHERE author_id = ${id})`,
    // Two questions: of more than five parts in one the database wants none.
    said = sql`(SELECT id FROM stories WHERE by_id = ${id} UNION SELECT id FROM messages WHERE by_id = ${id} UNION SELECT id FROM reviews WHERE by_id = ${id})`, words = sql`(SELECT id FROM analysis_comments WHERE author_id = ${id} UNION SELECT id FROM duel_words WHERE by_id = ${id} UNION SELECT id FROM day_words WHERE by_id = ${id})`
  const marked = (what: string): Sql => sql`(SELECT of_id FROM marks WHERE what = ${what} AND by_id = ${id})`
  await c.batch([
    // What others see counted, as it will be without this person. An answer goes with the comment it answers.
    sql`UPDATE laps SET likes = likes - 1 WHERE id IN ${marked('lap-like')}`,
    sql`UPDATE laps SET saves = saves - 1 WHERE id IN ${marked('lap-save')}`,
    sql`UPDATE comments SET likes = likes - 1 WHERE id IN ${marked('comment-like')}`,
    sql`UPDATE analyses SET likes = likes - 1 WHERE id IN ${marked('analysis-like')}`,
    sql`UPDATE analyses SET comments = (SELECT COUNT(*) FROM analysis_comments k WHERE k.analysis_id = analyses.id AND k.hidden_at IS NULL AND k.author_id <> ${id} AND k.author_id NOT IN (SELECT id FROM users WHERE banned_at IS NOT NULL)) WHERE id IN (SELECT analysis_id FROM analysis_comments WHERE author_id = ${id})`,
    sql`UPDATE comments SET gone_at = ${c.now} WHERE author_id = ${id} AND gone_at IS NULL`,
    recountComments(sql`id IN (SELECT lap_id FROM comments WHERE author_id = ${id})`),
    // Reports by this person lose their name with the row (SET NULL); one about them is settled, and keeps nothing of what they wrote, nor of what they had taken back before.
    // What staff wrote of them, in the Activity of whoever had reported it.
    sql`DELETE FROM news WHERE (user_id, key) IN (SELECT by_id, 'report:' || kind || ':' || about_id FROM reports WHERE by_id IS NOT NULL AND (about_id = ${id} OR about_id IN ${laps} OR about_id IN ${comments} OR about_id IN ${analyses} OR about_id IN ${said} OR about_id IN ${words} OR (kind NOT IN ('club', 'challenge') AND was ->> '$.who.id' = ${id})))`,
    sql`UPDATE reports SET was = ${JSON.stringify({ who: NOBODY })}, done_at = COALESCE(done_at, ${c.now}), outcome = COALESCE(outcome, 'gone'), words = NULL, why = NULL WHERE about_id = ${id} OR about_id IN ${laps} OR about_id IN ${comments} OR about_id IN ${analyses} OR about_id IN ${said} OR about_id IN ${words} OR (kind NOT IN ('club', 'challenge') AND was ->> '$.who.id' = ${id})`,
    sql`UPDATE reports SET was = json_set(was, '$.who', json(${JSON.stringify(NOBODY)})) WHERE (kind = 'club' AND about_id IN (SELECT id FROM clubs WHERE made_by = ${id})) OR (kind = 'challenge' AND about_id IN (SELECT id FROM challenges WHERE made_by = ${id}))`,
    sql`UPDATE reports SET was = json_remove(was, '$.lap') WHERE kind = 'comment' AND json_extract(was, '$.lap.id') IN ${laps}`,
    // An open one in their own words alone would be empty.
    sql`DELETE FROM reports WHERE by_id = ${id} AND kind = 'notice' AND done_at IS NULL`,
    // Nor what they said of others, nor whom to answer. What staff did stays in the log, without whose it was.
    // One from outside that gave this address, and waits: anybody can type it, so what it says stays.
    sql`UPDATE reports SET name = NULL, mail = NULL WHERE by_id IS NULL AND done_at IS NULL AND mail = (SELECT email FROM users WHERE id = ${id})`,
    sql`UPDATE reports SET words = NULL, name = NULL, mail = NULL, was = CASE WHEN kind = 'notice' THEN '{}' ELSE was END WHERE by_id = ${id} OR mail = (SELECT email FROM users WHERE id = ${id})`,
    sql`UPDATE staff_log SET about_id = 'gone', why = NULL WHERE who_id = ${id}`,
    // The laps, with all that hangs on them; then what others were told of them.
    ...without(own),
    sql`DELETE FROM news WHERE who_id = ${id}`,
    ...boards.flatMap((b) => told(c, b)),
    // Files: the clean-up takes the bytes.
    sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE user_id = ${id}`,
    // What names these things without the database knowing.
    sql`DELETE FROM marks WHERE (what = 'comment-like' AND of_id IN ${comments}) OR (what = 'analysis-like' AND of_id IN ${analyses})`,
    sql`DELETE FROM reactions WHERE of_id IN (SELECT 'comment:' || id FROM comments WHERE author_id = ${id} UNION ALL SELECT 'message:' || id FROM messages WHERE by_id = ${id} UNION ALL SELECT 'story:' || id FROM stories WHERE by_id = ${id})`,
    sql`DELETE FROM lap_keys WHERE user_id = ${id}`,
    sql`DELETE FROM threads WHERE id IN (SELECT thread_id FROM thread_people WHERE user_id = ${id}) AND NOT EXISTS (SELECT 1 FROM thread_people p WHERE p.thread_id = threads.id AND p.user_id <> ${id})`,
    // A conversation of several goes on without this person: what it was found by has their id in it.
    sql`UPDATE threads SET pair = NULL WHERE id IN (SELECT thread_id FROM thread_people WHERE user_id = ${id})`,
    // A race they drove in keeps its places, and not their name (SRV-98); a name that is somebody else's stays.
    sql`UPDATE race_drivers SET name = '' WHERE (race_id, id) IN (SELECT value ->> 0, value ->> 1 FROM json_each(${JSON.stringify(theirs)}))`,
    // Looked at here, not before: staff may be shutting it at this moment.
    sql`INSERT INTO shut_out (hash, ends_at) SELECT ${hash}, ${c.now + OUT} FROM users WHERE id = ${id} AND banned_at IS NOT NULL AND email = ${email} ON CONFLICT (hash) DO UPDATE SET ends_at = excluded.ends_at`,
    sql`DELETE FROM codes WHERE email = (SELECT email FROM users WHERE id = ${id})`,
    sql`DELETE FROM outbox WHERE to_email = (SELECT email FROM users WHERE id = ${id})`,
    sql`DELETE FROM users WHERE id = ${id}`,
  ])
  tell(c, near, { names: ['messages', 'stories', 'activity', 'duels', 'days', 'reviews', 'analyses'], ...(own.length ? { gone: { all: own.slice(0, 2000) } } : {}) })
  c.later(c.env.LIVE.get(c.env.LIVE.idFromName(id)).end())
}
