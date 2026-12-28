// A long leaderboard has its pairs worked out before anybody looks (SRV-97.2, migrations/0078_lines_due.sql): the clean-up does it, and again once a lap came; a short one is left to its first look.
import { BASE, as, cron, done, ok, sampleDrive } from '../client.mjs'

const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, run = Date.now().toString(36), DRIVERS = 45
/** Of those 0.08 s behind each other: with the first all under 2 s from it, and each but the first two with the one above. */
const OPEN = 23 + 43
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message); return a.result[0].results.rows }
const me = await as(`settled_${run}`), given = await sampleDrive(), share = (name, cls, s) => me.ask('social/share', { track: name, lapTimeS: s, trace: { ...given.trace, t: given.trace.t.map((t, i, a) => (i === a.length - 1 ? s : t)) }, vehicleClass: cls, conditions: 'Dry', caption: '', visibility: 'public' })
const S = given.lapTimeS, one = await share({ name: `Settled ${run}` }, 'Senior', S), track = one.track.id, short = (await share({ name: `Settled short ${run}` }, 'Senior', S)).track.id
const like = `u-settled${run}-%`, pairs = async () => (await db(`SELECT COUNT(*) FROM laps_between s JOIN laps a ON a.id = s.a_id WHERE a.track_id = '${track}'`))[0][0], due = async (t) => (await db(`SELECT vehicle_class FROM lines_due WHERE track_id = '${t}' ORDER BY 1`)).map((r) => r[0]).join()
await db(`WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < ${DRIVERS - 1}) INSERT INTO users (id, handle, name, created_at) SELECT 'u-settled${run}-' || i, 'se_${run}_' || i, 'Driver ' || i, 1 FROM k`)
await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, open_at, sectors) SELECT 'l' || id, id, '${track}', ROUND(${S} + 0.1 + 0.08 * CAST(substr(id, ${`u-settled${run}-`.length + 1}) AS INTEGER), 3), 1, 'Senior', 'Dry', 'public', 1, '[]' FROM users WHERE id LIKE '${like}'`)
await db(`INSERT INTO lap_data (lap_id, trace) SELECT id, (SELECT trace FROM lap_data WHERE lap_id = '${one.id}') FROM laps WHERE author_id LIKE '${like}'`)
ok('a board whose laps came waits to be looked at, and that of all classes', (await due(track)) === ',Senior' && (await pairs()) === 0)
/** Other boards may be before it, and only so much is done at a time. */
const until = async (is) => { for (let i = 0; i < 8; i++) { await cron(); if (await is()) return true } return false }
ok('the clean-up works them out, each with the first and with the one above', await until(async () => (await due(track)) === '') && (await pairs()) === OPEN)
ok('a short one is left to its first look', (await due(short)) === '')
const { items } = await me.ask('more/boards/board', track, {}, null)
ok('and the first look finds nothing left to do', items.length === DRIVERS && (await pairs()) === OPEN)
await db(`DELETE FROM users WHERE id = 'u-settled${run}-20'`)
ok('one that goes turns up its neighbours, who are beside each other now', (await due(track)) === ',Senior' && await until(async () => (await due(track)) === '') && (await pairs()) === OPEN - 2)

// Stories that are over (SRV-99): those kept in a highlight stay, and are not all gone through with every clean-up; what was taken out of one long after goes within a day.
const DAY = 864e5, id = (await me.ask('social/me')).id, story = (n, days) => db(`INSERT INTO stories (id, by_id, at, until, body) VALUES ('se-${run}-${n}', '${id}', ${Date.now() - days * DAY}, ${Date.now() - (days - 1) * DAY - 72e5}, '{"words":"x"}')`), left = async () => (await db(`SELECT substr(id, ${`se-${run}-`.length + 1}) FROM stories WHERE id LIKE 'se-${run}-%' ORDER BY id`)).join('')
await story('a', 1); await story('b', 1); await story('c', 40); await story('d', 40)
await db(`INSERT INTO highlights (id, by_id, title, stories, at) VALUES ('se-${run}', '${id}', 'Kept', '["se-${run}-b","se-${run}-c","se-${run}-d"]', 1)`)
const day = (ago) => db(`INSERT INTO upkeep (k, v, at) VALUES ('stories', '0', ${Date.now() - ago}) ON CONFLICT (k) DO UPDATE SET at = excluded.at`)
await day(36e5); await cron()
const first = await left()
await db(`UPDATE highlights SET stories = '["se-${run}-b","se-${run}-c"]' WHERE id = 'se-${run}'`); await cron()
const second = await left()
await day(25 * 36e5); await cron()
ok('a story that is over goes, one in a highlight stays, and one taken out of it long after goes with the look of the day', `${first} ${second} ${await left()}` === 'bcd bcd bc')
await me.ask('more/account/close', `settled_${run}`, true)
await db(`DELETE FROM users WHERE id LIKE '${like}'`)
done()
