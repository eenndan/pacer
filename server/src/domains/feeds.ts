// Lists of laps and finding: Home, search, Explore, the shelf, likes.
import { CONDITIONS, VEHICLE_CLASSES, type FeedPage, type FeedQuery, type LapPost } from '../../../web/src/social/contracts'
import type { SocialPart } from './table'
import { cursorIn, cursorOf, lost, need, no, type Ctx } from '../ctx'
import { laps, lapPage } from '../dress'
import { find, fold } from '../finds'
import { limit } from '../limit'
import { tell } from '../live'
import { say, unsay } from '../news'
import { idAt, profilesOf } from '../profile'
import { ranksFor, seesLap, unblocked, unmuted } from '../see'
import { and, sql, Sql } from '../sql'
import { seesTrack, trackPagesOf } from '../tracks'

const SIZE = 8, NO_RECORD = 1e9, FOUND_MAX = 100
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
  return following ? { people: sql`${follows} UNION SELECT ${c.who}`, also: sql`(p.id <> ${c.who} OR l.kept_by IS NOT NULL)` } : null
}
async function feed(c: Ctx, cursor: string | null | undefined, asked: unknown): Promise<FeedPage> {
  const q = queryOf(asked), by = await whose(c, q)
  if (q.scope === 'following' && !c.me) return { items: [], next: null }
  const on = and(q.trackId !== undefined && sql`l.track_id = ${q.trackId}`, q.vehicleClass && sql`l.vehicle_class = ${q.vehicleClass}`, q.conditions && sql`l.conditions = ${q.conditions}`, q.video && sql`l.media_state = 'ready'`, !!q.since && sql`l.created_at >= ${q.since}`,
    seesLap(c), unmuted(c, col('l.author_id')))
  if (q.sort === 'pace') return byPace(c, cursor, q, by ? and(on, sql`EXISTS (SELECT 1 FROM (${by.people}) p WHERE p.id = l.author_id AND ${by.also ?? sql`1`})`) : on)
  if (!by) return lapPage(c, on, cursor)
  // The newest few of each of them, and of those the newest: however old their last laps are, nobody else's are read.
  const at = cursorIn(cursor, 2), newest = col('ORDER BY l.created_at DESC, l.id DESC LIMIT')
  const rows = await c.all<Place>(sql`SELECT l.id, l.created_at FROM (${by.people}) p CROSS JOIN laps l ON l.id IN (SELECT l.id FROM laps l WHERE l.author_id = p.id AND ${and(on, by.also, at && sql`l.created_at <= ${at[0]} AND (l.created_at < ${at[0]} OR l.id < ${at[1]})`)} ${newest} ${SIZE + 1}) ${newest} ${SIZE + 1}`)
  return paged(rows, SIZE, await laps(c, rows.slice(0, SIZE).map((r) => r.id)), (r) => [r.created_at, r.id])
}
const paged = <R>(rows: readonly R[], size: number, items: LapPost[], at: (r: R) => (string | number)[]): FeedPage => ({ items, next: rows.length > size ? cursorOf(...at(rows[size - 1]!)) : null })

/** Every class at every track with its record's time (null: none that ranks): a row of an index each. */
const classes = (c: Ctx, track?: string, cls?: string): Sql => sql`SELECT t.id AS track_id, k.value AS cls, (SELECT e.lap_time_s FROM laps e WHERE e.track_id = t.id AND e.vehicle_class = k.value AND ${ranksFor(c, 'e')} ORDER BY e.lap_time_s LIMIT 1) AS best
  FROM tracks t CROSS JOIN json_each(${JSON.stringify(cls ? [cls] : VEHICLE_CLASSES)}) k ${track === undefined ? sql`` : sql`WHERE t.id = ${track}`}`
