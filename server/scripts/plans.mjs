// Which tables a statement goes through whole, by the plan of the very SQLite the server runs on: another version of it takes another way. For cost.mjs and writes.mjs, `--plans`.
import { BASE } from './client.mjs'

const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`
/** So many rows are no scan worth telling: `users_banned` and the like hold a few. */
const SMALL = new Set(['users_banned', 'users_sample', 'laps_kept', 'unfolded'])
export async function plans() {
  const id = (await (await fetch(at)).json()).result[0].uuid, found = new Map(), had = new Map()
  const ask = async (sql, params = []) => { const a = await (await fetch(`${at}/${id}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql, params }) })).json(); if (!a.result) throw new Error(`${a.errors?.[0]?.message}: ${sql.slice(0, 200)}`); return a.result[0].results.rows }
  const tables = new Set((await ask("SELECT name FROM sqlite_master WHERE type = 'table'")).map((r) => r[0]))
  const wholes = async (text) => {
    const as = new Map([...text.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+([a-z_]+)(?:\s+(?:AS\s+)?([a-z]\w*))?/g)].flatMap(([, t, a]) => [[t, t], ...(a ? [[a, t]] : [])])), out = []
    // Bound to nothing much: which way is taken does not go by the value.
    for (const [, , , detail] of await ask(`EXPLAIN QUERY PLAN ${text}`, Array((text.match(/\?/g) ?? []).length).fill(''))) {
      // `kind` or `what` alone is as good as the whole table.
      const m = /^(SCAN) (\w+)(.*)/.exec(detail) ?? /^(SEARCH) (\w+)( .*\((?:kind|what)=\?\))$/.exec(detail), t = m && as.get(m[2]), by = m && /INDEX (\w+)/.exec(m[3])?.[1]
      if (t && tables.has(t) && !SMALL.has(t) && !SMALL.has(by)) out.push(`${t}${m[3]}`)
    }
    return out
  }
  return {
    async look(name, texts) {
      for (const q of new Set(texts)) {
        if (!had.has(q)) had.set(q, await wholes(q).catch((e) => [`? ${e.message}`]))
        for (const w of had.get(q)) { const key = `${w}\n        ${q.replace(/\s+/g, ' ').slice(0, 170)}`; found.set(key, (found.get(key) ?? new Set()).add(name)) }
      }
    },
    say() { for (const [t, names] of [...found].sort()) console.log(`WHOLE ${t}\n        ${[...names].slice(0, 5).join('; ')}`) },
  }
}
