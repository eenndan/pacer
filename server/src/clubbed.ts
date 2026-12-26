// A club, however many are in it (SRV-99): who they are, where they drove, their newest laps. What it says is what domains/groups.ts and domains/circle.ts say of a club,
// asked so that a club of a thousand is not gone through for what a page shows of it; scripts/try/clubbed.mjs holds it against the club worked out from its people one by one.
import { VEHICLE_CLASSES, type User, type VehicleClass } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { USER, userOf, type UserRow } from './dress'
import { away, barred, seesLap } from './see'
import { list, sql, Sql } from './sql'
import { seesTrack } from './tracks'

const col = (s: string): Sql => new Sql(s, [])
/** Those of a club this reader may know of, the first first: `what` of the member `m`. Whom they do not see comes with them, read once, and is left out here: asked of the store at each of a thousand it is a row
 *  each time. In the same statement, and so of the same moment: somebody who blocks the reader and then does something is not told of by an answer that knows only the one. */
async function inIt<T extends { user_id: string }>(c: Ctx, club: string, most: number, what: readonly string[] = []): Promise<T[]> {
  const first = (n: number) => c.all<T & { off: number }>(sql`SELECT * FROM (SELECT m.user_id, 0 AS off${col(what.map((k) => `, u.${k}`).join(''))} FROM club_members m ${col(what.length ? 'CROSS JOIN users u ON u.id = m.user_id' : '')} WHERE m.club_id = ${club} AND m.left_at IS NULL ORDER BY m.joined_at, m.user_id LIMIT ${n})
    UNION ALL SELECT id, 1${col(', NULL'.repeat(what.length))} FROM ${away(c)}`)
  for (let n = most + SPARE; ;) {
    const all = await first(n), off = new Set(all.flatMap((r) => (r.off ? [r.user_id] : []))), rows = all.filter((r) => !r.off), some = rows.filter((r) => !off.has(r.user_id)).slice(0, most)
    // Fewer, and more were there than are looked at: very many of the first are not theirs to see. Now it is known how many that may be.
    if (some.length === most || rows.length < n) return some
    n = Math.max(2 * n, most + off.size)
  }
}
const SPARE = 20
export const idsIn = async (c: Ctx, club: string, most: number): Promise<string[]> => (await inIt(c, club, most)).map((r) => r.user_id)
/** As `peopleOf` (dress.ts) has people. Many have the same home track: whether the reader knows of it is asked once a track. */
export async function peopleIn(c: Ctx, club: string, most: number): Promise<User[]> {
  const rows = await inIt<UserRow & { user_id: string }>(c, club, most, USER.split(', '))
  const homes = new Set(rows.flatMap((r) => r.home_track_id ?? [])), seen = new Set(homes.size ? (await c.all<{ id: string }>(sql`SELECT t.id FROM tracks t WHERE t.id IN ${list(homes)} AND ${seesTrack(c)}`)).map((t) => t.id) : [])
  return rows.map((r) => userOf({ ...r, home_track_id: r.home_track_id !== null && seen.has(r.home_track_id) ? r.home_track_id : null }))
}

/** Where its people have laps that rank, and in which classes, by name: what the store counts (migrations/0087_clubbed.sql), without what only those drove whom this reader does not see.
 *  The count and what is to be taken off it are one statement: between two, one of those may leave, and their track would be told for once. */
export async function boardsIn(c: Ctx, club: string): Promise<{ track: { id: string; name: string; country: string; lengthM: number }; classes: VehicleClass[] }[]> {
  type Row = { id: string; n: string; name: string; country: string; length_m: number; who: null } | { id: string; n: string; who: string }
  const all = await c.all<Row>(sql`SELECT t.id, b.n, NULL AS who, t.name, t.country, t.length_m FROM (SELECT track_id, json_group_object(vehicle_class, n) AS n FROM club_drove WHERE club_id = ${club} GROUP BY track_id) b CROSS JOIN tracks t ON t.id = b.track_id
    UNION ALL SELECT d.track_id, d.vehicle_class, m.user_id, NULL, NULL, NULL FROM ${away(c)} a CROSS JOIN club_members m ON m.club_id = ${club} AND m.user_id = a.id AND m.left_at IS NULL CROSS JOIN drove d ON d.author_id = m.user_id`)
  // Somebody shut out and blocked besides is there twice, and counts once.
  const key = (track: string, v: string): string => `${track} ${v}`, off = new Map<string, Set<string>>()
  for (const r of all) if (r.who !== null) { const k = key(r.id, r.n), who = off.get(k); if (who) who.add(r.who); else off.set(k, new Set([r.who])) }
  return all.flatMap((r) => (r.who === null ? [r] : [])).sort((a, b) => a.name.localeCompare(b.name)).flatMap((t) => {
    const n = JSON.parse(t.n) as Record<string, number>, classes = VEHICLE_CLASSES.filter((v) => (n[v] ?? 0) > (off.get(key(t.id, v))?.size ?? 0))
    return classes.length ? [{ track: { id: t.id, name: t.name, country: t.country, lengthM: t.length_m }, classes }] : []
  })
}

/** The newest laps of its people that the reader may see, and those kept by the reader from files. Each one's newest is laid out, the newest of all is taken, and that driver's next one laid in its place:
 *  a look at each of them and one more a lap, where all laps of all of them were read. (The queue of a recursive query is taken from in its ORDER BY.) */
export async function newestIn(c: Ctx, club: string, most: number): Promise<string[]> {
  const next = (who: string, older: Sql): Sql => sql`(SELECT l.rowid FROM laps l WHERE l.author_id = ${col(who)} AND ${older} AND ${seesLap(c, 'l', col('1'))} ORDER BY l.created_at DESC, l.rowid LIMIT 1)`
  type Row = { id: string; at: number }
  const [theirs, kept] = await Promise.all([
    c.all<Row>(sql`WITH RECURSIVE q(who, at, r, id) AS (
        SELECT m.user_id, n.created_at, n.rowid, n.id FROM club_members m CROSS JOIN laps n ON n.rowid = ${next('m.user_id', col('1'))}
          WHERE m.club_id = ${club} AND m.left_at IS NULL AND EXISTS (SELECT 1 FROM clubs WHERE id = ${club} AND hidden_at IS NULL) AND m.user_id NOT IN ${barred(c)}
        UNION ALL SELECT q.who, n.created_at, n.rowid, n.id FROM q CROSS JOIN laps n ON n.rowid = ${next('q.who', col('l.created_at <= q.at AND (l.created_at < q.at OR l.rowid > q.r)'))}
        ORDER BY 2 DESC LIMIT ${most}) SELECT id, at FROM q`),
    c.me ? c.all<Row>(sql`SELECT l.id, l.created_at AS at FROM laps l WHERE l.kept_by = ${c.who} AND ${seesLap(c)} ORDER BY l.created_at DESC LIMIT ${most}`) : [],
  ])
  return [...new Map([...theirs, ...kept].map((r) => [r.id, r])).values()].sort((a, b) => b.at - a.at).slice(0, most).map((r) => r.id)
}
