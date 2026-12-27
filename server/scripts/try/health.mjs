// How the server is, for staff alone (SRV-44): what it counts, that it names nobody, and what it makes of it.
import { BASE, as, done, ok, cron } from '../client.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api`, uuid = (await (await fetch(`${at}/d1/database`)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/d1/database/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql.slice(0, 200)}: ${a.errors[0].message}`); return a.result[0].results.rows }
const [boss, amy, nobody] = await Promise.all([as(`hl_boss_${run}`), as(`hl_amy_${run}`), as()]), H = 'more/staff/health'
ok('to anybody else there is no such question', JSON.stringify(await amy.raw(H)) === JSON.stringify(await amy.raw('more/staff/reports')) && await amy.fails('not-found', H) && await nobody.fails('not-found', H))
await db(`UPDATE users SET staff = 1 WHERE handle = 'hl_boss_${run}'`)
await cron()
const h = await boss.ask(H)
ok('the clean-up ran just now, and all of it', h.cron.at > Date.now() - 6e4 && h.cron.ms >= 0 && !h.cron.failed.length)
ok('what is kept, and the size of the database', h.storage.laps > 100 && h.storage.drivers > 5 && Array.isArray(h.storage.files) && h.database.bytes > 1e5 && h.database.bytes < h.database.most)
// The size a warning goes by is of what is in use (SRV-98): what was deleted leaves room in the file, which D1 does not count.
const full = `hl_full_${run}`, big = async () => (await boss.ask(H)).database.bytes, was = await big()
await db(`CREATE TABLE ${full} (v TEXT)`); await db(`WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < 3000) INSERT INTO ${full} SELECT hex(zeroblob(4000)) FROM s`)
const filled = await big(); await db(`DROP TABLE ${full}`); const emptied = await big()
ok('room that became free is not counted as full', filled - was > 2e7 && emptied - was < 4e6)
ok('the look for lost files is on its way or through', h.sweep && (h.sweep.at > 0 || h.sweep.after !== ''))
// An error: a row that cannot be read, asked for by an address with words of a visitor's in it. Seen by staff as a kind, a question and a number.
await db(`INSERT OR REPLACE INTO kept (user_id, c, id, v, at, got_at) SELECT id, 'hl', 'x', 'not json ${run}', 1, 1 FROM users WHERE handle = 'hl_amy_${run}'`)
const broke = await amy.raw('more/kept/since')
await db(`DELETE FROM kept WHERE c = 'hl' AND id = 'x'`)
await db(`INSERT INTO health (hour, kind, what, n, worst, last_at) VALUES (${Math.floor(Date.now() / 36e5)}, 'error', 'code | try ${run}', 3, 0, ${Date.now()}), (${Math.floor(Date.now() / 36e5) - 5}, 'slow', 'try ${run}', 200002, 2400, ${Date.now() - 18e6}), (${Math.floor(Date.now() / 36e5) - 30}, 'error', 'code | old ${run}', 9, 0, 1)`)
const now = await boss.ask(H), mine = now.errors.find((e) => e.what === `try ${run}`), slow = now.slow.find((e) => e.what === `try ${run}`)
ok('what breaks is counted, by the name of the question', broke.error?.code === 'unavailable' && now.errors.some((e) => e.what === 'more/kept/since' && e.kind === 'code' && e.hour > 0))
ok('errors by kind and question; those of yesterday are over', mine?.kind === 'code' && mine.n >= 3 && mine.hour >= 3 && !now.errors.some((e) => e.what === `old ${run}`))
ok('slow questions, with the slowest', slow?.n === 200002 && slow.hour === 0 && slow.worst === 2400)
ok('it says first what is wrong', now.says[0].bad && /errors? within two hours/.test(now.says.map((s) => s.line).join()))
await db(`DELETE FROM health WHERE what LIKE '%${run}'`)
await amy.go(`/api/social/amy@example.test`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
const me = await amy.ask('social/me')
ok('nobody is in what is counted', !(await db('SELECT what FROM health')).some(([w]) => /@|hl_amy/.test(w) || w.includes(me.id)) && !JSON.stringify(now).includes(me.id))
done()
