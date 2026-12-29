// What an update must leave as it was (update.mjs): `lost` holds every row and value of a database against what it was, in the files; `look` asks a server for what those who use it most have there, and `worse` holds the answers of two against each other.
import { open, tables } from './state.mjs'

/** What only this server's upkeep writes is not anybody's. */
const APART = /^(_cf_|sqlite_|d1_migrations|limits$|health$|upkeep$)/, q = (x) => `"${x.replaceAll('"', '""')}"`
/** The columns that these statements change, by their table: `UPDATE` as a statement of its own, not in a trigger. */
export function changes(texts) {
  const out = {}
  for (const text of texts) for (const s of text.replace(/--.*$/gm, '').replace(/CREATE\s+(TEMP\s+)?TRIGGER[\s\S]*?\bEND\s*;/gi, '').split(';')) {
    const m = /^\s*UPDATE\s+(?:OR\s+\w+\s+)?"?(\w+)"?\s+SET\s+([\s\S]*)$/i.exec(s)
    if (!m) continue
    let set = m[2]
    const list = set[0] === '(' ? set.slice(1, set.indexOf(')')).split(',') : null
    for (let was; was !== set;) { was = set; set = set.replace(/\([^()]*\)/g, ' ') }   // what stands in brackets is what they are set to
    for (const c of list ?? [...set.split(/\b(?:FROM|WHERE)\b/i)[0].matchAll(/"?(\w+)"?\s*=/g)].map((x) => x[1])) (out[m[1]] ??= new Set()).add(c.trim())
  }
  return out
}
/** What `now` has not of what `was` had, both the paths of databases, in words; and what the migrations changed on purpose. By key, or by row where a table has none. In SQL, for a year's database is some GB. */
export function lost(was, now, texts = []) {
  const db = open(now, true), on = changes(texts), out = { rows: 0, tables: 0, gone: [], meant: [] }
  try {
    db.exec('PRAGMA cache_size = -500000; PRAGMA mmap_size = 30000000000')
    db.prepare('ATTACH ? AS was').run(`file:${encodeURI(was).replaceAll('?', '%3F').replaceAll('#', '%23')}?immutable=1`)
    const cols = (s, t) => db.prepare(`PRAGMA ${s}.table_info(${q(t)})`).all(), has = new Set(tables(now))
    // What a trigger there sets as such a change goes through is meant as well: those columns, and no other.
    for (const g of db.prepare("SELECT tbl_name AS t, sql FROM sqlite_master WHERE type = 'trigger'").all()) {
      const m = /\bUPDATE(?:\s+OF\s+([\w\s,"]+?))?\s+ON\b[\s\S]*?\bBEGIN\b([\s\S]*)\bEND\b/i.exec(g.sql), of = m?.[1]?.replaceAll('"', '').split(',').map((c) => c.trim())
      if (m && on[g.t] && (!of || of.some((c) => on[g.t].has(c)))) for (const [t, c] of Object.entries(changes([m[2]]))) on[t] = new Set([...(on[t] ?? []), ...c])
    }
    for (const { name: t } of db.prepare("SELECT name FROM was.sqlite_master WHERE type = 'table' ORDER BY name").all()) {
      if (APART.test(t)) continue
      const a = cols('was', t), n = db.prepare(`SELECT COUNT(*) AS n FROM was.${q(t)}`).get().n
      out.tables++; out.rows += n
      if (!has.has(t)) { if (n) out.gone.push(`${t}: the whole table is gone, with ${n} rows.`); continue }
      const b = new Set(cols('main', t).map((c) => c.name)), key = a.filter((c) => c.pk).map((c) => q(c.name)), at = key.length ? key : ['rowid'], stay = a.filter((c) => b.has(c.name) && !c.pk)
      for (const c of a) if (!b.has(c.name)) out.gone.push(`${t}: what stood in "${c.name}" is gone.`)
      if (!n || key.length && a.some((c) => c.pk && !b.has(c.name))) continue
      const r = db.prepare(`SELECT COALESCE(SUM(b.${at[0]} IS NULL), 0) AS gone${stay.map((c, i) => `, COALESCE(SUM(b.${at[0]} IS NOT NULL AND a.${q(c.name)} IS NOT b.${q(c.name)}), 0) AS c${i}`).join('')} FROM was.${q(t)} a LEFT JOIN main.${q(t)} b ON ${at.map((k) => `a.${k} = b.${k}`).join(' AND ')}`).get()
      if (r.gone) out.gone.push(`${t}: ${r.gone} of ${n} rows are gone.`)
      stay.forEach((c, i) => { const x = r[`c${i}`]; const meant = on[t]?.has(c.name); if (x) (meant ? out.meant : out.gone).push(meant ? `"${c.name}" in ${x} of ${t}` : `${t}: "${c.name}" says something else in ${x} of ${n} rows.`) })
    }
    return out
  } finally { db.close() }
}

/** Those who have the most there, a few by each: one with many laps may have no film, and no conversation. Chosen once, so that both servers are asked by the same. Not of the copy itself: a database that is only read has files beside it afterwards, and the copy is then not as it was saved. */
export function busiest(file, few = 3) {
  const db = open(file, true), has = new Set(tables(file)), by = (table, who, more = '1') => (has.has(table) ? db.prepare(`SELECT u.id, u.handle FROM ${table} x JOIN users u ON u.id = x.${who} WHERE u.banned_at IS NULL AND length(u.handle) BETWEEN 2 AND 20 AND NOT u.handle GLOB '*[^a-z0-9_]*' AND ${more} GROUP BY u.id ORDER BY COUNT(*) DESC, u.id LIMIT ?`).all(few) : [])
  try {
    return [...new Map([...by('laps', 'author_id', 'x.gone_at IS NULL AND x.clip_key IS NOT NULL'), ...by('messages', 'by_id'), ...by('club_members', 'user_id', 'x.left_at IS NULL'), ...by('races', 'by_id'), ...by('laps', 'author_id', 'x.gone_at IS NULL AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id)'), ...by('laps', 'author_id', 'x.gone_at IS NULL')].map((u) => [u.id, u])).values()]
  } finally { db.close() }
}
/** A server on a copy, asked as each of `busy` (those who have the most there): what they have opens, and what it says. `said`: by what was asked, what is to stay (a lap's time and speeds; its other words are held against each other by `lost`, comments, messages) or that it opens; `not`: why it
 *  does not. No mail leaves, nobody hears of it. The clean-up runs once: later it comes by itself, and here it runs beside nobody. */
export async function look(server, file, busy) {
  const base = `http://127.0.0.1:${server.port}`, out = { people: 0, laps: 0, films: 0, talks: 0, clubs: 0, races: 0, said: {}, not: {} }, db = open(file, true), all = (sql, ...a) => db.prepare(sql).all(...a), has = new Set(tables(file)), today = new Date().toISOString().slice(0, 10)
  try {
    await Promise.all(busy.map(async (u, n) => {
      let cookie = ''
      const headers = () => ({ Origin: base, 'CF-Connecting-IP': `10.7.0.${n + 1}`, ...(cookie ? { Cookie: cookie } : {}) }), key = (what) => `@${u.handle}: ${what}`
      const ask = async (what, keep, path, ...a) => {
        const r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) }), v = await r.json().catch(() => ({ error: { code: r.status, message: 'no answer that can be read' } }))
        for (const c of r.headers.getSetCookie()) if (/pacer_session=/.test(c)) cookie = c.split(';')[0]
        if (v.error) { out.not[key(what)] = `${v.error.code}: ${v.error.message}`; return null }
        out.said[key(what)] = keep ? JSON.stringify(keep(v.value)) : 'opens'
        return v.value ?? true
      }
      await ask('signing in', null, 'more/account/local', u.handle)
      const me = await ask('who they are', (v) => v?.id ?? null, 'social/me')
      // Somebody who is leaving, or was shut out: they have a page of their own, and nothing else.
      if (!me?.id) return
      out.people++
      for (const [what, path, ...a] of [['their first page', 'social/feed', null, {}], ['what is new', 'social/activity', null], ['their page', 'social/user', u.handle], ['their settings', 'social/privacy'], ['their conversations', 'community/messages/threads']]) await ask(what, null, path, ...a)
      for (const l of all('SELECT id, clip_key AS clip, poster_key AS poster, comments FROM laps WHERE author_id = ? AND gone_at IS NULL AND kept_by IS NULL ORDER BY created_at DESC LIMIT 25', u.id)) {
        if (await ask(`lap ${l.id}`, (p) => [p.lapTimeS, p.trace.t, p.trace.speed, p.media?.state ?? null], 'social/post', l.id)) out.laps++
        if (l.comments) await ask(`the comments of lap ${l.id}`, (c) => (c.items ?? c).map((x) => x.text), 'social/comments', l.id)
        for (const [what, k] of [['film', l.clip], ['picture', l.poster]]) if (k) {
          const f = await fetch(`${base}/media/${k}`, { headers: { ...headers(), Range: 'bytes=0-99' } }), got = (await f.arrayBuffer()).byteLength, on = `the ${what} of lap ${l.id}`
          if (f.status > 206 || !got) out.not[key(on)] = f.status; else { out.said[key(on)] = f.headers.get('content-range') ?? 'opens'; if (what === 'film') out.films++ }
        }
      }
      for (const { id } of all('SELECT t.id FROM thread_people p JOIN threads t ON t.id = p.thread_id WHERE p.user_id = ? AND p.left_at IS NULL ORDER BY t.last_at DESC LIMIT 10', u.id)) if (await ask(`conversation ${id}`, (m) => m.items.map((x) => x.text), 'community/messages/messages', id)) out.talks++
      for (const { id } of all('SELECT c.id FROM club_members m JOIN clubs c ON c.id = m.club_id WHERE m.user_id = ? AND m.left_at IS NULL AND c.hidden_at IS NULL LIMIT 5', u.id)) {
        if (await ask(`club ${id}`, null, 'social/club', id)) out.clubs++
        if (has.has('races')) await ask(`the race days of club ${id}`, null, 'more/races/of', id, null, today)
        for (const r of has.has('races') ? all('SELECT id FROM races WHERE club_id = ? LIMIT 5', id) : []) if (await ask(`race day ${r.id}`, null, 'more/races/at', r.id)) out.races++
      }
    }))
    await server.ask('/__scheduled?cron=*'); await new Promise((r) => setTimeout(r, 2000))
    return out
  } finally { db.close() }
}
/** What opened before and does not now, or says something else. `was`: null where the older server could not be asked; then whatever does not open is told. */
export const worse = (was, now) => [...Object.entries(now.not).filter(([k]) => !was || !(k in was.not)).map(([k, why]) => `${k} does not open (${why})`), ...Object.entries(was?.said ?? {}).filter(([k, v]) => !(k in now.not) && now.said[k] !== v).map(([k]) => `${k} is not as it was`)]
