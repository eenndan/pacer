// Tracks, records, leaderboards, goals, learning from others, progress. What other domains need of it is in ../tracks.ts, ../goals.ts and ../clocks.ts.
import { CONDITIONS, SocialError, VEHICLE_CLASSES, type LapClock, type LeaderboardEntry, type LapPost, type LapRef, type SharedTrack, type TrackProgress, type VehicleClass, type Versus } from '../../../web/src/social/contracts'
import { plainText } from '../../../web/src/social/outside'
import { matches, plain } from '../../../web/src/social/maths'
import { middleOf } from '../../../web/src/social/shape'
import { NEAR, OFFERED } from '../../../web/src/social/standing'
import { type Lap, NONE, lined, rowsBy } from '../../../web/src/boards/lined'
import type { BoardNear, BoardPage } from '../../../web/src/boards/rows'
import { between, besides, settled } from '../between'
import { clocksOf } from '../clocks'
import { clocksWhole, readsWhole } from '../whole'
import { cursorIn, cursorOf, lost, mayNot, need, no, type Ctx } from '../ctx'
import { keptIn, laps, lapsBy, peopleOf, refs, trackOf } from '../dress'
import { dressed, drivers, found, gapsOf, pairsOf, people, person, pinnedBy, regulars, versusPage } from '../few'
import { goalsOf, ownLaps } from '../goals'
import { heldDue, unsure } from '../held'
import { limit } from '../limit'
import { tell } from '../live'
import { unsay } from '../news'
import { profilesOf } from '../profile'
import { artOf, recordsPage, tracksPage, wherePage } from '../pages'
import { inSight, ranks, ranksFor, seesLap, unmuted } from '../see'
import { and, list, sql, Sql } from '../sql'
import { byName, less, recordsNow, trackPagesOf, trackRows } from '../tracks'
import { meet } from './feeds/explore'
import type { SocialPart, Table } from './table'

const TRACK_NAME_MAX = 60, GOALS_MAX = 100
/** Laps whose clocks are answered at once: 6 KB each. The quickest, and the reader's own. */
const CLOCKS = 400
/** The places of a leaderboard that are answered; the reader's own is, wherever it is. */
const BOARD = 500
const word = (v: unknown): string => (typeof v === 'string' && v.length <= 200 ? v : '')
const oneOf = <T extends string>(all: readonly T[], v: unknown, line: string): T | undefined => { if (v === undefined || v === null) return undefined; if (!all.includes(v as T)) throw no(line); return v as T }
const classOf = (v: unknown): VehicleClass | undefined => oneOf(VEHICLE_CLASSES, v, 'There is no such class.')
/** A plain object with no other fields than these. */
function only<K extends string>(v: unknown, ...keys: K[]): Partial<Record<K, unknown>> {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !keys.includes(k as K))) throw no('That could not be read.')
  return v
}
const BY_TIME = sql`l.lap_time_s, l.created_at, l.id`
const first = (a: [number, number, string], b: [number, number, string]): number => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : 1)

