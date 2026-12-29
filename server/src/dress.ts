// Rows into what the pages know: people and laps. Every domain answers through these, so a lap says the same everywhere (honours, distance to the record, who
// may comment). What a query picks is its own business; that the reader may see it is `seesLap`'s (see.ts), asked here again: what is not theirs is left out.
import { type Between, lined } from '../../web/src/boards/lined'
import { placeFor, type Kept } from '../../web/src/compare/level'
import type { ClipFigures, Honour, LapMedia, LapPost, LapRef, LapSetup, LapTrace, Mention, Page, SessionLaps, SmallFilm, Track, User, VehicleClass, Visibility } from '../../web/src/social/contracts'
import { between } from './between'
import { NOTICE_DAYS } from './domains/laps/films'
import { Ctx, cursorIn, cursorOf, wordIn } from './ctx'
import { FEW_BOARDS, goneFor, stepsHere, stepsOf } from './held'
import { counts, cut, followed, inSight, seesLap, ranks, ranksFor, unblocked } from './see'
import { filmClockIn, traceIn } from './short'
import { and, list, NONE as NOTHING, sql, Sql } from './sql'
import { seesTrackAt } from './tracks'

export interface UserRow { id: string; handle: string; name: string; avatar_seed: number; bio: string; home_track_id: string | null; vehicle_class: string | null; kart: string | null }
export const USER = 'id, handle, name, avatar_seed, bio, home_track_id, vehicle_class, kart'
export const userOf = (r: UserRow): User => ({ id: r.id, handle: r.handle, name: r.name, avatarSeed: r.avatar_seed, homeTrackId: r.home_track_id, bio: r.bio, ...(r.vehicle_class ? { vehicleClass: r.vehicle_class as VehicleClass } : {}), ...(r.kart ? { kart: r.kart } : {}) })
/** Whom a lap file names, as the copy's row keeps them (`said_by`). They are no account and never become one (SRV-20): the id begins with `f:` and the handle with `~`,
 *  which no account's can (HANDLE_RE), so neither is ever anybody who signs up, whatever name they take. Every answer has them from here. */
export function filedOf(said: string): User {
  const u = JSON.parse(said) as User
  return { id: u.id.startsWith('f:') ? u.id : `f:${u.id}`, handle: `~${u.handle}`, name: u.name, avatarSeed: u.avatarSeed, homeTrackId: null, bio: '', byFile: true }
}
/** The columns of `users` as this reader may have them: a home track they do not see is left out, as on the driver's page (profile.ts). `USER` alone is for the reader themselves and for staff. */
export const userFor = (c: Ctx, as = 'users'): Sql => sql`${new Sql(USER.replace(' home_track_id,', '').split(', ').map((x) => `${as}.${x}`).join(', '), [])}, CASE WHEN ${seesTrackAt(c, new Sql(`${as}.home_track_id`, []))} THEN ${new Sql(`${as}.home_track_id`, [])} END AS home_track_id`
/** Those of these the reader may know of, by id. */
export async function peopleOf(c: Ctx, ids: Iterable<string>): Promise<Map<string, User>> {
  const rows = await c.all<UserRow>(sql`SELECT ${userFor(c)} FROM json_each(${JSON.stringify([...new Set(ids)].sort())}) x CROSS JOIN users ON users.id = x.value WHERE users.banned_at IS NULL AND ${unblocked(c, new Sql('users.id', []))}`)
  return new Map(rows.map((r) => [r.id, userOf(r)]))
}
/** By handle; null: nobody, or one the reader may not know of. */
export async function personAt(c: Ctx, handle: string): Promise<User | null> {
  const r = await c.one<UserRow>(sql`SELECT ${userFor(c)} FROM users WHERE handle = ${wordIn(handle).toLowerCase()} AND banned_at IS NULL AND ${unblocked(c, new Sql('users.id', []))}`)
  return r && userOf(r)
}

export interface TrackRow { id: string; name: string; country: string; length_m: number; outline: string; added_by: string | null }
export const trackOf = (r: TrackRow): Track => ({ id: r.id, name: r.name, country: r.country, lengthM: r.length_m, outline: JSON.parse(r.outline) as [number, number][] })

