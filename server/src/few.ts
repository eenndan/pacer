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
import { counts, inSight, ranks } from './see'
import { list, sql, Sql } from './sql'
import { byName, seesTrackAt, trackPagesOf } from './tracks'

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

interface Best { id: string; vehicle_class: VehicleClass; lap_time_s: number; created_at: number; level_s: number | null; open_ms: number | null }
interface Pair { v: VehicleClass | null; track: { id: string; name: string }; x: Best; y: Best }
type Place = Omit<Pair, 'x' | 'y'> & { xs: VehicleClass[]; ys: VehicleClass[] }
/** Two drivers at every track both have a ranked lap at (discover.ts `sharedTracks`): once for each class both have driven there, else their best of any. By the track's name; `each`: no more than the first so many of a pair.
 *  Where both were is what the store counts (`drove`, migrations/0022_many.sql), and of a class there one lap of each is looked up: not all laps of both (SRV-99).
 *  The reader's own side is all they drove, also what only their followers or they themselves see (SRV-102.9): their best is their best for them. Whoever else asks about the two has their public laps. */
export async function pairsOf(c: Ctx, pairs: readonly (readonly [string, string])[], each = Infinity): Promise<Pair[][]> {
  if (!pairs.length) return []
  const been = new Map<string, Map<string, VehicleClass[]>>()
  for (const r of await c.all<{ who: string; track_id: string; v: VehicleClass }>(sql`SELECT d.author_id AS who, d.track_id, d.vehicle_class AS v FROM drove d WHERE d.author_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(pairs.flat())])}) WHERE ${inSight(c, new Sql('value', []))})
    ${pairs.flat().includes(c.who) ? sql`UNION SELECT l.author_id, l.track_id, l.vehicle_class FROM laps l INDEXED BY laps_apart_by WHERE l.author_id = ${c.who} AND (l.visibility <> 'public' OR l.kept_by IS NOT NULL OR l.demo <> 0 OR l.hidden_at IS NOT NULL) AND ${counts()}` : sql``}`)) {
    const at = been.get(r.who) ?? new Map<string, VehicleClass[]>(), all = at.get(r.track_id)
    if (all) all.push(r.v); else at.set(r.track_id, [r.v])
    been.set(r.who, at)
  }
  let places = pairs.map(([a, b]): Place[] => { const y = been.get(b); return y ? [...been.get(a) ?? []].flatMap(([id, xs]): Place[] => {
    const ys = y.get(id), same = VEHICLE_CLASSES.filter((v) => xs.includes(v) && ys?.includes(v)), track = { id, name: '' }
    return !ys ? [] : same.length ? same.map((v) => ({ v, track, xs: [v], ys: [v] })) : [{ v: null, track, xs, ys }]
  }) : [] })
  const order = async (): Promise<void> => {
    const name = new Map((await c.all<{ id: string; name: string }>(sql`SELECT id, name FROM tracks WHERE id IN ${list(new Set(places.flat().map((p) => p.track.id)))}`)).map((t) => [t.id, t.name]))
    places = places.map((all) => all.map((p) => ({ ...p, track: { id: p.track.id, name: name.get(p.track.id)! } })).sort((p, q) => byName(p.track, q.track)).slice(0, each))
  }
  const quickest = (of: Sql): Sql => sql`(SELECT json_array(e.id, e.lap_time_s, e.created_at, e.level_s, e.open_ms) FROM laps e WHERE e.track_id = w.value ->> 1 AND e.vehicle_class = w.value ->> 2 AND e.author_id = w.value ->> 0 AND ${of} ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1)`
  // The first few of a pair are not known before their names are; all of them are asked for beside the names.
  if (each < Infinity) await order()
  const key = (who: string, track: string, v: string): string => JSON.stringify([who, track, v]), asked = new Set(places.flatMap((all, i) => all.flatMap((p) => [...p.xs.map((v) => key(pairs[i]![0], p.track.id, v)), ...p.ys.map((v) => key(pairs[i]![1], p.track.id, v))])))
  const [rows] = await Promise.all([c.all<{ k: string; b: string | null }>(sql`SELECT w.value AS k, CASE WHEN ${inSight(c, new Sql('w.value ->> 0', []))} THEN CASE WHEN w.value ->> 0 = ${c.who} THEN ${quickest(counts('e'))} ELSE ${quickest(ranks('e'))} END END AS b FROM json_each(${`[${[...asked].join()}]`}) w`), each === Infinity && order()])
  // Whether the reader sees them is asked with the laps too: one who blocked them since the first question has no lap here, nor a newer one.
  const best = new Map(rows.flatMap((r) => (r.b ? [[r.k, JSON.parse(r.b) as [string, number, number, number | null, number | null]] as const] : [])))
  const first = (who: string, track: string, of: readonly VehicleClass[]): Best | undefined => of.flatMap((v): Best[] => { const b = best.get(key(who, track, v)); return b ? [{ id: b[0], vehicle_class: v, lap_time_s: b[1], created_at: b[2], level_s: b[3], open_ms: b[4] }] : [] })
    .sort((a, b) => a.lap_time_s - b.lap_time_s || a.created_at - b.created_at || (a.id < b.id ? -1 : 1))[0]
  return places.map((all, i) => all.flatMap(({ v, track, xs, ys }) => { const x = first(pairs[i]![0], track.id, xs), y = first(pairs[i]![1], track.id, ys); return x && y ? [{ v, track, x, y }] : [] }))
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
  const pairs = await pinnedBy(c, most), [people, plan] = await Promise.all([peopleOf(c, pairs.flat()), pairsOf(c, pairs, each)])
  const all = pairs.flatMap(([x, y], i) => { const a = people.get(x), b = people.get(y); return a && b ? [{ a: { user: a }, b: { user: b }, tracks: plan[i]!.map((p) => ({ track: p.track, vehicleClass: p.v, a: side(p.x), b: side(p.y) })) }] : [] })
  await besides(c, all.flatMap((v) => v.tracks.map((t) => [t.a, t.b] as const)))
  return all
}

