// A write between any two statements of `more/circle/known` (SRV-99; src/marked.ts): no part is then kept under a mark that is good for another. Not by chance: the server's own code over a store in
// memory, where the write lands before the first statement, before the second and so on to the last, once in passing and once with that statement held back until the others are through.
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual as eq } from 'node:util'
import { build } from 'esbuild'
import { done, ok } from '../client.mjs'

const here = fileURLToPath(new URL('../..', import.meta.url)), { outputFiles } = await build({ stdin: { contents: "export { more } from './src/domains/circle'\nexport { Ctx } from './src/ctx'\nexport { userOf } from './src/dress'\nexport { rework } from './src/held'\nexport { Sql } from './src/sql'", resolveDir: here, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error',
  plugins: [{ name: 'workers', setup: (b) => { b.onResolve({ filter: /^cloudflare:/ }, () => ({ path: 'w', namespace: 'w' })); b.onLoad({ filter: /./, namespace: 'w' }, () => ({ contents: 'export class DurableObject {}' })) } }] })
const { more, Ctx, userOf, rework, Sql } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)
const db = new DatabaseSync(':memory:'), run = (q, ...a) => db.prepare(q).run(...a), held = () => { for (const s of rework(new Sql('1', []))) run(s.text, ...s.args) }
for (const f of readdirSync(`${here}migrations`).sort()) db.exec(readFileSync(`${here}migrations/${f}`, 'utf8'))
db.exec('PRAGMA foreign_keys = ON')
let before = null
const stmt = (t, a = []) => ({ bind: (...b) => stmt(t, b), all: async () => { await before?.(); return { results: db.prepare(t).all(...a).map((x) => ({ ...x })), meta: {} } } })
const known = (id, had) => { const u = db.prepare('SELECT id, handle, name, avatar_seed, bio, home_track_id, vehicle_class, kart FROM users WHERE id = ?').get(id); return more.circle.known(new Ctx({ STAGE: 'x', DB: { prepare: stmt } }, { id, user: userOf(u), staff: false }, new Request('https://x/'), { waitUntil() {} }), had) }

for (const u of ['a', 'b', 'd', 'e']) run('INSERT INTO users (id, handle, name, created_at) VALUES (?, ?, ?, 1)', u, u, u)
for (const [t, by] of [['t', 'a'], ['h', 'e']]) run("INSERT INTO tracks (id, name, name_key, length_m, outline, added_by, added_at) VALUES (?, ?, ?, 1000, '[]', ?, 1)", t, t, t, by)
const lap = (id, u, s, at, { t = 't', v = 'public', m = null } = {}) => { run("INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors, mentions) VALUES (?, ?, ?, ?, ?, 'Senior', 'Dry', ?, '[1]', ?)", id, u, t, s, at, v, m); run("INSERT INTO lap_data (lap_id, trace) VALUES (?, '{}')", id); held() }
lap('b1', 'b', 60.2, 1); lap('a1', 'a', 60, 2, { m: '[{"handle":"b","user":{"id":"b"}}]' }); lap('d1', 'd', 59, 3); lap('e1', 'e', 50, 4, { t: 'h', v: 'private' })
run("UPDATE users SET home_track_id = 'h' WHERE id = 'a'")
run("INSERT INTO ties VALUES ('follow', 'd', 'a', 1)")
const tie = (k, x, y) => run('INSERT INTO ties VALUES (?, ?, ?, 5)', k, x, y), none = (k, x, y) => run('DELETE FROM ties WHERE kind = ? AND by_id = ? AND to_id = ?', k, x, y)
/** What is written, and what puts it back. */
const WRITES = {
  'they follow somebody': [() => tie('follow', 'a', 'b'), () => none('follow', 'a', 'b')], 'one who follows them does not any more': [() => none('follow', 'd', 'a'), () => tie('follow', 'd', 'a')],
  'the holder of the record blocks them': [() => tie('block', 'b', 'a'), () => none('block', 'b', 'a')], 'one who follows is shut out': [() => run("UPDATE users SET banned_at = 1 WHERE id = 'd'"), () => run("UPDATE users SET banned_at = NULL WHERE id = 'd'")],
  'whoever is named has another name': [() => run("UPDATE users SET name = 'B2' WHERE id = 'b'"), () => run("UPDATE users SET name = 'b' WHERE id = 'b'")], 'their home track can be seen': [() => run("UPDATE laps SET visibility = 'public' WHERE id = 'e1'"), () => run("UPDATE laps SET visibility = 'private' WHERE id = 'e1'")],
  'what the lines of two laps say': [() => run("INSERT INTO laps_between VALUES ('a1', 'b1', 400), ('a1', 'd1', 400)"), () => run('DELETE FROM laps_between')],
  'a new record': [() => lap('d2', 'd', 55, 1), () => { run("DELETE FROM laps WHERE id = 'd2'"); held() }], 'a lap of theirs': [() => lap('a2', 'a', 57, 6), () => { run("DELETE FROM laps WHERE id = 'a2'"); held() }],
}
const ASKED = [{ ties: '', people: '', own: '', fresh: '' }, { people: '', ties: '' }, { ties: '' }, { own: '' }]
for (const [what, [write, back]] of Object.entries(WRITES)) {
  let bad = 0, of = 0
  for (const ask of ASKED) for (const late of [false, true]) for (const again of [false, true]) for (let n = 0, all = 1; n < all; n++) {
    db.exec('BEGIN')
    let i = 0
    before = async () => { if (i++ === n) { if (late) await new Promise((f) => setTimeout(f, 1)); write() } }
    const got = await known('a', ask)
    before = null
    all = i
    if (again) back()
    for (const p of ['ties', 'own'].filter((p) => p in ask)) {
      of++
      const next = (await known('a', { [p]: got[p].v }))[p], is = (await known('a', { [p]: '' }))[p].is
      if (!eq(next.is ?? got[p].is, is) && !bad++) console.log(`     ${p}, of ${Object.keys(ask)}, before statement ${n + 1}${late ? ', held back' : ''}${again ? ', and put back after' : ''}: has ${JSON.stringify(next.is ?? got[p].is).slice(0, 300)}\n     is ${JSON.stringify(is).slice(0, 300)}`)
    }
    db.exec('ROLLBACK')
  }
  ok(`${what}, at any moment of the question: nothing old is kept (${of} times)`, !bad && of > 100)
}
// That somebody who never held a record at the track blocked them is not to be seen by the mark.
lap('e2', 'e', 70, 9)
const v = (await known('a', { own: '' })).own.v
tie('block', 'e', 'a')
ok('a block that changes nothing of their laps leaves the mark', (await known('a', { own: v })).own.v === v)
done()
