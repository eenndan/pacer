// Tracks and their records, for whoever answers with them (tracks, search, Explore, profiles). Counted in SQL from the laps there are, as maths.ts `honoursOf`,
// `recordBook` and localApi.ts `trackPage` count them; whole laps are fetched only for the ids that are answered.
import { VEHICLE_CLASSES, type LapRef, type RecordStep, type TrackPage, type TrackRecords, type VehicleClass } from '../../web/src/social/contracts'
import { levelFor } from '../../web/src/compare/level'
import type { Ctx } from './ctx'
import { lapsBy, peopleOf, trackOf, type TrackRow } from './dress'
import { apartFor, ranksFor } from './see'
import { and, list, sql, type Sql } from './sql'

export const TRACK = sql`t.id, t.name, t.country, t.length_m, t.outline, t.added_by`
const ms = (s: number): number => Math.round(s * 1000)
export const less = (a: number, b: number): number => (ms(a) - ms(b)) / 1000
export const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name)

/** Tracks the reader knows of: one somebody added is there for others once they see a lap on it. */
export const seesTrack = (c: Ctx): Sql => sql`(t.sample = 1 OR t.added_by = ${c.who} OR EXISTS (SELECT 1 FROM laps l WHERE l.track_id = t.id AND ${ranksFor(c)}) OR EXISTS (SELECT 1 FROM laps l WHERE l.track_id = t.id AND ${apartFor(c)}))`
export const trackRows = (c: Ctx, where?: Sql): Promise<TrackRow[]> => c.all<TrackRow>(sql`SELECT ${TRACK} FROM tracks t WHERE ${and(where, seesTrack(c))}`)

/** Whether the reader may name this track: of one they do not know of its very name would be told. */
export const knowsTrack = async (c: Ctx, id: string): Promise<boolean> => !!(await c.one(sql`SELECT 1 FROM tracks t WHERE t.id = ${id} AND ${seesTrack(c)}`))

/** In the order of the ids, those the reader knows of; without ids, all of them by name. */
export async function trackPagesOf(c: Ctx, ids?: Iterable<string>): Promise<TrackPage[]> {
  const asked = ids && [...new Set(ids)]
  if (asked && !asked.length) return []
  const at = asked && sql`l.track_id IN ${list(asked)}`
  const some = (which: Sql) => sql`SELECT l.track_id, l.vehicle_class, COALESCE(l.said_by ->> '$.id', l.author_id) AS who, COUNT(*) AS n FROM laps l INDEXED BY laps_apart WHERE ${and(at, which)} GROUP BY 1, 2, 3`
  const plain = sql`SELECT l.track_id, l.vehicle_class, l.author_id AS who, COUNT(*) AS n FROM laps l WHERE ${and(at, ranksFor(c))} GROUP BY l.track_id, l.vehicle_class, l.author_id`
  const [rows, counts, best] = await Promise.all([
    trackRows(c, asked && sql`t.id IN ${list(asked)}`),
    c.all<{ track_id: string; laps: number; drivers: number; classes: string }>(sql`SELECT track_id, SUM(n) AS laps, COUNT(DISTINCT who) AS drivers, json_group_array(DISTINCT vehicle_class) AS classes FROM (${plain} UNION ALL ${some(apartFor(c))}) GROUP BY track_id`),
    c.all<{ id: string; lap: string }>(sql`SELECT t.id, (SELECT l.id FROM laps l WHERE l.track_id = t.id AND ${ranksFor(c)} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS lap FROM tracks t WHERE ${and(asked && sql`t.id IN ${list(asked)}`)}`),
  ])
  const n = new Map(counts.map((r) => [r.track_id, r])), held = new Map(best.map((r) => [r.id, r.lap])), laps = await lapsBy(c, [...held.values()].filter(Boolean))
  const pages = new Map(rows.map((r) => {
    const of = n.get(r.id), has = new Set(of ? JSON.parse(of.classes) as string[] : [])
    return [r.id, { track: trackOf(r), record: laps.get(held.get(r.id) ?? '') ?? null, laps: of?.laps ?? 0, drivers: of?.drivers ?? 0, classes: VEHICLE_CLASSES.filter((v) => has.has(v)), mine: !!c.who && r.added_by === c.who }]
  }))
  return asked ? asked.flatMap((id) => pages.get(id) ?? []) : [...pages.values()].sort((a, b) => byName(a.track, b.track))
}

