// The parts of who the reader is (domains/circle.ts `known`) by a mark, so that what is still the same is not sent, and of their ties and own laps not even worked out (SRV-99; docs/research/
// many-drivers.md). Such a mark is `<key>.<digest>`: the digest is of the answer, the key of everything the answer is made of. As long as the key is still the same, so is the answer. Where
// it is another the part is worked out, and if that is the same after all only the new mark goes out. What the key is of is either read here each time or has a figure that the
// database itself draws anew with every change (migrations/0086_marked.sql). Whatever is added to an answer is added here too; scripts/try/marked.mjs changes each thing there is.
import type { Ctx } from './ctx'
import { goneFor, stepsOf } from './held'
import { unblocked } from './see'
import { list, sql, Sql } from './sql'
import { seesTrack } from './tracks'

/** After a release the same rows may make another answer, and somebody's page stays open over it: no key outlives the day. */
const DAY = 864e5
const digest = async (v: unknown, bytes: number): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)))).subarray(0, bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Whom they follow and who follows them: the ties, and those of them whom the reader does not see. That somebody else blocked them is told to nobody, so neither by a key that is another. */
async function tiesKey(c: Ctx): Promise<unknown> {
  const gone = [...await goneFor(c)], tie = (by: Sql, to: Sql) => sql`EXISTS (SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${by} AND to_id = ${to})`, me = sql`${c.who}`, them = new Sql('g.value', [])
  return Promise.all([c.one(sql`SELECT CAST(ties_turn AS TEXT) AS turn FROM users WHERE id = ${c.who}`), gone.length ? c.all(sql`SELECT g.value AS id FROM json_each(${JSON.stringify(gone)}) g WHERE ${tie(me, them)} OR ${tie(them, me)} ORDER BY 1`) : []])
}

/** Their own laps: the laps, their likes and goals by a figure; who they are; what their tracks are called and whether they see their home track; whom their captions name; and of each class at
 *  each track where they have a lap the history of its record, by which a lap has its honour and how far off it is. */
async function ownKey(c: Ctx): Promise<unknown> {
  const home = c.me!.user.homeTrackId
  const [gone, turns, sees, named, boards] = await Promise.all([goneFor(c),
    c.one(sql`SELECT CAST(own_turn AS TEXT) AS turn, (SELECT v FROM upkeep WHERE k = 'tracks') AS tracks FROM users WHERE id = ${c.who}`),
    home && c.one(sql`SELECT 1 AS "is" FROM tracks t WHERE t.id = ${home} AND ${seesTrack(c)}`),
    c.all(sql`SELECT DISTINCT u.id, u.handle, u.name FROM laps l INDEXED BY laps_naming CROSS JOIN json_each(l.mentions) m CROSS JOIN users u ON u.id = m.value ->> '$.user.id' WHERE l.author_id = ${c.who} AND l.mentions IS NOT NULL AND u.banned_at IS NULL AND ${unblocked(c, new Sql('u.id', []))} ORDER BY 1`),
    // Those that rank are counted by driver, the others have an index of their own (its very words, or it is not used).
    c.all<{ t: string; k: string; steps: string | null; booked: number }>(sql`SELECT b.t, b.k, h.steps, h.track_id IS NOT NULL AS booked FROM (SELECT track_id AS t, vehicle_class AS k FROM drove WHERE author_id = ${c.who}
      UNION SELECT l.track_id, l.vehicle_class FROM laps l INDEXED BY laps_apart_by WHERE l.author_id = ${c.who} AND (l.visibility <> 'public' OR l.kept_by IS NOT NULL OR l.demo <> 0 OR l.hidden_at IS NOT NULL)) b LEFT JOIN held h ON h.track_id = b.t AND h.vehicle_class = b.k`)])
  // Where the book as it is kept does not do for this reader every lap that ranks there may matter to them, and which of the drivers there they do not see.
  const open = boards.filter((b) => b.booked && !stepsOf(b, gone)), at = new Set(open)
  const more = open.length ? await Promise.all([
    c.all(sql`SELECT b.track_id, b.vehicle_class, CAST(b.turn AS TEXT) AS turn FROM json_each(${JSON.stringify(open.map((b) => [b.t, b.k]))}) o CROSS JOIN boards b ON b.track_id = o.value ->> 0 AND b.vehicle_class = o.value ->> 1`),
    gone.size ? c.all(sql`SELECT DISTINCT d.track_id, d.author_id FROM json_each(${JSON.stringify([...new Set(open.map((b) => b.t))])}) o CROSS JOIN drove d ON d.track_id = o.value AND d.author_id IN ${list(gone)} ORDER BY 1, 2`) : []]) : []
  return [c.me!.user, turns, sees, named, boards.map((b) => [b.t, b.k, at.has(b) ? null : b.steps]), more]
}
const KEYS: Partial<Record<string, (c: Ctx) => Promise<unknown>>> = { ties: tiesKey, own: ownKey }

/** `was`: the mark of what the page has, '' for nothing. */
export async function answered<T>(c: Ctx, part: string, was: string, work: () => Promise<T>): Promise<{ v: string; is?: T }> {
  // Before the part is worked out: what is written meanwhile makes the key too old, never the answer.
  const of = c.me && KEYS[part], key = of ? `${await digest([Math.floor(c.now / DAY), part, c.who, await of(c)], 8)}.` : ''
  if (key && was.startsWith(key)) return { v: was }
  const is = await work(), mark = await digest(is, 9)
  return mark === was.slice(was.indexOf('.') + 1) ? { v: key + mark } : { v: key + mark, is }
}
