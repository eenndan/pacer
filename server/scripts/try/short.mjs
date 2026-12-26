// Laps made short in the store (SRV-99; src/short.ts, domains/laps/shorten.ts): not before every Worker reads them; then whoever may see one has the very same answer to every question it stands
// in, a film that comes later is made short in its turn, what cannot be is left as it was, and with its lap all of it goes.
import { BASE, as, cron, done, ok, sampleDrive } from '../client.mjs'
import { mp4 } from '../files.mjs'
import { filmClockIn, filmClockShort, stepsIn, stepsShort, traceIn, traceShort } from '../../src/short.ts'

const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql.slice(0, 200)}: ${a.errors[0].message}`); return a.result.at(-1).results.rows }
const from = (n, seen = Date.now()) => db(`INSERT INTO upkeep (k, v, at) VALUES ('short', '{"from":${n},"seen":${seen}}', ${n}) ON CONFLICT (k) DO UPDATE SET v = excluded.v`)
const run = Date.now().toString(36).slice(-7), [amy, bob, eve] = await Promise.all(['a', 'b', 'e'].map((x) => as(`short_${x}_${run}`))), given = await sampleDrive(), T = given.lapTimeS
delete given.trace.openMs
const share = (who, more = {}) => who.ask('social/share', { track: { name: `Short ${run}` }, lapTimeS: T, trace: given.trace, telemetry: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const film = async (who, id, by = 0) => { const b = mp4({ s: T + 0.5 }); return who.ask('social/setMedia', id, { state: 'ready', video: await who.put(b), bytes: b.length, width: 640, height: 360, durationS: T + 0.5, fps: 30, t: given.trace.t.map((t) => Math.round((t + by) * 1e4) / 1e4) }) }
const [one, mine, plain] = [await share(amy, { video: true }), await share(amy, { visibility: 'private' }), await share(bob, { telemetry: undefined })], track = one.track.id
// Two with their lines alone, the second slower through its second half: what is worked out of two lines is asked of these.
const slow = given.trace.t.map((t, i, all) => Math.round((t + 1.5 * Math.max(0, (2 * i) / (all.length - 1) - 1)) * 1000) / 1000), two = { name: `Shorter ${run}` }
const quick = await share(amy, { track: two, telemetry: undefined }), late = await share(bob, { track: two, telemetry: undefined, lapTimeS: slow.at(-1), trace: { ...given.trace, t: slow } })
const D = 'community/duels/', duel = await amy.ask(`${D}askDuel`, { handle: `short_b_${run}`, trackId: quick.track.id, vehicleClass: 'Senior', format: 'corners', days: 3 })
await bob.ask(`${D}answerDuel`, duel.id, true)
/** What is worked out of two lines once and kept, worked out again. */
async function worked() {
  await db(`DELETE FROM corner_scores WHERE a_id IN ('${quick.id}', '${late.id}'); DELETE FROM laps_between WHERE a_id IN ('${quick.id}', '${late.id}')`)
  const ask = await bob.ask('community/reviews/askReview', { postId: late.id, vs: quick.id, ask: 'Where?', to: { anyone: true } }), { lap } = await bob.ask('social/exportPost', late.id), d = await amy.ask(`${D}duel`, duel.id)
  await bob.ask('social/recordBook', quick.track.id); await bob.ask('social/leaderboard', quick.track.id)
  return { asked: ask.corners, corners: d.corners, ms: (await db(`SELECT ms FROM laps_between WHERE a_id IN ('${quick.id}', '${late.id}')`)).join(), twin: await bob.ask('social/importPost', lap).then((x) => [x.added, x.post.id]) }
}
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
const was = await answers(), takes = async () => { const a = await (await amy.go('/api/more/account/takeOut', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json(); return JSON.stringify(a.value.laps) }, taken = await takes(), of2 = await worked()
ok('of two lines something is worked out here', of2.asked.length > 0 && of2.corners && of2.ms !== '' && of2.twin.join() === `false,${late.id}`)
await db("DELETE FROM upkeep WHERE k = 'short'")
await cron(); await cron()
ok('the first clean-ups only note that they were there', await rows() === '0,1,1,1 0,,1,1' && +(await db("SELECT v ->> 'from' FROM upkeep WHERE k = 'short'"))[0] > Date.now() - 6e4)
await from(Date.now() - 6.9 * 864e5); await cron()
ok('nor does one of the week after', await rows() === '0,1,1,1 0,,1,1')

await from(0, Date.now() - 3 * 36e5); await cron()
ok('nor where this clean-up had not come for a while, and another may have: the week begins anew', await rows() === '0,1,1,1 0,,1,1' && +(await db("SELECT v ->> 'from' FROM upkeep WHERE k = 'short'"))[0] > Date.now() - 6e4)
await from(0)
for (let n = 0; n < 200 && (await db('SELECT 1 FROM lap_data WHERE short = 0 LIMIT 1')).length; n++) await cron()
ok('a week later all three columns are short', await rows() === '1,0,0,0 1,,0,0')
async function alike() { const a = JSON.parse(await answers()), b = JSON.parse(was); a.forEach((x, i) => { if (JSON.stringify(x) !== JSON.stringify(b[i])) console.log(`     ${JSON.stringify(asked[i % asked.length])} to ${'abe'[Math.floor(i / asked.length)]}`) }); return JSON.stringify(a) === was }
ok('every answer is letter for letter what it was, to its driver, to another and to who may not see it', await alike())
const again = await worked()
ok(`and so is what is worked out of two lines (${JSON.stringify(again)})`, JSON.stringify(again) === JSON.stringify(of2))
ok('a private one is still nobody else’s', await bob.fails('not-found', 'social/telemetry', mine.id) && !Object.hasOwn(await bob.ask('more/circle/telemetries', [mine.id, plain.id]), mine.id))
ok('taken out it is numbers, as it was', (await takes()).includes('"speed":[') && await takes() === taken)
ok('one that would not come out as it went in stays long, and is not looked at again', (await db(`SELECT short, trace = '${line}' FROM lap_data WHERE lap_id = '${odd}'`))[0].join() === '1,1' && (await amy.ask('social/telemetry', odd)).x[0] === given.trace.x[0] + 0.012345)
await film(amy, one.id, 0.5)
ok('another film: its clock is there at once, long', await rows() === '0,1,0,0 1,,0,0' && (await bob.ask('social/post', one.id)).media.video.t[0] === given.trace.t[0] + 0.5)
await cron()
// While the clean-up is at them the film is another, again and again: the last one stays.
await db(`UPDATE lap_data SET short = 0 WHERE lap_id IN (SELECT lap_id FROM lap_data LIMIT 3000)`)
let by = 0.5
const going = cron()
for (let i = 0; i < 6; i++) await film(amy, one.id, (by += 0.1))
await going; await cron(); by = Math.round(by * 10) / 10
ok('and short with the next clean-up', await rows() === '1,0,0,0 1,,0,0' && (await bob.ask('social/post', one.id)).media.video.t.every((t, i) => t === Math.round((given.trace.t[i] + by) * 1e4) / 1e4))
await db(`DELETE FROM lap_clocks WHERE lap_id = '${one.id}'`); await bob.ask('social/lapClocks', track, 'Senior'); await new Promise((r) => setTimeout(r, 300))
ok('a clock that is made later has its turn too', await rows() === '0,0,0,1 1,,0,0' && await cron().then(rows) === '1,0,0,0 1,,0,0')
for (const id of [one.id, mine.id, odd]) await amy.ask('social/remove', id)
ok('with its lap all of it is gone', !(await db(`SELECT 1 FROM lap_data WHERE lap_id IN ('${one.id}', '${mine.id}', '${odd}') UNION ALL SELECT 1 FROM lap_clocks WHERE lap_id IN ('${one.id}', '${mine.id}')`)).length)
await amy.ask('social/removeAll'); await bob.ask('social/removeAll')

// ---- the writing itself
const same = (text, short, back) => { const s = short(text); return s === null ? 'long' : JSON.stringify(back(s)) === text && s.length < text.length ? 'same' : 'OTHER' }, any = (n, f) => Array.from({ length: n }, (_, i) => f(i))
ok('any clock of whole ms, however uneven, and none that is not', any(200, (k) => any(2 + k * 5, () => Math.floor(Math.random() ** 8 * (k % 3 ? 90 : 60000)))).every((v) => ['same', 'long'].includes(same(JSON.stringify(v), stepsShort, stepsIn))) && same('[0,62,61,63,60,62]', stepsShort, stepsIn) === 'same' && same('[0,0.5]', stepsShort, stepsIn) === 'long' && same('[]', stepsShort, stepsIn) === 'long' && same('[1,null]', stepsShort, stepsIn) === 'long')
ok('a film’s to a tenth of a ms', any(200, (k) => { let t = 0; return any(2 + k, () => Math.round((t += Math.random()) * 1e4) / 1e4) }).every((v) => ['same', 'long'].includes(same(JSON.stringify(v), filmClockShort, filmClockIn))) && same('[0.12345,1]', filmClockShort, filmClockIn) === 'long')
ok('a trace of another logger, with a drift and how far its time is known', same(JSON.stringify({ ...given.trace, logger: true, openMs: 12, drift: any(66, (i) => i - 30) }), traceShort, traceIn) === 'same')
ok('what cannot be read is no reason to stop', traceShort('null') === null && traceShort('{') === null && stepsShort('[1,') === null)
ok('one that is short already is left', traceShort(traceShort(JSON.stringify(given.trace))) === null && stepsShort('3 0abc') === null)
done()