export const social = {
  async records(c) {
    const rows = await c.all<{ lap: string | null }>(sql`SELECT (SELECT l.id FROM laps l WHERE l.track_id = t.id AND ${ranksFor(c)} ORDER BY ${BY_TIME} LIMIT 1) AS lap FROM tracks t`)
    return (await laps(c, rows.flatMap((r) => r.lap ?? []))).sort((a, b) => byName(a.track, b.track))
  },
  recordBook: (c, trackId) => recordsNow(c, trackId === undefined || trackId === null ? undefined : word(trackId)),
  async tracks(c) { return (await trackRows(c)).map(trackOf).sort(byName) },
  trackPages: (c) => trackPagesOf(c),
  async track(c, id) {
    const page = (await trackPagesOf(c, [word(id)]))[0]
    if (!page) throw new SocialError('not-found', "That track isn't here.")
    return page
  },
  async renameTrack(c, id, to) {
    const me = need(c), row = (await trackRows(c, sql`t.id = ${word(id)}`))[0], name = plainText((typeof to === 'string' ? to : '').trim().slice(0, TRACK_NAME_MAX))
    if (!row) throw new SocialError('not-found', "That track isn't here.")
    if (row.added_by !== me.id) throw mayNot('Only a track you added can be renamed.')
    if (!name) throw no('Give the track a name.')
    await limit(c, 'rename', 60, 36e5)
    // The key holds letters without capitals and accents, one track each; the write itself asks, so that two at once cannot both have it.
    const key = plain(name) || name
    if (!(await c.run(sql`UPDATE OR IGNORE tracks SET name = ${name}, name_key = ${key} WHERE id = ${row.id} AND added_by = ${me.id}`))) throw new SocialError('taken', `There is a track called ${name} already.`)
    tell(c, [me.id], { names: ['tracks'] })
    return trackOf({ ...row, name })
  },

  leaderboard: (c, trackId, filters) => boardOf(c, trackId, filters, BOARD),
  async regulars(c, trackId) {
    // As they are counted (migrations/0022_many.sql), with the first of each one's laps of a class.
    const by = new Map<string, { n: number; best: [s: number, at: number, id: string] }>()
    for (const r of await c.all<{ author_id: string; n: number; best: string }>(sql`SELECT d.author_id, d.n, (SELECT json_array(l.lap_time_s, l.created_at, l.id) FROM laps l WHERE l.track_id = d.track_id AND l.vehicle_class = d.vehicle_class AND l.author_id = d.author_id AND ${ranks()} ORDER BY ${BY_TIME} LIMIT 1) AS best
      FROM drove d WHERE d.track_id = ${word(trackId)} AND ${inSight(c, new Sql('d.author_id', []))}`)) {
      const best = JSON.parse(r.best) as [number, number, string], had = by.get(r.author_id)
      by.set(r.author_id, { n: r.n + (had?.n ?? 0), best: had && first(had.best, best) < 0 ? had.best : best })
    }
    const people = await peopleOf(c, by.keys())
    return [...by].sort(([, a], [, b]) => b.n - a.n || first(a.best, b.best)).flatMap(([id, r]) => { const user = people.get(id); return user ? [{ user, laps: r.n, bestS: r.best[0] }] : [] })
  },
  async lapClocks(c, trackId, vehicleClass) {
    const v = classOf(vehicleClass), there = sql`l.track_id = ${word(trackId)} AND l.vehicle_class = ${v ?? ''} AND ${ranksFor(c)}`
    const rows = await c.all<{ id: string }>(sql`SELECT id FROM (SELECT l.id FROM laps l WHERE ${there} ORDER BY ${BY_TIME} LIMIT ${CLOCKS}) UNION SELECT id FROM (SELECT l.id FROM laps l INDEXED BY laps_own WHERE ${there} AND l.author_id = ${c.who} ORDER BY ${BY_TIME} LIMIT ${CLOCKS})`)
    const all = [...(await refs(c, rows.map((r) => r.id))).values()].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)), short = readsWhole(c), t = await clocksOf(c, all, short)
    const is = all.flatMap(({ id, author, lapTimeS, createdAt }) => (t.has(id) ? [{ id, author, lapTimeS, createdAt, t: t.get(id)! }] : []))
    return (short ? clocksWhole(is) : is) as LapClock[]
  },

  async versus(c, handleA, handleB) {
    const [a, b] = await Promise.all([person(c, handleA), person(c, handleB)])
    if (a === b) throw no('Pick two different drivers.')
    return (await versusOf(c, [[a, b]]))[0]!
  },
  async rivals(c) {
    return versusOf(c, await pinnedBy(c))
  },
  async progress(c, handle) {
    const id = await person(c, handle)
    const rows = await c.all<{ id: string; track_id: string; vehicle_class: VehicleClass; lap_time_s: number; created_at: number; conditions: LapPost['conditions']; timed: number | null; level_s: number | null; open_ms: number | null; drove_on: string | null; name: string; country: string; length_m: number }>(sql`SELECT l.id, l.track_id, l.vehicle_class, l.lap_time_s, l.created_at, l.drove_on, l.conditions, l.level_s, l.open_ms,
      json_array_length(l.session, '$.laps') AS timed, t.name, t.country, t.length_m FROM laps l JOIN tracks t ON t.id = l.track_id WHERE l.author_id = ${id} AND l.kept_by IS NULL AND l.demo = 0 AND ${seesLap(c)} ORDER BY l.created_at, l.id`)
    const by = new Map<string, TrackProgress>()
    for (const r of rows) {
      const key = `${r.track_id}|${r.vehicle_class}`, t = by.get(key) ?? { track: { id: r.track_id, name: r.name, country: r.country, lengthM: r.length_m }, vehicleClass: r.vehicle_class, laps: [] }
      t.laps.push({ id: r.id, lapTimeS: r.lap_time_s, createdAt: r.created_at, conditions: r.conditions, timed: r.timed ?? 1, ...keptIn(r), ...(id === c.who && r.drove_on ? { droveOn: r.drove_on } : {}) })
      by.delete(key)         // the last shared is the last put
      by.set(key, t)
    }
    return [...by.values()].reverse()
  },
  async learnFrom(c, postId) {
    const asked = postId === undefined || postId === null ? null : word(postId)
    const at = asked !== null ? await c.one<{ track_id: string; vehicle_class: VehicleClass }>(sql`SELECT l.track_id, l.vehicle_class FROM laps l WHERE l.id = ${asked} AND ${seesLap(c)}`)
      : c.who ? await c.one<{ track_id: string; vehicle_class: VehicleClass }>(sql`SELECT l.track_id, l.vehicle_class FROM laps l WHERE ${ownLaps(c)} ORDER BY l.created_at DESC, l.id DESC LIMIT 1`) : null
    if (asked !== null && !at) throw lost('That lap')
    if (!at || !c.who) return null
    const there = sql`l.track_id = ${at.track_id} AND l.vehicle_class = ${at.vehicle_class}`
    const own = await c.one<{ id: string; lap_time_s: number }>(sql`SELECT l.id, l.lap_time_s FROM laps l WHERE ${there} AND ${ownLaps(c)} ORDER BY ${BY_TIME} LIMIT 1`)
    if (!own) return null
    // Each other driver's nearest quicker lap, the nearest of all first.
    const quicker = await c.all<{ id: string; lap_time_s: number; film: number }>(sql`SELECT q.id, q.lap_time_s, x.media_state IS 'ready' AS film FROM (SELECT l.id, l.lap_time_s, l.created_at, ROW_NUMBER() OVER (PARTITION BY l.author_id ORDER BY l.lap_time_s DESC, l.created_at DESC, l.id DESC) AS nearest
      FROM laps l WHERE ${there} AND ${ranksFor(c)} AND l.author_id <> ${c.who} AND l.id <> ${asked ?? ''} AND ${unmuted(c, sql`l.author_id`)} AND l.lap_time_s < ${own.lap_time_s}) q JOIN laps x ON x.id = q.id WHERE q.nearest = 1 ORDER BY q.lap_time_s DESC, q.created_at DESC, q.id DESC`)
    const all = quicker.map((q) => ({ ...q, byS: less(own.lap_time_s, q.lap_time_s) })), near = all.slice(1).filter((q) => q.byS <= NEAR * own.lap_time_s)
    const notes = new Map((await c.all<{ id: string; n: number }>(sql`SELECT m.lap_id AS id, COUNT(*) AS n FROM comments m JOIN laps l ON l.id = m.lap_id AND l.author_id = m.author_id WHERE m.lap_id IN ${list([...all.slice(0, 1), ...near].map((q) => q.id))} AND m.at_m IS NOT NULL AND m.gone_at IS NULL AND m.hidden_at IS NULL GROUP BY m.lap_id`)).map((r) => [r.id, r.n]))
    const worth = (q: { id: string; film: number }): number => q.film + +notes.has(q.id)
    const on = [...all.slice(0, 1), ...near.sort((a, b) => worth(b) - worth(a) || a.byS - b.byS).slice(0, OFFERED - 1)].sort((a, b) => a.byS - b.byS)
    const [posts, mine, track] = await Promise.all([lapsBy(c, on.map((q) => q.id)), refs(c, [own.id]), c.one<{ id: string; name: string; country: string; lengthM: number }>(sql`SELECT id, name, country, length_m AS lengthM FROM tracks WHERE id = ${at.track_id}`)])
    const me = mine.get(own.id)!
    await besides(c, on.flatMap((q) => { const post = posts.get(q.id); return post ? [[me, post] as const] : [] }))
    return { track: track!, vehicleClass: at.vehicle_class, mine: me, laps: on.flatMap((q) => { const post = posts.get(q.id); return post ? [{ post, byS: q.byS, notes: notes.get(q.id) ?? 0 }] : [] }) }
  },
  async standing(c, postId) {
    const me = need(c), p = await c.one<{ id: string; author_id: string; kept_by: string | null; track_id: string; vehicle_class: string; lap_time_s: number; created_at: number; ranks: number }>(sql`SELECT l.id, l.author_id, l.kept_by, l.track_id, l.vehicle_class, l.lap_time_s, l.created_at, ${ranks()} AS ranks FROM laps l WHERE l.id = ${word(postId)} AND ${seesLap(c)}`)
    if (!p) throw lost('That lap')
    if (p.author_id !== me.id || p.kept_by) throw mayNot('Only its author is told where a lap stands.')
    const there = sql`l.track_id = ${p.track_id} AND l.vehicle_class = ${p.vehicle_class}`
    const [n, goals] = await Promise.all([c.one<{ drivers: number; ahead: number; best: string | null; record: string | null }>(sql`SELECT (SELECT COUNT(DISTINCT l.author_id) FROM laps l WHERE ${there} AND ${ranksFor(c)}) AS drivers,
      (SELECT COUNT(DISTINCT l.author_id) FROM laps l WHERE ${there} AND ${ranksFor(c)} AND l.author_id <> ${me.id} AND l.lap_time_s < ${p.lap_time_s}) AS ahead,
      (SELECT l.id FROM laps l WHERE ${there} AND ${ownLaps(c)} AND (l.created_at < ${p.created_at} OR (l.created_at = ${p.created_at} AND l.id < ${p.id})) ORDER BY ${BY_TIME} LIMIT 1) AS best,
      (SELECT l.id FROM laps l WHERE ${there} AND ${ranksFor(c)} ORDER BY ${BY_TIME} LIMIT 1) AS record`), goalsOf(c)])
    const by = await refs(c, [n!.best, n!.record].filter((x) => x !== null)), of = (id: string | null): LapRef | null => by.get(id ?? '') ?? null
    const best = of(n!.best), record = of(n!.record), is = { id: p.id, lapTimeS: p.lap_time_s }
    await besides(c, [...(best ? [[best, is] as const] : []), ...(record && record.id !== p.id ? [[record, is] as const] : []), ...(best && record && best.id !== record.id ? [[best, record] as const] : [])])
    return { rank: p.ranks ? 1 + n!.ahead : null, drivers: n!.drivers, best, record, goals: goals.filter((g) => g.reached?.id === p.id) }
  },

  goals: (c) => goalsOf(c),
  async setGoal(c, draft) {
    const me = need(c), d = only(draft, 'postId', 'trackId', 'vehicleClass', 'timeS'), lapId = d.postId === undefined ? null : word(d.postId)
    const lap = lapId === null ? null : await c.one<{ id: string; trackId: string; vehicleClass: VehicleClass; timeS: number }>(sql`SELECT l.id, l.track_id AS trackId, l.vehicle_class AS vehicleClass, l.lap_time_s AS timeS FROM laps l WHERE l.id = ${lapId} AND ${seesLap(c)}`)
    if (lapId !== null && !lap) throw lost('That lap')
    const { trackId, vehicleClass, timeS } = lap ?? d, target = typeof timeS === 'number' ? Math.round(timeS * 1000) : 0, targetS = target / 1000
    if (!(await trackRows(c, sql`t.id = ${word(trackId)}`)).length) throw new SocialError('not-found', "That track isn't here.")
    if (!(target > 0 && target <= 864e5) || !VEHICLE_CLASSES.includes(vehicleClass as VehicleClass)) throw no('Give a lap time to beat, as 47.2 or 1:02.5.')
    // Its id says whose it is and what it is about, so the same one asked for twice, or at once, is one.
    const id = `goal-${me.id}-${lap ? `lap-${lap.id}-${vehicleClass}` : `time-${trackId}-${vehicleClass}-${target}`}`
    const quicker = sql`SELECT l.lap_time_s FROM laps l WHERE l.track_id = ${trackId} AND l.vehicle_class = ${vehicleClass} AND ${ownLaps(c)} AND l.lap_time_s < ${targetS}`
    if (!(await c.one(sql`SELECT 1 FROM goals WHERE id = ${id}`))) {
      await limit(c, 'goal', 120, 36e5)
      const set = await c.run(sql`INSERT INTO goals (id, user_id, track_id, vehicle_class, target_s, set_at, lap_id) SELECT ${id}, ${me.id}, ${trackId}, ${vehicleClass}, ${targetS}, ${c.now}, ${lap?.id}
        WHERE NOT EXISTS (${quicker}) AND (SELECT COUNT(*) FROM goals WHERE user_id = ${me.id}) < ${GOALS_MAX} ${lap ? sql`AND EXISTS (SELECT 1 FROM laps l WHERE l.id = ${lap.id} AND ${seesLap(c)})` : sql``} ON CONFLICT (id) DO NOTHING`)
      if (set) tell(c, [me.id], { names: ['goals'] })
    }
    const made = (await goalsOf(c, id))[0]
    if (made) return made
    const best = await c.one<{ lap_time_s: number }>(sql`${quicker} ORDER BY l.lap_time_s LIMIT 1`)
    throw best ? no(`Your best ${vehicleClass} lap there, ${best.lap_time_s.toFixed(3)} s, is quicker already.`) : lap && !(await refs(c, [lap.id])).size ? lost('That lap') : no(`You have ${GOALS_MAX} goals: drop one first.`)
  },
  async dropGoal(c, id) {
    const me = need(c), it = word(id)
    const [gone] = await c.batch([sql`DELETE FROM goals WHERE id = ${it} AND user_id = ${me.id}`, unsay(`goal:${it}`, me.id)])
    if (gone) tell(c, [me.id], { names: ['goals', 'activity'] })
  },
} satisfies SocialPart