interface LapRow extends Record<string, unknown> {
  id: string; author_id: string; track_id: string; lap_time_s: number; created_at: number; edited_at: number | null; vehicle_class: string; conditions: string; visibility: string; caption: string; mentions: string | null
  setup: string | null; weight_kg: number | null; weight_for: string; sectors: string; session: string | null; level_s: number | null; open_ms: number | null; demo: number; media_state: string | null; media_line: string | null; poster_key: string | null; clip_key: string | null
  clip: string | null; likes: number; comments: number; cuts: number; kept_by: string | null; said_by: string | null; t_name: string; t_country: string; t_length: number; comments_for: string; follows: number; liked: number; saved: number; goal: string | null; alone: number | null
  drove_on: string | null; stood: string | null; own_was: string | null; own_best: number | null; record: number | null; steps: string | null; booked: number; ranks: number; trace: string; clip_t?: string | null
  f_small?: string | null; f_key?: string | null; f_keep?: number | null; f_told?: string | null; f_at?: number | null; f_less?: string | null
}
/** What a lap keeps of how far its time is known. */
export const keptIn = (r: { level_s: number | null; open_ms: number | null }): Kept => ({ ...(r.level_s ? { levelS: r.level_s } : {}), ...(r.open_ms ? { openMs: r.open_ms } : {}) })
const parse = <T>(s: string | null | undefined): T | undefined => (s ? JSON.parse(s) as T : undefined)
const ms = (s: number): number => Math.round(s * 1000) / 1000
/** Whether `e` was shared before the lap `l`. */
const before = sql`(e.created_at < l.created_at OR (e.created_at = l.created_at AND e.id < l.id))`

const NONE: ReadonlySet<string> = new Set()
/** Named, so that the database weighs none of the thirty others: that took longer than the look itself. */
const OWN = new Sql('laps_own', []), RANKED = new Sql('laps_ranked', [])
/** What stood when each of these came, and the record of its class there now: out of the book the store keeps (held.ts), else asked of the laps. `same`: laps `e` of `l`'s class at its track. */
async function stoodAt(c: Ctx, rows: LapRow[], gone: ReadonlySet<string>, same: Sql): Promise<void> {
  const books = new Map<string, ReturnType<typeof stepsOf>>(), open: LapRow[] = []
  for (const r of rows) {
    const key = `${r.track_id} ${r.vehicle_class}`
    // No row: no lap there ranks.
    if (!books.has(key)) books.set(key, r.steps === null && !r.booked ? [] : stepsOf(r, gone))
    const steps = books.get(key)
    if (!steps) { open.push(r); continue }
    const was = steps.findLast(([id, , , at]) => at < r.created_at || (at === r.created_at && id < r.id))
    r.stood = was ? JSON.stringify([was[2], was[4], was[5], was[0]]) : null
    r.record = steps.at(-1)?.[2] ?? null
  }
  if (!open.length) return
  const by = new Map((await c.all<{ id: string; stood: string | null; record: number | null }>(sql`SELECT l.id, (SELECT json_array(e.lap_time_s, e.level_s, e.open_ms, e.id) FROM laps e WHERE ${same} AND ${before} ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1) AS stood,
    (SELECT e.lap_time_s FROM laps e WHERE ${same} ORDER BY e.lap_time_s LIMIT 1) AS record FROM laps l WHERE l.id IN ${list(open.map((r) => r.id))}`)).map((r) => [r.id, r]))
  for (const r of open) { r.stood = by.get(r.id)?.stood ?? null; r.record = by.get(r.id)?.record ?? null }
}

