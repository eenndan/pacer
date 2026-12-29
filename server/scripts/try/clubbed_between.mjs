// What comes between two questions of one answer, and between two lines of a migration (SRV-99): no server, the store in memory and the source itself, so that it comes exactly there and not by chance.
// Whom a reader does not see is not told of, whoever leaves, blocks or drives after any of an answer's statements; and migrations/0087_clubbed.sql counts right on a store that is full and in use.
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { done, ok } from '../client.mjs'
const here = fileURLToPath(new URL('../../', import.meta.url)), files = readdirSync(`${here}migrations`).filter((f) => f.endsWith('.sql')).sort(), sqlOf = (f) => readFileSync(`${here}migrations/${f}`, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'pacer-')), out = join(dir, 'src.mjs')
await build({ stdin: { contents: "export { boardsIn, idsIn, newestIn, peopleIn } from './src/clubbed'; export { gapsOf, regulars, versusPage } from './src/few'; export { Ctx } from './src/ctx'", resolveDir: here }, bundle: true, format: 'esm', platform: 'node', external: ['cloudflare:*'], outfile: out, logLevel: 'error' })
const S = await import(pathToFileURL(out)); rmSync(dir, { recursive: true })
const store = (to = files) => { const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = ON'); for (const f of to) db.exec(sqlOf(f)); return db }
const user = (db, ...ids) => { for (const id of ids) db.prepare('INSERT INTO users (id, handle, name, created_at) VALUES (?, ?, ?, 1)').run(id, id, id) }
const track = (db, ...ids) => { for (const id of ids) db.prepare("INSERT INTO tracks (id, name, name_key, length_m, outline, added_at) VALUES (?, ?, ?, 1, '[]', 1)").run(id, id, id) }
const lap = (db, id, who, at, s = 30, v = 'Car', seen = 'public') => { db.prepare("INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) VALUES (?, ?, ?, ?, 1, ?, 'Dry', ?, '[]')").run(id, who, at, s, v, seen) }
const joins = (db, club, ...who) => { for (const [i, w] of who.entries()) db.prepare('INSERT INTO club_members (club_id, user_id, joined_at) VALUES (?, ?, ?)').run(club, w, i) }
const clubs = (db, ...ids) => { for (const id of ids) db.prepare('INSERT INTO clubs (id, name, name_key, made_at) VALUES (?, ?, ?, 1)').run(id, id, id) }

// ---- between two questions
const start = () => { const db = store(); user(db, 'reader', 'other', 'x'); track(db, 'Open', 'Secret'); clubs(db, 'k'); joins(db, 'k', 'reader', 'other', 'x'); lap(db, 'o1', 'other', 'Open'); lap(db, 'r1', 'reader', 'Open'); lap(db, 'r2', 'reader', 'Secret'); db.exec("UPDATE laps SET visibility = 'private' WHERE id = 'r2'"); lap(db, 'x1', 'x', 'Secret'); lap(db, 'x2', 'x', 'Open', 31); return db }
const BLOCK = "INSERT INTO ties (kind, by_id, to_id, at) VALUES ('block', 'x', 'reader', 1);", RIVAL = "INSERT INTO ties (kind, by_id, to_id, at) VALUES ('rival', 'reader', 'x', 1), ('rival', 'reader', 'other', 1);"
/** The answer, with `then` done after the `n`th statement; and how many there were. */
async function asks(db, ask, n = 0, then = '') {
  let i = 0
  const DB = { prepare: (t) => ({ bind: (...a) => ({ all: async () => { const results = db.prepare(t).all(...a); if (++i === n) db.exec(then); return { results, meta: {} } }, run: async () => { const { changes } = db.prepare(t).run(...a); if (++i === n) db.exec(then); return { meta: { changes } } } }) }) }
  const is = await ask(new S.Ctx({ DB, STAGE: 'try' }, { id: 'reader', user: { id: 'reader' } }, new Request('http://x'), { waitUntil() {} }))
  return { is: JSON.stringify(is), n: i }
}
const ASKS = { 'where a club drove': (c) => S.boardsIn(c, 'k'), 'who is in it': (c) => S.peopleIn(c, 'k', 12), 'their ids': (c) => S.idsIn(c, 'k', 1000), 'its newest laps': (c) => S.newestIn(c, 'k', 600), 'who drives there most': (c) => S.regulars(c, 'Open'), rivals: (c) => S.gapsOf(c), 'the first of them': (c) => S.gapsOf(c, 4, 1), 'two side by side': async (c) => { const { total, won } = await S.versusPage(c, 'reader', 'other', null); return { total, won } } }
/** What happened first, what comes between, and what may in no answer be said. (Among rivals the name of one who was no secret when it was asked may be.) */
const COMES = [
  ['who blocked the reader leaves', BLOCK, "UPDATE club_members SET left_at = 9 WHERE user_id = 'x';", /Secret|x1|x2|"x"/],
  ['who blocked the reader takes the lap away', BLOCK, "DELETE FROM laps WHERE id = 'x1';", /Secret|x1|x2|"x"/],
  ['who blocked the reader closes their account', BLOCK, "DELETE FROM users WHERE id = 'x';", /Secret|x1|x2|"x"/],
  ['somebody blocks the reader, joins and drives', "DELETE FROM club_members WHERE user_id = 'x'; DELETE FROM laps WHERE author_id = 'x';", `${BLOCK} INSERT INTO club_members (club_id, user_id, joined_at) VALUES ('k', 'x', 0); INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) VALUES ('x9', 'x', 'Secret', 9, 9, 'Car', 'Dry', 'public', '[]'), ('x8', 'x', 'Open', 9, 9, 'Car', 'Dry', 'public', '[]');`, /Secret|x8|x9|"x"/],
  ['somebody blocks the reader and is quicker', '', `${BLOCK} INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) VALUES ('x9', 'x', 'Open', 9, 9, 'Car', 'Dry', 'public', '[]');`, /x9/],
]
for (const [what, first, then, never] of COMES) for (const [name, ask] of Object.entries(ASKS)) {
  const fresh = () => { const db = start(); if (/first|rivals/.test(name)) db.exec(RIVAL); db.exec(first); return db }, { n } = await asks(fresh(), ask), said = []
  for (let i = 1; i <= n; i++) { const { is } = await asks(fresh(), ask, i, then); if (never.test(/first|rivals/.test(name) && !first.includes('block') ? is.replaceAll('"x"', '') : is)) said.push(`${i} of ${n}: ${is}`) }
  ok(`${name}: ${what}, and nothing is said of it`, !said.length); if (said.length) console.log(`     ${said.join('\n     ')}`)
}
ok('and without a block it is there', /Secret/.test((await asks(start(), ASKS['where a club drove'])).is) && /x1/.test((await asks(start(), ASKS['its newest laps'])).is))
{
  const db = start(), many = Array.from({ length: 40 }, (_, i) => `m${String(i).padStart(2, '0')}`)
  clubs(db, 'big'); user(db, ...many, 'last'); joins(db, 'big', ...many, 'last'); for (const m of many) db.prepare("INSERT INTO ties (kind, by_id, to_id, at) VALUES ('block', ?, 'reader', 1)").run(m)
  ok('of a club whose first forty blocked the reader the next one is found', (await asks(db, (c) => S.idsIn(c, 'big', 12))).is === '["last"]')
}

// ---- between two lines of the migration, on a store that has clubs and laps
const last = files.find((f) => f.startsWith('0087')), LINES = sqlOf(last).split(/(?<=;)\n+(?=\S)(?!END)/).filter((l) => /^(?!--)\S/m.test(l)), before = files.slice(0, files.indexOf(last))
const full = () => { const db = store(before); user(db, 'a', 'b', 'c', 'd'); track(db, 'T', 'U'); clubs(db, 'k', 'l'); joins(db, 'k', 'a', 'b', 'c'); joins(db, 'l', 'a'); lap(db, 'a1', 'a', 'T'); lap(db, 'a2', 'a', 'T', 31); lap(db, 'b1', 'b', 'T'); lap(db, 'b2', 'b', 'U'); lap(db, 'c1', 'c', 'U', 30, 'Rental', 'private'); lap(db, 'd1', 'd', 'U', 30, 'Senior'); db.exec("UPDATE club_members SET left_at = 5 WHERE user_id = 'c'"); return db }
const kept = (db) => JSON.stringify(db.prepare('SELECT * FROM club_drove ORDER BY 1, 2, 3').all()), really = (db) => JSON.stringify(db.prepare('SELECT m.club_id, d.track_id, d.vehicle_class, COUNT(*) AS n FROM club_members m CROSS JOIN drove d ON d.author_id = m.user_id WHERE m.left_at IS NULL GROUP BY 1, 2, 3 ORDER BY 1, 2, 3').all())
{ const db = full(); for (const l of LINES) db.exec(l); ok('the migration counts what a full store has', kept(db) === really(db) && db.prepare('SELECT SUM(n) AS n FROM club_drove').get().n === 4) }
const DOES = {
  'somebody drives there first': (db) => lap(db, 'n1', 'a', 'U'), 'a lap is taken away': (db) => db.exec("DELETE FROM laps WHERE id = 'b1'"), 'somebody joins': (db) => joins(db, 'k', 'd'), 'somebody comes back': (db) => db.exec("UPDATE laps SET visibility = 'public' WHERE id = 'c1'; UPDATE club_members SET left_at = NULL WHERE user_id = 'c'"),
  'somebody leaves': (db) => db.exec("UPDATE club_members SET left_at = 7 WHERE user_id = 'b'"), 'an account is closed': (db) => db.exec("DELETE FROM users WHERE id = 'a'"), 'a lap comes and goes again a line later': (db, late) => (late ? db.exec("DELETE FROM laps WHERE id = 'n2'") : lap(db, 'n2', 'a', 'U', 30, 'Other')),
}
for (const [what, does] of Object.entries(DOES)) {
  let right = true
  for (let i = 0; i < LINES.length; i++) { const db = full(); for (const [k, l] of LINES.entries()) { if (k === i) does(db); if (k === i + 1) does.length > 1 && does(db, true); db.exec(l) } if (kept(db) !== really(db)) { right = false; console.log(`     before line ${i + 1} of ${LINES.length}: ${kept(db)}, not ${really(db)}`) } }
  ok(`the migration is right though ${what} at any line of it`, right)
}
done()
