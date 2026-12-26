// What a driver's page begins with (SRV-99): the lap nearest its record, the same among their films, and where they were. It went through 5,000 of their laps for it. Nearest of a class at a track is
// the quickest that is no quicker than the record, so of each kind of lap at each place one or two are read, by an index that begins with these, however many laps there are.
import type { Visibility } from '../../web/src/social/contracts'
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
/** Laps of one visibility, of the demo or not, of a class at a track: how the two indexes below begin. */
interface Group { v: Visibility; demo: number; t: string; k: string }
const newest = (a: { at: number; id: string }, b: { at: number; id: string }): number => b.at - a.at || (a.id < b.id ? 1 : -1), key = (r: { t: string; k: string }): string => `${r.t} ${r.k}`
/** Their films, and the laps that do not rank (migrations/0086_marked.sql, word for word, or the index is not used). */
const FILMS = { by: new Sql('laps_filmed', []), are: new Sql("l.media_state = 'ready' AND l.gone_at IS NULL AND l.kept_by IS NULL", []) }
const APART = { by: new Sql('laps_near', []), are: new Sql("l.gone_at IS NULL AND l.kept_by IS NULL AND (l.visibility <> 'public' OR l.demo <> 0 OR l.hidden_at IS NOT NULL)", []) }

/** Of a driver with an account; as `factsOf` and `finest` have it of all their laps this reader may see. */
export async function frontOf(c: Ctx, id: string): Promise<Front> {
  const sees = await seesLapsOf(c, id)
  if (!sees) return { tracks: [], filmed: [] }
  const row = sql`l.id, l.track_id AS t, l.vehicle_class AS k, l.lap_time_s AS s, l.created_at AS at, l.demo, ${ranks()} AS ranks`
  const held = new Sql('h.best_s AS s, h.author_id AS "by", h.steps IS NOT NULL AS kept', []), theirs = sql`l.author_id = ${id} AND ${ranks()}`
  // From one group to the next, without the laps between: said in three steps, for of `(demo, track, class) > (...)` SQLite reads all that are equal first.
  const groups = async ({ by, are }: typeof FILMS): Promise<Group[]> => {
    const demo = sql` AND l.demo = w.g ->> 0`, one = (v: string, after: Sql) => sql`(SELECT json_array(l.demo, l.track_id, l.vehicle_class) FROM laps l INDEXED BY ${by} WHERE l.author_id = ${id} AND l.visibility = ${new Sql(v, [])} AND ${are}${after} ORDER BY l.demo, l.track_id, l.vehicle_class LIMIT 1)`
    return c.all<Group>(sql`WITH RECURSIVE w(v, g) AS (SELECT x.value, ${one('x.value', sql``)} FROM json_each(${JSON.stringify(sees.kinds)}) x UNION ALL SELECT w.v, COALESCE(${one('w.v', sql`${demo} AND l.track_id = w.g ->> 1 AND l.vehicle_class > w.g ->> 2`)}, ${one('w.v', sql`${demo} AND l.track_id > w.g ->> 1`)}, ${one('w.v', sql` AND l.demo > w.g ->> 0`)}) FROM w WHERE w.g IS NOT NULL)
      SELECT v, g ->> 0 AS demo, g ->> 1 AS t, g ->> 2 AS k FROM w WHERE g IS NOT NULL`)
  }
  const [ranked, apart, films, gone] = await Promise.all([
    c.all<Board>(sql`SELECT d.track_id AS t, d.vehicle_class AS k, (SELECT l.lap_time_s FROM laps l WHERE l.track_id = d.track_id AND l.vehicle_class = d.vehicle_class AND ${theirs} ORDER BY l.lap_time_s LIMIT 1) AS mine, ${held}
      FROM drove d LEFT JOIN held h ON h.track_id = d.track_id AND h.vehicle_class = d.vehicle_class WHERE d.author_id = ${id}`), groups(APART), groups(FILMS), goneFor(c)])
  const had = new Set(ranked.map(key)), more = [...new Map([...apart, ...films].filter((r) => !had.has(key(r))).map((r) => [key(r), [r.t, r.k]])).values()]
  /** Of each track the last of these, newest first. */
  const lastAt = async (of: readonly { v: Visibility; t: string }[], by: string, are: Sql): Promise<Facts['track'][]> => {
    const all = of.length ? await c.all<{ t: string; name: string; last: string | null }>(sql`SELECT t.id AS t, t.name, (SELECT json_array(l.created_at, l.id) FROM laps l INDEXED BY ${new Sql(by, [])} WHERE l.author_id = ${id} AND l.track_id = t.id AND l.visibility = b.value ->> 1 AND ${are} AND ${sees.laps} ORDER BY l.created_at DESC, l.id DESC LIMIT 1) AS last
      FROM json_each(${JSON.stringify([...new Map(of.map((g) => [`${g.t} ${g.v}`, [g.t, g.v]])).values()])}) b CROSS JOIN tracks t ON t.id = b.value ->> 0`) : []
    return [...new Map(all.flatMap((r) => { const [at, lap] = JSON.parse(r.last ?? '[]') as [number?, string?]; return at === undefined ? [] : [{ at, id: lap!, track: { id: r.t, name: r.name } }] }).sort(newest).map((r) => [r.track.id, r.track])).values()]
  }
  const [boards, tracks, filmed] = await Promise.all([
    more.length ? c.all<Board>(sql`SELECT h.track_id AS t, h.vehicle_class AS k, NULL AS mine, ${held} FROM json_each(${JSON.stringify(more)}) b CROSS JOIN held h ON h.track_id = b.value ->> 0 AND h.vehicle_class = b.value ->> 1`) : [],
    lastAt([...ranked.map(({ t }) => ({ v: 'public' as const, t })), ...apart], 'laps_there', new Sql('l.gone_at IS NULL AND l.kept_by IS NULL', [])), lastAt(films, 'laps_filmed_there', FILMS.are)])
  const books = [...ranked, ...boards], record = new Map(books.map((b) => [key(b), b.s])), open = books.filter((b) => !b.kept || gone.has(b.by!)).map((b) => [b.t, b.k])
  // Not as the store keeps it: the holder is not there for this reader, or a lap came just now.
  if (open.length) for (const b of await c.all<{ t: string; k: string; s: number | null }>(sql`SELECT b.value ->> 0 AS t, b.value ->> 1 AS k, (SELECT e.lap_time_s FROM laps e WHERE e.track_id = b.value ->> 0 AND e.vehicle_class = b.value ->> 1 AND ${ranksFor(c, 'e')} ORDER BY e.lap_time_s LIMIT 1) AS s FROM json_each(${JSON.stringify(open)}) b`)) record.set(key(b), b.s)
  /** Of each group the nearest to the record, and of those with none to be measured by (of the demo, or quicker than it) the longest, which is how `finest` puts these. Of equal ones the newest. */
  const some = async (of: readonly Group[], { by, are }: typeof FILMS): Promise<Row[]> => {
    const asked = of.flatMap((g) => { const r = g.demo ? null : record.get(key(g)) ?? null; return [...(r === null ? [] : [[g.v, g.demo, g.t, g.k, r, null]]), [g.v, g.demo, g.t, g.k, null, r ?? 1e9]] })
    const these = sql`l.author_id = ${id} AND l.visibility = g.value ->> 0 AND l.demo = g.value ->> 1 AND l.track_id = g.value ->> 2 AND l.vehicle_class = g.value ->> 3 AND ${are} AND ${sees.laps}`
    return asked.length ? c.all<Row>(sql`SELECT ${row} FROM json_each(${JSON.stringify(asked)}) g CROSS JOIN laps l ON l.id = (SELECT l.id FROM laps l INDEXED BY ${by} WHERE ${these} AND l.lap_time_s = CASE WHEN g.value ->> 4 IS NOT NULL THEN (SELECT MIN(l.lap_time_s) FROM laps l INDEXED BY ${by} WHERE ${these} AND l.lap_time_s >= g.value ->> 4)
      ELSE (SELECT MAX(l.lap_time_s) FROM laps l INDEXED BY ${by} WHERE ${these} AND l.lap_time_s < g.value ->> 5) END ORDER BY l.created_at DESC, l.id DESC LIMIT 1)`) : []
  }
  const fact = (r: Row) => ({ id: r.id, createdAt: r.at, lapTimeS: r.s, ...offRecord({ record: record.get(key(r)) ?? null, kept_by: null, demo: r.demo, ranks: r.ranks, lap_time_s: r.s }) }), near = (l: readonly Row[]) => finest([...l].sort(newest).map(fact))
  // As near as any that ranks: of these boards, which laps those are. How near is as `finest` has it.
  const far = ranked.flatMap((b) => (b.mine === null ? [] : [{ b, d: ((x) => (x.toRecordS ?? 1e3) / x.lapTimeS)(fact({ id: '', t: b.t, k: b.k, s: b.mine, at: 0, demo: 0, ranks: 1 })) }])), least = far.reduce((n, x) => Math.min(n, x.d), Infinity), first = far.filter((x) => x.d === least).map(({ b }) => [b.t, b.k])
  const at = sql`l.track_id = b.value ->> 0 AND l.vehicle_class = b.value ->> 1 AND ${theirs}`
  const [quickest, others, covers] = await Promise.all([
    first.length ? c.all<Row>(sql`SELECT ${row} FROM json_each(${JSON.stringify(first)}) b CROSS JOIN laps l ON l.id = (SELECT l.id FROM laps l WHERE ${at} AND l.lap_time_s = (SELECT MIN(l.lap_time_s) FROM laps l WHERE ${at}) ORDER BY l.created_at DESC, l.id DESC LIMIT 1)`) : [], some(apart, APART), some(films, FILMS)])
  return { best: near([...quickest, ...others]), cover: near(covers), tracks, filmed }
}
