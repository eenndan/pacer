// Names as they are looked for (migrations/0004_feeds.sql): folded by the page's own rule, a row for every word a name can be found by.
import { plain } from '../../web/src/social/maths'
import type { Ctx } from './ctx'
import { sql, type Sql } from './sql'

export type Found = 'user' | 'track'
/** `ána  lópez` → `ana  lopez`, `lopez`: each beginning at which `matches` (maths.ts) says 2. */
const starts = (s: string): string[] => { const t = plain(s); return [t, ...[...t.matchAll(/ (?=[^ ])/g)].map((m) => t.slice(m.index + 1))] }
/** Folds what was named since the last look. What is renamed meanwhile stays waiting. */
export async function fold(c: Ctx): Promise<void> {
  for (let n = 0; n < 20; n++) {
    const some = await c.all<{ kind: string; id: string; name: string; other: string }>(sql`SELECT * FROM unfolded LIMIT 500`)
    if (!some.length) return
    const was = JSON.stringify(some), rows = JSON.stringify(some.flatMap((s) => [...new Set([...starts(s.name), ...starts(s.other)])].map((text) => ({ ...s, text, whole: +(text === plain(s.name)) }))))
    const same = (j: string): Sql => sql`(SELECT x.value ->> 'kind' AS kind, x.value ->> 'id' AS id, x.value ->> 'text' AS text, x.value ->> 'whole' AS whole FROM json_each(${j}) x JOIN unfolded u ON u.kind = x.value ->> 'kind' AND u.id = x.value ->> 'id' AND u.name = x.value ->> 'name' AND u.other = x.value ->> 'other')`
    await c.batch([sql`DELETE FROM finds WHERE (kind, id) IN (SELECT kind, id FROM ${same(was)})`, sql`INSERT OR IGNORE INTO finds (kind, text, id, whole) SELECT kind, text, id, whole FROM ${same(rows)}`, sql`DELETE FROM unfolded WHERE (kind, id) IN (SELECT kind, id FROM ${same(was)})`])
    if (some.length < 500) return
  }
}
/** Ids whose name (or handle, or country) has `text`: where a word begins so first, then inside a word; each by name. `may`: about `x.id`. An empty text has everybody. */
export async function find(c: Ctx, kind: Found, text: string, may: Sql, most: number): Promise<string[]> {
  await fold(c)
  const w = plain(text)
  if (!w) return (await c.all<{ id: string }>(sql`SELECT x.id FROM finds x WHERE x.kind = ${kind} AND x.whole = 1 AND ${may} ORDER BY x.text LIMIT ${most}`)).map((r) => r.id)
  // Everything that begins so, no more than a thousand looked at: the order is by name, not by the word that was found.
  const named = (from: Sql) => sql`SELECT f.id FROM (${from}) f CROSS JOIN finds n INDEXED BY finds_of ON n.kind = ${kind} AND n.id = f.id AND n.whole = 1 ORDER BY n.text LIMIT ${most}`
  const first = (await c.all<{ id: string }>(named(sql`SELECT DISTINCT x.id FROM finds x WHERE x.kind = ${kind} AND x.text >= ${w} AND x.text < ${`${w}\u{10ffff}`} AND ${may} LIMIT 1000`))).map((r) => r.id)
  if (first.length >= most) return first
  const inside = await c.all<{ id: string }>(named(sql`SELECT DISTINCT x.id FROM finds x WHERE x.kind = ${kind} AND instr(x.text, ${w}) > 0 AND ${may} LIMIT 1000`))
  const had = new Set(first)
  return [...first, ...inside.map((r) => r.id).filter((id) => !had.has(id))].slice(0, most)
}
