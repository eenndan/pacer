// The record book as the store keeps it (migrations/0071_held.sql): of each class at each track the laps that ever held its record, and the quickest of anybody but the holder.
// It is everybody's; where a reader does not see one of its people, or a lap has come or gone since it was worked out, whoever asks works it out anew.
import type { Ctx } from './ctx'
import { away, cut, inSight, ranks, ranksFor, stays } from './see'
import { and, sql, Sql } from './sql'

/** A lap in it: id, author, seconds, when, `level_s`, `open_ms`. */
export type Held = [id: string, author: string, s: number, at: number, levelS: number | null, openMs: number | null]
export interface Board { track_id: string; vehicle_class: string; steps: string | null; second: string | null }
/** Whom this reader does not see. */
export const goneFor = async (c: Ctx): Promise<Set<string>> => new Set((await c.all<{ id: string }>(sql`SELECT id FROM ${away(c)}`)).map((r) => r.id))
/** `steps` of a row `h` of the book, or null where the reader does not see one of its people: said by the store, where few boards are asked for. Of many `goneFor` is read once.
 *  Whom the reader has a block with is read once for all of it: `inSight` looked twice for each who ever held the record, for everybody (SRV-99). */
export const stepsHere = (c: Ctx, h = 'h'): Sql => sql`CASE WHEN NOT EXISTS (SELECT 1 FROM json_each(${new Sql(`${h}.steps`, [])}) q WHERE q.value ->> 1 IN ${cut(c)} OR NOT ${stays(new Sql('q.value ->> 1', []))}) THEN ${new Sql(`${h}.steps`, [])} END`
/** So many boards or laps are few. */
export const FEW_BOARDS = 40
/** The history of a board, the oldest first; null: it does not hold for this reader. */
export function stepsOf(b: { steps: string | null }, gone: ReadonlySet<string>): Held[] | null {
  const all = b.steps === null ? null : JSON.parse(b.steps) as Held[]
  return all && (!gone.size || !all.some((s) => gone.has(s[1]))) ? all : null
}

const FACTS = (l: string): Sql => new Sql(`json_array(${['id', 'author_id', 'lap_time_s', 'created_at', 'level_s', 'open_ms'].map((k) => `${l}.${k}`).join(', ')})`, [])
const FIRST = sql`ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1`
/** Pieces of a batch: works out again what has changed, one board or `at` most so many. After the pieces that change laps. */
export const rework = (of: Sql): Sql[] => {
  const stale = sql`steps IS NULL AND ${of}`, there = (t: string, k: string) => sql`${new Sql(`e.track_id = ${t} AND e.vehicle_class = ${k}`, [])} AND ${ranks('e')}`
  return [
    sql`WITH RECURSIVE s(track_id, cls, n, id) AS (
        SELECT h.track_id, h.vehicle_class, 0, (SELECT e.id FROM laps e WHERE ${there('h.track_id', 'h.vehicle_class')} ${FIRST}) FROM (SELECT track_id, vehicle_class FROM held WHERE ${stale}) h
        UNION ALL SELECT s.track_id, s.cls, s.n + 1, (SELECT e.id FROM laps e WHERE ${there('s.track_id', 's.cls')} AND (e.created_at < l.created_at OR (e.created_at = l.created_at AND e.id < l.id)) ${FIRST}) FROM s JOIN laps l ON l.id = s.id),
      f AS (SELECT s.track_id, s.cls, s.n, l.id, l.author_id, l.lap_time_s, l.created_at, ${FACTS('l')} AS a FROM s CROSS JOIN laps l ON l.id = s.id),
      a AS (SELECT track_id, cls, json_group_array(json(a)) AS steps FROM (SELECT * FROM f ORDER BY track_id, cls, n DESC) GROUP BY track_id, cls)
      UPDATE held SET lap_id = x.id, author_id = x.author_id, best_s = x.lap_time_s, at = x.created_at, steps = x.steps, second_s = x.second ->> 2, second_by = x.second ->> 1, level = x.level, second = x.second FROM (SELECT f.*, a.steps,
        (SELECT ${FACTS('e')} FROM laps e WHERE ${there('f.track_id', 'f.cls')} AND e.author_id <> f.author_id ${FIRST}) AS second, (SELECT COUNT(*) FROM laps e WHERE ${there('f.track_id', 'f.cls')} AND e.lap_time_s = f.lap_time_s) - 1 AS level FROM a CROSS JOIN f ON f.track_id = a.track_id AND f.cls = a.cls AND f.n = 0) x
      WHERE held.track_id = x.track_id AND held.vehicle_class = x.cls`,
    // One without a lap left.
    sql`DELETE FROM held WHERE ${stale} AND NOT EXISTS (SELECT 1 FROM laps e WHERE ${there('held.track_id', 'held.vehicle_class')})`,
  ]
}
/** Every class at every track (or of these `boards`: track, class) that has laps, with its record: which lap `holds` it, whose it is, when it was shared and its time `best` (null: none that ranks). */
export const classes = (c: Ctx, track?: string, cls?: string, boards?: Sql): Sql => sql`SELECT b.track_id, b.vehicle_class AS cls, COALESCE(h.best_s, w.lap_time_s) AS best, COALESCE(h.lap_id, w.id) AS holds, COALESCE(h.author_id, w.author_id) AS holder, COALESCE(h.at, w.created_at) AS at
  FROM ${boards ? sql`(SELECT DISTINCT track_id, vehicle_class FROM (${boards})) o CROSS JOIN boards b ON b.track_id = o.track_id AND b.vehicle_class = o.vehicle_class` : sql`boards b`} LEFT JOIN held h ON h.track_id = b.track_id AND h.vehicle_class = b.vehicle_class AND h.steps IS NOT NULL AND ${inSight(c, new Sql('h.author_id', []))}
  LEFT JOIN laps w ON w.id = CASE WHEN h.lap_id IS NULL AND b.laps > 0 THEN (SELECT e.id FROM laps e WHERE e.track_id = b.track_id AND e.vehicle_class = b.vehicle_class AND ${ranksFor(c, 'e')} ${FIRST}) END
  WHERE ${and(cls === undefined ? sql`b.vehicle_class <> ''` : sql`b.vehicle_class = ${cls}`, track !== undefined && sql`b.track_id = ${track}`)}`
/** The boards (track, class) that are not this reader's as they are kept: a lap came or went, or they do not see the holder or the second. */
export const unsure = (c: Ctx): Sql => sql`SELECT track_id, vehicle_class FROM held WHERE steps IS NULL UNION ALL SELECT track_id, vehicle_class FROM held WHERE steps IS NOT NULL AND author_id IN ${away(c)} UNION ALL SELECT track_id, vehicle_class FROM held WHERE second_by IN ${away(c)}`
/** What falls due (cron.ts): boards a write left without working them out itself. */
export const heldDue = (c: Ctx): Promise<unknown> => c.batch(rework(sql`(track_id, vehicle_class) IN (SELECT track_id, vehicle_class FROM held WHERE steps IS NULL LIMIT 200)`))
