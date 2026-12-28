// A driver's page, as every list has it too (SRV-4): the person, and counts of the laps the reader may see. One statement, however many are asked for.
import type { UserProfile } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { USER, userOf, type UserRow } from './dress'
import { away, inSight, ranksFor, seesLap } from './see'
import { list, sql, Sql } from './sql'
import { seesTrack } from './tracks'

const col = (s: string): Sql => new Sql(s, [])
/** Nobody who is banned or blocked the reader. One the reader blocked is there, so that it can be undone. */
export const known = (c: Ctx, id: Sql): Sql => sql`EXISTS (SELECT 1 FROM users k WHERE k.id = ${id} AND k.banned_at IS NULL) AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND by_id = ${id} AND to_id = ${c.who})`
/** The id behind a handle, by the rule of `known`; null: not here. */
export const idAt = async (c: Ctx, handle: unknown): Promise<string | null> => (typeof handle === 'string' ? (await c.one<{ id: string }>(sql`SELECT u.id FROM users u WHERE u.handle = ${handle.toLowerCase()} AND ${known(c, col('u.id'))}`))?.id ?? null : null)

interface Row extends UserRow { followers: number; follows: number; muted: number; blocked: number; rival: number; bell: number; laps: number | null; tracks: number | null; records: number | null; t_id: string | null; t_name: string | null }
/** The laps that do not rank, in the words of `laps_apart_by` (0071). */
const apart = col("(l.visibility <> 'public' OR l.kept_by IS NOT NULL OR l.demo <> 0 OR l.hidden_at IS NOT NULL)")
/** By id; whom the reader may not know of is left out. The laps that rank are counted as the store keeps them, a row for each class at a track (`drove`), and looked for among the others only: each lap somebody ever
 *  shared was gone through, and the record of its board asked for it, wherever their name came up with a figure. How many records somebody holds the store counts too (`holders`); looked for are those of the
 *  boards that wait to be worked out, and of those whose record is of somebody the reader does not see. */
export async function profilesOf(c: Ctx, ids: Iterable<string>): Promise<Map<string, UserProfile>> {
  const all = list(new Set(ids)), did = (kind: string) => sql`EXISTS (SELECT 1 FROM ties WHERE kind = ${kind} AND by_id = ${c.who} AND to_id = u.id)`
  const rows = await c.all<Row>(sql`SELECT ${col(USER.split(', ').map((k) => `u.${k}`).join(', '))}, t.id AS t_id, t.name AS t_name, n.laps, n.tracks, u.followers,
    CASE WHEN ${inSight(c, col('u.id'))} THEN COALESCE((SELECT n FROM holders WHERE author_id = u.id), 0) + COALESCE(o.n, 0) ELSE 0 END AS records,
    ${did('follow')} AS follows, ${did('mute')} AS muted, ${did('block')} AS blocked, ${did('rival')} AS rival, ${did('bell')} AS bell
    FROM users u LEFT JOIN tracks t ON t.id = u.home_track_id AND ${seesTrack(c)}
    LEFT JOIN (SELECT author_id, SUM(n) AS laps, COUNT(DISTINCT track_id) AS tracks FROM (
      SELECT d.author_id, d.track_id, d.n FROM drove d WHERE d.author_id IN ${all} AND ${inSight(c, col('d.author_id'))}
      UNION ALL SELECT l.author_id, l.track_id, 1 FROM laps l INDEXED BY laps_apart_by WHERE l.author_id IN ${all} AND ${apart} AND l.kept_by IS NULL AND ${seesLap(c)}) GROUP BY author_id) n ON n.author_id = u.id
    LEFT JOIN (SELECT first, COUNT(*) AS n FROM (SELECT (SELECT e.author_id FROM laps e WHERE e.track_id = w.track_id AND e.vehicle_class = w.vehicle_class AND ${ranksFor(c, 'e')} ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1) AS first
      FROM (SELECT track_id, vehicle_class FROM held WHERE steps IS NULL UNION ALL SELECT track_id, vehicle_class FROM held WHERE steps IS NOT NULL AND author_id IN ${away(c)}) w
        WHERE EXISTS (SELECT 1 FROM drove d WHERE d.track_id = w.track_id AND d.author_id IN ${all} AND d.vehicle_class = w.vehicle_class)) GROUP BY first) o ON o.first = u.id
    WHERE u.id IN ${all} AND ${known(c, col('u.id'))}`)
  return new Map(rows.map((r) => [r.id, { user: { ...userOf(r), homeTrackId: r.t_id }, isMe: r.id === c.who, homeTrack: r.t_id ? { id: r.t_id, name: r.t_name! } : null, following: !!r.follows, followers: r.followers,
    stats: { laps: r.laps ?? 0, tracks: r.tracks ?? 0, records: r.records ?? 0 }, ...(r.muted ? { muted: true } : {}), ...(r.blocked ? { blocked: true } : {}), ...(r.rival ? { rival: true } : {}), ...(r.bell ? { bell: true } : {}) }]))
}
