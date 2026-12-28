// Whom the reader knows (domains/circle.ts), read as cheaply as it goes (SRV-99): D1 counts a row again for each heap it is put on to be sorted or made one of, so that is done here.
import type { User } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { USER, userOf, type UserRow } from './dress'
import { inSight } from './see'
import { list, sql, Sql } from './sql'
import { seesTrack } from './tracks'

/** Asked once in a request, however many parts are of it. */
const asked = new WeakMap<Ctx, Map<string, Promise<string[]>>>()
/** The last `most` whom the reader follows or muted; `back`: who follows them. Without those they do not see. */
export function tiedTo(c: Ctx, kind: 'follow' | 'mute', back: boolean, most: number): Promise<string[]> {
  let had = asked.get(c)
  if (!had) asked.set(c, (had = new Map()))
  const key = `${kind} ${back}`, is = had.get(key) ?? read(c, kind, back, most)
  had.set(key, is)
  return is
}
async function read(c: Ctx, kind: string, back: boolean, most: number): Promise<string[]> {
  if (!c.me) return []
  // Who follows is in an index by when, so that of very many only the last are read; whom one follows is not, and is no more than one can press.
  const rows = await c.all<{ id: string; at: number }>(back ? sql`SELECT by_id AS id, at FROM ties WHERE to_id = ${c.who} AND kind = ${kind} AND ${inSight(c, new Sql('ties.by_id', []))} ORDER BY at DESC LIMIT ${most}` : sql`SELECT to_id AS id, at FROM ties WHERE by_id = ${c.who} AND kind = ${kind} AND ${inSight(c, new Sql('ties.to_id', []))}`)
  return rows.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)).map((r) => r.id).slice(0, most)
}
/** These as people, by id; they are of those above, so whom the reader does not see is not among them. A home track is asked about once for all whose it is. */
export async function peopleAmong(c: Ctx, ids: readonly string[]): Promise<User[]> {
  const rows = await c.all<UserRow>(sql`SELECT ${new Sql(USER.split(', ').map((k) => `u.${k}`).join(', '), [])} FROM json_each(${JSON.stringify([...new Set(ids)].sort())}) x CROSS JOIN users u ON u.id = x.value`)
  const homes = new Set(rows.flatMap((r) => r.home_track_id ?? [])), seen = homes.size ? new Set((await c.all<{ id: string }>(sql`SELECT t.id FROM tracks t WHERE t.id IN ${list(homes)} AND ${seesTrack(c)}`)).map((t) => t.id)) : homes
  return rows.map((r) => userOf({ ...r, home_track_id: r.home_track_id !== null && seen.has(r.home_track_id) ? r.home_track_id : null }))
}
/** The last `most` of their own laps and those kept from files, whose author is the keeper too. */
export const ownIds = async (c: Ctx, most: number): Promise<string[]> => (c.me ? (await c.all<{ id: string }>(sql`SELECT id FROM laps WHERE author_id = ${c.who} ORDER BY created_at DESC LIMIT ${most}`)).map((x) => x.id) : [])