/** `toRecordS` of `LapPost`, by the same record. */
export const offRecord = (r: Pick<LapRow, 'record' | 'kept_by' | 'demo' | 'ranks' | 'lap_time_s'>): { toRecordS?: number } => (r.record !== null && !r.kept_by && !r.demo && (r.ranks || r.lap_time_s >= r.record) ? { toRecordS: ms(r.lap_time_s - r.record) } : {})
/** So many of a driver's laps are looked through for what their page begins with. */
const FRONT = 5000
export interface Facts { id: string; createdAt: number; lapTimeS: number; toRecordS?: number; film: boolean; track: { id: string; name: string } }
/** Of each lap `where` is about no more than what says which is the finest and where they are, newest first: the record is asked for once a class at a track. */
export async function factsOf(c: Ctx, where: Sql): Promise<Facts[]> {
  type Row = Pick<LapRow, 'id' | 'track_id' | 'vehicle_class' | 'lap_time_s' | 'created_at' | 'kept_by' | 'demo' | 'ranks' | 't_name'> & { film: number }
  const rows = await c.all<Row>(sql`SELECT l.id, l.track_id, l.vehicle_class, l.lap_time_s, l.created_at, l.kept_by, l.demo, ${ranks('l')} AS ranks, l.media_state IS 'ready' AS film, t.name AS t_name FROM laps l CROSS JOIN tracks t ON t.id = l.track_id WHERE ${and(where, seesLap(c))} ORDER BY l.created_at DESC, l.id DESC LIMIT ${FRONT}`)
  const key = (r: Row): string => `${r.track_id} ${r.vehicle_class}`, each = [...new Map(rows.map((r) => [key(r), r])).values()]
  const few = each.length <= FEW_BOARDS, [books, gone] = await Promise.all([c.all<LapRow>(sql`SELECT l.id, l.created_at, l.track_id, l.vehicle_class, ${few ? stepsHere(c) : new Sql('h.steps', [])} AS steps, h.track_id IS NOT NULL AS booked FROM laps l LEFT JOIN held h ON h.track_id = l.track_id AND h.vehicle_class = l.vehicle_class WHERE l.id IN ${list(each.map((r) => r.id))}`), few ? NONE : goneFor(c)])
  await stoodAt(c, books, gone, sql`e.track_id = l.track_id AND e.vehicle_class = l.vehicle_class AND ${ranksFor(c, 'e')}`)
  const record = new Map(books.map((b) => [key(b as unknown as Row), b.record]))
  return rows.map((r) => ({ id: r.id, createdAt: r.created_at, lapTimeS: r.lap_time_s, ...offRecord({ ...r, record: record.get(key(r)) ?? null }), film: !!r.film, track: { id: r.track_id, name: r.t_name } }))
}

/** How many of the comments of a lap (`lap`: its id, `said`: how many there are) this reader does not find: of whoever they blocked, or who blocked them, and the answers to those. So the thread leaves them out, and so does the count.
 *  Of few all are looked at; of many those are found by who said them, for each with whom there is a block. For somebody without one it is no work. */
export const unseenOn = (c: Ctx, lap: Sql, said: Sql): Sql => {
  const there = sql`x.gone_at IS NULL AND x.hidden_at IS NULL AND (x.reply_to IS NULL OR (o.gone_at IS NULL AND o.hidden_at IS NULL))`, all = sql`SELECT COUNT(*) FROM comments x LEFT JOIN comments o ON o.id = x.reply_to WHERE`
  return sql`CASE WHEN ${said} = 0 OR NOT EXISTS ${cut(c)} THEN 0 WHEN ${said} < ${MANY_SAID} THEN (${all} x.lap_id = ${lap} AND ${there} AND (x.author_id IN ${cut(c)} OR o.author_id IN ${cut(c)}))
    ELSE (${all} x.id IN (SELECT id FROM comments INDEXED BY comments_whose WHERE lap_id = ${lap} AND author_id IN ${cut(c)} UNION SELECT a.id FROM comments t INDEXED BY comments_whose CROSS JOIN comments a ON a.reply_to = t.id WHERE t.lap_id = ${lap} AND t.author_id IN ${cut(c)}) AND ${there}) END`
}
const MANY_SAID = 50
/** Laps by id, those the reader may see. `whole`: with the clip's address and clock, which a list leaves out. `bare`: facts alone, no trace (domains/circle.ts). */
/** Whether nobody but `who` is on that leaderboard, as the reader has it: of somebody who blocked them it is not told by a mark that is missing (SRV-98). In what their laps are marked by, too (marked.ts). The first other
 *  driver they do see is enough, looked for before and after that one in the order of who drove: past all the laps of `who`, of whom there may be thousands. */