/** The first `most` drivers, each with their best, and the reader's own wherever it is. */
async function boardOf(c: Ctx, trackId: unknown, filters: unknown, most: number): Promise<LeaderboardEntry[]> {
  const { rows, of } = await placesOf(c, trackId, filters, most)
  return of(await laps(c, rows.map((r) => r.id)))
}
interface At { id: string; author_id: string; lap_time_s: number; created_at: number; level_s: number | null; open_ms: number | null }
/** The places alone: which lap is whose best, in order. `of`: laps of them as entries. */
async function placesOf(c: Ctx, trackId: unknown, filters: unknown, most: number): Promise<{ rows: At[]; of: (posts: LapPost[]) => LeaderboardEntry[] }> {
  const f = only(filters ?? {}, 'vehicleClass', 'conditions', 'since', 'clubId'), vehicleClass = classOf(f.vehicleClass), conditions = oneOf(CONDITIONS, f.conditions, 'There are no such conditions.')
  if (f.since !== undefined && f.since !== null && !Number.isFinite(f.since)) throw no('That is not a date.')
  const club = f.clubId === undefined || f.clubId === null ? null : word(f.clubId)
  if (club !== null && !(await c.one(sql`SELECT 1 FROM clubs WHERE id = ${club} AND hidden_at IS NULL`))) throw lost('That club')
  const on = and(sql`l.track_id = ${word(trackId)}`, ranksFor(c), vehicleClass && sql`l.vehicle_class = ${vehicleClass}`, conditions && sql`l.conditions = ${conditions}`, !!f.since && sql`l.created_at >= ${f.since}`,
    club !== null && sql`l.author_id IN (SELECT user_id FROM club_members WHERE club_id = ${club} AND joined_at <= ${c.now} AND (left_at IS NULL OR left_at > ${c.now}))`)
  // From the quickest on, a stretch at a time, until there are so many drivers: of a board where thousands drove the rest is not read.
  const best = new Map<string, At>()
  for (let step = 2 * most, last: At | undefined; best.size < most; step *= 4) {
    const rows = await c.all<At>(sql`SELECT l.id, l.author_id, l.lap_time_s, l.created_at, l.level_s, l.open_ms FROM laps l WHERE ${and(on, last && sql`l.lap_time_s >= ${last.lap_time_s} AND (l.lap_time_s, l.created_at, l.id) > (${last.lap_time_s}, ${last.created_at}, ${last.id})`)} ORDER BY ${BY_TIME} LIMIT ${step}`)
    for (const r of rows) if (best.size < most && !best.has(r.author_id)) best.set(r.author_id, r)
    last = rows.at(-1)
    if (rows.length < step) break
  }
  const rows = [...best.values()], first = rows[0]?.lap_time_s ?? 0, rank = new Map<string, number>()
  rows.forEach((r, i) => rank.set(r.id, r.lap_time_s === rows[i - 1]?.lap_time_s ? rank.get(rows[i - 1]!.id)! : i + 1))
  const own = c.who && rows.length === most && !best.has(c.who) ? await c.one<At>(sql`SELECT l.id, l.author_id, l.lap_time_s, l.created_at, l.level_s, l.open_ms FROM laps l INDEXED BY laps_own WHERE ${and(on, sql`l.author_id = ${c.who}`)} ORDER BY ${BY_TIME} LIMIT 1`) : null
  if (own) { rows.push(own); rank.set(own.id, 1 + (await c.one<{ n: number }>(sql`SELECT COUNT(DISTINCT l.author_id) AS n FROM laps l WHERE ${and(on, sql`l.lap_time_s < ${own.lap_time_s}`)}`))!.n) }
  return { rows, of: (posts) => posts.map((post) => ({ rank: rank.get(post.id)!, gapS: less(post.lapTimeS, first), post })) }
}
const timed = (r: At): Lap => ({ id: r.id, lapTimeS: r.lap_time_s, ...keptIn(r) })
/** A leaderboard to look through (SRV-75): whole where it is short, else a page of places at a time, none with its line. The reader's own is said at once, with whoever is just ahead. */
async function boardPage(c: Ctx, trackId: unknown, filters: unknown, cursor: unknown): Promise<BoardPage> {
  const at = Number(cursorIn(cursor as string, 1)?.[0] ?? 0), { rows, of } = await placesOf(c, trackId, filters, BOARD)
  if (!(at >= 0)) throw no('That page is not there.')
  const end = rows.length <= SHORT ? rows.length : at + PLACES, mine = c.who ? rows.findIndex((r) => r.author_id === c.who) : -1, some = rows.slice(at, end), own = !at && mine >= end ? rows.slice(mine - 1, mine + 1) : []
  const near = await lined((by) => new Map([...rowsBy(some.map((r) => ({ post: timed(r) }) as Pick<LeaderboardEntry, 'lined'> & { post: Lap }), by, rows[0] && timed(rows[0]), rows[at - 1] && timed(rows[at - 1]!)), ...rowsBy(own.map((r) => ({ post: timed(r) }) as Pick<LeaderboardEntry, 'lined'> & { post: Lap }), by, rows[0] && timed(rows[0]))].map((e) => [e.post.id, e.lined])), between(c))
  // What its line would say of its clock (compare/level.ts) goes with it.
  const by = await lapsBy(c, [...some, ...own].map((r) => r.id), false, true), entries = (l: readonly At[]) => of(l.flatMap((r) => { const post = by.get(r.id); return post ? { ...post, ...keptIn(r) } : [] })).map((e) => { const s = near.get(e.post.id); return s ? { ...e, lined: s } : e })
  return { items: entries(some), next: end < rows.length ? cursorOf(end) : null, total: rows.length, slowestS: rows.length ? less(rows.at(-1)!.lap_time_s, rows[0]!.lap_time_s) : 0, own: entries(own), ...(!at && end < rows.length && rows.length < BOARD ? { middle: middleOf(rows.map((r) => r.lap_time_s)) } : {}) }
}
/** Some places with their lines: the first `first`, the reader's own, those around a lap time and around a driver's own place; of a short leaderboard that is looked through, all.
 *  `q`: instead those whose name or handle has it. `bare`: without their lines, which were three quarters of what a lap's page and Home were sent of it and are drawn by neither (SRV-99.38). */
