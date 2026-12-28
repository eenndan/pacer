// Lists of laps and finding: Home, search, Explore, the shelf, likes.
import { CONDITIONS, VEHICLE_CLASSES, type FeedPage, type FeedQuery, type LapPost, type UserLapsQuery } from '../../../web/src/social/contracts'
import { explore } from './feeds/explore'
import { recount } from './feeds/holders'
import { later } from './feeds/lately'
import { offs, paces, pacesOf, pacesSince } from './feeds/pace'
import type { SocialPart } from './table'
import { cursorIn, cursorOf, lost, need, no, wordIn, type Ctx } from '../ctx'
import { finest } from '../../../web/src/social/maths'
import { factsOf, type Facts, laps, lapPage, lapsBy } from '../dress'
import { find, fold, refold } from '../finds'
import { type Front, frontOf } from '../front'
import { limit } from '../limit'
import { tell } from '../live'
import { say, unsay } from '../news'
import { idAt, profilesOf } from '../profile'
import { inSight, seesLap, unblocked, unmuted } from '../see'
import { and, sql, Sql } from '../sql'
import { seesTrackAt, trackPagesOf } from '../tracks'

const SIZE = 8, FOUND_MAX = 100
/** Whoever follows so many is answered out of so many of the newest laps, if there are enough of theirs among them. */
const MANY = 40, LATEST = 400
const col = (s: string): Sql => new Sql(s, [])
type Place = { id: string; created_at: number }

// ---- Home -------------------------------------------------------------------------------------------------
const FIELDS = ['scope', 'trackId', 'vehicleClass', 'conditions', 'video', 'since', 'sort', 'clubId']
function queryOf(q: unknown): FeedQuery {
  if (q === undefined || q === null) return {}
  const v = q as Record<string, unknown>, one = (x: unknown, of: readonly unknown[]) => x === undefined || of.includes(x), id = (x: unknown) => x === undefined || (typeof x === 'string' && x.length <= 100)
  if (typeof q !== 'object' || Array.isArray(q) || !Object.keys(v).every((k) => FIELDS.includes(k)) || !one(v.scope, ['everyone', 'following']) || !one(v.sort, ['newest', 'pace']) || !one(v.vehicleClass, VEHICLE_CLASSES) || !one(v.conditions, CONDITIONS)
    || !one(v.video, [true, false]) || !(v.since === undefined || Number.isFinite(v.since)) || !id(v.trackId) || !id(v.clubId)) throw no('There is no such filter.')
  return v
}
/** Whose laps, as `SELECT id`, and what more must hold for one of `p.id`'s; null: anybody's. */
async function whose(c: Ctx, q: FeedQuery): Promise<{ people: Sql; also?: Sql } | null> {
  const inClub = sql`SELECT m.user_id AS id FROM club_members m WHERE m.club_id = ${q.clubId} AND m.left_at IS NULL`, following = q.scope === 'following'
  if (q.clubId !== undefined && !(await c.one(sql`SELECT 1 FROM clubs g WHERE g.id = ${q.clubId} AND g.hidden_at IS NULL AND EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = g.id AND m.left_at IS NULL AND ${unblocked(c, col('m.user_id'))})`))) throw lost('That club')
  const follows = sql`SELECT to_id AS id FROM ties WHERE kind = 'follow' AND by_id = ${c.who}`
  if (q.clubId !== undefined) return { people: following ? sql`${inClub} AND m.user_id IN (${follows})` : inClub, also: sql`l.kept_by IS NULL` }
  // One's own are not among them, but the copies out of files are: they are somebody else's laps.
  return following ? { people: sql`${follows} UNION SELECT ${c.who}`, also: sql`(l.author_id <> ${c.who} OR l.kept_by IS NOT NULL)` } : null
}
async function feed(c: Ctx, cursor: string | null | undefined, asked: unknown): Promise<FeedPage> {
  const q = queryOf(asked), by = await whose(c, q)
  if (q.scope === 'following' && !c.me) return { items: [], next: null }
  // `+` keeps the database from going by that column. Of a track laps are found by the track, and whose they are is looked up in a list made once; of certain people wherever they drove, by whose they are. Left to
  // itself the database went through all of a track, or of a class, once for each of them: 1.9 and 11.8 million rows for one who follows 400.
  const those = q.trackId === undefined ? by : null, theirs = by && and(sql`+l.author_id IN (${by.people})`, by.also), soon = !theirs && q.trackId === undefined && q.sort === 'pace' && !!q.since && q.since > c.now - 32 * 864e5
  const aside = (x: string) => col(q.trackId !== undefined || by || soon ? `+l.${x}` : `l.${x}`)
  const on = and(q.trackId !== undefined && sql`l.track_id = ${q.trackId}`, q.vehicleClass && sql`${aside('vehicle_class')} = ${q.vehicleClass}`, q.conditions && sql`l.conditions = ${q.conditions}`, q.video && sql`${those ? aside('media_state') : col('l.media_state')} = 'ready'`, !!q.since && sql`l.created_at >= ${q.since}`,
    seesLap(c), unmuted(c, col('l.author_id')))
  if (q.sort === 'pace') {
    const at = cursorIn(cursor, 3), rows = those ? await pacesOf(c, those.people, and(on, those.also), theirs!, at, SIZE + 1, !q.conditions && !q.video && !q.since && await areMany(c, those.people), q.vehicleClass) : soon ? await pacesSince(c, on, at, SIZE + 1, !q.conditions && !q.video, q.vehicleClass) : await paces(c, and(on, theirs ?? undefined), at, SIZE + 1, q.trackId, q.vehicleClass)
    return paged(rows, SIZE, await offs(c, rows.slice(0, SIZE)), (r) => [r.off, r.created_at, r.id])
  }
  if (!those) return lapPage(c, and(on, theirs ?? undefined), cursor)
  // The newest few of each of them, and of those the newest: however old their last laps are, nobody else's are read.
  const at = cursorIn(cursor, 2), newest = col('ORDER BY l.created_at DESC, l.id DESC LIMIT'), before = at && sql`l.created_at <= ${at[0]} AND (l.created_at < ${at[0]} OR l.id < ${at[1]})`
  // Of many there is mostly a page among the newest laps of all, and then it need not be asked of each of them.
  if (await areMany(c, those.people)) {
    const near = await c.all<Place>(sql`SELECT l.id, l.created_at FROM (SELECT l.* FROM laps l WHERE ${and(sql`l.gone_at IS NULL`, before)} ${newest} ${LATEST}) l WHERE ${and(on, theirs!)} ${newest} ${SIZE + 1}`)
    if (near.length > SIZE) return paged(near, SIZE, await laps(c, near.slice(0, SIZE).map((r) => r.id)), (r) => [r.created_at, r.id])
  }
  // Each one's newest first: what is older than the last of so many of those is on no page, so of nearly all of them that one lap is all that is read.
  const its = sql`l.author_id = p.id AND ${and(on, those.also, before)}`, rows = await c.all<Place>(sql`WITH one AS MATERIALIZED (SELECT p.id, (SELECT l.created_at FROM laps l WHERE ${its} ${newest} 1) AS at FROM (${those.people}) p), low AS MATERIALIZED (SELECT COALESCE((SELECT at FROM one WHERE at IS NOT NULL ORDER BY at DESC LIMIT 1 OFFSET ${SIZE}), 0) AS at)
    SELECT l.id, l.created_at FROM low CROSS JOIN one p ON p.at >= low.at CROSS JOIN laps l ON l.id IN (SELECT l.id FROM laps l WHERE ${its} AND l.created_at >= low.at ${newest} ${SIZE + 1}) ${newest} ${SIZE + 1}`)
  return paged(rows, SIZE, await laps(c, rows.slice(0, SIZE).map((r) => r.id)), (r) => [r.created_at, r.id])
}
const areMany = async (c: Ctx, people: Sql): Promise<boolean> => (await c.one<{ n: number }>(sql`SELECT COUNT(*) AS n FROM (SELECT 1 FROM (${people}) LIMIT ${MANY})`))!.n === MANY
const paged = <R>(rows: readonly R[], size: number, items: LapPost[], at: (r: R) => (string | number)[]): FeedPage => ({ items, next: rows.length > size ? cursorOf(...at(rows[size - 1]!)) : null })

