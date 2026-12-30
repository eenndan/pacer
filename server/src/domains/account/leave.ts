// Everything about me, to take along; and the way out, which leaves nothing behind.
import type { User } from '../../../../web/src/social/contracts'
import { need, no, type Ctx } from '../../ctx'
import { alike } from '../groups/names'
import { COPIES_DAYS, LEAVES_DAYS } from '../../leaves'
import { charge, limit } from '../../limit'
import { tell } from '../../live'
import { filmClockIn, traceIn } from '../../short'
import { KNOWN } from '../../session'
import { unblocked } from '../../see'
import { isMoved, list, only, sql, Sql } from '../../sql'
import { shown } from '../../hears'
import { nearLaps, without } from '../laps/remove'
import { firsts, told } from '../laps/told'
import { listed } from '../talk/messages'
import { outOf } from './codes'
import { recountComments } from '../people/comments'
import { outOfSight } from '../people/reports'
import { unsaid } from '../groups/races'
import { mailer } from '../../mail'

/** The columns that hold JSON; what a person typed stays the text it is. */
const JSONS = new Set(['mentions', 'drawing', 'setup', 'sectors', 'session', 'clip', 'clip_t', 'said_by', 'trace', 'corners', 'notes', 'stood', 'talk', 'attach', 'body', 'data', 'was', 'result', 'stories', 'transports', 'v', 'vs'])
const row = (r: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(r).map(([k, v]) => {
  if (typeof v !== 'string' || !JSONS.has(k) || !/^[[{]/.test(v)) return [k, v]
  try { return [k, JSON.parse(v) as unknown] } catch { return [k, v] }
}))
/** Nobody's where the account is closed or shut: this person reads it nowhere else either (SRV-102). */
const handle = (col: string): Sql => new Sql(`(SELECT handle FROM users WHERE id = ${col} AND banned_at IS NULL)`, [])

/** One part after another, and of a long one a page at a time: with every lap's telemetry it is more than fits in a Worker at once. */
export async function takeOut(c: Ctx): Promise<Response> {
  const me = need(c).id
  await limit(c, 'take-out', 6, 36e5)
  const parts: [string, Sql][] = [
    ['account', sql`SELECT id, handle, name, avatar_seed, bio, home_track_id, vehicle_class, kart, email, created_at, named_at, visibility_first, comments_for, compare_for, messages_for, texts_at, texts_version, texts_age FROM users WHERE id = ${me}`],
    ['passkeys', sql`SELECT id, name, transports, made_at, used_at FROM passkeys WHERE user_id = ${me}`],
    ['sessions', sql`SELECT made_at, used_at, ends_at, device FROM sessions WHERE user_id = ${me}`],
    // Devices that are told of news while Pacer is closed there, and whose service carries it; not the address, which is a key to that device.
    ['notices', sql`SELECT substr(endpoint, 1, instr(substr(endpoint, 9), '/') + 7) AS via, at, sent_at FROM pushes WHERE user_id = ${me}`],
    ['browsers', sql`SELECT at, at + ${KNOWN} AS until FROM known WHERE user_id = ${me}`],
    ['ties', sql`SELECT kind, to_id, CASE WHEN NOT EXISTS (SELECT 1 FROM ties o WHERE o.kind = 'block' AND o.by_id = ties.to_id AND o.to_id = ${me}) THEN ${handle('to_id')} END AS handle, at FROM ties WHERE by_id = ${me}`],
    // Who has closed the account and still can have it back: what they did at others' (`leave`).
    ['setAside', sql`SELECT what, v, CASE WHEN what = 'tie' THEN ${handle("v ->> '$.to_id'")} END AS handle FROM set_aside WHERE user_id = ${me}`],
    ['marks', sql`SELECT what, of_id, at FROM marks WHERE by_id = ${me}`],
    ['comments', sql`SELECT * FROM comments WHERE author_id = ${me}`],
    // What others wrote under one's own laps, as one reads it there: their words, so with whose they are (SRV-102).
    ['saidUnderMine', sql`SELECT k.id, k.lap_id, k.reply_to, ${handle('k.author_id')} AS handle, (SELECT name FROM users WHERE id = k.author_id) AS name, k.text, k.at_m, k.created_at FROM comments k JOIN laps l ON l.id = k.lap_id WHERE l.author_id = ${me} AND k.author_id <> ${me} AND k.gone_at IS NULL AND k.hidden_at IS NULL AND ${unblocked(c, new Sql('k.author_id', []))}`],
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
    ['raceHands', sql`SELECT race_id, off FROM race_hands WHERE user_id = ${me}`],
    ['raceKarts', sql`SELECT k.* FROM races r CROSS JOIN race_karts k ON k.race_id = r.id WHERE r.by_id = ${me} UNION SELECT k.* FROM race_drivers d CROSS JOIN race_karts k ON k.race_id = d.race_id AND k.driver_id = d.id WHERE d.user_id = ${me}`],
    ['raceTimes', sql`SELECT t.race_id, t.driver_id, t.heat, t.ms, t.at, t.struck_at, t.why, t.back_at FROM races r CROSS JOIN race_times t ON t.race_id = r.id WHERE r.by_id = ${me} UNION SELECT t.race_id, t.driver_id, t.heat, t.ms, t.at, t.struck_at, t.why, t.back_at FROM race_drivers d CROSS JOIN race_times t ON t.race_id = d.race_id AND t.driver_id = d.id WHERE d.user_id = ${me}`],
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
    ['reviewRequests', sql`SELECT * FROM review_asks WHERE by_id = ${me} AND offered = 0`],
    ['reviewsAskedOfMe', sql`SELECT ask_id, user_id FROM review_people WHERE user_id = ${me}`],
    ['reviews', sql`SELECT * FROM reviews WHERE by_id = ${me}`],
    ['stories', sql`SELECT * FROM stories WHERE by_id = ${me}`],
    ['storiesSeen', sql`SELECT story_id, at, vote FROM story_seen WHERE user_id = ${me}`],
    ['highlights', sql`SELECT * FROM highlights WHERE by_id = ${me}`],
    ['collections', sql`SELECT * FROM collections WHERE owner_id = ${me}`],
    ['collectionItems', sql`SELECT i.* FROM collection_items i JOIN collections k ON k.id = i.collection_id WHERE k.owner_id = ${me}`],
    ['collectionsLookedAt', sql`SELECT collection_id, at FROM collection_looked WHERE user_id = ${me}`],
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
      const l = await c.one<Record<string, unknown> & { id: string }>(sql`SELECT l.*, (SELECT name FROM tracks WHERE id = l.track_id) AS track_name, d.trace, d.clip_t, d.corners FROM laps l LEFT JOIN lap_data d ON d.lap_id = l.id WHERE l.id > ${last} AND l.id IN (SELECT id FROM laps WHERE author_id = ${me} UNION SELECT id FROM laps WHERE kept_by = ${me}) ORDER BY l.id LIMIT 1`)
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
/** Of a row of `users`: staff shut it, whatever its owner did before or after. */
const STAFF_SHUT = sql`(banned_at IS NOT NULL AND (leaves_at IS NULL OR staff_shut = 1))`

const LEAVES = LEAVES_DAYS * 864e5
const handleIs = (c: Ctx, typed: unknown): void => { const { handle } = need(c).user; if (typeof typed !== 'string' || typed.trim().replace(/^@/, '').toLowerCase() !== handle) throw no(`Type @${handle} to close the account.`) }
/** Who has closed it, beside the database and not in it: a database put back from before that day would show them to everybody again (`leftAgain`). Their id and until when they can have it back; 0: not at all.
 *  It goes when no copy is left that is older (docs/DEPLOY.md, section 7). */
const LEFT = 'left/', noteOf = (id: string, ends: number): string => `${LEFT}${id}/${ends}`
const note = (c: Ctx, id: string, ends: number): Promise<unknown> => c.env.MEDIA.put(noteOf(id, ends), '').catch((e: unknown) => c.failed('cron', e, { step: 'left' }))
const notesOf = async (c: Ctx, id: string): Promise<string[]> => (await c.env.MEDIA.list({ prefix: `${LEFT}${id}/` })).objects.map((o) => o.key)
/** Fourteen days, to the end of a day wherever they are: by the world's clock it was gone at four in the afternoon of its last day in Los Angeles (SRV-99.39). */
const HERE = 12 * 36e5, endOf = (now: number): number => Math.ceil((now + LEAVES) / 864e5) * 864e5 + HERE
const dayOf = (at: number): string => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(at)

/** Closed by who it is, to the end of a day everywhere, so that the day that is named is still good: nobody sees anything of them from now on, and until `LEAVES` is over they, and nobody else, can have it back. What they did at others' waits in `set_aside`. `typed`: the handle once more. Answers when it is deleted. */
export async function leave(c: Ctx, typed: unknown): Promise<number> {
  handleIs(c, typed)
  const id = need(c).id, ends = endOf(c.now)
  await limit(c, 'leave', 5, 864e5)
  await setAside(c, id, ends).catch((e: unknown) => { throw isMoved(e) ? no('It is closed already. Sign in again to see how it stands.') : e })
  // Not after the answer: had back in that moment, it would be closed once more by what comes late.
  await note(c, id, ends)
  // Whoever did it: the address is told, and how it is undone.
  const u = await c.one<{ email: string | null }>(sql`SELECT email FROM users WHERE id = ${id}`)
  if (u?.email) c.later(mailer(c).send({ to: u.email, subject: 'Your Pacer account is closed', text: `Nobody sees @${need(c).user.handle} or anything you shared any more.\n\nYou can have it all back until ${dayOf(ends - HERE - 1)}: sign in at Pacer with this address, and press "Bring my account back". After that it is deleted for good; safety copies of the store keep it up to ${COPIES_DAYS} days longer.  If it was not you who closed it, do that now, and then look at your devices in Settings.` }))
  return ends
}
/** The account out of sight, and what they did at others' set aside, until `ends`. */
async function setAside(c: Ctx, id: string, ends: number): Promise<void> {
  const aside = (what: string, table: string, cols: readonly string[], more: Sql) => sql`INSERT INTO set_aside (user_id, what, v) SELECT ${id}, ${what}, ${new Sql(`json_object(${cols.map((x) => `'${x}', ${x}`).join(', ')}) FROM ${table}`, [])} WHERE by_id = ${id} ${more}`
  // Of two at once, or as staff shuts it, one does nothing: the second put aside what the first had taken from the tables already, which was nothing.
  await outOfSight(c, id, true, [
    only(sql`EXISTS (SELECT 1 FROM users WHERE id = ${id} AND banned_at IS NULL)`),
    sql`UPDATE users SET leaves_at = ${ends} WHERE id = ${id}`,
    sql`DELETE FROM set_aside WHERE user_id = ${id}`,
    aside('tie', 'ties', ['kind', 'to_id', 'at'], sql`AND kind IN ('follow', 'rival', 'bell', 'mine')`),
    aside('mark', 'marks', ['what', 'of_id', 'at'], sql`AND what IN ('lap-like', 'comment-like', 'analysis-like')`),
    aside('reaction', 'reactions', ['of_id', 'what', 'at_m', 'at'], sql``),
  ])
}
/** What waits for `id`, as rows. */
const waiting = (id: string, what: string, cols: string): Sql => new Sql(`(SELECT ${cols.split(' ').map((x) => `v ->> '$.${x}' AS ${x}`).join(', ')} FROM set_aside WHERE user_id = ? AND what = '${what}') s`, [id])
/** All of it again, as it was: but for what others took away meanwhile, and whoever has blocked them since. */
export async function comeBack(c: Ctx): Promise<void> {
  const id = need(c).id, u = await c.one<{ leaves_at: number | null; staff_shut: number }>(sql`SELECT leaves_at, staff_shut FROM users WHERE id = ${id}`)
  if (!u || u.leaves_at === null) throw no('This account was not closed.')
  if (u.staff_shut) throw no('Staff has shut this account.')
  // Before the note is touched: a clean-up that came by just then found none, and gave fourteen days more to somebody whose days were over (`gone`).
  if (u.leaves_at <= c.now) throw no('It cannot be brought back any more.')
  await limit(c, 'come-back', 5, 864e5)
  const from = (what: string, cols: string): Sql => waiting(id, what, cols), apart = (by: Sql): Sql => sql`NOT EXISTS (SELECT 1 FROM ties x WHERE x.kind = 'block' AND x.by_id = ${by} AND x.to_id = ${id}) AND NOT EXISTS (SELECT 1 FROM ties x WHERE x.kind = 'block' AND x.by_id = ${id} AND x.to_id = ${by})`
  const likes = ([['lap-like', 'laps', 'author_id'], ['comment-like', 'comments', 'author_id'], ['analysis-like', 'analyses', 'author_id']] as const).flatMap(([what, table, by]) => [
    sql`INSERT INTO marks (what, of_id, by_id, at) SELECT s.what, s.of_id, ${id}, s.at FROM ${from('mark', 'what of_id at')} JOIN ${new Sql(`${table} o`, [])} ON o.id = s.of_id WHERE s.what = ${what} AND ${apart(new Sql(`o.${by}`, []))} ON CONFLICT DO NOTHING`,
    sql`UPDATE ${new Sql(table, [])} SET likes = (SELECT COUNT(*) FROM marks WHERE what = ${what} AND of_id = ${new Sql(table, [])}.id) WHERE id IN (SELECT of_id FROM marks WHERE what = ${what} AND by_id = ${id})`,
  ])
  // Before it is open again: what is said beside the database would close it anew.
  const notes = await notesOf(c, id)
  if (notes.length) await c.env.MEDIA.delete(notes)
  // In the batch once more: staff may be shutting it, or its days have just gone by, and a clean-up has set others.
  await outOfSight(c, id, false, [only(sql`EXISTS (SELECT 1 FROM users WHERE id = ${id} AND leaves_at = ${u.leaves_at} AND staff_shut = 0)`)], [
    sql`INSERT INTO ties (kind, by_id, to_id, at) SELECT s.kind, ${id}, s.to_id, s.at FROM ${from('tie', 'kind to_id at')} JOIN users o ON o.id = s.to_id WHERE ${apart(new Sql('o.id', []))} ON CONFLICT DO NOTHING`,
    ...likes,
    sql`INSERT INTO reactions (of_id, by_id, what, at_m, at) SELECT s.of_id, ${id}, s.what, s.at_m, s.at FROM ${from('reaction', 'of_id what at_m at')} WHERE CASE substr(s.of_id, 1, instr(s.of_id, ':') - 1)
      WHEN 'comment' THEN EXISTS (SELECT 1 FROM comments o WHERE o.id = substr(s.of_id, 9)) WHEN 'message' THEN EXISTS (SELECT 1 FROM messages o WHERE o.id = substr(s.of_id, 9)) WHEN 'story' THEN EXISTS (SELECT 1 FROM stories o WHERE o.id = substr(s.of_id, 7))
      WHEN 'place' THEN EXISTS (SELECT 1 FROM laps o WHERE o.id = substr(s.of_id, 7, instr(substr(s.of_id, 7), ':') - 1)) ELSE 0 END ON CONFLICT DO NOTHING`,
    sql`DELETE FROM set_aside WHERE user_id = ${id}`,
    sql`UPDATE users SET leaves_at = NULL WHERE id = ${id}`,
  ]).catch(async (e: unknown) => { 
    // Two at once: the first has it open by now, and a note would close it again.
    if (await c.one(sql`SELECT 1 FROM users WHERE id = ${id} AND leaves_at IS NOT NULL`)) await note(c, id, u.leaves_at!)
    throw isMoved(e) ? no('It cannot be brought back any more.') : e })
}
/** Those whose days are over (cron.ts); a few a time, for each is a long batch, and any of them: one that fails holds up nobody else, and is said. */
export async function gone(c: Ctx): Promise<void> {
  let why: unknown
  for (const u of await c.all<{ id: string }>(sql`SELECT id FROM users WHERE leaves_at <= ${c.now} ORDER BY random() LIMIT 10`)) try {
    // In a database that was put back somebody may be closed who had it back since: of them there is no note any more. Their days begin once more, whoever put it back said so or not (SRV-102).
    if (!(await notesOf(c, u.id)).length) { const to = endOf(c.now); if (await c.run(sql`UPDATE users SET leaves_at = ${to} WHERE id = ${u.id} AND leaves_at <= ${c.now}`)) await note(c, u.id, to); continue }
    await erase(c, u.id, only(sql`EXISTS (SELECT 1 FROM users WHERE id = ${u.id} AND leaves_at <= ${c.now})`))
  } catch (e) { if (!isMoved(e)) why ??= e }   // had back meanwhile, or deleted by another clean-up at this very moment
  if (why) throw why
}

/** So long after somebody closed it there may be a copy in which it is open: `COPIES_DAYS`, and a day for the clocks. */
const NOTED = (COPIES_DAYS + 1) * 864e5
/** Each time, for a copy is put back without a word to us, and one look costs a list: whoever closed it after that copy was made has it closed again, until the same day as before; where that is over, for fourteen days more, for a note may be
 *  wrong and a deletion cannot be undone. Deleted is only who did not want to wait. Nobody is told twice (SRV-102). */
export async function leftAgain(c: Ctx): Promise<void> {
  let more = false, why: unknown
  for (let cursor: string | undefined, end = false; !end;) {
    const l = await c.env.MEDIA.list({ prefix: LEFT, limit: 500, ...(cursor ? { cursor } : {}) }), old = l.objects.filter((o) => +o.uploaded < c.now - NOTED)
    if (old.length) await c.env.MEDIA.delete(old.map((o) => o.key))
    // Closed, and then deleted without waiting: two notes, of which the shorter holds.
    const ends = new Map<string, number>()
    for (const o of l.objects) if (!old.includes(o)) { const [, id = '', at = '0'] = o.key.split('/'); ends.set(id, Math.min(Number(at), ends.get(id) ?? Infinity)) }
    const again = ends.size ? await c.all<{ id: string }>(sql`SELECT u.id FROM json_each(${JSON.stringify([...ends])}) j JOIN users u ON u.id = j.value ->> 0 WHERE j.value ->> 1 = 0 OR (u.banned_at IS NULL AND u.leaves_at IS NULL)`) : []
    // Each by itself: one that fails leaves nobody else open.
    for (const { id } of again.slice(0, 20)) try {
      // Had back since the list was made: there is no note any more.
      const is = ends.get(id)!
      if (!(await c.env.MEDIA.head(noteOf(id, is)))) continue
      if (is === 0) await erase(c, id)
      else { const to = is > c.now ? is : endOf(c.now); await setAside(c, id, to); if (to !== is) await note(c, id, to) }
    } catch (e) { if (!isMoved(e)) why ??= e }
    // Each is a long batch: the rest in a quarter of an hour.
    if (again.length > 20) more = true
    end = !l.truncated || more
    if (l.truncated) cursor = l.cursor
  }
  if (why) throw why
}

/** At once and for good: who staff has shut out, who refused the texts, and who has closed it already and does not want to wait. */
export async function close(c: Ctx, typed: unknown): Promise<void> {
  handleIs(c, typed)
  const { id, user } = need(c), was = await c.one<{ email: string | null; out: number }>(sql`SELECT email, ${STAFF_SHUT} AS out FROM users WHERE id = ${id}`)
  // Asked twice at once, by two tabs: one mail.
  const did = await erase(c, id)
  c.later(note(c, id, 0))
  // Once it is done, and to the address it had: whoever sat at somebody else's open account did the most harm here, and its owner heard nothing of it. The last mail there is.
  if (did && was?.email) c.later(mailer(c).send({ to: was.email, subject: 'Your Pacer account is deleted', text: `The account @${user.handle} and all that was shared with it were deleted just now, at once and for good, as it was asked for in Pacer. ${was.out ? `A code made from this address is kept for ${OUT / 864e5} days, so that it opens no new account; the address itself is not.` : 'This address is not kept.'} Safety copies of the store have it up to ${COPIES_DAYS} days longer.\n\nIf it was not you: look after your e-mail and your devices first, for whoever did it had one of them. Then write to us${c.env.CONTACT_MAIL ? `, at ${c.env.CONTACT_MAIL}` : ''}: a person looks into it. We cannot promise that anything comes back.` }))
}
/** The account and all it did, in one go: either everything is gone, or nothing is. Answers whether it was this that deleted it. Of one that staff has shut the hash of its address stays, and no more. */
async function erase(c: Ctx, id: string, still?: Sql): Promise<boolean> {
  const all_ = await c.all<{ id: string; visibility: string; kept_by: string | null; hidden_at: number | null }>(sql`SELECT id, visibility, kept_by, hidden_at FROM laps WHERE author_id = ${id} OR kept_by = ${id} ORDER BY created_at DESC`), own = all_.map((r) => r.id), boards = await firsts(c, id)
  const near = (await c.all<{ id: string; follows: number }>(sql`SELECT id, MAX(follows) AS follows FROM (SELECT by_id AS id, 1 AS follows FROM ties WHERE kind = 'follow' AND to_id = ${id} UNION ALL SELECT p.user_id, 0 FROM thread_people p WHERE p.thread_id IN (SELECT thread_id FROM thread_people WHERE user_id = ${id}) UNION ALL SELECT p.user_id, 0 FROM day_people p WHERE p.in_at IS NOT NULL AND p.day_id IN (SELECT day_id FROM day_people WHERE user_id = ${id})) x WHERE id <> ${id} AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND by_id = x.id AND to_id = ${id}) AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND by_id = ${id} AND to_id = x.id) GROUP BY id ORDER BY follows DESC, id LIMIT 200`)).concat((await nearLaps(c, all_.filter((l) => shown(l, false)).map((l) => l.id), id)).map((x) => ({ id: x, follows: 0 })))
  const theirs = (await c.all<{ r: string; id: string; name: string; own: string }>(sql`SELECT d.race_id AS r, d.id, d.name, u.name AS own FROM race_drivers d JOIN users u ON u.id = d.user_id WHERE d.user_id = ${id}`)).filter((d) => alike(d.name, d.own)).map((d) => [d.r, d.id])
  const email = (await c.one<{ email: string | null }>(sql`SELECT email FROM users WHERE id = ${id}`))?.email, hash = email ? await outOf(c, email) : ''
  const laps = list(own), comments = sql`(SELECT id FROM comments WHERE author_id = ${id})`, analyses = sql`(SELECT id FROM analyses WHERE author_id = ${id})`,
    // Two questions: of more than five parts in one the database wants none.
    said = sql`(SELECT id FROM stories WHERE by_id = ${id} UNION SELECT id FROM messages WHERE by_id = ${id} UNION SELECT id FROM reviews WHERE by_id = ${id})`, words = sql`(SELECT id FROM analysis_comments WHERE author_id = ${id} UNION SELECT id FROM duel_words WHERE by_id = ${id} UNION SELECT id FROM day_words WHERE by_id = ${id})`
  const marked = (what: string): Sql => sql`(SELECT of_id FROM marks WHERE what = ${what} AND by_id = ${id})`
  const done = await c.batch([...(still ? [still] : []),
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
    // Whom somebody else's caption or comment names: their words stay as they are, and what was kept beside them of who that is goes. The place stays taken: whoever has that
    // username next is not whom an old text meant, when it is changed. Looked for in all there are: that is dear once, and rare.
    ...(['laps', 'comments'] as const).map((t) => sql`UPDATE ${new Sql(t, [])} SET mentions = (SELECT json_group_array(json(CASE WHEN m.value ->> '$.user.id' = ${id} THEN json_set(m.value, '$.user', json(${JSON.stringify({ id: NOBODY.id })})) ELSE m.value END)) FROM json_each(${new Sql(t, [])}.mentions) m) WHERE mentions IS NOT NULL AND instr(mentions, ${id}) > 0`),
    // What names these things without the database knowing.
    sql`DELETE FROM marks WHERE (what = 'comment-like' AND of_id IN ${comments}) OR (what = 'analysis-like' AND of_id IN ${analyses})`,
    sql`DELETE FROM reactions WHERE of_id IN (SELECT 'comment:' || id FROM comments WHERE author_id = ${id} UNION ALL SELECT 'message:' || id FROM messages WHERE by_id = ${id} UNION ALL SELECT 'story:' || id FROM stories WHERE by_id = ${id})`,
    sql`DELETE FROM lap_keys WHERE user_id = ${id}`,
    sql`DELETE FROM threads WHERE id IN (SELECT thread_id FROM thread_people WHERE user_id = ${id}) AND NOT EXISTS (SELECT 1 FROM thread_people p WHERE p.thread_id = threads.id AND p.user_id <> ${id})`,
    // A conversation of several goes on without this person: what it was found by has their id in it.
    sql`UPDATE threads SET pair = NULL WHERE id IN (SELECT thread_id FROM thread_people WHERE user_id = ${id})`,
    // What they typed for somebody else's race stays, and not that it was them.
    sql`UPDATE race_times SET by_id = CASE WHEN by_id = ${id} THEN 'gone' ELSE by_id END, struck_by = CASE WHEN struck_by = ${id} THEN 'gone' ELSE struck_by END WHERE race_id IN (SELECT race_id FROM race_hands WHERE user_id = ${id}) AND ${id} IN (by_id, struck_by)`,
    // A race they drove in keeps its places, and not their name (SRV-98); a name that is somebody else's stays.
    ...theirs.flatMap(([race, driver]) => unsaid(race!, driver!)),
    sql`UPDATE race_drivers SET name = '', bare = 1 WHERE (race_id, id) IN (SELECT value ->> 0, value ->> 1 FROM json_each(${JSON.stringify(theirs)}))`,
    // Looked at here, not before: staff may be shutting it at this moment.
    sql`INSERT INTO shut_out (hash, ends_at) SELECT ${hash}, ${c.now + OUT} FROM users WHERE id = ${id} AND ${STAFF_SHUT} AND email = ${email} ON CONFLICT (hash) DO UPDATE SET ends_at = excluded.ends_at`,
    sql`DELETE FROM codes WHERE email = (SELECT email FROM users WHERE id = ${id})`,
    sql`DELETE FROM outbox WHERE to_email = (SELECT email FROM users WHERE id = ${id})`,
    sql`DELETE FROM users WHERE id = ${id}`,
  ])
  // Each hears of the laps they could see: how many there were beside is nobody's to know.
  for (const follows of [1, 0]) {
    const seen = all_.filter((l) => shown(l, !!follows)).map((l) => l.id)
    tell(c, near.filter((n) => n.follows === follows).map((n) => n.id), { names: ['messages', 'stories', 'activity', 'duels', 'days', 'reviews', 'analyses'], ...(seen.length ? { gone: { all: seen.slice(0, 2000) } } : {}) })
  }
  c.later(c.env.LIVE.get(c.env.LIVE.idFromName(id)).end())
  return done.at(-1)! > 0
}