const text = (v: unknown): string => { if (typeof v !== 'string' || v.length > 200) throw no('Look for something shorter.'); return v }
const named = (c: Ctx, q: unknown): Promise<string[]> => find(c, 'user', text(q), sql`${inSight(c, new Sql('x.id', []))}`, FOUND_MAX)
/** The first few of that name, and how many there are, a hundred of each at most (`search`). */
export async function found(c: Ctx, q: unknown): Promise<Found> {
  const ids = await named(c, q), at = await find(c, 'track', text(q), seesTrackAt(c), FOUND_MAX), some = ids.slice(0, NAMES)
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

/** Who drives there most (`regulars`): of the few with the most laps, and whoever has as many as the last of them, the quickest is looked up, not of everybody. Who that is is found out here: the store
 *  reads every driver there again for each time it is to put them in order. */
export async function regulars(c: Ctx, trackId: unknown): Promise<Regular[]> {
  const at = word(trackId), all = await c.all<{ id: string; n: number }>(sql`SELECT author_id AS id, SUM(n) AS n FROM drove WHERE track_id = ${at} AND ${inSight(c, new Sql('author_id', []))} GROUP BY author_id`)
  const some = all.filter((r) => r.n).sort((a, b) => b.n - a.n), last = some[NAMES - 1]?.n ?? 0, laps = new Map(some.filter((r) => r.n >= last).map((r) => [r.id, r.n])), rows: { id: string; s: number; at: number; lap: string }[] = []
  // Where nearly everybody has one lap they are nearly everybody, and a value that is asked with holds no more than 2 MB: so many of them at a time.
  for (let ids = [...laps.keys()]; ids.length; ids = ids.slice(ASKED)) rows.push(...await c.all<(typeof rows)[number]>(sql`SELECT id, best ->> 0 AS s, best ->> 1 AS at, best ->> 2 AS lap FROM (SELECT w.value AS id, (SELECT json_array(l.lap_time_s, l.created_at, l.id) FROM drove d CROSS JOIN laps l ON l.track_id = d.track_id AND l.vehicle_class = d.vehicle_class AND l.author_id = d.author_id
    WHERE d.track_id = ${at} AND d.author_id = w.value AND ${ranks()} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS best FROM json_each(${JSON.stringify(ids.slice(0, ASKED))}) w) WHERE best IS NOT NULL`))
  const first = rows.sort((a, b) => laps.get(b.id)! - laps.get(a.id)! || a.s - b.s || a.at - b.at || (a.lap < b.lap ? -1 : 1)).slice(0, NAMES), who = await peopleOf(c, first.map((r) => r.id))
  return first.flatMap((r) => { const user = who.get(r.id); return user ? [{ user, laps: laps.get(r.id)!, bestS: r.s }] : [] })
}
const ASKED = 10_000