export const aloneAt = (c: Ctx, track: Sql, cls: Sql, who: Sql): Sql => {
  const there = (side: '<' | '>'): Sql => sql`EXISTS (SELECT 1 FROM laps e INDEXED BY laps_ranked WHERE e.track_id = b.track_id AND e.vehicle_class = b.vehicle_class AND e.author_id ${new Sql(side, [])} ${who} AND ${ranks('e')} AND ${unblocked(c, new Sql('e.author_id', []))})`
  return sql`(SELECT CASE WHEN b.drivers < 2 OR NOT EXISTS ${cut(c)} THEN b.drivers = 1 ELSE NOT (${there('<')} OR ${there('>')}) END FROM boards b WHERE b.track_id = ${track} AND b.vehicle_class = ${cls})`
}
/** Which of these laps the reader may see, and on which track each is: a lap that is only told of asks for no more (SRV-95). */
export async function tracksOf(c: Ctx, ids: Iterable<string>): Promise<Map<string, { track: { id: string } }>> {
  const all = [...new Set(ids)]
  return new Map(all.length ? (await c.all<{ id: string; track_id: string }>(sql`SELECT l.id, l.track_id FROM laps l WHERE l.id IN ${list(all)} AND ${seesLap(c)}`)).map((r) => [r.id, { track: { id: r.track_id } }]) : [])
}
export async function lapsBy(c: Ctx, ids: Iterable<string>, whole = false, bare = false): Promise<Map<string, LapPost>> {
  const all = [...new Set(ids)]
  if (!all.length) return new Map()
  // What it is measured by are the laps this reader finds: a record of somebody they do not see is none to them, as in the record book.
  const same = sql`e.track_id = l.track_id AND e.vehicle_class = l.vehicle_class AND ${ranksFor(c, 'e')}`
  // The quickest of whoever drove it, of those this reader sees: of their own all (see.ts `counts`), of somebody they follow also those for followers (the star stood on the slower of two laps side by side), for anybody else those that rank.
  // Two questions, and one for nobody signed in: with three, each with who has blocked whom in it, the database spent more on reading the statement than on the lap (SRV-99). A stranger's goes by the index of those that rank, or somebody's
  // thousand private laps would each be passed over. Whether the two have blocked each other, or the driver is shut out, is not asked in here: such a one's lap is left out below, by `peopleOf`, and a copy out of a file has no honour.
  const best = (what: Sql, by: Sql, which: Sql, also?: Sql): Sql => sql`(SELECT ${what} FROM laps e INDEXED BY ${by} WHERE e.author_id = l.author_id AND e.track_id = l.track_id AND e.vehicle_class = l.vehicle_class AND ${which} ${also ? sql`AND ${also}` : NOTHING} ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1)`
  const own = (what: Sql, also?: Sql): Sql => (c.me ? sql`CASE WHEN l.author_id = ${c.who} OR ${followed(c, new Sql('l.author_id', []))} THEN ${best(what, OWN, sql`${counts('e')} AND (l.author_id = ${c.who} OR (e.visibility IN ('public', 'followers') AND e.hidden_at IS NULL))`, also)} ELSE ${best(what, RANKED, ranks('e'), also)} END` : best(what, RANKED, ranks('e'), also))
  /** Of the reader's own; for nobody signed in there is none. */
  const mark = (what: string): Sql => (c.me ? sql`EXISTS (SELECT 1 FROM marks WHERE what = ${new Sql(`'${what}'`, [])} AND of_id = l.id AND by_id = ${c.who})` : new Sql('0', []))
  const few = all.length <= FEW_BOARDS, [rows, gone] = await Promise.all([c.all<LapRow>(sql`SELECT l.*, EXISTS ${cut(c)} AS cuts, t.name AS t_name, t.country AS t_country, t.length_m AS t_length, ${new Sql(bare ? "'null' AS trace" : 'd.trace', [])}, ${new Sql(whole ? 'd.clip_t, f.small AS f_small, f.small_key AS f_key, f.keep AS f_keep, f.told AS f_told, f.told_at AS f_at, f.less AS f_less' : 'NULL AS clip_t', [])}, u.comments_for,
    ${c.me ? followed(c, new Sql('l.author_id', [])) : new Sql('0', [])} AS follows, ${mark('lap-like')} AS liked, ${mark('lap-save')} AS saved,
    ${c.me ? sql`(SELECT id FROM goals WHERE user_id = ${c.who} AND lap_id = l.id AND vehicle_class = l.vehicle_class LIMIT 1)` : new Sql('NULL', [])} AS goal, ${ranks('l')} AS ranks,
    ${aloneAt(c, new Sql('l.track_id', []), new Sql('l.vehicle_class', []), new Sql('l.author_id', []))} AS alone,
    ${own(sql`json_array(e.lap_time_s, e.level_s, e.open_ms, e.id)`, before)} AS own_was, ${own(sql`e.lap_time_s`)} AS own_best, ${few ? stepsHere(c) : new Sql('h.steps', [])} AS steps, h.track_id IS NOT NULL AS booked
    FROM laps l LEFT JOIN held h ON h.track_id = l.track_id AND h.vehicle_class = l.vehicle_class JOIN tracks t ON t.id = l.track_id ${new Sql(bare ? '' : 'JOIN lap_data d ON d.lap_id = l.id', [])} JOIN users u ON u.id = l.author_id ${new Sql(whole ? 'LEFT JOIN films f ON f.lap_id = l.id' : '', [])} WHERE l.id IN ${list(all)} AND ${seesLap(c)}`), few ? NONE : goneFor(c)])
  // Comments that this reader does not find are there only for who blocked somebody, or was (or looks at their own page as anybody does, look.ts: signed out, and yet with blocks): nobody else's question carries that along. With the counts at hand, for no lap is read twice.
  const said = rows.filter((r) => r.cuts && r.comments > 0).map((r) => [r.id, r.comments]), unseen = new Map(said.length ? (await c.all<{ id: string; n: number }>(sql`SELECT q.value ->> 0 AS id, ${unseenOn(c, new Sql('(q.value ->> 0)', []), new Sql('(q.value ->> 1)', []))} AS n FROM json_each(${JSON.stringify(said)}) q`)).map((r) => [r.id, r.n]) : [])
  await stoodAt(c, rows, gone, same)
  const people = await peopleOf(c, rows.map((r) => r.author_id)), named = await peopleOf(c, rows.flatMap((r) => (parse<Mention[]>(r.mentions) ?? []).map((m) => m.user.id)))
  // A long list of facts takes what is known already: whoever posted or opened such a lap has had it worked out.
  const honours = await lined((by) => new Map(rows.filter((r) => r.said_by || people.has(r.author_id)).map((r) => [r.id, honourOf(r, by, !r.kept_by && (r.author_id === c.who || (!!r.follows && r.visibility === 'followers' && r.hidden_at === null)))])), between(c, bare ? 0 : undefined)), out = new Map<string, LapPost>()
  for (const r of rows) {
    const mine = r.author_id === c.who && !r.kept_by, author = r.said_by ? filedOf(r.said_by) : people.get(r.author_id)
    if (!author) continue
    const setup = setupOf(r, mine), honour = honours.get(r.id), media = mediaOf(r, whole, mine), mentions = (parse<Mention[]>(r.mentions) ?? []).flatMap((m) => { const u = named.get(m.user.id); return u ? [{ handle: m.handle, user: { id: u.id, handle: u.handle, name: u.name } }] : [] })
    const closed = !mine && !r.kept_by && (r.comments_for === 'nobody' || (r.comments_for === 'followers' && !r.follows)) ? r.comments_for as 'nobody' | 'followers' : undefined
    out.set(r.id, {
      id: r.id, author, ...(mine ? { mine: true, ...(r.drove_on ? { droveOn: r.drove_on } : {}) } : {}), track: { id: r.track_id, name: r.t_name, country: r.t_country, lengthM: r.t_length }, lapTimeS: r.lap_time_s, createdAt: r.created_at,
      vehicleClass: r.vehicle_class as VehicleClass, conditions: r.conditions as LapPost['conditions'], ...(setup ? { setup } : {}), caption: r.caption, visibility: r.visibility as Visibility, sectorsS: JSON.parse(r.sectors) as number[],
      ...(bare ? {} as { trace: LapTrace } : { trace: traceIn(r.trace) }), ...(media ? { media } : {}), likeCount: r.likes, commentCount: r.comments - (unseen.get(r.id) ?? 0), likedByMe: !!r.liked, ...(r.saved ? { savedByMe: true } : {}), ...(r.goal ? { goal: r.goal } : {}), ...(honour ? { honour } : {}),
      ...keptIn(r), ...offRecord(r), ...(offRecord(r).toRecordS === 0 && r.alone ? { alone: true as const } : {}), ...(r.session ? { session: JSON.parse(r.session) as SessionLaps } : {}),
      ...(closed ? { commentsFor: closed } : {}), ...(r.kept_by ? { source: 'file' as const } : {}), ...(r.demo ? { demo: true as const } : {}), ...(mentions.length ? { mentions } : {}), ...(r.edited_at ? { editedAt: r.edited_at } : {}),
    })
  }
  return out
}
function setupOf(r: LapRow, mine: boolean): LapSetup | undefined {
  const s: LapSetup = { ...parse<LapSetup>(r.setup) }
  if (r.weight_kg !== null && (mine || r.weight_for === 'public' || (r.weight_for === 'followers' && r.follows))) { s.weightKg = r.weight_kg; if (mine) s.weightFor = r.weight_for as Visibility }
  return Object.keys(s).length ? s : undefined
}
/** As maths.ts `honoursOf` has them, one lap at a time. It was quicker than all before it, so whatever is quicker now came since. Each figure is the first row of an index (0004_feeds.sql). */
function honourOf(r: LapRow, by: Between, /** It does not rank, and counts for this reader. */ counted: boolean): Honour | undefined {
  type Was = [number, number | null, number | null, string]
  const than = ([s, level_s, open_ms, id]: Was): Pick<Honour, 'byS' | 'levelS'> => {
    const is = { id: r.id, lapTimeS: r.lap_time_s, ...keptIn(r) }, was = { id, lapTimeS: s, ...keptIn({ level_s, open_ms }) }
    return { byS: ms(s - r.lap_time_s), ...placeFor(is, was, by(is, was)) }
  }
  if (!r.ranks && !(counted && !r.demo)) return undefined
  const was = parse<Was>(r.stood), own = parse<Was>(r.own_was)
  if (r.ranks && (!was || r.lap_time_s < was[0])) return { kind: 'record', stands: !(r.record! < r.lap_time_s), ...(was ? than(was) : { byS: null }) }
  return own && r.lap_time_s < own[0] ? { kind: 'best', stands: !(r.own_best! < r.lap_time_s), ...than(own) } : undefined
}
export const mediaUrl = (key: string): string => `/media/${key}`
function mediaOf(r: LapRow, whole: boolean, mine: boolean): LapMedia | undefined {
  if (!r.media_state) return undefined
  const f = r.media_state === 'ready' && whole && r.clip_key ? parse<Omit<ClipFigures, 't'>>(r.clip) : undefined
  const small = f && r.f_key && r.f_small ? { small: { ...parse<Omit<SmallFilm, 'url'>>(r.f_small)!, url: mediaUrl(r.f_key) } } : {}
  // What becomes of a film nobody looks at is its driver's business (domains/laps/films.ts).
  const less = mine ? { ...(r.f_less ? { less: r.f_less as 'small' | 'cover' } : {}), ...(r.f_told && r.f_at ? { leaves: { to: r.f_told as 'small' | 'cover', at: r.f_at + NOTICE_DAYS * 864e5 } } : {}), ...(r.f_keep ? { kept: true as const } : {}) } : {}
  return { state: r.media_state as LapMedia['state'], ...(r.media_line ? { line: r.media_line } : {}), posterUrl: r.poster_key ? mediaUrl(r.poster_key) : null, video: f ? { ...f, t: r.clip_t ? filmClockIn(r.clip_t) : [], url: mediaUrl(r.clip_key!), ...small } : null, ...less }
}
/** In the order of the ids; those the reader may not see are left out. */
export const laps = async (c: Ctx, ids: readonly string[], whole = false): Promise<LapPost[]> => { const by = await lapsBy(c, ids, whole); return ids.flatMap((id) => by.get(id) ?? []) }

