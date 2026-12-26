// Names as they are looked for (migrations/0004_feeds.sql): folded by the page's own rule, a row for every word a name can be found by.
import { plain } from '../../web/src/social/maths'
import type { Ctx } from './ctx'
import { sql, Sql } from './sql'

export type Found = 'user' | 'track'
/** `ána  lópez` → `ana  lopez`, `lopez`: each beginning at which `matches` (maths.ts) says 2. */
const starts = (s: string): string[] => { const t = plain(s); return [t, ...[...t.matchAll(/ (?=[^ ])/g)].map((m) => t.slice(m.index + 1))] }
/** So many letters of a name are kept from each place in the middle of a word on (migrations/0072_lately.sql). */
const PART = 12
const parts = (s: string): string[] => { const all = [...plain(s)]; return all.flatMap((x, i) => (i && x !== ' ' && all[i - 1] !== ' ' ? [all.slice(i, i + PART).join('')] : [])) }
/** Folds what was named since the last look. What is renamed meanwhile stays waiting. False: there is more; a question folds 500 at most, the sweep the rest. */
export async function fold(c: Ctx, times = 20): Promise<boolean> {
  for (let n = 0; n < times; n++) {
    const some = await c.all<{ kind: string; id: string; name: string; other: string }>(sql`SELECT * FROM unfolded LIMIT 500`)
    if (!some.length) return true
    const was = JSON.stringify(some), rows = JSON.stringify(some.flatMap((s) => [...new Set([...starts(s.name), ...starts(s.other)])].map((text) => ({ ...s, text, whole: +(text === plain(s.name)) }))))
    const within = JSON.stringify(some.flatMap((s) => [...new Set([...parts(s.name), ...parts(s.other)])].map((text) => ({ ...s, text }))))
    // A kind at a time and by id: of a pair the index is not used, and every name there is was read.
    const drop = (table: string) => ['user', 'track'].map((kind) => sql`DELETE FROM ${new Sql(table, [])} WHERE kind = ${kind} AND id IN (SELECT id FROM ${same(was)} WHERE kind = ${kind})`)
    const same = (j: string): Sql => sql`(SELECT CAST(x.value ->> 'kind' AS TEXT) AS kind, CAST(x.value ->> 'id' AS TEXT) AS id, x.value ->> 'text' AS text, x.value ->> 'whole' AS whole FROM json_each(${j}) x JOIN unfolded u ON u.kind = x.value ->> 'kind' AND u.id = x.value ->> 'id' AND u.name = x.value ->> 'name' AND u.other = x.value ->> 'other')`
    await c.batch([...drop('finds'), ...drop('parts'), sql`INSERT OR IGNORE INTO finds (kind, text, id, whole) SELECT kind, text, id, whole FROM ${same(rows)}`, sql`INSERT OR IGNORE INTO parts (kind, text, id) SELECT kind, text, id FROM ${same(within)}`, ...drop('unfolded')])
    if (some.length < 500) return true
  }
  return false
}
/** Ids whose name (or handle, or country) has `text`: where a word begins so first, then inside a word; each by name. `may`: about `x.id`. An empty text has everybody. */
export async function find(c: Ctx, kind: Found, text: string, may: Sql, most: number): Promise<string[]> {
  const folded = await fold(c, 1)
  const w = plain(text)
  if (!w) return (await c.all<{ id: string }>(sql`SELECT x.id FROM finds x WHERE x.kind = ${kind} AND x.whole = 1 AND ${may} ORDER BY x.text LIMIT ${most}`)).map((r) => r.id)
  // Everything that begins so, no more than a thousand looked at: the order is by name, not by the word that was found.
  const named = (from: Sql) => sql`SELECT f.id FROM (${from}) f CROSS JOIN finds n INDEXED BY finds_of ON n.kind = ${kind} AND n.id = f.id AND n.whole = 1 ORDER BY n.text LIMIT ${most}`
  const first = (await c.all<{ id: string }>(named(sql`SELECT DISTINCT x.id FROM finds x WHERE x.kind = ${kind} AND x.text >= ${w} AND x.text < ${`${w}\u{10ffff}`} AND ${may} LIMIT 1000`))).map((r) => r.id)
  if (first.length >= most) return first
  // What few are called is found by its letters; what more than a thousand are, by going through the names, which is over soon.
  const key = [...w].slice(0, PART).join(''), some = folded && first.length < 1000 ? await c.all<{ id: string }>(sql`SELECT DISTINCT id FROM (SELECT id FROM parts WHERE kind = ${kind} AND text >= ${key} AND text < ${`${key}\u{10ffff}`} LIMIT 1001)`) : null
  const inside = some && some.length + first.length <= 1000 ? await c.all<{ id: string }>(named(sql`SELECT x.id FROM (SELECT value AS id FROM json_each(${JSON.stringify(some.map((r) => r.id))})) x WHERE EXISTS (SELECT 1 FROM finds g INDEXED BY finds_of WHERE g.kind = ${kind} AND g.id = x.id AND instr(g.text, ${w}) > 0) AND ${may}`)) : await c.all<{ id: string }>(named(sql`SELECT DISTINCT x.id FROM finds x WHERE x.kind = ${kind} AND instr(x.text, ${w}) > 0 AND ${may} LIMIT 1000`))
  const had = new Set(first)
  return [...first, ...inside.map((r) => r.id).filter((id) => !had.has(id))].slice(0, most)
}