async function boardNear(c: Ctx, trackId: unknown, filters: unknown, what: unknown): Promise<BoardNear> {
  const { first, timeS, userId, q, bare } = only(what, 'first', 'timeS', 'userId', 'q', 'bare')
  if (!Number.isInteger(first) || (first as number) < 0 || (first as number) > 40 || (timeS !== undefined && !Number.isFinite(timeS)) || (q !== undefined && (typeof q !== 'string' || q.length > 200))) throw no('That could not be read.')
  const few = timeS === undefined && userId === undefined && q === undefined && (first as number) < FOUND && (first as number) > 0   // no more is read than that
  const them = userId === undefined ? null : word(userId), { rows, of } = await placesOf(c, trackId, filters, few ? first as number : BOARD), at = timeS === undefined ? -1 : rows.findIndex((r) => r.lap_time_s >= (timeS as number)), near = timeS === undefined ? -1e9 : at < 0 ? rows.length : at
  const theirs = them === null ? -1 : rows.findIndex((r) => r.author_id === them), by = q === undefined ? null : new Set((await c.all<{ id: string; name: string; handle: string }>(sql`SELECT id, name, handle FROM users WHERE id IN ${list(rows.map((r) => r.author_id))}`)).filter((u) => matches(u.name, q as string) || matches(u.handle, q as string)).map((u) => u.id))
  const some = by ? rows.filter((r) => by.has(r.author_id)).slice(0, FOUND) : rows.length <= SHORT && (timeS !== undefined || first === FOUND) ? rows
    : rows.filter((r, i) => i < (first as number) || (i >= near - AHEAD && i < near + BEHIND) || (theirs >= 0 && Math.abs(i - theirs) <= BESIDE) || (!!c.who && r.author_id === c.who))
  if (bare !== true) return { rows: of(await laps(c, some.map((r) => r.id))), total: rows.length }
  const all = await lapsBy(c, some.map((r) => r.id), false, true)
  return { rows: of(some.flatMap((r) => { const post = all.get(r.id); return post ? [{ ...post, ...keptIn(r) }] : [] })), total: rows.length }
}
async function versusOf(c: Ctx, pairs: readonly (readonly [string, string])[], bare = false): Promise<Versus[]> {
  const [people, shared] = await Promise.all([profilesOf(c, pairs.flat()), sharedOf(c, pairs, bare)])
  return pairs.flatMap(([x, y], i) => { const a = people.get(x), b = people.get(y); return a && b ? [{ a, b, tracks: shared[i]! }] : [] })
}
export const sharedOf = async (c: Ctx, pairs: readonly (readonly [string, string])[], bare = false): Promise<SharedTrack[][]> => dressed(c, await pairsOf(c, pairs), bare)

