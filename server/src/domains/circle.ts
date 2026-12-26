// What the pages work with themselves (web/online/reader.ts): the reader, whom they know, and laps by the question a page has. Never everything there is: each
// answer has an end. Whom the reader blocked is told to them; that somebody blocked the reader is told to nobody, those people are only not there.
import { CONDITIONS, SocialError, VEHICLE_CLASSES, type Privacy, type Track, type User } from '../../../web/src/social/contracts'
import { type Ctx, type Me, cursorIn, cursorOf, need, no } from '../ctx'
import { lapsBy, peopleOf, personAt, trackOf } from '../dress'
import { fits } from '../follows'
import { BATCH, PERSON_MOST, RECORDS_MOST, RECORD_MOST, isKept, type KeptRecord } from '../keeps'
import { limit } from '../limit'
import { tell } from '../live'
import { away, ranks, seesLap, unblocked, unmuted } from '../see'
import { traceIn } from '../short'
import { quickestOf } from '../quickest'
import { and, list, sql, Sql } from '../sql'
import { trackRows } from '../tracks'
import type { Table } from './table'

/** So many people of each kind, laps of one's own, laps of others, laps of one question, ids in one question. */
const PEOPLE = 2000, OWN = 500, NEW = 100, LAPS = 600, IDS = 100, TELEMETRIES = 20, TRACKS = 1000
/** A search reads no further back than this. */
const BACK = 3000

const idsIn = (v: unknown, most: number): string[] => { if (!Array.isArray(v) || v.length > most || !v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 120)) throw no('That could not be read.'); return [...new Set(v as string[])] }
/** Without their outlines, which were more than half of what every page begins with (SRV-75): the few who measure corners ask for one. */
const tracksOf = async (c: Ctx, ids: Iterable<string>): Promise<Omit<Track, 'outline'>[]> => (await trackRows(c, sql`t.id IN ${list(new Set(ids))}`)).map((t) => { const { outline: _, ...rest } = trackOf(t); return rest })

/** Laps without their traces, the newest first, and beside them each person and each track once. */
/** Hundreds of laps, bare: what most have alike is filled in by the page (USUAL in web/online/reader.ts). */
async function found(c: Ctx, ids: Iterable<string>, tracks: Iterable<string> = []) {
  const all = [...(await lapsBy(c, ids, false, true)).values()].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1)), people = new Map<string, User>()
  for (const p of all) people.set(p.author.id, p.author)
  return { people: [...people.values()], tracks: await tracksOf(c, [...all.map((p) => p.track.id), ...tracks]), posts: all.map(({ author, track, caption, visibility, likedByMe, ...p }) => ({ ...p, ...(caption ? { caption } : {}), ...(visibility === 'public' ? {} : { visibility }), ...(likedByMe ? { likedByMe } : {}), author: author.id, track: track.id })) }
}

/** Who the reader is, in parts (SRV-85): the first is asked for by every page and is small; of the others a page names those it looks into, each with the mark of what it
 *  has, '' for nothing, and is sent it only where that is another now. Together they are what `reader` says, which pages from before still ask. */