/** Laps with only their facts, out of any query of `laps l`. */
export async function refs(c: Ctx, ids: Iterable<string>): Promise<Map<string, LapRef>> {
  const rows = await c.all<{ id: string; author_id: string; lap_time_s: number; created_at: number; level_s: number | null; open_ms: number | null; said_by: string | null }>(sql`SELECT l.id, l.author_id, l.lap_time_s, l.created_at, l.level_s, l.open_ms, l.said_by FROM laps l WHERE l.id IN ${list(new Set(ids))} AND ${seesLap(c)}`)
  const people = await peopleOf(c, rows.map((r) => r.author_id))
  return new Map(rows.flatMap((r) => { const author = r.said_by ? filedOf(r.said_by) : people.get(r.author_id); return author ? [[r.id, { id: r.id, author, lapTimeS: r.lap_time_s, createdAt: r.created_at, ...keptIn(r) }] as const] : [] }))
}
/** A page of laps, newest first: `where` is about `laps l`. The usual list; another order writes its own. */
export async function lapPage(c: Ctx, where: Sql, cursor?: string | null, size = 8): Promise<Page<LapPost>> {
  const at = cursorIn(cursor, 2)
  const rows = await c.all<{ id: string; created_at: number }>(sql`SELECT l.id, l.created_at FROM laps l WHERE ${and(where, seesLap(c), at && sql`l.created_at <= ${at[0]} AND (l.created_at < ${at[0]} OR (l.created_at = ${at[0]} AND l.id < ${at[1]}))`)} ORDER BY l.created_at DESC, l.id DESC LIMIT ${size + 1}`)
  const on = rows.slice(0, size), last = on.at(-1)
  return { items: await laps(c, on.map((r) => r.id)), next: rows.length > size && last ? cursorOf(last.created_at, last.id) : null }
}
