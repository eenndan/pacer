// Tracks and their records, for whoever answers with them (tracks, search, Explore, profiles). Counted in SQL from the laps there are, as maths.ts `honoursOf`,
// `recordBook` and localApi.ts `trackPage` count them; whole laps are fetched only for the ids that are answered.
import { VEHICLE_CLASSES, type LapRef, type RecordStep, type Track, type TrackPage, type TrackRecords, type VehicleClass } from '../../web/src/social/contracts'
import { firstOf, nearBy, OTHERS, placeOf } from '../../web/src/boards/layout'
import { type Between, lined } from '../../web/src/boards/lined'
import { placeFor } from '../../web/src/compare/level'
import { between } from './between'
import type { Ctx } from './ctx'
import { keptIn, lapsBy, peopleOf, trackOf, type TrackRow } from './dress'
import { classes, FEW_BOARDS, goneFor, stepsHere, stepsOf, type Board, type Held } from './held'
import { allApart, apartAt, apartFor, away, inSight, ranksFor } from './see'
import { and, list, sql, Sql } from './sql'

export const TRACK = sql`t.id, t.name, t.country, t.length_m, t.outline, t.added_by`
const ms = (s: number): number => Math.round(s * 1000)
export const less = (a: number, b: number): number => (ms(a) - ms(b)) / 1000
export const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name)

/** Tracks the reader knows of: one somebody added is there for others once they see a lap on it. */
export const seesTrack = (c: Ctx): Sql => sql`(t.sample = 1 OR t.added_by = ${c.who} OR EXISTS (SELECT 1 FROM laps l WHERE l.track_id = t.id AND ${ranksFor(c)}) OR EXISTS (SELECT 1 FROM laps l WHERE l.track_id = t.id AND ${apartFor(c)}))`
/** The same of a track's id (`x.id`, or another column), for whoever looks at many of them: nearly all have a lap that ranks, which is one row and all there is to ask. */
export const seesTrackAt = (c: Ctx, id: Sql = new Sql('x.id', [])): Sql => sql`(EXISTS (SELECT 1 FROM laps l WHERE l.track_id = ${id} AND ${ranksFor(c)}) OR EXISTS (SELECT 1 FROM tracks t WHERE t.id = ${id} AND ${seesTrack(c)}))`
export const trackRows = (c: Ctx, where?: Sql): Promise<TrackRow[]> => c.all<TrackRow>(sql`SELECT ${TRACK} FROM tracks t WHERE ${and(where, seesTrack(c))}`)

/** Whether the reader may name this track: of one they do not know of its very name would be told. */
export const knowsTrack = async (c: Ctx, id: string): Promise<boolean> => !!(await c.one(sql`SELECT 1 FROM tracks t WHERE t.id = ${id} AND ${seesTrack(c)}`))

/** `countsOf`: so many laps for followers, of whom the reader follows, are gone through rather than looked for at the tracks. */
const FEW = 250
/** Laps, drivers and classes of these tracks (without `ids`: of all) as this reader finds them: what the store keeps count of (migrations/0022_many.sql), without those whom
 *  they do not see, and with the laps that do not rank and are theirs to see. */