const PARTS = {
  /** Whom they follow and who follows them, by id. */
  ties: async (c: Ctx) => { const [follows, followers] = await Promise.all([tied(c, 'follow'), tied(c, 'follow', true)]); return { follows, followers } },
  /** Those, and the muted, as people. */
  people: async (c: Ctx) => [...(await peopleOf(c, (await Promise.all([tied(c, 'follow'), tied(c, 'follow', true), tied(c, 'mute')])).flat())).values()],
  /** Their own laps and those kept from files. How many liked one is not in it: nothing is shown out of this, and it would be another with every like. */
  own: async (c: Ctx) => { const { posts, ...f } = await found(c, await ownLaps(c), c.me?.user.homeTrackId ? [c.me.user.homeTrackId] : []); return { ...f, posts: posts.map(({ likeCount: _, commentCount: _c, ...p }) => { const { author, mine, ...rest } = p; return mine ? rest : p }) } },
  /** The last ones of others. */
  fresh: async (c: Ctx) => { const { posts, ...f } = await found(c, await freshLaps(c)); return { ...f, posts: posts.map(({ likeCount: _, commentCount: _c, ...p }) => p) } },
} satisfies Record<string, (c: Ctx) => Promise<unknown>>
/** So much of a digest tells one answer from another of the same person's. */
const markOf = async (v: unknown): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)))).subarray(0, 9)].map((b) => b.toString(16).padStart(2, '0')).join('')
const tied = async (c: Ctx, kind: 'follow' | 'mute', back = false): Promise<string[]> => {
  const [of, to] = back ? [new Sql('t.to_id', []), new Sql('t.by_id', [])] : [new Sql('t.by_id', []), new Sql('t.to_id', [])]
  return c.me ? (await c.all<{ id: string }>(sql`SELECT ${to} AS id FROM ties t WHERE t.kind = ${kind} AND ${of} = ${c.who} AND ${to} NOT IN ${away(c)} ORDER BY t.at DESC, ${to} LIMIT ${PEOPLE}`)).map((x) => x.id) : []
}
const ownLaps = async (c: Ctx): Promise<string[]> => (c.me ? (await c.all<{ id: string }>(sql`SELECT id FROM (SELECT id, created_at FROM laps WHERE author_id = ${c.who} UNION SELECT id, created_at FROM laps WHERE kept_by = ${c.who}) ORDER BY created_at DESC LIMIT ${OWN}`)).map((x) => x.id) : [])
const freshLaps = async (c: Ctx): Promise<string[]> => (await c.all<{ id: string }>(sql`SELECT l.id FROM laps l WHERE ${and(seesLap(c), sql`l.author_id <> ${c.who}`, unmuted(c, new Sql('l.author_id', [])))} ORDER BY l.created_at DESC LIMIT ${NEW}`)).map((x) => x.id)
async function known(c: Ctx, had: unknown = {}) {
  if (!had || typeof had !== 'object' || Array.isArray(had) || Object.entries(had).some(([k, v]) => !Object.hasOwn(PARTS, k) || typeof v !== 'string' || v.length > 40)) throw no('That could not be read.')
  const [muted, blocked, p, parts] = await Promise.all([tied(c, 'mute'), c.me ? c.all<{ id: string }>(sql`SELECT to_id AS id FROM ties WHERE kind = 'block' AND by_id = ${c.who} ORDER BY at DESC LIMIT ${PEOPLE}`) : [], privacyOf(c),
    Promise.all((Object.entries(had) as [keyof typeof PARTS, string][]).map(async ([k, was]) => { const is = await PARTS[k](c), v = await markOf(is); return [k, v === was ? { v } : { v, is }] as const }))])
  return { me: c.me?.user ?? null, privacy: p, muted, blocked: blocked.map((x) => x.id), ...Object.fromEntries(parts) as { [K in keyof typeof PARTS]?: { v: string; is?: Awaited<ReturnType<(typeof PARTS)[K]>> } } }
}
const privacyOf = async (c: Ctx): Promise<Privacy | null> => { const p = c.me && await c.one<{ v: string; c: string; x: string; m: string }>(sql`SELECT visibility_first AS v, comments_for AS c, compare_for AS x, messages_for AS m FROM users WHERE id = ${c.who}`); return p ? { visibility: p.v, comments: p.c, compare: p.x, messages: p.m } as Privacy : null }

