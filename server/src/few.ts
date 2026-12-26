// Of what is long where many drive, as much as a page shows (SRV-81, `more/boards`): head to head by pages, the first few that are found, a table of rivals without their laps.
// It says what the whole answers say (`versus`, `search`, `rivals`, `regulars`), which stay for the contract; scripts/try/light.mjs holds the two together.
import { SocialError, VEHICLE_CLASSES, type Regular, type SharedTrack, type User, type UserProfile, type VehicleClass } from '../../web/src/social/contracts'
import { score } from '../../web/src/social/score'
import type { Found, GapLap, Gaps, VersusPage } from '../../web/src/boards/rows'
import { besides } from './between'
import { cursorIn, cursorOf, no, type Ctx } from './ctx'
import { keptIn, lapsBy, peopleOf } from './dress'
import { find } from './finds'
import { idAt, known, profilesOf } from './profile'
import { away, ranks, ranksFor } from './see'
import { list, sql } from './sql'
import { byName, seesTrack, trackPagesOf } from './tracks'

const PAIRS = 12, NAMES = 6, FOUND_MAX = 100
const word = (v: unknown): string => (typeof v === 'string' && v.length <= 200 ? v : '')

/** One the reader blocked too (their page is left to undo it), never one who blocked the reader. */
export async function person(c: Ctx, handle: unknown): Promise<string> {
  const id = await idAt(c, word(handle))
  if (!id) throw new SocialError('not-found', `Nobody here is called @${word(handle).slice(0, 40)}.`)
  return id
}
/** Whom the reader has pinned and may still know of, the first first. */
export const pinnedBy = async (c: Ctx, most = -1): Promise<[string, string][]> => (c.who ? (await c.all<{ to_id: string }>(sql`SELECT to_id FROM ties WHERE kind = 'rival' AND by_id = ${c.who} AND ${known(c, sql`to_id`)} ORDER BY at, to_id LIMIT ${most}`)).map((r) => [c.who, r.to_id]) : [])

interface Best { id: string; author_id: string; track_id: string; name: string; vehicle_class: VehicleClass; lap_time_s: number; level_s: number | null; open_ms: number | null }
interface Pair { v: VehicleClass | null; x: Best; y: Best }
/** Two drivers at every track both have a ranked lap at (discover.ts `sharedTracks`): once for each class both have driven there, else their best of any. By the track's name. */
export async function pairsOf(c: Ctx, pairs: readonly (readonly [string, string])[]): Promise<Pair[][]> {
  if (!pairs.length) return []
  const rows = await c.all<Best>(sql`SELECT b.*, t.name FROM (SELECT l.id, l.author_id, l.track_id, l.vehicle_class, l.lap_time_s, l.created_at, l.level_s, l.open_ms,
    ROW_NUMBER() OVER (PARTITION BY l.author_id, l.track_id, l.vehicle_class ORDER BY l.lap_time_s, l.created_at, l.id) AS own FROM laps l WHERE l.author_id IN ${list(new Set(pairs.flat()))} AND ${ranksFor(c)}) b
    JOIN tracks t ON t.id = b.track_id WHERE b.own = 1 ORDER BY b.lap_time_s, b.created_at, b.id`)
  // Quickest first, so the first found is the best of what is asked for.
  const at = new Map<string, Best[]>()
  for (const r of rows) { const k = `${r.author_id} ${r.track_id}`, l = at.get(k); if (l) l.push(r); else at.set(k, [r]) }
  const tracks = [...new Map(rows.map((r) => [r.track_id, r])).values()]
  return pairs.map(([a, b]) => tracks.flatMap((t): Pair[] => {
    const one = at.get(`${a} ${t.track_id}`), two = at.get(`${b} ${t.track_id}`)
    if (!one || !two) return []
    const same = VEHICLE_CLASSES.flatMap((v) => { const x = one.find((r) => r.vehicle_class === v), y = two.find((r) => r.vehicle_class === v); return x && y ? [{ v, x, y }] : [] })
    return same.length ? same : [{ v: null, x: one[0]!, y: two[0]! }]
  }).sort((p, q) => byName(p.x, q.x)))
}
export async function dressed(c: Ctx, plan: readonly (readonly Pair[])[], bare = false): Promise<SharedTrack[][]> {
  const by = await lapsBy(c, plan.flat().flatMap((p) => [p.x.id, p.y.id]), false, bare)
  const out = plan.map((all) => all.flatMap(({ v, x, y }) => { const a = by.get(x.id), b = by.get(y.id); return a && b ? [{ track: a.track, vehicleClass: v, a, b }] : [] }))
  await besides(c, out.flat().map((t) => [t.a, t.b]))
  return out
}
const side = (r: Best): GapLap => ({ id: r.id, vehicleClass: r.vehicle_class, lapTimeS: r.lap_time_s, ...keptIn(r) })