interface Step { id: string; track_id: string; vehicle_class: VehicleClass; author_id: string; lap_time_s: number; created_at: number; level_s: number | null }
/** The record book: every record that stands, with its history, by the track's name and the class's place. */
export async function recordsNow(c: Ctx, trackId?: string): Promise<TrackRecords[]> {
  const mine = and(trackId !== undefined && sql`l.track_id = ${trackId}`, ranksFor(c))
  const [steps, seconds] = await Promise.all([
    c.all<Step>(sql`SELECT * FROM (SELECT l.id, l.track_id, l.vehicle_class, l.author_id, l.lap_time_s, l.created_at, l.level_s,
      MIN(l.lap_time_s) OVER (PARTITION BY l.track_id, l.vehicle_class ORDER BY l.created_at, l.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS was FROM laps l WHERE ${mine}) WHERE was IS NULL OR lap_time_s < was ORDER BY created_at, id`),
    // The two quickest drivers of each: the first is the holder.
    c.all<Step>(sql`SELECT b.*, x.level_s FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY track_id, vehicle_class ORDER BY lap_time_s, created_at, id) AS place FROM
      (SELECT l.id, l.track_id, l.vehicle_class, l.author_id, l.lap_time_s, l.created_at, ROW_NUMBER() OVER (PARTITION BY l.track_id, l.vehicle_class, l.author_id ORDER BY l.lap_time_s, l.created_at, l.id) AS own FROM laps l WHERE ${mine}) WHERE own = 1) b
      JOIN laps x ON x.id = b.id WHERE b.place = 2`),
  ])
  const [people, tracks] = await Promise.all([peopleOf(c, [...steps, ...seconds].map((r) => r.author_id)),
    c.all<{ id: string; name: string; country: string; length_m: number }>(sql`SELECT id, name, country, length_m FROM tracks WHERE id IN ${list(new Set(steps.map((r) => r.track_id)))}`)])
  const ref = (r: Step): LapRef => ({ id: r.id, author: people.get(r.author_id)!, lapTimeS: r.lap_time_s, createdAt: r.created_at, ...(r.level_s ? { levelS: r.level_s } : {}) })
  const book = new Map<string, RecordStep[]>(), next = new Map(seconds.map((r) => [`${r.track_id}|${r.vehicle_class}`, r]))
  for (const r of steps) {
    const key = `${r.track_id}|${r.vehicle_class}`, all = book.get(key) ?? [], stood = all[0], lap = ref(r)
    if (stood) stood.until = r.created_at
    book.set(key, [{ lap, byS: stood ? less(stood.lap.lapTimeS, r.lap_time_s) : null, until: null, ...(stood ? levelFor(lap, stood.lap) : {}) }, ...all])
  }
  return tracks.sort(byName).map((t) => ({ track: { id: t.id, name: t.name, country: t.country, lengthM: t.length_m }, classes: VEHICLE_CLASSES.flatMap((vehicleClass) => {
    const history = book.get(`${t.id}|${vehicleClass}`), after = next.get(`${t.id}|${vehicleClass}`), second = after && ref(after)
    return history ? [{ vehicleClass, lap: history[0]!.lap, marginS: second ? less(second.lapTimeS, history[0]!.lap.lapTimeS) : null, ...(second ? levelFor(history[0]!.lap, second) : {}), second: second?.author ?? null, history }] : []
  }) }))
}

/** How many records each of these people holds now (a profile's `stats.records`). Without ids: of everybody who holds one. */
export async function heldBy(c: Ctx, ids?: Iterable<string>): Promise<Map<string, number>> {
  const rows = await c.all<{ who: string; n: number }>(sql`SELECT who, COUNT(*) AS n FROM (SELECT (SELECT l.author_id FROM laps l WHERE l.track_id = g.track_id AND l.vehicle_class = g.vehicle_class AND ${ranksFor(c)} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS who
    FROM (SELECT DISTINCT track_id, vehicle_class FROM laps l WHERE ${ranksFor(c)}) g) WHERE who IS NOT NULL ${ids ? sql`AND who IN ${list(new Set(ids))}` : sql``} GROUP BY who`)
  return new Map(rows.map((r) => [r.who, r.n]))
}