async function countsOf(c: Ctx, ids?: readonly string[]): Promise<Map<string, { laps: number; drivers: number; classes: Set<string> }>> {
  const at = ids && list(ids), some = (x: string) => at && sql`${new Sql(x, [])} IN ${at}`
  // How many laps for followers those have whom the reader follows, counted no further than it is worth: that few are gone through sooner than all there are at a page of tracks, and at a track or two there are no more than that.
  const few = !!at && (!c.me || (ids.length > 3 && (await c.one<{ n: number }>(sql`SELECT COUNT(*) AS n FROM (SELECT 1 FROM ties f LEFT JOIN laps a INDEXED BY laps_apart_by ON a.author_id = f.to_id AND a.visibility = 'followers' AND a.visibility <> 'public' WHERE f.kind = 'follow' AND f.by_id = ${c.who} LIMIT ${FEW})`))!.n < FEW))
  // Of a few tracks those are looked for there, of many among all that they drove. Together: a lap made public between two of them would be in neither.
  const [all, unseen, apart] = await Promise.all([
    c.all<{ track_id: string; cls: string; laps: number; drivers: number }>(sql`SELECT b.track_id, b.vehicle_class AS cls, b.laps, b.drivers FROM boards b WHERE ${and(some('b.track_id'), sql`b.laps > 0`)}`),
    c.all<{ track_id: string; cls: string; who: string; n: number }>(sql`SELECT d.track_id, d.vehicle_class AS cls, d.author_id AS who, d.n FROM drove d WHERE ${and(sql`d.author_id IN ${away(c)}`, some(ids && ids.length > 3 ? '+d.track_id' : 'd.track_id'))}`),
    c.all<{ track_id: string; cls: string; who: string; n: number; ranked: number }>(sql`SELECT p.*, ${inSight(c, new Sql('p.who', []))} AND EXISTS (SELECT 1 FROM drove d WHERE d.track_id = p.track_id AND d.author_id = p.who) AS ranked
      FROM (SELECT l.track_id, l.vehicle_class AS cls, COALESCE(l.said_by ->> '$.id', l.author_id) AS who, COUNT(*) AS n FROM ${at ? apartAt(c, at, few) : allApart(c)} GROUP BY 1, 2, 3) p`),
  ])
  const out = new Map<string, { laps: number; drivers: number; classes: Map<string, number>; met: Set<string> }>()
  const of = (id: string) => { let t = out.get(id); if (!t) out.set(id, (t = { laps: 0, drivers: 0, classes: new Map(), met: new Set() })); return t }
  const add = (t: ReturnType<typeof of>, cls: string, n: number) => void t.classes.set(cls, (t.classes.get(cls) ?? 0) + n)
  for (const r of all) { const t = of(r.track_id); if (r.cls === '') { t.laps = r.laps; t.drivers = r.drivers } else add(t, r.cls, r.laps) }
  for (const [rows, by] of [[unseen, -1], [apart, 1]] as const) for (const r of rows) {
    const t = of(r.track_id), key = `${by} ${r.who}`
    t.laps += by * r.n
    add(t, r.cls, by * r.n)
    // A driver counts once, whatever they drove there.
    if (!t.met.has(key) && !('ranked' in r && r.ranked)) t.drivers += by
    t.met.add(key)
  }
  return new Map([...out].map(([id, t]) => [id, { laps: t.laps, drivers: t.drivers, classes: new Set([...t.classes].flatMap(([k, n]) => (n > 0 ? [k] : []))) }]))
}
/** In the order of the ids, those the reader knows of; without ids, all of them by name. Of more than `most` the records come without their traces. */
export async function trackPagesOf(c: Ctx, ids?: Iterable<string>, most = Infinity): Promise<TrackPage[]> {
  const asked = ids && [...new Set(ids)]
  if (asked && !asked.length) return []
  const [rows, n, best] = await Promise.all([
    trackRows(c, asked && sql`t.id IN ${list(asked)}`),
    countsOf(c, asked),
    c.all<{ id: string; lap: string }>(sql`SELECT t.id, (SELECT l.id FROM laps l WHERE l.track_id = t.id AND ${ranksFor(c)} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS lap FROM tracks t WHERE ${and(asked && sql`t.id IN ${list(asked)}`)}`),
  ])
  const held = new Map(best.map((r) => [r.id, r.lap])), laps = await lapsBy(c, [...held.values()].filter(Boolean), false, held.size > most)
  const pages = new Map(rows.map((r) => {
    const of = n.get(r.id)
    return [r.id, { track: trackOf(r), record: laps.get(held.get(r.id) ?? '') ?? null, laps: of?.laps ?? 0, drivers: of?.drivers ?? 0, classes: VEHICLE_CLASSES.filter((v) => of?.classes.has(v)), mine: !!c.who && r.added_by === c.who }]
  }))
  return asked ? asked.flatMap((id) => pages.get(id) ?? []) : [...pages.values()].sort((a, b) => byName(a.track, b.track))
}