/** Two drivers, so many of the tracks they share at a time; the score is of all of them. */
export async function versusPage(c: Ctx, handleA: unknown, handleB: unknown, cursor: unknown): Promise<VersusPage> {
  const at = Number(cursorIn(cursor as string, 1)?.[0] ?? 0), [a, b] = await Promise.all([person(c, handleA), person(c, handleB)])
  if (!Number.isInteger(at) || at < 0) throw no('That could not be read.')
  if (a === b) throw no('Pick two different drivers.')
  const [who, plan] = await Promise.all([profilesOf(c, [a, b]), pairsOf(c, [[a, b]])]), all = plan[0]!, sides = all.map((p) => ({ a: side(p.x), b: side(p.y) }))
  await besides(c, sides.map((t) => [t.a, t.b]))
  return { a: who.get(a)!, b: who.get(b)!, total: all.length, won: score(sides), items: (await dressed(c, [all.slice(at, at + PAIRS)]))[0]!, next: at + PAIRS < all.length ? cursorOf(at + PAIRS) : null }
}
/** The reader and each they pinned, as a table of times: of a lap only what a row says. `most`, `each`: so many of them, at so many tracks. */
export async function gapsOf(c: Ctx, most?: number, each = Infinity): Promise<Gaps[]> {
  const pairs = await pinnedBy(c, most), [people, plan] = await Promise.all([peopleOf(c, pairs.flat()), pairsOf(c, pairs)])
  const all = pairs.flatMap(([x, y], i) => { const a = people.get(x), b = people.get(y); return a && b ? [{ a: { user: a }, b: { user: b }, tracks: plan[i]!.slice(0, each).map((p) => ({ track: { id: p.x.track_id, name: p.x.name }, vehicleClass: p.v, a: side(p.x), b: side(p.y) })) }] : [] })
  await besides(c, all.flatMap((v) => v.tracks.map((t) => [t.a, t.b] as const)))
  return all
}

const text = (v: unknown): string => { if (typeof v !== 'string' || v.length > 200) throw no('Look for something shorter.'); return v }
const named = (c: Ctx, q: unknown): Promise<string[]> => find(c, 'user', text(q), sql`x.id NOT IN ${away(c)}`, FOUND_MAX)
/** The first few of that name, and how many there are, a hundred of each at most (`search`). */
export async function found(c: Ctx, q: unknown): Promise<Found> {
  const ids = await named(c, q), at = await find(c, 'track', text(q), sql`EXISTS (SELECT 1 FROM tracks t WHERE t.id = x.id AND ${seesTrack(c)})`, FOUND_MAX), some = ids.slice(0, NAMES)
  const [who, tracks] = await Promise.all([profilesOf(c, some), trackPagesOf(c, at.slice(0, NAMES), 0)])
  return { drivers: some.flatMap((id) => who.get(id) ?? []), tracks, total: ids.length + at.length }
}
export async function drivers(c: Ctx, q: unknown): Promise<UserProfile[]> {
  const ids = await named(c, q), who = await profilesOf(c, ids)
  return ids.flatMap((id) => who.get(id) ?? [])
}
export async function people(c: Ctx, q: unknown): Promise<User[]> {
  const ids = await named(c, q), who = await peopleOf(c, ids)
  return ids.flatMap((id) => who.get(id) ?? [])
}

/** Who drives there most (`regulars`): of the few with the most laps, and whoever has as many as the last of them, the quickest is looked up, not of everybody. */
export async function regulars(c: Ctx, trackId: unknown): Promise<Regular[]> {
  const rows = await c.all<{ id: string; n: number; s: number; at: number }>(sql`WITH d AS (SELECT author_id AS id, SUM(n) AS n FROM drove WHERE track_id = ${word(trackId)} AND author_id NOT IN ${away(c)} GROUP BY author_id HAVING SUM(n) > 0),
    b AS (SELECT d.id, d.n, (SELECT json_array(l.lap_time_s, l.created_at, l.id) FROM laps l WHERE l.track_id = ${word(trackId)} AND l.author_id = d.id AND ${ranks()} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS best FROM d WHERE d.n >= COALESCE((SELECT n FROM d ORDER BY n DESC LIMIT 1 OFFSET ${NAMES - 1}), 0))
    SELECT id, n, best ->> 0 AS s, best ->> 1 AS at FROM b WHERE best IS NOT NULL ORDER BY n DESC, s, at, best ->> 2 LIMIT ${NAMES}`)
  const who = await peopleOf(c, rows.map((r) => r.id))
  return rows.flatMap((r) => { const user = who.get(r.id); return user ? [{ user, laps: r.n, bestS: r.s }] : [] })
}