/** What a page shows a few of, or without their lines (SRV-70): all records with their traces are 7 MB where there are 1,500 tracks, and Home has five of them. */
/** Of a leaderboard with more places than SHORT so many are a page; beside a lap so many are looked at. */
const SHORT = 100, PLACES = 60, AHEAD = 20, BEHIND = 11, BESIDE = 4, FOUND = 40
const PINNED = 4, FRONT = 5, CLOSE = 7, LINES = 60
export const more = {
  boards: {
    /** The records Home has beside the feed: at the reader's own track, then by name. */
    async front(c) {
      const all = (await c.all<{ id: string; name: string }>(sql`SELECT id, name FROM tracks`)).sort(byName), home = c.me?.user.homeTrackId, out: LapPost[] = []
      if (home) all.sort((a, b) => +(b.id === home) - +(a.id === home))
      for (let i = 0; i < all.length && out.length < FRONT; i += 50) {
        const some = all.slice(i, i + 50).map((t) => t.id), rows = await c.all<{ id: string; lap: string | null }>(sql`SELECT t.id, (SELECT l.id FROM laps l WHERE l.track_id = t.id AND ${ranksFor(c)} ORDER BY ${BY_TIME} LIMIT 1) AS lap FROM tracks t WHERE t.id IN ${list(some)}`), lap = new Map(rows.map((r) => [r.id, r.lap]))
        out.push(...await laps(c, some.flatMap((id) => lap.get(id) ?? []).slice(0, FRONT - out.length)))
      }
      return out
    },
    /** The first few pinned, each at the first track they share. */
    pinned: (c) => gapsOf(c, PINNED, 1),
    meet,
    /** `social/trackPages`; where there are many tracks a card asks for its lap itself when it is nearly to be seen. */
    pages: (c) => trackPagesOf(c, undefined, LINES),
    /** The closest records there are, but not those that are level. (`unsure`, said of the row itself: looked for in its list, that was read again for each board, half a million rows for somebody with blocks.) */
    async close(c) {
      const [rows, open] = await Promise.all([
        c.all<{ track: string; vehicleClass: string; marginS: number }>(sql`SELECT track_id AS track, vehicle_class AS vehicleClass, ROUND(second_s * 1000 - best_s * 1000) / 1000 AS marginS FROM held WHERE second_s IS NOT NULL AND steps IS NOT NULL AND ${inSight(c, new Sql('author_id', []))} AND ${inSight(c, new Sql('second_by', []))} AND ROUND(second_s * 1000 - best_s * 1000) >= 150 ORDER BY second_s * 1000 - best_s * 1000 LIMIT ${CLOSE}`),
        c.all<{ track_id: string }>(sql`SELECT DISTINCT track_id FROM (${unsure(c)}) LIMIT 50`)])
      // What is not kept for this reader is worked out, by track.
      const others = (await Promise.all(open.map((t) => recordsNow(c, t.track_id)))).flat().flatMap((t) => t.classes.flatMap((r) => (r.marginS !== null && r.marginS >= 0.15 ? [{ track: t.track.id, vehicleClass: r.vehicleClass as string, marginS: r.marginS }] : [])))
      const by = new Map([...rows, ...others].map((r) => [`${r.track} ${r.vehicleClass}`, r]))
      return [...by.values()].sort((a, b) => a.marginS - b.marginS).slice(0, CLOSE)
    },
    /** The first two of a leaderboard: whom to be compared with. */
    top: (c, trackId: unknown, filters: unknown) => boardOf(c, trackId, filters, 2),
    /** `social/rivals` without the lines of the laps, for a table of times: 5 MB of them for one with sixty tracks in common. */
    rivals: async (c) => versusOf(c, await pinnedBy(c), true),
    /** `social/tracks` without outlines, for a choice by name. */
    names: async (c) => (await trackRows(c)).map((t) => { const { outline: _, ...rest } = trackOf(t); return rest }).sort(byName),
    // The long lists a page at a time (pages.ts, SRV-75), and the lines of a few tracks where every track was asked for.
    board: boardPage, near: boardNear, records: recordsPage, tracks: tracksPage, where: wherePage, art: artOf,
    // As much as is shown of what else is long (few.ts, SRV-81).
    gaps: (c) => gapsOf(c), versus: versusPage, found, drivers, people, regulars,
    /** The tracks where the reader has a lap. */
    mine: (c) => (c.me ? c.all<{ id: string }>(sql`SELECT DISTINCT l.track_id AS id FROM laps l WHERE l.author_id = ${c.who} AND l.kept_by IS NULL AND l.gone_at IS NULL`) : Promise.resolve([])),
  },
} satisfies Record<string, Table>

