// Explore, as web/src/social/discover.ts `exploreOf` has it, asked of indexes: six of each, and only they are fetched whole.
import { SAVES_TOLD, type Explore, type LapPost } from '../../../../web/src/social/contracts'
import type { Ctx } from '../../ctx'
import { laps, refs } from '../../dress'
import { profilesOf } from '../../profile'
import { away, ranks, ranksFor, seesLap, unblocked, unmuted } from '../../see'
import { list, sql, Sql } from '../../sql'
import { classes, unsure } from '../../held'
import { trackPagesOf } from '../../tracks'
import { offs, paces } from './pace'

const SHORT = 6, RECENT_MS = 30 * 864e5
const col = (s: string): Sql => new Sql(s, [])
const add = (m: Map<string, number>, k: string, n: number): void => void m.set(k, (m.get(k) ?? 0) + n)
/** The first SHORT by `by` and whoever is level with the last of them: what decides between those is asked for next. */
function first<T>(all: T[], by: (a: T, b: T) => number): T[] { all.sort(by); const last = all[SHORT - 1]; return last === undefined ? all : all.filter((x, i) => i < SHORT || (i < 60 && !by(x, last))) }

interface Held { id: string; author_id: string; created_at: number }
async function records(c: Ctx, held: readonly Held[]): Promise<Explore['records']> {
  const ids = [...held].sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1)).slice(0, SHORT).map((r) => r.id)
  const [posts, short] = await Promise.all([laps(c, ids), refs(c, ids)])
  return posts.map(({ id, track, vehicleClass, honour }) => ({ track, vehicleClass, lap: short.get(id)!, byS: honour?.byS ?? null, ...(honour?.kind === 'record' && honour.levelS ? { levelS: honour.levelS } : {}) }))
}
/** A driver's best of a class at a track, but for the one that holds the record. */
const near = async (c: Ctx): Promise<LapPost[]> => {
  // The nearest of each board is its second; nobody at a board whose second is further off than six others' can be among the six.
  const far = await c.one<{ r: number }>(sql`SELECT second_s / best_s AS r FROM held WHERE second_s IS NOT NULL AND steps IS NOT NULL AND second_by NOT IN ${away(c)} AND author_id NOT IN ${away(c)} AND ${unmuted(c, col('second_by'))} ORDER BY second_s / best_s LIMIT 1 OFFSET ${col(String(SHORT - 1))}`)
  return offs(c, await paces(c, sql`${ranksFor(c)} AND l.id <> g.holds AND ${unmuted(c, col('l.author_id'))} AND l.id = (SELECT e.id FROM laps e WHERE e.track_id = l.track_id AND e.vehicle_class = l.vehicle_class AND e.author_id = l.author_id AND ${ranks('e')} ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1)`, null, SHORT, undefined, undefined, far ? sql`SELECT track_id, vehicle_class FROM held WHERE second_s IS NOT NULL AND second_s / best_s <= ${far.r} UNION ALL ${unsure(c)}` : sql`SELECT track_id, vehicle_class FROM held`))
}
async function studied(c: Ctx): Promise<Explore['studied']> {
  const rows = await c.all<{ id: string; saves: number }>(sql`SELECT l.id, l.saves FROM laps l WHERE l.saves >= ${col(String(SAVES_TOLD))} AND ${ranksFor(c)} AND ${unmuted(c, col('l.author_id'))} ORDER BY l.saves DESC, l.created_at DESC, l.id DESC LIMIT ${SHORT}`), n = new Map(rows.map((r) => [r.id, r.saves]))
  return (await laps(c, rows.map((r) => r.id))).map((post) => ({ post, saves: n.get(post.id)! }))
}
async function tracksOf(c: Ctx, recent: Map<string, number>): Promise<Explore['tracks']> {
  const at = first([...recent], (a, b) => b[1] - a[1]).map(([id]) => id)
  if (at.length < SHORT) at.push(...(await c.all<{ id: string }>(sql`SELECT l.track_id AS id FROM laps l WHERE ${seesLap(c)} GROUP BY l.track_id ORDER BY COUNT(*) DESC LIMIT 20`)).map((r) => r.id))
  return (await trackPagesOf(c, at)).filter((p) => p.laps).map((page) => ({ page, recent: recent.get(page.track.id) ?? 0 }))
    .sort((a, b) => b.recent - a.recent || b.page.laps - a.page.laps || a.page.track.name.localeCompare(b.page.track.name)).slice(0, SHORT)
}
async function drivers(c: Ctx, held: Map<string, number>, recent: Map<string, number>): Promise<Explore['drivers']> {
  const ties = await c.all<{ id: string }>(sql`SELECT to_id AS id FROM ties WHERE kind IN ('follow', 'mute') AND by_id = ${c.who}`), not = new Set([c.who, ...ties.map((t) => t.id)])
  const all = [...new Set([...held.keys(), ...recent.keys()])].filter((id) => !not.has(id)), n = (m: Map<string, number>, id: string) => m.get(id) ?? 0
  const ids = first(all, (a, b) => n(held, b) - n(held, a) || n(recent, b) - n(recent, a))
  if (ids.length < SHORT) ids.push(...(await c.all<{ id: string }>(sql`SELECT u.id FROM users u WHERE u.id NOT IN ${list([...not, ...ids])} AND u.banned_at IS NULL AND ${unblocked(c, col('u.id'))} AND EXISTS (SELECT 1 FROM laps l WHERE l.author_id = u.id AND l.kept_by IS NULL AND ${seesLap(c)}) ORDER BY u.handle LIMIT ${SHORT}`)).map((r) => r.id))
  return [...(await profilesOf(c, ids)).values()].filter((p) => p.stats.laps).map((profile) => ({ profile, recent: n(recent, profile.user.id) }))
    .sort((a, b) => b.profile.stats.records - a.profile.stats.records || b.recent - a.recent || (a.profile.user.handle < b.profile.user.handle ? -1 : 1)).slice(0, SHORT)
}

export async function explore(c: Ctx): Promise<Explore> {
  const since = c.now - RECENT_MS, at = new Map<string, number>(), by = new Map<string, number>()
  const holds = new Map<string, number>(), [held, late, said] = await Promise.all([
    c.all<Held>(sql`SELECT holds AS id, holder AS author_id, at AS created_at FROM (${classes(c)}) WHERE holds IS NOT NULL`),
    c.all<{ author_id: string; track_id: string; kept: number; n: number }>(sql`SELECT l.author_id, l.track_id, l.kept_by IS NOT NULL AS kept, COUNT(*) AS n FROM laps l WHERE l.created_at >= ${since} AND ${seesLap(c)} GROUP BY 1, 2, 3`),
    c.all<{ track_id: string; n: number }>(sql`SELECT l.track_id, COUNT(*) AS n FROM comments m JOIN laps l ON l.id = m.lap_id WHERE m.created_at >= ${since} AND m.gone_at IS NULL AND m.hidden_at IS NULL AND ${unblocked(c, col('m.author_id'))} AND ${seesLap(c)} GROUP BY 1`),
  ])
  for (const r of held) add(holds, r.author_id, 1)
  for (const r of late) { add(at, r.track_id, r.n); if (!r.kept) add(by, r.author_id, r.n) }
  for (const r of said) add(at, r.track_id, r.n)
  const [a, b, d, e, f] = await Promise.all([records(c, held), near(c), studied(c), tracksOf(c, at), drivers(c, holds, by)])
  return { records: a, near: b, studied: d, tracks: e, drivers: f }
}
