// Explore, as web/src/social/discover.ts `exploreOf` has it, asked of indexes: six of each, and only they are fetched whole.
import { SAVES_TOLD, type Explore, type LapPost } from '../../../../web/src/social/contracts'
import type { Ctx } from '../../ctx'
import { laps, refs } from '../../dress'
import { profilesOf } from '../../profile'
import { away, inSight, ranks, ranksFor, seesLap, unblocked, unmuted } from '../../see'
import { list, sql, Sql } from '../../sql'
import { classes, unsure } from '../../held'
import { trackPagesOf } from '../../tracks'
import { lately, RECENT_MS } from './lately'
import { offs, paces } from './pace'

const SHORT = 6
const col = (s: string): Sql => new Sql(s, [])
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
  const far = await c.one<{ r: number }>(sql`SELECT second_s / best_s AS r FROM held WHERE second_s IS NOT NULL AND steps IS NOT NULL AND ${inSight(c, col('second_by'))} AND ${inSight(c, col('author_id'))} AND ${unmuted(c, col('second_by'))} ORDER BY second_s / best_s LIMIT 1 OFFSET ${col(String(SHORT - 1))}`)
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
async function drivers(c: Ctx, held: Map<string, number>): Promise<Explore['drivers']> {
  const ties = await c.all<{ id: string }>(sql`SELECT to_id AS id FROM ties WHERE kind IN ('follow', 'mute') AND by_id = ${c.who}`), not = new Set([c.who, ...ties.map((t) => t.id)])
  // Whoever holds fewer records than six others is not among the six, however much they shared.
  const most = [...held].filter(([id]) => !not.has(id)).sort((a, b) => b[1] - a[1]), few = most.length < SHORT, may = most.filter(([, k]) => k >= (most[SHORT - 1]?.[1] ?? 0)).map(([id]) => id)
  const recent = new Map((await c.all<{ id: string; n: number }>(sql`SELECT l.author_id AS id, COUNT(*) AS n FROM ${few ? sql`laps l` : sql`json_each(${JSON.stringify(may)}) w CROSS JOIN laps l ON l.author_id = w.value`} WHERE l.created_at >= ${c.now - RECENT_MS} AND l.kept_by IS NULL AND ${seesLap(c)} GROUP BY 1`)).map((r) => [r.id, r.n]))
  const all = [...new Set([...may, ...recent.keys()])].filter((id) => !not.has(id)), n = (m: Map<string, number>, id: string) => m.get(id) ?? 0
  const ids = first(all, (a, b) => n(held, b) - n(held, a) || n(recent, b) - n(recent, a))
  if (ids.length < SHORT) ids.push(...(await c.all<{ id: string }>(sql`SELECT u.id FROM users u WHERE u.id NOT IN ${list([...not, ...ids])} AND u.banned_at IS NULL AND ${unblocked(c, col('u.id'))} AND EXISTS (SELECT 1 FROM laps l WHERE l.author_id = u.id AND l.kept_by IS NULL AND ${seesLap(c)}) ORDER BY u.handle LIMIT ${SHORT}`)).map((r) => r.id))
  // Of those who are level the handle decides, so that is asked before their figures are: up to sixty of whom six are shown.
  let six = ids
  if (ids.length > SHORT) {
    const handle = new Map((await c.all<{ id: string; handle: string }>(sql`SELECT id, handle FROM users WHERE id IN ${list(ids)}`)).map((r) => [r.id, r.handle])), lower = (a: string, b: string): number => ((handle.get(a) ?? '') < (handle.get(b) ?? '') ? -1 : 1)
    six = [...ids].sort((a, b) => n(held, b) - n(held, a) || n(recent, b) - n(recent, a) || lower(a, b)).slice(0, SHORT)
  }
  const those = async (some: string[]) => [...(await profilesOf(c, some)).values()].filter((p) => p.stats.laps).map((profile) => ({ profile, recent: n(recent, profile.user.id) }))
    .sort((a, b) => b.profile.stats.records - a.profile.stats.records || b.recent - a.recent || (a.profile.user.handle < b.profile.user.handle ? -1 : 1)).slice(0, SHORT)
  const out = await those(six)
  // One of them has nothing to show, or more or fewer records than was reckoned: then who is next is not known, and all are asked.
  return six === ids || (out.length === SHORT && out.every((d) => d.profile.stats.records === n(held, d.profile.user.id))) ? out : those(ids)
}

/** Who holds what, as Explore's records and drivers are made of it. */
async function holding(c: Ctx): Promise<{ held: Held[]; holds: Map<string, number> }> {
  // The book as it is kept, and what of it this reader has another way.
  const kept = sql`steps IS NOT NULL AND ${inSight(c, col('author_id'))}`, holds = new Map<string, number>()
  const [top, counts, others] = await Promise.all([
    c.all<Held>(sql`SELECT lap_id AS id, author_id, at AS created_at FROM held WHERE ${kept} ORDER BY at DESC, lap_id DESC LIMIT ${SHORT}`),
    // Of who holds how many (migrations/0088_order.sql) those who may be among `drivers`: as many as the sixth of whom the reader does not follow yet, or all where there are fewer.
    c.all<{ author_id: string; n: number }>(sql`SELECT author_id, n FROM holders WHERE n >= COALESCE((SELECT n FROM holders WHERE author_id <> ${c.who} AND author_id NOT IN (SELECT to_id FROM ties WHERE kind IN ('follow', 'mute') AND by_id = ${c.who}) AND ${inSight(c, col('author_id'))} ORDER BY n DESC LIMIT 1 OFFSET ${SHORT - 1}), 0) AND ${inSight(c, col('author_id'))}`),
    c.all<Held>(sql`SELECT x.* FROM (SELECT holds AS id, holder AS author_id, at AS created_at FROM (${classes(c, undefined, undefined, sql`SELECT track_id, vehicle_class FROM held WHERE steps IS NULL UNION ALL SELECT track_id, vehicle_class FROM held WHERE steps IS NOT NULL AND author_id IN ${away(c)}`)}) WHERE holds IS NOT NULL) x`),
  ])
  // Whoever has one more besides may have been just under those. In the order of their ids: of more than sixty that are level the first are looked at.
  const had = new Set(counts.map((r) => r.author_id)), more = new Set(others.flatMap((r) => (had.has(r.author_id) ? [] : r.author_id)))
  if (more.size) counts.push(...await c.all<{ author_id: string; n: number }>(sql`SELECT author_id, n FROM holders WHERE author_id IN ${list(more)}`))
  for (const r of counts.sort((a, b) => (a.author_id < b.author_id ? -1 : 1))) holds.set(r.author_id, r.n)
  for (const r of others) holds.set(r.author_id, (holds.get(r.author_id) ?? 0) + 1)
  return { held: [...top, ...others], holds }
}
export async function explore(c: Ctx): Promise<Explore> {
  const [{ held, holds }, at] = await Promise.all([holding(c), lately(c)]), [a, b, d, e, f] = await Promise.all([records(c, held), near(c), studied(c), tracksOf(c, at), drivers(c, holds)])
  return { records: a, near: b, studied: d, tracks: e, drivers: f }
}
/** Of that the records and the drivers alone, for whom to follow and what to beat: Home, Activity and Messages show no more, and the rest is what reads most. */
export async function meet(c: Ctx): Promise<Pick<Explore, 'records' | 'drivers'>> {
  const { held, holds } = await holding(c), [a, b] = await Promise.all([records(c, held), drivers(c, holds)])
  return { records: a, drivers: b }
}
