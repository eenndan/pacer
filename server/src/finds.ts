// Names as they are looked for (migrations/0004_feeds.sql): folded by the page's own rule, a row for every word a name can be found by.
import { matches, sought, spellings } from '../../web/src/social/maths'
import type { Ctx } from './ctx'
import { readOf, wrote } from './health'
import { sql, Sql } from './sql'

export type Found = 'user' | 'track'
/** `ána  lópez` → `ana  lopez`, `lopez`: each beginning at which `matches` (maths.ts) says 2. */
const starts = (s: string): string[] => spellings(s).flatMap((t) => [t, ...[...t.matchAll(/ (?=[^ ])/g)].map((m) => t.slice(m.index + 1))])
/** So many letters of a name are kept from each place in the middle of a word on (migrations/0072_lately.sql). */
const PART = 12
const parts = (s: string): string[] => spellings(s).flatMap((t) => { const all = [...t]; return all.flatMap((x, i) => (i && x !== ' ' && all[i - 1] !== ' ' ? [all.slice(i, i + PART).join('')] : [])) })
const bytes = (x: unknown): number => new TextEncoder().encode(JSON.stringify(x)).length
/** The most of one list in one statement: D1 takes two million bytes of a value, and refused a search is refused to everybody. */
const LIST = 1e6
/** Folds what was named since the last look. What is renamed meanwhile stays waiting. False: there is more; a question folds 500 at most, the sweep the rest. */
export async function fold(c: Ctx, times = 20): Promise<boolean> {
  for (let n = 0; n < times; n++) {
    const all = await c.all<{ kind: string; id: string; name: string; other: string }>(sql`SELECT * FROM unfolded LIMIT 500`), some: typeof all = [], begin: object[] = [], mid: object[] = []
    if (!all.length) return true
    // One name can be a thousand rows (a letter that stands for four words, sixty times), so it is the lists that are measured, not the names counted.
    let size = 0
    for (const s of all) {
      const at = [...new Set([...starts(s.name), ...starts(s.other)])].map((text) => ({ ...s, text, whole: +(text === sought(s.name)) })), within = [...new Set([...parts(s.name), ...parts(s.other)])].map((text) => ({ ...s, text }))
      size += Math.max(bytes(at), bytes(within))
      if (some.length && size > LIST) break
      some.push(s); begin.push(...at); mid.push(...within)
    }
    const was = JSON.stringify(some), rows = JSON.stringify(begin), within = JSON.stringify(mid)
    // A kind at a time and by id: of a pair the index is not used, and every name there is was read.
    const drop = (table: string) => ['user', 'track'].map((kind) => sql`DELETE FROM ${new Sql(table, [])} WHERE kind = ${kind} AND id IN (SELECT id FROM ${same(was)} WHERE kind = ${kind})`)
    const same = (j: string): Sql => sql`(SELECT CAST(x.value ->> 'kind' AS TEXT) AS kind, CAST(x.value ->> 'id' AS TEXT) AS id, x.value ->> 'text' AS text, x.value ->> 'whole' AS whole FROM json_each(${j}) x JOIN unfolded u ON u.kind = x.value ->> 'kind' AND u.id = x.value ->> 'id' AND u.name = x.value ->> 'name' AND u.other = x.value ->> 'other')`
    await c.batch([...drop('finds'), ...drop('parts'), sql`INSERT OR IGNORE INTO finds (kind, text, id, whole) SELECT kind, text, id, whole FROM ${same(rows)}`, sql`INSERT OR IGNORE INTO parts (kind, text, id) SELECT kind, text, id FROM ${same(within)}`, ...drop('unfolded')])
    if (some.length === all.length && all.length < 500) return true
  }
  return false
}
/** Under which name it is written down that the names were folded anew: another one with each change of the rule (`spellings`). */
const RULE = 'folded-2'
/** How often every name with a letter outside ASCII is folded anew by the rule of SRV-99: by the first search of a new Worker, and by a clean-up at least ten minutes on, for beside the
 *  first a Worker of before may still have folded some its own way. */
