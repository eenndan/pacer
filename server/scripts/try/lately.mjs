// What was shared and said at a track of late, as the store counts it (SRV-70, migrations/0072_lately.sql), against the laps and comments there are: after changes by chance behind the
// server's back, after the sweep moved the beginning on, and as Explore tells it to somebody with a block. And names found from the middle of a word.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { BASE, as, cron, done, ok } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, run = Date.now().toString(36).slice(-6), DAY = 864e5
const db = async (sql) => { const a = await (await fetch(`${at}/${(await (await fetch(at)).json()).result[0].uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`); return a.result.at(-1).results.rows }
let seed = 11
const any = (n) => { seed = (seed * 48271) % 2147483647; return seed % n }
const people = await Promise.all(['a', 'b', 'c', 'd'].map(async (x) => { const p = await as(`lately_${x}${run}`); return Object.assign(p, { me: await p.ask('social/me') }) })), [a, b] = people, now = Date.now()
const TRACKS = [`lately-${run}`, `lately-${run}-2`]
for (const id of TRACKS) await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${id}', '${id}', '${id}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
const RANKS = "l.visibility = 'public' AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0 AND l.hidden_at IS NULL"
/** Tracks where what is kept is not what counting says. */
const wrong = () => db(`SELECT t.id, k.laps, k.said, (SELECT COUNT(*) FROM laps l WHERE l.track_id = t.id AND ${RANKS} AND l.created_at >= f.at) AS n,
  (SELECT COUNT(*) FROM comments m JOIN laps l ON l.id = m.lap_id WHERE l.track_id = t.id AND ${RANKS} AND m.created_at >= f.at AND m.gone_at IS NULL AND m.hidden_at IS NULL) AS s FROM tracks t CROSS JOIN lately_from f LEFT JOIN lately k ON k.track_id = t.id WHERE COALESCE(k.laps, 0) <> n OR COALESCE(k.said, 0) <> s`)
let n = 0, good = true
const laps = [], said = [], pick = (of) => of[any(of.length)]
for (let i = 0; i < 160 && good; i++) {
  const what = laps.length < 5 ? 0 : said.length < 5 ? 1 : any(9), when = now - any(45) * DAY - 1000
  if (what === 0) { const x = `lately-${run}-${++n}`; laps.push(x); await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) VALUES ('${x}', '${pick(people).me.id}', '${pick(TRACKS)}', 50, ${when}, 'Senior', 'Dry', '${pick(['public', 'public', 'private'])}', '[20,20,20]'); INSERT INTO lap_data (lap_id, trace) SELECT '${x}', trace FROM lap_data LIMIT 1`) }
  else if (what < 5) { const x = `lately-${run}-c${++n}`; said.push(x); await db(`INSERT INTO comments (id, lap_id, author_id, text, created_at) VALUES ('${x}', '${pick(laps)}', '${pick(people).me.id}', 'x', ${when})`) }
  else if (what === 5) await db(`UPDATE comments SET ${pick(['gone_at', 'hidden_at'])} = ${pick(['1', 'NULL'])} WHERE id = '${pick(said)}'`)
  else if (what === 6) await db(`UPDATE laps SET ${pick(["visibility = 'private'", "visibility = 'public'", 'hidden_at = 1', 'hidden_at = NULL', `track_id = '${TRACKS[0]}'`, `track_id = '${TRACKS[1]}'`])} WHERE id = '${pick(laps)}'`)
  else if (what === 7) await db(`DELETE FROM comments WHERE id = '${pick(said)}'`)
  else if (any(3) === 0) { const x = pick(laps); laps.splice(laps.indexOf(x), 1); await db(`DELETE FROM laps WHERE id = '${x}'`) }
  const w = await wrong()
  good = !w.length
  for (const r of w) console.log('    ', i, what, r.join(' '))
}
ok('after each of 160 changes by chance the store says what counting says', good)
// As if nothing had been swept for ten days.
await db(`UPDATE lately_from SET at = at - ${10 * DAY}; UPDATE lately SET laps = (SELECT COUNT(*) FROM laps l WHERE l.track_id = lately.track_id AND ${RANKS} AND l.created_at >= (SELECT at FROM lately_from)),
  said = (SELECT COUNT(*) FROM comments m JOIN laps l ON l.id = m.lap_id WHERE l.track_id = lately.track_id AND ${RANKS} AND m.created_at >= (SELECT at FROM lately_from) AND m.gone_at IS NULL AND m.hidden_at IS NULL)`)
/** The tracks of Explore and how much was there of late: by the rule, out of all there is. `not`: whom this one does not see. */
const told = async (p, not = []) => {
  const own = `'${p.me?.id ?? ''}'`, no = `('${not.join("','")}')`, since = Date.now() - 30 * DAY, sees = `(l.author_id = ${own} OR (${RANKS} AND l.author_id NOT IN ${no})) AND l.gone_at IS NULL`
  const has = new Map(await db(`SELECT t.id, (SELECT COUNT(*) FROM laps l WHERE l.track_id = t.id AND ${sees} AND l.created_at >= ${since}) + (SELECT COUNT(*) FROM comments m JOIN laps l ON l.id = m.lap_id WHERE l.track_id = t.id AND ${sees} AND m.created_at >= ${since} AND m.gone_at IS NULL AND m.hidden_at IS NULL AND m.author_id NOT IN ${no}) FROM tracks t`))
  const is = (await p.ask('social/explore')).tracks.map((t) => [t.page.track.id, t.recent]), most = [...has.values()].sort((x, y) => y - x).slice(0, is.length)
  const right = is.length > 0 && is.every(([id, r]) => has.get(id) === r) && is.map(([, r]) => r).join() === most.join()
  if (!right) console.log('    ', JSON.stringify(is), most.join())
  return right
}
// An old lap of one's own that only oneself sees, with answers under a comment that was taken away: `laps.comments` says 0 there, and they count.
await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) VALUES ('lately-${run}-own', '${a.me.id}', '${TRACKS[0]}', 50, ${now - 50 * DAY}, 'Senior', 'Dry', 'private', '[20,20,20]'); INSERT INTO lap_data (lap_id, trace) SELECT 'lately-${run}-own', trace FROM lap_data LIMIT 1`)
await db(`INSERT INTO comments (id, lap_id, author_id, text, created_at, gone_at) VALUES ('lately-${run}-top', 'lately-${run}-own', '${a.me.id}', 'x', ${now - 45 * DAY}, 1)`)
await db(`INSERT INTO comments (id, lap_id, author_id, text, created_at, reply_to) SELECT 'lately-${run}-r' || value, 'lately-${run}-own', '${a.me.id}', 'x', ${now - DAY}, 'lately-${run}-top' FROM json_each('${JSON.stringify([...Array(40).keys()])}')`)
await db(`UPDATE laps SET comments = 0 WHERE id = 'lately-${run}-own'`)
ok('answers under a deleted comment count, on a lap only its driver sees', (await a.ask('social/explore')).tracks.some((t) => t.page.track.id === TRACKS[0]) && await told(a))
await a.ask('social/block', `lately_b${run}`, true)
ok('Explore, before the sweep: to somebody without a block, with one, and who is blocked', await told(people[2]) && await told(a, [b.me.id]) && await told(b, [a.me.id]))
await cron()
ok('the sweep moved the beginning on, and it still adds up', !(await wrong()).length && Date.now() - (await db('SELECT at FROM lately_from'))[0][0] < 30 * DAY + 6e4)
ok('and Explore says the same', await told(people[2]) && await told(a, [b.me.id]) && await told(b, [a.me.id]))

// Names.
const odd = `Zo\u00eb Quixot${run}l Brontosaurushalter`
await b.ask('social/updateMe', { name: odd, handle: `lately_b${run}` })
const finds = async (text) => (await people[2].ask('social/search', text)).drivers.some((u) => (u.user ?? u).id === b.me.id)
ok('found from the middle of a word, with more letters than are kept, across two words, by the handle', (await Promise.all([`uixot${run}`, 'rontosaurushalt', 'ontosaurushalter', `${run}l bront`, `ately_b${run}`, 'OË QUIX'].map(finds))).every(Boolean))
ok('and not by what only begins alike', !(await Promise.all(['ontosaurushalterx', 'ontosaurushaltz', `uixot${run}lx`].map(finds))).some(Boolean))
// More names wait than a search folds itself, as after a deploy, and others before this one's: found by the first search and offered by the first mention all the same.
const wait = async (x) => { await db(`INSERT OR REPLACE INTO unfolded SELECT 'user', '${"!"}' || value, 'Waits ' || value, 'waits' || value FROM json_each('${JSON.stringify([...Array(1700).keys()])}')`); await people[3].ask('social/updateMe', { name: x, handle: `lately_d${run}` }) }, is = people[3].me.id, there = (l) => l.some((u) => (u.user ?? u).id === is)
await wait(`Käte Wartezimmer${run}`)
const at1 = there((await people[2].ask('social/search', `kaete wartezimmer${run}`)).drivers), in1 = there((await people[2].ask('social/search', `rtezimmer${run}`)).drivers)
await wait(`Jörn Vorzimmer${run}`)
const at2 = there(await people[2].ask('social/mentionable', `vorzimmer${run}`)), left = (await db("SELECT COUNT(*) FROM unfolded WHERE id LIKE '!%'"))[0][0]
ok(`while more names wait than one search folds (${left} left), one just given is found and offered at once`, at1 && in1 && at2 && left > 0)
await db("DELETE FROM unfolded WHERE id LIKE '!%'; DELETE FROM finds WHERE id LIKE '!%'; DELETE FROM parts WHERE id LIKE '!%'")
await b.ask('social/updateMe', { name: 'Plain', handle: `lately_b${run}` })
ok('nor by a name they had', !(await finds('ontosaurushalt')))
const long = spawnSync(fileURLToPath(new URL('../../../web/node_modules/.bin/tsx', import.meta.url)), ['scripts/names_try.ts'], { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8' })
ok('however many wait to be folded, and however long: no value D1 would refuse', long.status === 0)
if (long.status) console.log(`     ${long.stdout}${long.stderr}`)
await db(`DELETE FROM laps WHERE track_id IN ('${TRACKS.join("','")}'); DELETE FROM tracks WHERE id IN ('${TRACKS.join("','")}')`)
await Promise.all(people.map((p, i) => p.ask('more/account/close', `lately_${'abcd'[i]}${run}`, true)))
ok('and nothing is left when they are gone', !(await wrong()).length && !(await db(`SELECT 1 FROM parts WHERE id = '${b.me.id}' UNION ALL SELECT 1 FROM lately WHERE track_id LIKE 'lately-${run}%'`)).length)
done()