// ---- likes, the shelf ---------------------------------------------------------------------------------------
/** Sets a mark and its count on the lap together. The lap is looked at in the statement too: it may go meanwhile. The count goes first and by one, only where the
 *  mark is about to come or go: a lap that 9,000 like is not counted anew for each. */
const mark = (c: Ctx, what: 'lap-like' | 'lap-save', count: 'likes' | 'saves', id: string, on: boolean): Sql[] => [
  sql`UPDATE laps AS l SET ${col(count)} = l.${col(count)} + ${on ? 1 : -1} WHERE l.id = ${id} AND ${on ? sql`${seesLap(c)} AND NOT` : sql``} EXISTS (SELECT 1 FROM marks WHERE what = ${what} AND of_id = ${id} AND by_id = ${c.who})`,
  on ? sql`INSERT INTO marks (what, of_id, by_id, at) SELECT ${what}, l.id, ${c.who}, ${c.now} FROM laps l WHERE l.id = ${id} AND ${seesLap(c)} ON CONFLICT DO NOTHING` : sql`DELETE FROM marks WHERE what = ${what} AND of_id = ${id} AND by_id = ${c.who}`,
]
async function marked(c: Ctx, id: unknown, on: unknown): Promise<{ id: string; author: string; kept: boolean }> {
  if (typeof on !== 'boolean') throw no('On or off.')
  const l = typeof id === 'string' ? await c.one<{ id: string; author_id: string; kept_by: string | null }>(sql`SELECT l.id, l.author_id, l.kept_by FROM laps l WHERE l.id = ${id} AND ${seesLap(c)}`) : null
  if (!l) throw lost('That lap')
  return { id: l.id, author: l.author_id, kept: !!l.kept_by }
}