/** All of it at once, as pages opened before SRV-85 ask for it. */
async function reader(c: Ctx) {
  const [{ me, privacy, muted, blocked }, ties, own, others] = await Promise.all([known(c), PARTS.ties(c), ownLaps(c), freshLaps(c)])
  const [people, laps] = await Promise.all([PARTS.people(c), found(c, [...own, ...others], me?.homeTrackId ? [me.homeTrackId] : [])])
  return { ...laps, me, privacy, ...ties, muted, blocked, people: me ? [...new Map([me, ...people, ...laps.people].map((u) => [u.id, u])).values()] : laps.people }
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
  if (best && track !== undefined) return with_(await quickestOf(c, at, best))
  if (best) return with_(await few(sql`SELECT id FROM (SELECT l.id, l.lap_time_s, l.created_at, ROW_NUMBER() OVER (PARTITION BY l.author_id ORDER BY l.lap_time_s, l.created_at) AS n FROM laps l WHERE ${and(at, ranks(), seen)}) WHERE n = 1 ORDER BY lap_time_s, created_at LIMIT ${best}`))
  if (text) {
    // Not LIKE: D1 takes 50 bytes of a pattern and no more.
    const has = (col: string) => sql`instr(LOWER(${new Sql(col, [])}), LOWER(${text})) > 0`
    return with_(await few(sql`SELECT x.id FROM (SELECT l.id, l.caption, l.track_id, l.author_id, l.vehicle_class, l.conditions, l.created_at FROM laps l WHERE ${and(at, seesLap(c), unmuted(c, them))} ORDER BY l.created_at DESC LIMIT ${BACK}) x JOIN tracks t ON t.id = x.track_id JOIN users u ON u.id = x.author_id
      WHERE ${has('x.caption')} OR ${has('t.name')} OR ${has('u.name')} OR ${has('x.vehicle_class')} OR ${has('x.conditions')} ORDER BY x.created_at DESC LIMIT 60`))
  }
  // Of a club the newest of its members' laps are picked by who and when alone, and then looked at: a club of a thousand has ten thousand, and each asked five things (SRV-75).
  if (club !== undefined && !track && !cls && !weather && !author) {
    const rows = await few(sql`WITH new AS (SELECT l.id, l.created_at FROM club_members m CROSS JOIN laps l ON l.author_id = m.user_id WHERE m.club_id = ${club} AND m.left_at IS NULL AND EXISTS (SELECT 1 FROM clubs WHERE id = ${club} AND hidden_at IS NULL) ORDER BY l.created_at DESC LIMIT ${2 * LAPS})
      SELECT id FROM (SELECT l.id, l.created_at FROM new n CROSS JOIN laps l ON l.id = n.id WHERE ${seesLap(c)} UNION SELECT l.id, l.created_at FROM laps l WHERE l.kept_by = ${c.who} AND ${seesLap(c)}) ORDER BY created_at DESC LIMIT ${LAPS}`)
    // Fewer than that, and more were picked than there is room for: very many of them are not this reader's to see, and all are gone through after all.
    if (rows.length >= LAPS || (await c.one<{ n: number }>(sql`SELECT COUNT(*) AS n FROM (SELECT 1 FROM club_members m CROSS JOIN laps l ON l.author_id = m.user_id WHERE m.club_id = ${club} AND m.left_at IS NULL LIMIT ${2 * LAPS})`))!.n < 2 * LAPS) return with_(rows)
  }
  const about = and(at, seesLap(c), author !== undefined && sql`l.author_id = ${author}`, club !== undefined && sql`(l.author_id IN (SELECT user_id FROM club_members WHERE club_id = ${club} AND left_at IS NULL AND EXISTS (SELECT 1 FROM clubs WHERE id = ${club} AND hidden_at IS NULL)) OR l.kept_by = ${c.who})`)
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

/** `social/telemetry` of several laps, by id; what is not there or not theirs is left out. 30 KB each, so they go through as the text they are kept as. */
async function telemetries(c: Ctx, ids: unknown): Promise<Response> {
  const rows = await c.all<{ id: string; tele_key: string | null; trace: string }>(sql`SELECT l.id, l.tele_key, d.trace FROM laps l JOIN lap_data d ON d.lap_id = l.id WHERE l.id IN ${list(idsIn(ids, TELEMETRIES))} AND ${seesLap(c)}`)
  const all = await Promise.all(rows.map(async (r) => `${JSON.stringify(r.id)}:${(r.tele_key && await (await c.env.MEDIA.get(r.tele_key))?.text()) || JSON.stringify(traceIn(r.trace))}`))
  return new Response(`{"value":{${all.join()}}}`, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}
/** The reader's best at each of these tracks: `social/myLaps` with a limit of one, for all of them at once. */
async function bests(c: Ctx, tracks: unknown) {
  const at = idsIn(tracks, TRACKS)
  if (!c.me) return []
  return [...(await lapsBy(c, (await c.all<{ id: string }>(sql`SELECT id FROM (SELECT l.id, ROW_NUMBER() OVER (PARTITION BY l.track_id ORDER BY l.lap_time_s, l.created_at, l.id) AS n FROM laps l WHERE l.author_id = ${c.who} AND l.kept_by IS NULL AND l.gone_at IS NULL AND +l.track_id IN ${list(at)}) WHERE n = 1`)).map((r) => r.id))).values()]
}

// ---- the page's own records, on every device ----------------------------------------------------------------------

/** Those that came at or after a place in time, oldest first; `next` while there are more, then `from`: where to ask on from later. A little is told twice, for
 *  two that come at once may be written in the other order; the page takes the later of two all the same. */
/** Whose records these are, as the page says: somebody else may have signed in at that browser since, and one's are never put with another's (SRV-23). A page
 *  from before does not say. */
function whose(c: Ctx, id: unknown): Me {
  const me = need(c)
  if (id !== undefined && id !== me.id) throw new SocialError('signed-out', 'Somebody else is signed in now.')
  return me
}
async function since(c: Ctx, cursor: unknown, of?: unknown): Promise<{ records: KeptRecord[]; next: string | null; from: string | null }> {
  const { id } = whose(c, of)
  if (cursor !== undefined && cursor !== null && typeof cursor !== 'string') throw no('That page is not there.')
  const at = cursorIn(cursor as string | null, 3) ?? [0, '', '']
  // By size: a page of them fits in an answer however long they are.
  const rows = await c.all<{ c: string; id: string; v: string | null; at: number; got_at: number }>(sql`SELECT * FROM (SELECT c, id, v, at, got_at, SUM(COALESCE(LENGTH(v), 0) + 100) OVER (ORDER BY got_at, c, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS had FROM
    (SELECT * FROM kept WHERE user_id = ${id} AND (got_at, c, id) > (${at[0]}, ${at[1]}, ${at[2]}) ORDER BY got_at, c, id LIMIT 201)) WHERE COALESCE(had, 0) < 1500000 LIMIT 201`)
  const on = rows.slice(0, 200), last = on.at(-1), left = !!last && !!(await c.one(sql`SELECT 1 FROM kept WHERE user_id = ${id} AND (got_at, c, id) > (${last.got_at}, ${last.c}, ${last.id}) LIMIT 1`))
  return { records: on.map((r) => ({ c: r.c, id: r.id, v: r.v === null ? null : JSON.parse(r.v) as unknown, at: r.at })), next: left ? cursorOf(last!.got_at, last!.c, last!.id) : null, from: left ? null : cursorOf(c.now - 10_000, '', '') }
}

/** What was never here is not noted as taken away: such notes take no room, and there would be no end to them. The later of two wins, by when it was written; a clock that runs ahead is held to now. All of them, or none when there is no room. */
async function put(c: Ctx, all: unknown, of?: unknown): Promise<void> {
  const { id } = whose(c, of)
  if (!Array.isArray(all) || all.length > BATCH) throw no('That could not be read.')
  if (!all.length) return
  await limit(c, 'kept', 240, 6e4)
  const rows = new Map<string, { c: string; id: string; v: string | null; at: number }>()
  for (const r of all as (Partial<KeptRecord> | null)[]) {
    if (!r || typeof r !== 'object' || typeof r.c !== 'string' || !isKept(r.c) || typeof r.id !== 'string' || !r.id || r.id.length > 400 || typeof r.at !== 'number' || !Number.isFinite(r.at) || r.at < 0) throw no('That is no record.')
    const gone = r.v === null || r.v === undefined
    if (!gone && (typeof r.v !== 'object' || (r.v as { id?: unknown }).id !== r.id || fits(r.c, r.v) === false)) throw no('That is no record.')
    const v = gone ? null : JSON.stringify(r.v), key = `${r.c} ${r.id}`, was = rows.get(key)
    if (v !== null && size(v) > RECORD_MOST) throw no('That is too large to be kept.')
    if (!was || was.at < r.at) rows.set(key, { c: r.c, id: r.id, v, at: Math.min(Math.round(r.at), c.now) })
  }
  const asked = JSON.stringify([...rows.values()])
  if (size(asked) > 1_900_000) throw no('That is too much at once.')
  const bytes = [...rows.values()].reduce((n, r) => n + (r.v === null ? 0 : size(r.v)), 0), them = sql`(SELECT value ->> 'c' AS c, value ->> 'id' AS id, value ->> 'v' AS v, value ->> 'at' AS at FROM json_each(${asked}))`
  const room = sql`(SELECT COALESCE(SUM(LENGTH(CAST(k.v AS BLOB))), 0) <= ${PERSON_MOST - bytes} AND COUNT(*) <= ${RECORDS_MOST - rows.size} FROM kept k WHERE k.user_id = ${id} AND NOT EXISTS (SELECT 1 FROM ${them} t WHERE t.c = k.c AND t.id = k.id))`
  const n = await c.run(sql`INSERT INTO kept (user_id, c, id, v, at, got_at) SELECT ${id}, x.c, x.id, x.v, x.at, ${c.now} FROM ${them} x WHERE ${bytes ? room : sql`1`}
    AND (x.v IS NOT NULL OR EXISTS (SELECT 1 FROM kept k WHERE k.user_id = ${id} AND k.c = x.c AND k.id = x.id)) ON CONFLICT (user_id, c, id) DO UPDATE SET v = excluded.v, at = excluded.at, got_at = excluded.got_at WHERE excluded.at > kept.at`)
  if (n) tell(c, [id], { names: ['kept'] })
  else if (bytes && !(await c.one<{ is: number }>(sql`SELECT ${room} AS "is"`))?.is) throw no('There is no more room for your notes here.')
}
const size = (s: string): number => new TextEncoder().encode(s).length

export const more = {
  circle: {
    reader, known, lapsAt, outline: async (c, id: unknown) => (await trackRows(c, sql`t.id = ${idsIn([id], 1)[0]!}`)).map(trackOf)[0]?.outline ?? [],
    badges, telemetries, bests,
    /** Which of the reader's laps is their best of those that rank, of each class at each track. */
    ownBests: async (c) => c.all(sql`SELECT track_id AS track, vehicle_class AS vehicleClass, id FROM (SELECT l.track_id, l.vehicle_class, l.id, ROW_NUMBER() OVER (PARTITION BY l.track_id, l.vehicle_class ORDER BY l.lap_time_s, l.created_at, l.id) AS n FROM laps l WHERE l.author_id = ${c.who} AND ${ranks()}) WHERE n = 1`),
    /** Laps by id, whole; what is not there or not theirs is left out. */
    lapsOf: async (c, ids: unknown) => [...(await lapsBy(c, idsIn(ids, IDS))).values()],
  },
  kept: { since, put },
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [
  // Whoever was away for longer than this brings back what was taken away meanwhile.
  (c) => c.run(sql`DELETE FROM kept WHERE v IS NULL AND got_at < ${c.now - 365 * 864e5}`),
]
