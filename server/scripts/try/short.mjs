// Laps made short in the store (SRV-99; src/short.ts, domains/laps/shorten.ts): not before every Worker reads them; then whoever may see one has the very same answer to every question it stands
// in, a film that comes later is made short in its turn, what cannot be is left as it was, and with its lap all of it goes.
import { BASE, as, cron, done, ok, sampleDrive } from '../client.mjs'
import { mp4 } from '../files.mjs'
import { filmClockIn, filmClockShort, stepsIn, stepsShort, traceIn, traceShort } from '../../src/short.ts'

const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql.slice(0, 200)}: ${a.errors[0].message}`); return a.result.at(-1).results.rows }
const from = (n) => db(`INSERT INTO upkeep (k, v, at) VALUES ('short', '{"from":${n}}', ${n}) ON CONFLICT (k) DO UPDATE SET v = excluded.v`)
const run = Date.now().toString(36).slice(-7), [amy, bob, eve] = await Promise.all(['a', 'b', 'e'].map((x) => as(`short_${x}_${run}`))), given = await sampleDrive(), T = given.lapTimeS
delete given.trace.openMs
const share = (who, more = {}) => who.ask('social/share', { track: { name: `Short ${run}` }, lapTimeS: T, trace: given.trace, telemetry: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const film = async (who, id, by = 0) => { const b = mp4({ s: T + 0.5 }); return who.ask('social/setMedia', id, { state: 'ready', video: await who.put(b), bytes: b.length, width: 640, height: 360, durationS: T + 0.5, fps: 30, t: given.trace.t.map((t) => Math.round((t + by) * 1e4) / 1e4) }) }
const [one, mine, plain] = [await share(amy, { video: true }), await share(amy, { visibility: 'private' }), await share(bob, { telemetry: undefined })], track = one.track.id
await film(amy, one.id, 0.0123)
await bob.ask('social/comment', one.id, 'Here', 20)

// One that cannot: more digits than a lap keeps. And one that no longer has them all.
const odd = `short-${run}`, line = JSON.stringify({ ...given.trace, x: given.trace.x.map((v) => v + 0.012345) })
await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) SELECT '${odd}', author_id, track_id, lap_time_s + 1, created_at, vehicle_class, conditions, 'private', sectors FROM laps WHERE id = '${mine.id}'; INSERT INTO lap_data (lap_id, trace) VALUES ('${odd}', '${line}')`)

/** Every question a line, a clock or a film's clock is in, as each reads it. */
const asked = [['social/post', one.id], ['social/post', mine.id], ['social/post', plain.id], ['social/telemetry', plain.id], ['more/circle/telemetries', [one.id, mine.id, plain.id]], ['more/circle/lapsOf', [one.id, mine.id, plain.id]], ['social/lapClocks', track, 'Senior'], ['social/leaderboard', track], ['social/trackLaps', track], ['social/myLaps', track], ['social/exportPost', one.id],
  ['more/boards/art', [track]], ['social/recordBook', track], ['community/places/gistAt', one.id]]