type Paced = Place & { off: number }
/** Laps by how near the record they are: within a class that is the order of their times, so the first few of each are enough. Those of a class without a record come last, the newest first. */
async function paces(c: Ctx, on: Sql, at: (string | number)[] | null, n: number, track?: string, cls?: string): Promise<Paced[]> {
  const out: Paced[] = [], [off, day, id] = at ?? []
  const some = async (which: Sql, ratio: Sql, near: Sql, order: Sql) => out.push(...await c.all<Paced>(sql`WITH g AS MATERIALIZED (${classes(c, track, cls)}) SELECT l.id, l.created_at, ${ratio} AS off FROM g CROSS JOIN laps l ON l.id IN (SELECT l.id FROM laps l WHERE l.track_id = g.track_id AND l.vehicle_class = g.cls AND ${on}
    ${at ? sql`AND ${near} AND (${ratio} > ${off} OR (${ratio} = ${off} AND (l.created_at < ${day} OR (l.created_at = ${day} AND l.id < ${id}))))` : sql``} ORDER BY ${order} l.created_at DESC, l.id DESC LIMIT ${n - out.length}) WHERE ${which} ORDER BY off, l.created_at DESC, l.id DESC LIMIT ${n - out.length}`))
  if (off !== NO_RECORD) await some(sql`g.best IS NOT NULL`, sql`l.lap_time_s / g.best`, sql`l.lap_time_s >= g.best * ${typeof off === 'number' ? off * (1 - 1e-9) : 0}`, sql`l.lap_time_s,`)
  if (out.length < n) await some(sql`g.best IS NULL`, sql`${NO_RECORD} + 0`, sql`1`, sql``)
  return out
}
/** With `offRecord`, but where the class has no record. */
const offs = async (c: Ctx, rows: readonly Paced[]): Promise<LapPost[]> => { const off = new Map(rows.map((r) => [r.id, r.off])); return (await laps(c, rows.map((r) => r.id))).map((p) => { const o = off.get(p.id)!; return o === NO_RECORD ? p : { ...p, offRecord: Math.round((o - 1) * 1e6) / 1e6 } }) }
async function byPace(c: Ctx, cursor: string | null | undefined, q: FeedQuery, on: Sql): Promise<FeedPage> {
  const at = cursorIn(cursor, 3), rows = await paces(c, on, at, SIZE + 1, q.trackId, q.vehicleClass)
  return paged(rows, SIZE, await offs(c, rows.slice(0, SIZE)), (r) => [r.off, r.created_at, r.id])
}

// ---- likes, the shelf ---------------------------------------------------------------------------------------
/** Sets a mark and its count on the lap together. The lap is looked at in the statement too: it may go meanwhile. */
const mark = (c: Ctx, what: 'lap-like' | 'lap-save', count: 'likes' | 'saves', id: string, on: boolean): Sql[] => [
  on ? sql`INSERT INTO marks (what, of_id, by_id, at) SELECT ${what}, l.id, ${c.who}, ${c.now} FROM laps l WHERE l.id = ${id} AND ${seesLap(c)} ON CONFLICT DO NOTHING` : sql`DELETE FROM marks WHERE what = ${what} AND of_id = ${id} AND by_id = ${c.who}`,
  sql`UPDATE laps SET ${col(count)} = (SELECT COUNT(*) FROM marks WHERE what = ${what} AND of_id = ${id}) WHERE id = ${id}`,
]
async function marked(c: Ctx, id: unknown, on: unknown): Promise<{ id: string; author: string; kept: boolean }> {
  if (typeof on !== 'boolean') throw no('On or off.')
  const l = typeof id === 'string' ? await c.one<{ id: string; author_id: string; kept_by: string | null }>(sql`SELECT l.id, l.author_id, l.kept_by FROM laps l WHERE l.id = ${id} AND ${seesLap(c)}`) : null
  if (!l) throw lost('That lap')
  return { id: l.id, author: l.author_id, kept: !!l.kept_by }
}

export const social = {
  feed,
  trackLaps: async (c, id, cursor) => lapPage(c, sql`l.track_id = ${String(id)}`, cursor),
  userLaps: async (c, handle, cursor, size: number = SIZE) => {
    if (!Number.isInteger(size) || size < 1) throw no('That many laps cannot be told.')
    const id = await idAt(c, handle)
    if (id) return lapPage(c, sql`l.author_id = ${id} AND l.kept_by IS NULL`, cursor, Math.min(100, size))
    // Somebody who is here only as the driver in a lap file the reader opened.
    const theirs = sql`l.kept_by = ${c.who} AND l.said_by ->> 'handle' = ${String(handle)}`
    if (!c.me || !(await c.one(sql`SELECT 1 FROM laps l WHERE ${theirs} AND ${seesLap(c)} LIMIT 1`))) throw lost('That driver')
    return lapPage(c, theirs, cursor, Math.min(100, size))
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
    const ids = await find(c, 'user', text, sql`EXISTS (SELECT 1 FROM users u WHERE u.id = x.id AND u.banned_at IS NULL) AND ${unblocked(c, col('x.id'))}`, FOUND_MAX), who = await profilesOf(c, ids)
    const there = await trackPagesOf(c, await find(c, 'track', text, sql`EXISTS (SELECT 1 FROM tracks t WHERE t.id = x.id AND ${seesTrack(c)})`, FOUND_MAX))
    return { drivers: ids.flatMap((id) => who.get(id) ?? []), tracks: there }
  },
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [fold]
