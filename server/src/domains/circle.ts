// What the pages work with themselves (web/online/reader.ts): the reader, whom they know, and laps by the question a page has. Never everything there is: each
// answer has an end. Whom the reader blocked is told to them; that somebody blocked the reader is told to nobody, those people are only not there.
import { CONDITIONS, VEHICLE_CLASSES, type Privacy, type Track, type User } from '../../../web/src/social/contracts'
import { type Ctx, no } from '../ctx'
import { type TrackRow, lapsBy, peopleOf, personAt, trackOf } from '../dress'
import { ranks, seesLap, unblocked, unmuted } from '../see'
import { and, list, sql, Sql } from '../sql'
import type { Table } from './table'

/** So many people of each kind, laps of one's own, laps of others, laps of one question, ids in one question. */
const PEOPLE = 2000, OWN = 500, NEW = 100, LAPS = 600, IDS = 100
/** A search reads no further back than this. */
const BACK = 3000

const idsIn = (v: unknown, most: number): string[] => { if (!Array.isArray(v) || v.length > most || !v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 120)) throw no('That could not be read.'); return [...new Set(v as string[])] }
const tracksOf = async (c: Ctx, ids: Iterable<string>): Promise<Track[]> => (await c.all<TrackRow>(sql`SELECT id, name, country, length_m, outline, added_by FROM tracks WHERE id IN ${list(new Set(ids))}`)).map(trackOf)

/** Laps without their traces, the newest first, and beside them each person and each track once. */
async function found(c: Ctx, ids: Iterable<string>, tracks: Iterable<string> = []) {
  const all = [...(await lapsBy(c, ids, false, true)).values()].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1)), people = new Map<string, User>()
  for (const p of all) people.set(p.author.id, p.author)
  return { people: [...people.values()], tracks: await tracksOf(c, [...all.map((p) => p.track.id), ...tracks]), posts: all.map(({ author, track, ...p }) => ({ ...p, author: author.id, track: track.id })) }
}

async function reader(c: Ctx) {
  const by = (kind: string, from: 'by_id' | 'to_id', to: 'by_id' | 'to_id') => c.all<{ id: string }>(sql`SELECT ${new Sql(to, [])} AS id FROM ties WHERE kind = ${kind} AND ${new Sql(from, [])} = ${c.who} ORDER BY at DESC LIMIT ${PEOPLE}`).then((l) => l.map((x) => x.id))
  const none: string[] = [], fresh = c.all<{ id: string }>(sql`SELECT l.id FROM laps l WHERE ${and(seesLap(c), sql`l.author_id <> ${c.who}`, unmuted(c, new Sql('l.author_id', [])))} ORDER BY l.created_at DESC LIMIT ${NEW}`)
  if (!c.me) return { me: null, privacy: null, follows: none, followers: none, muted: none, blocked: none, ...(await found(c, (await fresh).map((x) => x.id))) }
  const [follows, followers, muted, blocked, own, others, p] = await Promise.all([by('follow', 'by_id', 'to_id'), by('follow', 'to_id', 'by_id'), by('mute', 'by_id', 'to_id'), by('block', 'by_id', 'to_id'),
    c.all<{ id: string }>(sql`SELECT id FROM (SELECT id, created_at FROM laps WHERE author_id = ${c.who} UNION SELECT id, created_at FROM laps WHERE kept_by = ${c.who}) ORDER BY created_at DESC LIMIT ${OWN}`), fresh,
    c.one<{ v: string; c: string; x: string; m: string }>(sql`SELECT visibility_first AS v, comments_for AS c, compare_for AS x, messages_for AS m FROM users WHERE id = ${c.who}`)])
  const known = await peopleOf(c, [...follows, ...followers, ...muted]), there = (ids: string[]) => ids.filter((id) => known.has(id))
  const laps = await found(c, [...own, ...others].map((x) => x.id), c.me.user.homeTrackId ? [c.me.user.homeTrackId] : [])
  return { ...laps, me: c.me.user, privacy: { visibility: p!.v, comments: p!.c, compare: p!.x, messages: p!.m } as Privacy, follows: there(follows), followers: there(followers), muted: there(muted), blocked,
    people: [...new Map([c.me.user, ...known.values(), ...laps.people].map((u) => [u.id, u])).values()] }
}

