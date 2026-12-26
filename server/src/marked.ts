// The parts of who the reader is (domains/circle.ts `known`) by a mark, so that what is still the same is not sent, and of their ties and own laps not even worked out (SRV-99; docs/research/
// many-drivers.md). Such a mark is `<key>.<digest>`: the digest is of the answer, the key of everything the answer is made of. As long as the key is still the same, so is the answer. Where
// it is another the part is worked out, and if that is the same after all only the new mark goes out. What the key is of is either read here each time or has a figure that the
// database itself draws anew with every change (migrations/0086_marked.sql). Whatever is added to an answer is added here too; scripts/try/marked.mjs changes each thing there is.
import type { Ctx } from './ctx'
import { goneFor, stepsOf } from './held'
import { ranksFor, unblocked } from './see'
import { sql, Sql } from './sql'
import { seesTrack } from './tracks'

/** Raised by hand, by one, with every release in which the same rows make another answer: a field more or less in a tie, a person, a track or a lap as a list has it (dress.ts `lapsBy`, `userOf`; `found`
 *  and PARTS of domains/circle.ts), or one worked out otherwise. Else a page that was here before keeps what it has. scripts/try/marked.mjs knows the fields of each form, and fails where they are others;
 *  a figure that is worked out otherwise it cannot see. Whatever is forgotten all the same, no key outlives the day. */
const FORM = 1, DAY = 864e5
const digest = async (v: unknown, bytes: number): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)))).subarray(0, bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Whom they follow and who follows them: the ties, and those of them whom the reader does not see. That somebody else blocked them is told to nobody, so neither by a key that is another. */
async function tiesKey(c: Ctx): Promise<unknown> {
  const gone = [...await goneFor(c)], tie = (by: Sql, to: Sql) => sql`EXISTS (SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${by} AND to_id = ${to})`, me = sql`${c.who}`, them = new Sql('g.value', [])
  return Promise.all([c.one(sql`SELECT CAST(ties_turn AS TEXT) AS turn FROM users WHERE id = ${c.who}`), gone.length ? c.all(sql`SELECT g.value AS id FROM json_each(${JSON.stringify(gone)}) g WHERE ${tie(me, them)} OR ${tie(them, me)} ORDER BY 1`) : []])
}

/** Their own laps: the laps, their likes and goals by a figure; who they are; what their tracks are called and whether they see their home track; whom their captions name; and of each class at
 *  each track where they have a lap the history of its record, by which a lap has its honour and how far off it is. Finer than the answer in one thing: where somebody who once held such a record blocks
 *  them, the key is another even if no lap of theirs says anything else for it. The book of that track tells them as much. */
async function ownKey(c: Ctx): Promise<unknown> {
  const home = c.me!.user.homeTrackId
  const [gone, turns, sees, named, boards] = await Promise.all([goneFor(c),
    c.one(sql`SELECT CAST(own_turn AS TEXT) AS turn, (SELECT v FROM upkeep WHERE k = 'tracks') AS tracks FROM users WHERE id = ${c.who}`),
    home && c.one(sql`SELECT 1 AS "is" FROM tracks t WHERE t.id = ${home} AND ${seesTrack(c)}`),
    c.all(sql`SELECT DISTINCT u.id, u.handle, u.name FROM laps l INDEXED BY laps_naming CROSS JOIN json_each(l.mentions) m CROSS JOIN users u ON u.id = m.value ->> '$.user.id' WHERE l.author_id = ${c.who} AND l.mentions IS NOT NULL AND u.banned_at IS NULL AND ${unblocked(c, new Sql('u.id', []))} ORDER BY 1`),
    // Those that rank are counted by driver, the others have an index of their own (its very words, or it is not used).
    c.all<{ t: string; k: string; steps: string | null; booked: number }>(sql`SELECT b.t, b.k, h.steps, h.track_id IS NOT NULL AS booked FROM (SELECT track_id AS t, vehicle_class AS k FROM drove WHERE author_id = ${c.who}
      UNION SELECT l.track_id, l.vehicle_class FROM laps l INDEXED BY laps_apart_by WHERE l.author_id = ${c.who} AND (l.visibility <> 'public' OR l.kept_by IS NOT NULL OR l.demo <> 0 OR l.hidden_at IS NOT NULL)) b LEFT JOIN held h ON h.track_id = b.t AND h.vehicle_class = b.k`)])
  // Where the book as it is kept does not do for this reader: the history as they find it, as tracks.ts `heldNow` works it out.
  const open = boards.filter((b) => b.booked && !stepsOf(b, gone)), first = sql`ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1`, theirs = new Map<string, unknown[]>()
  if (open.length) for (const r of await c.all<{ t: string; k: string; a: string }>(sql`WITH RECURSIVE s(t, k, id) AS (SELECT o.value ->> 0, o.value ->> 1, (SELECT e.id FROM laps e WHERE e.track_id = o.value ->> 0 AND e.vehicle_class = o.value ->> 1 AND ${ranksFor(c, 'e')} ${first}) FROM json_each(${JSON.stringify(open.map((b) => [b.t, b.k]))}) o
      UNION ALL SELECT s.t, s.k, (SELECT e.id FROM laps e WHERE e.track_id = s.t AND e.vehicle_class = s.k AND ${ranksFor(c, 'e')} AND (e.created_at < l.created_at OR (e.created_at = l.created_at AND e.id < l.id)) ${first}) FROM s JOIN laps l ON l.id = s.id)
    SELECT s.t, s.k, json_array(l.id, l.author_id, l.lap_time_s, l.created_at, l.level_s, l.open_ms) AS a FROM s CROSS JOIN laps l ON l.id = s.id ORDER BY l.created_at, l.id`)) theirs.set(`${r.t} ${r.k}`, [...theirs.get(`${r.t} ${r.k}`) ?? [], JSON.parse(r.a)])
  return [c.me!.user, turns, sees, named, boards.map((b) => [b.t, b.k, stepsOf(b, gone) ?? theirs.get(`${b.t} ${b.k}`) ?? null])]
}
const KEYS: Partial<Record<string, (c: Ctx) => Promise<unknown>>> = { ties: tiesKey, own: ownKey }

/** Of each part of `had` (by name, the mark of what the page has, '' for nothing) its mark, and the part where that is another. No key is given out that may be of another moment than its answer: all are read before
 *  anything of any part is, for the parts share what they read (circled.ts `tiedTo`), and once more after it. Where that is another by then the mark goes without, and the part is worked out again next time. */
export async function answered<K extends string>(c: Ctx, had: Partial<Record<K, string>>, parts: Record<K, (c: Ctx) => Promise<unknown>>): Promise<[K, { v: string; is?: unknown }][]> {
  const asked = Object.entries(had) as [K, string][], keyOf = async (part: K): Promise<string> => { const of = c.me && KEYS[part]; return of ? `${await digest([FORM, Math.floor(c.now / DAY), part, c.who, await of(c)], 8)}.` : '' }
  const keys = await Promise.all(asked.map(([k]) => keyOf(k)))
  const all = await Promise.all(asked.map(async ([k, was], i) => (keys[i] && was.startsWith(keys[i]) ? null : [was, await parts[k](c)] as const)))
  return Promise.all(asked.map(async ([k, had], i) => {
    const got = all[i]
    if (!got) return [k, { v: had }] as [K, { v: string }]
    const [was, is] = got, mark = await digest(is, 9), v = (keys[i] && (await keyOf(k)) === keys[i] ? keys[i] : '') + mark
    return [k, mark === was.slice(was.indexOf('.') + 1) ? { v } : { v, is }] as [K, { v: string; is?: unknown }]
  }))
}
