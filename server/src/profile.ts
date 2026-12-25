// A driver's page, as every list has it too (SRV-4): the person, and counts of the laps the reader may see. One statement, however many are asked for.
import type { UserProfile } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { USER, userOf, type UserRow } from './dress'
import { ranksFor, ranks, seesLap } from './see'
import { list, sql, Sql } from './sql'
import { seesTrack } from './tracks'

const col = (s: string): Sql => new Sql(s, [])
/** Nobody who is banned or blocked the reader. One the reader blocked is there, so that it can be undone. */
export const known = (c: Ctx, id: Sql): Sql => sql`EXISTS (SELECT 1 FROM users k WHERE k.id = ${id} AND k.banned_at IS NULL) AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND by_id = ${id} AND to_id = ${c.who})`
/** The id behind a handle, by the rule of `known`; null: not here. */
export const idAt = async (c: Ctx, handle: unknown): Promise<string | null> => (typeof handle === 'string' ? (await c.one<{ id: string }>(sql`SELECT u.id FROM users u WHERE u.handle = ${handle.toLowerCase()} AND ${known(c, col('u.id'))}`))?.id ?? null : null)

interface Row extends UserRow { followers: number; follows: number; muted: number; blocked: number; rival: number; laps: number | null; tracks: number | null; records: number | null; t_id: string | null; t_name: string | null }
/** By id; whom the reader may not know of is left out. */
export async function profilesOf(c: Ctx, ids: Iterable<string>): Promise<Map<string, UserProfile>> {
  const all = list(new Set(ids)), did = (kind: string) => sql`EXISTS (SELECT 1 FROM ties WHERE kind = ${kind} AND by_id = ${c.who} AND to_id = u.id)`
  const rows = await c.all<Row>(sql`SELECT ${col(USER.split(', ').map((k) => `u.${k}`).join(', '))}, t.id AS t_id, t.name AS t_name, n.laps, n.tracks, n.records, (SELECT COUNT(*) FROM ties WHERE kind = 'follow' AND to_id = u.id) AS followers,
    ${did('follow')} AS follows, ${did('mute')} AS muted, ${did('block')} AS blocked, ${did('rival')} AS rival
    FROM users u LEFT JOIN tracks t ON t.id = u.home_track_id AND ${seesTrack(c)}
    LEFT JOIN (SELECT l.author_id, COUNT(*) AS laps, COUNT(DISTINCT l.track_id) AS tracks, SUM(${ranks('l')} AND l.id = (SELECT e.id FROM laps e WHERE e.track_id = l.track_id AND e.vehicle_class = l.vehicle_class AND ${ranksFor(c, 'e')} ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1)) AS records
      FROM laps l WHERE l.author_id IN ${all} AND l.kept_by IS NULL AND ${seesLap(c)} GROUP BY l.author_id) n ON n.author_id = u.id
    WHERE u.id IN ${all} AND ${known(c, col('u.id'))}`)
  return new Map(rows.map((r) => [r.id, { user: { ...userOf(r), homeTrackId: r.t_id }, isMe: r.id === c.who, homeTrack: r.t_id ? { id: r.t_id, name: r.t_name! } : null, following: !!r.follows, followers: r.followers,
    stats: { laps: r.laps ?? 0, tracks: r.tracks ?? 0, records: r.records ?? 0 }, ...(r.muted ? { muted: true } : {}), ...(r.blocked ? { blocked: true } : {}), ...(r.rival ? { rival: true } : {}) }]))
}