const AGAIN = 2, LATER = 6e5
export async function refold(c: Ctx, most = AGAIN): Promise<void> {
  const last = await readOf<number>(c, RULE), n = last?.v ?? 0
  if (n >= most || (last && c.now - last.at < LATER)) return
  const odd = (col: string) => sql`${new Sql(col, [])} GLOB ${ODD}`
  await c.batch([sql`INSERT OR REPLACE INTO unfolded SELECT 'user', id, name, handle FROM users WHERE ${odd('name')}`, sql`INSERT OR REPLACE INTO unfolded SELECT 'track', id, name, country FROM tracks WHERE ${odd('name')} OR ${odd('country')}`, wrote(RULE, n + 1, c.now)])
}
/** This Worker has looked whether the names are folded anew. */
let anew = false
/** A text with a letter the database cannot fold. */
const ODD = '*[^\u0001-~]*'
/** Out of these laps, `SELECT l.…, the newest first`, those with `text` in what is written on them, by the page's own rule (`matches`). */
export async function lapsWith(c: Ctx, text: string, may: Sql, back: number, most: number): Promise<string[]> {
  const all = spellings(text)
  if (!all[0]) return []
  // What is plain ASCII the database looks through; the rest comes here to be folded.
  const rows = await c.all<{ id: string; at: number; words: string | null }>(sql`SELECT id, created_at AS at, CASE WHEN odd THEN words END AS words FROM (SELECT x.id, x.created_at, x.words, x.words GLOB ${ODD} AS odd FROM (
      SELECT l.id, l.created_at, l.caption || char(10) || t.name || char(10) || u.name || char(10) || u.handle || char(10) || l.vehicle_class || char(10) || l.conditions AS words
      FROM (SELECT l.id, l.caption, l.track_id, l.author_id, l.vehicle_class, l.conditions, l.created_at FROM laps l WHERE ${may} ORDER BY l.created_at DESC LIMIT ${back}) l JOIN tracks t ON t.id = l.track_id JOIN users u ON u.id = l.author_id) x)
    WHERE odd OR ${all.map((w) => sql`instr(LOWER(words), ${w}) > 0`).reduce((a, b) => sql`${a} OR ${b}`)}`)
  return rows.filter((r) => r.words === null || r.words.split('\n').some((x) => matches(x, text))).sort((a, b) => b.at - a.at).slice(0, most).map((r) => r.id)
}
/** As the database compares two texts, letter by letter by its number: `<` here takes a letter outside the first 65,536 for two smaller ones. */
const letters = (a: string, b: string): number => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return (a.codePointAt(i) ?? -1) - (b.codePointAt(i) ?? -1) }
/** The names folded as far as one question goes; false: some wait. */
async function ready(c: Ctx): Promise<boolean> { if (!anew) { await refold(c, 1); anew = true } return fold(c, 1) }
interface Waits { id: string; name: string; m: number }
/** Those with `text` among the names that wait to be folded, where a search finds more than it may fold itself: whoever was named just now is found all the same (SRV-99). As in `lapsWith` the plain ones are looked through there. */
async function waits(c: Ctx, kind: Found, text: string, may: Sql): Promise<Waits[]> {
  const words = sql`x.name || char(10) || x.other`, rows = await c.all<{ id: string; name: string; other: string }>(sql`SELECT x.id, x.name, x.other FROM unfolded x WHERE x.kind = ${kind} AND ((${words}) GLOB ${ODD} OR ${spellings(text).map((w) => sql`instr(LOWER(${words}), ${w}) > 0`).reduce((a, b) => sql`${a} OR ${b}`)}) AND ${may}`)
  return rows.flatMap((r) => { const m = Math.max(matches(r.name, text), matches(r.other, text)); return m ? [{ id: r.id, name: sought(r.name), m }] : [] })
}
/** Ids whose name (or handle, or country) has `text`: where a word begins so first, then inside a word; each by name. `may`: about `x.id`. An empty text has everybody. */
export async function find(c: Ctx, kind: Found, text: string, may: Sql, most: number): Promise<string[]> {
  const folded = await ready(c), ways = spellings(text)
  if (!ways[0]) return (await c.all<{ id: string }>(sql`SELECT x.id FROM finds x WHERE x.kind = ${kind} AND x.whole = 1 AND ${may} ORDER BY x.text LIMIT ${most}`)).map((r) => r.id)
  // Its name goes with each that is found, off an index or out of the very word it was found by, and they are put in order here: sorted there, each was read three times over.
  type Named = { id: string; name: string }
  const name = sql`(SELECT n.text FROM finds n INDEXED BY finds_of WHERE n.kind = ${kind} AND n.id = x.id AND n.whole = 1)`, those = (is: Sql) => c.all<Named>(sql`SELECT DISTINCT x.id, CASE WHEN x.whole = 1 THEN x.text ELSE ${name} END AS name FROM finds x WHERE x.kind = ${kind} AND ${is} AND ${may} LIMIT 1000`)
  // A text with an umlaut is looked for both ways it is written (`spellings`), any other once.
  const each = async (f: (w: string) => Promise<Named[]>): Promise<Named[]> => { const got = await Promise.all(ways.map(f)); return ways.length === 1 ? got[0]! : [...new Map(got.flat().map((r) => [r.id, r])).values()] }
  const ordered = (all: Named[]): string[] => all.sort((a, b) => letters(a.name, b.name)).slice(0, most).map((r) => r.id)
  // Everything that begins so, no more than a thousand looked at: the order is by name, not by the word that was found.
  const more = folded ? [] : await waits(c, kind, text, may), both = (some: Named[], m: number): Named[] => { const now = more.filter((r) => r.m === m); return now.length ? [...new Map([...some, ...now].map((r) => [r.id, r])).values()] : some }
  const first = ordered(both(await each((w) => those(sql`x.text >= ${w} AND x.text < ${`${w}\u{10ffff}`}`)), 2))
  if (first.length >= most) return first
  // What few are called is found by its letters; what more than a thousand are, by going through the names, which is over soon.
  const inside = ordered(both(await each(async (w) => {
    const key = [...w].slice(0, PART).join(''), some = folded && first.length < 1000 ? await c.all<{ id: string }>(sql`SELECT DISTINCT id FROM parts WHERE kind = ${kind} AND text >= ${key} AND text < ${`${key}\u{10ffff}`} LIMIT 1001`) : null
    return some && some.length + first.length <= 1000 ? c.all<Named>(sql`SELECT x.id, ${name} AS name FROM (SELECT value AS id FROM json_each(${JSON.stringify(some.map((r) => r.id))})) x WHERE EXISTS (SELECT 1 FROM finds g INDEXED BY finds_of WHERE g.kind = ${kind} AND g.id = x.id AND instr(g.text, ${w}) > 0) AND ${may}`) : those(sql`instr(x.text, ${w}) > 0`)
  }), 1))
  const had = new Set(first)
  return [...first, ...inside.filter((id) => !had.has(id))].slice(0, most)
}
/** Some people whose name or handle has `text`, those first in whose name a word begins so: what is offered while a mention is typed. By the same words as `find`, but not all of them looked through and put in order: that is a
 *  thousand names for each letter. `may`: about `x.id`. */