export type BoardId = readonly [track: string, vehicleClass: string]
const boardsIn = (all: readonly BoardId[]): Sql => sql`SELECT value ->> 0 AS track_id, value ->> 1 AS vehicle_class FROM json_each(${JSON.stringify(all)})`
interface Step { id: string; track_id: string; vehicle_class: VehicleClass; author_id: string; lap_time_s: number; created_at: number; level_s: number | null; open_ms: number | null }
const facts = sql`l.id, l.track_id, l.vehicle_class, l.author_id, l.lap_time_s, l.created_at, l.level_s, l.open_ms`
/** Every lap that held a record, the oldest first, and of each board the quickest of anybody but the holder: as the store keeps them (held.ts), and worked out here where that does not hold for this reader. */
async function heldNow(c: Ctx, of?: string | readonly BoardId[]): Promise<[steps: Step[], seconds: Step[]]> {
  // Of a track, or of a few boards, the store says whether they hold for this reader; of the whole book all whom they do not see are read, once.
  const few = typeof of === 'string' || (!!of && of.length <= FEW_BOARDS), what = few ? sql`h.track_id, h.vehicle_class, CASE WHEN h.second IS NULL OR ${inSight(c, new Sql('h.second ->> 1', []))} THEN ${stepsHere(c)} END AS steps, h.second` : new Sql('h.track_id, h.vehicle_class, h.steps, h.second', [])
  const [kept, gone] = await Promise.all([c.all<Board>(typeof of === 'object' ? sql`SELECT ${what} FROM (${boardsIn(of)}) o CROSS JOIN held h ON h.track_id = o.track_id AND h.vehicle_class = o.vehicle_class`
    : sql`SELECT ${what} FROM held h WHERE ${and(of !== undefined && sql`h.track_id = ${of}`)}`), few ? new Set<string>() : goneFor(c)])
  const steps: Step[] = [], seconds: Step[] = [], open: BoardId[] = []
  const step = (b: Board, [id, author_id, lap_time_s, created_at, level_s, open_ms]: Held): Step => ({ id, track_id: b.track_id, vehicle_class: b.vehicle_class as VehicleClass, author_id, lap_time_s, created_at, level_s, open_ms })
  for (const b of kept) {
    const all = stepsOf(b, gone), second = b.second === null ? null : JSON.parse(b.second) as Held
    if (!all || (second && gone.has(second[1]))) { open.push([b.track_id, b.vehicle_class]); continue }
    steps.push(...all.map((s) => step(b, s)))
    if (second) seconds.push(step(b, second))
  }
  if (!open.length) return [steps, seconds]
  const first = sql`ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1`, here = sql`WITH RECURSIVE g AS MATERIALIZED (${classes(c, undefined, undefined, boardsIn(open))})`
  const [more, others] = await Promise.all([
    // From the record that stands back: what stood before a lap is the quickest of those shared before it. So of a class only the front of an index is read, not all its laps.
    c.all<Step>(sql`${here}, s(track_id, cls, id) AS (SELECT track_id, cls, holds FROM g WHERE holds IS NOT NULL UNION ALL
      SELECT s.track_id, s.cls, (SELECT e.id FROM laps e WHERE e.track_id = s.track_id AND e.vehicle_class = s.cls AND ${ranksFor(c, 'e')} AND (e.created_at < l.created_at OR (e.created_at = l.created_at AND e.id < l.id)) ${first}) FROM s JOIN laps l ON l.id = s.id)
      SELECT ${facts} FROM s CROSS JOIN laps l ON l.id = s.id`),
    c.all<Step>(sql`${here} SELECT ${facts} FROM g CROSS JOIN laps l ON l.id = (SELECT e.id FROM laps e WHERE e.track_id = g.track_id AND e.vehicle_class = g.cls AND ${ranksFor(c, 'e')} AND e.author_id <> g.holder ${first}) WHERE g.holds IS NOT NULL`),
  ])
  return [[...steps, ...more.sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1))], [...seconds, ...others]]
}
/** The record book (of a track, or of these boards): every record that stands, with its history, by the track's name and the class's place. */
export async function recordsNow(c: Ctx, of?: string | readonly BoardId[]): Promise<TrackRecords[]> {
  const [steps, seconds] = await heldNow(c, of)
  const [people, tracks] = await Promise.all([peopleOf(c, [...steps, ...seconds].map((r) => r.author_id)),
    c.all<{ id: string; name: string; country: string; length_m: number }>(sql`SELECT id, name, country, length_m FROM tracks WHERE id IN ${list(new Set(steps.map((r) => r.track_id)))}`)])
  const ref = (r: Step): LapRef => ({ id: r.id, author: people.get(r.author_id)!, lapTimeS: r.lap_time_s, createdAt: r.created_at, ...keptIn(r) })
  return lined((by) => bookOf(steps, seconds, tracks, ref, by), between(c))
}
function bookOf(steps: readonly Step[], seconds: readonly Step[], tracks: { id: string; name: string; country: string; length_m: number }[], ref: (r: Step) => LapRef, by: Between): TrackRecords[] {
  const book = new Map<string, RecordStep[]>(), next = new Map(seconds.map((r) => [`${r.track_id}|${r.vehicle_class}`, r]))
  for (const r of steps) {
    const key = `${r.track_id}|${r.vehicle_class}`, all = book.get(key) ?? [], stood = all[0], lap = ref(r)
    if (stood) stood.until = r.created_at
    book.set(key, [{ lap, byS: stood ? less(stood.lap.lapTimeS, r.lap_time_s) : null, until: null, ...(stood ? placeFor(lap, stood.lap, by(lap, stood.lap)) : {}) }, ...all])
  }
  return tracks.sort(byName).map((t) => ({ track: { id: t.id, name: t.name, country: t.country, lengthM: t.length_m }, classes: VEHICLE_CLASSES.flatMap((vehicleClass) => {
    const history = book.get(`${t.id}|${vehicleClass}`), after = next.get(`${t.id}|${vehicleClass}`), second = after && ref(after)
    return history ? [{ vehicleClass, lap: history[0]!.lap, marginS: second ? less(second.lapTimeS, history[0]!.lap.lapTimeS) : null, ...(second ? placeFor(history[0]!.lap, second, by(history[0]!.lap, second)) : {}), second: second?.author ?? null, history }] : []
  }) }))
}
/** The other layouts of the place (web/src/boards/layout.ts): found by how the name begins, and only then asked whether the reader knows of them. */
export async function othersOf(c: Ctx, id: string): Promise<Pick<Track, 'id' | 'name' | 'lengthM'>[]> {
  const its = await c.one<{ name: string; country: string }>(sql`SELECT name, country FROM tracks WHERE id = ${id}`), place = its && placeOf(its.name), first = its && firstOf(its.name)
  if (!place || !first) return []   // `name_key` is the name without capitals and accents, as `firstOf` is
  const alike = (await c.all<{ id: string; name: string; country: string }>(sql`SELECT id, name, country FROM tracks WHERE name_key >= ${first} AND name_key < ${`${first}\u{10ffff}`} AND id <> ${id} LIMIT 2000`)).filter((t) => placeOf(t.name) === place && nearBy(t.country, its.country)).slice(0, 200)
  return alike.length ? (await c.all<{ id: string; name: string; length_m: number }>(sql`SELECT t.id, t.name, t.length_m FROM tracks t WHERE t.id IN ${list(alike.map((t) => t.id))} AND ${seesTrack(c)} ORDER BY t.name LIMIT ${OTHERS}`)).map((t) => ({ id: t.id, name: t.name, lengthM: t.length_m })) : []
}