/** `Scope` of web/src/community/reader.ts: what a page is about to look for among the laps. */
async function lapsAt(c: Ctx, q: unknown) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) throw no('That could not be read.')
  const o = q as Record<string, unknown>, word = (k: string, most = 120): string | undefined => { const v = o[k]; if (v === undefined || v === null) return undefined; if (typeof v !== 'string' || !v || v.length > most) throw no('That could not be read.'); return v }
  if (Object.keys(o).some((k) => !['track', 'vehicleClass', 'conditions', 'author', 'handle', 'club', 'text', 'tracks', 'best', 'boards'].includes(k))) throw no('That could not be read.')
  const track = word('track'), cls = word('vehicleClass'), weather = word('conditions'), handle = word('handle'), club = word('club'), text = word('text', 80), most = (k: string): number | undefined => { const v = o[k]; if (v === undefined) return undefined; if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 200) throw no('That could not be read.'); return v as number }
  if ((cls && !(VEHICLE_CLASSES as readonly string[]).includes(cls)) || (weather && !(CONDITIONS as readonly string[]).includes(weather))) throw no('That could not be read.')
  const best = most('best'), boards = most('boards'), tracks = o.tracks === undefined ? [] : idsIn(o.tracks, 50)
  const who = handle ? await personAt(c, handle) : null, author = word('author') ?? who?.id
  const with_ = async (ids: string[]) => { const f = await found(c, ids, tracks); return who && !f.people.some((u) => u.id === who.id) ? { ...f, people: [...f.people, who] } : f }
  if (handle && !who) return with_([])
  const at = and(track !== undefined && sql`l.track_id = ${track}`, cls !== undefined && sql`l.vehicle_class = ${cls}`, weather !== undefined && sql`l.conditions = ${weather}`), few = (s: Sql) => c.all<{ id: string }>(s).then((l) => l.map((x) => x.id))
  const them = new Sql('l.author_id', []), seen = sql`(l.author_id = ${c.who} OR ${unblocked(c, them)})`
  // The boards somebody was on last, each with every driver's best there.
  if (boards) return with_(await few(sql`WITH new AS (SELECT l.track_id AS t, l.vehicle_class AS k, l.conditions AS w, l.created_at AS at FROM laps l WHERE ${and(at, ranks())} ORDER BY l.created_at DESC LIMIT 300),
    of AS (SELECT t, k, w FROM new GROUP BY t, k, w ORDER BY MAX(at) DESC LIMIT ${boards}),
    r AS (SELECT l.id, ROW_NUMBER() OVER (PARTITION BY l.track_id, l.vehicle_class, l.conditions, l.author_id ORDER BY l.lap_time_s, l.created_at) AS n, l.track_id AS t, l.vehicle_class AS k, l.conditions AS w, l.lap_time_s AS s
      FROM of JOIN laps l ON l.track_id = of.t AND l.vehicle_class = of.k AND l.conditions = of.w WHERE ${and(ranks(), seen, unmuted(c, them))})
    SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY t, k, w ORDER BY s) AS m FROM r WHERE n = 1) WHERE m <= 30 LIMIT ${LAPS}`))
  if (best) return with_(await few(sql`SELECT id FROM (SELECT l.id, l.lap_time_s, l.created_at, ROW_NUMBER() OVER (PARTITION BY l.author_id ORDER BY l.lap_time_s, l.created_at) AS n FROM laps l WHERE ${and(at, ranks(), seen)}) WHERE n = 1 ORDER BY lap_time_s, created_at LIMIT ${best}`))
  if (text) {
    const like = `%${text.replace(/[\\%_]/g, '\\$&')}%`
    return with_(await few(sql`SELECT x.id FROM (SELECT l.id, l.caption, l.track_id, l.author_id, l.vehicle_class, l.conditions, l.created_at FROM laps l WHERE ${and(at, seesLap(c), unmuted(c, them))} ORDER BY l.created_at DESC LIMIT ${BACK}) x JOIN tracks t ON t.id = x.track_id JOIN users u ON u.id = x.author_id
      WHERE x.caption LIKE ${like} ESCAPE '\\' OR t.name LIKE ${like} ESCAPE '\\' OR u.name LIKE ${like} ESCAPE '\\' OR x.vehicle_class LIKE ${like} ESCAPE '\\' OR x.conditions LIKE ${like} ESCAPE '\\' ORDER BY x.created_at DESC LIMIT 60`))
  }
  const about = and(at, seesLap(c), author !== undefined && sql`l.author_id = ${author}`, club !== undefined && sql`(l.author_id IN (SELECT user_id FROM club_members WHERE club_id = ${club} AND left_at IS NULL) OR l.kept_by = ${c.who})`)
  // Of a board the quickest, of anything else the newest.
  return with_(await few(sql`SELECT l.id FROM laps l WHERE ${about} ORDER BY ${new Sql(track && cls && !author ? 'l.lap_time_s, l.created_at' : 'l.created_at DESC', [])} LIMIT ${LAPS}`))
}

/** What a driver's badges need that their own laps do not say (web/online/badges.ts): the tracks where nobody was on more days of the last 90, how many drivers they
 *  left a note with; for oneself the corners marked as tried. */
async function badges(c: Ctx, handle: unknown) {
  const who = typeof handle === 'string' ? await personAt(c, handle) : null
  if (!who) return { regularAt: [], noted: 0, tried: [] }
  const from = c.now - 90 * 864e5, day = new Sql('CAST(l.created_at / 86400000 AS INTEGER)', [])
  const [at, noted, tried] = await Promise.all([
    c.all<{ t: string }>(sql`WITH d AS (SELECT l.track_id AS t, l.author_id AS a, COUNT(DISTINCT ${day}) AS n FROM laps l WHERE l.track_id IN (SELECT track_id FROM laps WHERE author_id = ${who.id} AND created_at > ${from}) AND l.created_at > ${from} AND ${ranks()} GROUP BY t, a)
      SELECT t FROM d WHERE a = ${who.id} AND n > 1 AND NOT EXISTS (SELECT 1 FROM d e WHERE e.t = d.t AND e.n > d.n)`),
    c.one<{ n: number }>(sql`SELECT COUNT(DISTINCT l.author_id) AS n FROM comments m JOIN laps l ON l.id = m.lap_id WHERE m.author_id = ${who.id} AND m.at_m IS NOT NULL AND m.gone_at IS NULL AND m.hidden_at IS NULL AND l.author_id <> ${who.id} AND ${seesLap(c)}`),
    who.id === c.who ? c.all<{ lap: string; corners: string; at: number }>(sql`SELECT lap_id AS lap, corners, at FROM tried WHERE user_id = ${c.who} ORDER BY at DESC LIMIT 12`) : [],
  ])
  return { regularAt: at.map((x) => x.t), noted: noted?.n ?? 0, tried: tried.map((t) => ({ lap: t.lap, at: t.at, corners: JSON.parse(t.corners) as unknown })) }
}

export const more = {
  circle: {
    reader, lapsAt, badges,
    /** Laps by id, whole; what is not there or not theirs is left out. */
    lapsOf: async (c, ids: unknown) => [...(await lapsBy(c, idsIn(ids, IDS))).values()],
  },
  kept: {},
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = []
