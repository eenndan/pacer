// What a driver's page begins with (SRV-99): the lap nearest its record, the same among their films, and where they were. It went through 5,000 of their laps for it; the quickest of a class at
// a track is the nearest there, so of the laps that rank one a board is read, and only those that do not rank and the films are looked at each.
import { finest } from '../../web/src/social/maths'
import type { Ctx } from './ctx'
import { offRecord, type Facts } from './dress'
import { goneFor } from './held'
import { ranks, ranksFor, seesLapsOf } from './see'
import { sql, Sql } from './sql'

export interface Front { best?: { id: string }; cover?: { id: string }; tracks: Facts['track'][]; filmed: Facts['track'][] }
interface Row { id: string; t: string; k: string; s: number; at: number; demo: number; ranks: number }
/** A class at a track: this driver's quickest that ranks, and the record as the store keeps it. */
interface Board { t: string; k: string; mine: number | null; s: number | null; by: string | null; kept: number }
const newest = (a: { at: number; id: string }, b: { at: number; id: string }): number => b.at - a.at || (a.id < b.id ? 1 : -1), key = (r: { t: string; k: string }): string => `${r.t} ${r.k}`

/** Of a driver with an account; as `factsOf` and `finest` have it of all their laps this reader may see. */
export async function frontOf(c: Ctx, id: string): Promise<Front> {
  const sees = await seesLapsOf(c, id)
  if (!sees) return { tracks: [], filmed: [] }
  const row = sql`l.id, l.track_id AS t, l.vehicle_class AS k, l.lap_time_s AS s, l.created_at AS at, l.demo, ${ranks()} AS ranks`, apart = new Sql("(l.visibility <> 'public' OR l.kept_by IS NOT NULL OR l.demo <> 0 OR l.hidden_at IS NOT NULL)", [])
  const held = new Sql('h.best_s AS s, h.author_id AS "by", h.steps IS NOT NULL AS kept', []), theirs = sql`l.author_id = ${id} AND ${ranks()}`
  const [ranked, others, films, gone] = await Promise.all([
    c.all<Board>(sql`SELECT d.track_id AS t, d.vehicle_class AS k, (SELECT l.lap_time_s FROM laps l WHERE l.track_id = d.track_id AND l.vehicle_class = d.vehicle_class AND ${theirs} ORDER BY l.lap_time_s LIMIT 1) AS mine, ${held}
      FROM drove d LEFT JOIN held h ON h.track_id = d.track_id AND h.vehicle_class = d.vehicle_class WHERE d.author_id = ${id}`),
    c.all<Row>(sql`SELECT ${row} FROM laps l INDEXED BY laps_apart_by WHERE l.author_id = ${id} AND ${apart} AND ${sees()}`),
    c.all<Row>(sql`SELECT ${row} FROM laps l WHERE l.author_id = ${id} AND l.media_state = 'ready' AND ${sees()} ORDER BY l.created_at DESC, l.id DESC`), goneFor(c)])
  const had = new Set(ranked.map(key)), more = [...new Map(others.filter((r) => !had.has(key(r))).map((r) => [key(r), [r.t, r.k]])).values()], tracks = [...new Set([...ranked, ...others].map((r) => r.t))]
  const [boards, there] = await Promise.all([
    more.length ? c.all<Board>(sql`SELECT h.track_id AS t, h.vehicle_class AS k, NULL AS mine, ${held} FROM json_each(${JSON.stringify(more)}) b CROSS JOIN held h ON h.track_id = b.value ->> 0 AND h.vehicle_class = b.value ->> 1`) : [],
    c.all<{ id: string; name: string; last: string | null }>(sql`SELECT t.id, t.name, (SELECT json_array(l.created_at, l.id) FROM laps l WHERE l.author_id = ${id} AND l.track_id = t.id AND ${sees()} ORDER BY l.created_at DESC, l.id DESC LIMIT 1) AS last FROM json_each(${JSON.stringify(tracks)}) b CROSS JOIN tracks t ON t.id = b.value`)])
  const books = [...ranked, ...boards], record = new Map(books.map((b) => [key(b), b.s])), open = books.filter((b) => !b.kept || gone.has(b.by!)).map((b) => [b.t, b.k])
  // Not as the store keeps it: the holder is not there for this reader, or a lap came just now.
  if (open.length) for (const b of await c.all<{ t: string; k: string; s: number | null }>(sql`SELECT b.value ->> 0 AS t, b.value ->> 1 AS k, (SELECT e.lap_time_s FROM laps e WHERE e.track_id = b.value ->> 0 AND e.vehicle_class = b.value ->> 1 AND ${ranksFor(c, 'e')} ORDER BY e.lap_time_s LIMIT 1) AS s FROM json_each(${JSON.stringify(open)}) b`)) record.set(key(b), b.s)
  const fact = (r: Row) => ({ id: r.id, createdAt: r.at, lapTimeS: r.s, ...offRecord({ record: record.get(key(r)) ?? null, kept_by: null, demo: r.demo, ranks: r.ranks, lap_time_s: r.s }) }), near = (l: readonly Row[]) => finest(l.map(fact))
  // As near as any that ranks: of these boards, which laps those are; of equal ones the newest counts. How near is as `finest` has it.
  const far = ranked.flatMap((b) => (b.mine === null ? [] : [{ b, d: ((x) => (x.toRecordS ?? 1e3) / x.lapTimeS)(fact({ id: '', t: b.t, k: b.k, s: b.mine, at: 0, demo: 0, ranks: 1 })) }])), least = far.reduce((n, x) => Math.min(n, x.d), Infinity), first = far.filter((x) => x.d === least).map(({ b }) => [b.t, b.k])
  const quickest = first.length ? await c.all<Row>(sql`SELECT ${row} FROM json_each(${JSON.stringify(first)}) b CROSS JOIN laps l ON l.id = (SELECT l.id FROM laps l WHERE l.track_id = b.value ->> 0 AND l.vehicle_class = b.value ->> 1 AND ${theirs} ORDER BY l.lap_time_s, l.created_at DESC, l.id DESC LIMIT 1)`) : []
  const names = new Map(there.map((t) => [t.id, { id: t.id, name: t.name }])), last = there.flatMap((t) => { const [at, lap] = JSON.parse(t.last ?? '[]') as [number?, string?]; return at === undefined ? [] : [{ at, id: lap!, t: t.id }] }).sort(newest)
  return { best: near([...quickest, ...others].sort(newest)), cover: near(films), tracks: last.map((l) => names.get(l.t)!), filmed: [...new Set(films.map((r) => r.t))].map((t) => names.get(t)!) }
}