/** So many boards are looked at each time, and so many pairs worked out: a second or so of a quarter of an hour. A lap turns two boards, its class and all of them: with 40 at a time they came faster than they went when
 *  20,000 drivers share more than three laps a month each (SRV-99). */
const DUE = 120, DUE_PAIRS = 600
/** Of so many drivers a board has no more than 60 pairs: its first look has the time for all. */
const SOON = 30
/** What the first look at a leaderboard would have to work out, some 2 ms a pair and only 60 of them: done before anybody looks (migrations/0078_lines_due.sql). As a stranger has the board. */
export async function linesDue(c: Ctx): Promise<void> {
  const long = sql`(SELECT drivers FROM boards b WHERE b.track_id = lines_due.track_id AND b.vehicle_class = lines_due.vehicle_class)`
  await c.run(sql`DELETE FROM lines_due WHERE COALESCE(${long}, 0) <= ${SOON}`)
  let left = DUE_PAIRS
  for (const b of await c.all<{ track_id: string; vehicle_class: string; n: number }>(sql`SELECT * FROM lines_due ORDER BY ${long} DESC LIMIT ${DUE}`)) {
    if (left <= 0) return
    const { rows } = await placesOf(c, b.track_id, b.vehicle_class ? { vehicleClass: b.vehicle_class } : {}, BOARD)
    let open = 0
    await lined((by) => { rowsBy(rows.map((r) => ({ post: timed(r) })), by); return null }, async (two) => { const is = await settled(c, two, left); left -= is.made; open = is.open; return NONE })
    // Not if a lap came meanwhile: the next time has it.
    if (!open) await c.run(sql`DELETE FROM lines_due WHERE track_id = ${b.track_id} AND vehicle_class = ${b.vehicle_class} AND n = ${b.n}`)
  }
}

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [heldDue, linesDue]