export async function offered(c: Ctx, text: string, may: Sql, most: number): Promise<string[]> {
  const folded = await ready(c), ways = spellings(text), out = new Set<string>()
  // Before the others: what is folded meanwhile is there by then.
  const more = folded || !ways[0] ? [] : await waits(c, 'user', text, may)
  if (!ways[0]) return (await c.all<{ id: string }>(sql`SELECT x.id FROM finds x WHERE x.kind = 'user' AND x.whole = 1 AND ${may} ORDER BY x.text LIMIT ${most}`)).map((r) => r.id)
  for (const table of ['finds', 'parts']) for (const w of ways) if (out.size < most) {
    const key = table === 'parts' ? [...w].slice(0, PART).join('') : w
    // Of a word's middle only the first letters are kept: with more asked for, the name itself is looked at.
    const whole = key === w ? sql`1` : sql`EXISTS (SELECT 1 FROM finds g INDEXED BY finds_of WHERE g.kind = 'user' AND g.id = x.id AND instr(g.text, ${w}) > 0)`
    for (const r of await c.all<{ id: string }>(sql`SELECT DISTINCT x.id FROM ${new Sql(table, [])} x WHERE x.kind = 'user' AND x.text >= ${key} AND x.text < ${`${key}\u{10ffff}`} AND ${whole} AND ${may} ORDER BY x.text LIMIT ${most}`)) out.add(r.id)
  }
  for (const r of more.sort((a, b) => b.m - a.m).slice(0, most)) out.add(r.id)
  return [...out]
}