const answers = async () => JSON.stringify(await Promise.all([amy, bob, eve].flatMap((who) => asked.map(([p, ...a]) => who.raw(p, ...a))))), rows = async () => (await db(`SELECT d.short, substr(d.clip_t, 1, 1) = '[', instr(d.trace, '"speed":[') > 0, substr(k.steps, 1, 1) = '[' FROM lap_data d LEFT JOIN lap_clocks k ON k.lap_id = d.lap_id WHERE d.lap_id IN ('${one.id}', '${mine.id}') ORDER BY d.lap_id = '${mine.id}'`)).join(' ')
await answers()   // clocks not kept yet are now
await new Promise((r) => setTimeout(r, 300))
const was = await answers(), takes = async () => { const a = await (await amy.go('/api/more/account/takeOut', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json(); return JSON.stringify(a.value.laps) }, taken = await takes()
await db("DELETE FROM upkeep WHERE k = 'short'")
await cron(); await cron()
ok('the first clean-ups only note that they were there', await rows() === '0,1,1,1 0,,1,1' && +(await db("SELECT v ->> 'from' FROM upkeep WHERE k = 'short'"))[0] > Date.now() - 6e4)
await from(Date.now() - 6.9 * 864e5); await cron()
ok('nor does one of the week after', await rows() === '0,1,1,1 0,,1,1')

await from(0)
for (let n = 0; n < 200 && (await db('SELECT 1 FROM lap_data WHERE short = 0 LIMIT 1')).length; n++) await cron()
ok('a week later all three columns are short', await rows() === '1,0,0,0 1,,0,0')
async function alike() { const a = JSON.parse(await answers()), b = JSON.parse(was); a.forEach((x, i) => { if (JSON.stringify(x) !== JSON.stringify(b[i])) console.log(`     ${JSON.stringify(asked[i % asked.length])} to ${'abe'[Math.floor(i / asked.length)]}`) }); return JSON.stringify(a) === was }
ok('every answer is letter for letter what it was, to its driver, to another and to who may not see it', await alike())
ok('a private one is still nobody else’s', await bob.fails('not-found', 'social/telemetry', mine.id) && !Object.hasOwn(await bob.ask('more/circle/telemetries', [mine.id, plain.id]), mine.id))
ok('taken out it is numbers, as it was', (await takes()).includes('"speed":[') && await takes() === taken)
ok('one that would not come out as it went in stays long, and is not looked at again', (await db(`SELECT short, trace = '${line}' FROM lap_data WHERE lap_id = '${odd}'`))[0].join() === '1,1' && (await amy.ask('social/telemetry', odd)).x[0] === given.trace.x[0] + 0.012345)
await film(amy, one.id, 0.5)
ok('another film: its clock is there at once, long', await rows() === '0,1,0,0 1,,0,0' && (await bob.ask('social/post', one.id)).media.video.t[0] === given.trace.t[0] + 0.5)
await cron()
ok('and short with the next clean-up', await rows() === '1,0,0,0 1,,0,0' && (await bob.ask('social/post', one.id)).media.video.t.every((t, i) => t === Math.round((given.trace.t[i] + 0.5) * 1e4) / 1e4))
await db(`DELETE FROM lap_clocks WHERE lap_id = '${one.id}'`); await bob.ask('social/lapClocks', track, 'Senior'); await new Promise((r) => setTimeout(r, 300))
ok('a clock that is made later has its turn too', await rows() === '0,0,0,1 1,,0,0' && await cron().then(rows) === '1,0,0,0 1,,0,0')
for (const id of [one.id, mine.id, odd]) await amy.ask('social/remove', id)
ok('with its lap all of it is gone', !(await db(`SELECT 1 FROM lap_data WHERE lap_id IN ('${one.id}', '${mine.id}', '${odd}') UNION ALL SELECT 1 FROM lap_clocks WHERE lap_id IN ('${one.id}', '${mine.id}')`)).length)
await bob.ask('social/removeAll')

// ---- the writing itself
const same = (text, short, back) => { const s = short(text); return s === null ? 'long' : JSON.stringify(back(s)) === text && s.length < text.length ? 'same' : 'OTHER' }, any = (n, f) => Array.from({ length: n }, (_, i) => f(i))
ok('any clock of whole ms, however uneven, and none that is not', any(200, (k) => any(2 + k * 5, () => Math.floor(Math.random() ** 8 * (k % 3 ? 90 : 60000)))).every((v) => ['same', 'long'].includes(same(JSON.stringify(v), stepsShort, stepsIn))) && same('[0,62,61,63,60,62]', stepsShort, stepsIn) === 'same' && same('[0,0.5]', stepsShort, stepsIn) === 'long' && same('[]', stepsShort, stepsIn) === 'long' && same('[1,null]', stepsShort, stepsIn) === 'long')
ok('a film’s to a tenth of a ms', any(200, (k) => { let t = 0; return any(2 + k, () => Math.round((t += Math.random()) * 1e4) / 1e4) }).every((v) => ['same', 'long'].includes(same(JSON.stringify(v), filmClockShort, filmClockIn))) && same('[0.12345,1]', filmClockShort, filmClockIn) === 'long')
ok('a trace of another logger, with a drift and how far its time is known', same(JSON.stringify({ ...given.trace, logger: true, openMs: 12, drift: any(66, (i) => i - 30) }), traceShort, traceIn) === 'same')
ok('one that is short already is left', traceShort(traceShort(JSON.stringify(given.trace))) === null && stepsShort('3 0abc') === null)
done()