/** Whose laps, as SQL about `l`: which of them the reader may see is asked besides. */
async function lapsAre(c: Ctx, handle: unknown): Promise<Sql> {
  const h = wordIn(handle), filed = h.startsWith('~'), id = filed ? null : await idAt(c, h)
  if (id) return sql`l.author_id = ${id} AND l.kept_by IS NULL`
  // Somebody only a lap file names (dress.ts `filedOf`): the copies the reader keeps.
  const theirs = sql`l.kept_by = ${c.who} AND l.said_by ->> 'handle' = ${h.slice(1)}`
  if (!filed || !c.me || !(await c.one(sql`SELECT 1 FROM laps l WHERE ${theirs} AND ${seesLap(c)} LIMIT 1`))) throw lost('That driver')
  return theirs
}
/** Of somebody only a file names: a reader keeps few of theirs. */
function ofAll(all: readonly Facts[]): Front {
  const films = all.filter((l) => l.film), at = (l: readonly Facts[]) => [...new Map(l.map((x) => [x.track.id, x.track])).values()]
  return { best: finest(all), cover: finest(films), tracks: at(all), filmed: at(films) }
}
function narrowed(only: unknown): UserLapsQuery {
  const q = queryOf(only)
  if (Object.keys(q).some((k) => k !== 'trackId' && k !== 'video')) throw no('There is no such filter.')
  return q
}

export const social = {
  feed,
  trackLaps: async (c, id, cursor) => lapPage(c, sql`l.track_id = ${wordIn(id)}`, cursor),
  userLaps: async (c, handle, cursor, size: number = SIZE, only?: unknown) => {
    if (!Number.isInteger(size) || size < 1) throw no('That many laps cannot be told.')
    const { trackId, video } = narrowed(only), theirs = await lapsAre(c, handle)
    // `+`: by whose they are, not among everybody's at that track.
    return lapPage(c, and(theirs, trackId !== undefined && sql`+l.track_id = ${trackId}`, video === true && sql`l.media_state = 'ready'`), cursor, Math.min(100, size))
  },
  userFront: async (c, handle) => {
    const h = wordIn(handle), id = h.startsWith('~') ? null : await idAt(c, h), { best, cover, tracks, filmed } = id ? await frontOf(c, id) : ofAll(await factsOf(c, await lapsAre(c, handle)))
    const by = await lapsBy(c, [best, cover ?? best].flatMap((l) => l?.id ?? []))
    return { best: by.get(best?.id ?? '') ?? null, cover: by.get((cover ?? best)?.id ?? '') ?? null, tracks, filmed }
  },

  like: async (c, id, on = true) => {
    need(c)
    const l = await marked(c, id, on), key = `like:${l.id}:${c.who}`
    if (on) await limit(c, 'like', 300, 36e5)
    await c.batch([...mark(c, 'lap-like', 'likes', l.id, on), on ? say(c, { to: l.author, kind: 'like', key, data: { lap: l.id } }) : unsay(key)])
    const now = await c.one<{ likes: number }>(sql`SELECT likes FROM laps l WHERE l.id = ${l.id} AND ${seesLap(c)}`)
    if (!now) throw lost('That lap')
    if (l.author !== c.who) tell(c, [l.author], { names: ['activity'] })
    return { likedByMe: on, likeCount: now.likes }
  },
  save: async (c, id, on = true) => {
    need(c)
    const l = await marked(c, id, on)
    if (on) await limit(c, 'save', 300, 36e5)
    await c.batch(mark(c, 'lap-save', 'saves', l.id, on))
    return { savedByMe: on }
  },
  /** Last saved first. */
  saved: async (c, cursor) => {
    const at = cursorIn(cursor, 2)
    if (!c.me) return { items: [], next: null }
    const rows = await c.all<{ id: string; at: number }>(sql`SELECT l.id, m.at FROM marks m JOIN laps l ON l.id = m.of_id WHERE m.what = 'lap-save' AND m.by_id = ${c.who} AND ${and(seesLap(c), at && sql`m.at <= ${at[0]} AND (m.at < ${at[0]} OR l.id < ${at[1]})`)} ORDER BY m.at DESC, l.id DESC LIMIT ${SIZE + 1}`)
    return paged(rows, SIZE, await laps(c, rows.slice(0, SIZE).map((r) => r.id)), (r) => [r.at, r.id])
  },

  // ---- finding ------------------------------------------------------------------------------------------------
  /** A hundred of each at most: an empty text has everybody, by name. */
  search: async (c, text) => {
    if (typeof text !== 'string' || text.length > 200) throw no('Look for something shorter.')
    const ids = await find(c, 'user', text, sql`${inSight(c, new Sql('x.id', []))}`, FOUND_MAX), who = await profilesOf(c, ids)
    const there = await trackPagesOf(c, await find(c, 'track', text, seesTrackAt(c), FOUND_MAX))
    return { drivers: ids.flatMap((id) => who.get(id) ?? []), tracks: there }
  },
  explore,
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [refold, fold, later, recount]
