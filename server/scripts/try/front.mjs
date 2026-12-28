// What a driver's page begins with (SRV-99; src/front.ts, src/regular.ts): read by board, and the same as from all their laps, one by one, for whoever may see more or fewer of them.
import { BASE, as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36).slice(-6), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, S = (m) => `social/${m}`, name = (x) => `fr_${x}${run}`
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql.slice(0, 200)}: ${a.errors[0].message}`); return a.result[0].results.rows }
const [me, fan, other, foe, holder] = await Promise.all(['me', 'fan', 'other', 'foe', 'holder'].map(async (x) => { const p = await as(name(x)); return Object.assign(p, { id: (await p.ask(S('me'))).id, h: name(x) }) })), nobody = await as()
const given = await sampleDrive(), l = given.trace, DAY = 864e5, now = Date.now()
const paced = (s) => { const k = s / l.t.at(-1), speed = l.speed.map((v) => v / k); return { ...l, t: l.t.map((t, i) => (i === l.t.length - 1 ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const share = (p, n, s) => p.ask(S('share'), { track: { name: `Front ${n} ${run}` }, lapTimeS: s, trace: paced(s), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
const first = []
for (const n of [1, 2, 3, 4]) first.push(await share(me, n, 60))
await share(holder, 1, 57)
await share(holder, 2, 60)
await fan.ask(S('follow'), me.h, true)

// Many more, straight into the store: of each track, class and kind some, with times and moments that often are the same.
const CLASSES = ['Senior', 'Junior', 'Rental'], KINDS = [['public', 0, 'NULL'], ['public', 0, 'NULL'], ['public', 0, 'NULL'], ['followers', 0, 'NULL'], ['private', 0, 'NULL'], ['public', 1, 'NULL'], ['public', 0, '5']]
let seed = 7
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n, rows = [], put = async (rows) => { await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors, demo, hidden_at, media_state) VALUES ${rows.join()}`); await db(`INSERT INTO lap_data (lap_id, trace) SELECT id, '${JSON.stringify(l)}' FROM laps WHERE id LIKE 'fr${run}%' AND id NOT IN (SELECT lap_id FROM lap_data)`) }
for (let i = 0; i < 240; i++) { const [v, demo, hid] = KINDS[rnd(KINDS.length)], t = first[rnd(4)].track.id; rows.push(`('fr${run}-${i}', '${me.id}', '${t}', ${rnd(15) ? (58000 + 250 * rnd(24)) / 1000 : 900 + 100 * rnd(40)}, ${now - DAY * rnd(40) - 1000}, '${CLASSES[rnd(3)]}', 'Dry', '${v}', '[20,20,20]', ${demo}, ${hid}, ${rnd(5) ? 'NULL' : "'ready'"})`) }
await put(rows)

const flat = (v) => JSON.stringify(v), near = (all) => [...all].sort((a, b) => (a.toRecordS ?? 1e3) / a.lapTimeS - (b.toRecordS ?? 1e3) / b.lapTimeS || b.createdAt - a.createdAt)[0], places = (all) => [...new Map(all.map((p) => [p.track.id, { id: p.track.id, name: p.track.name }])).values()]
async function same(who, p) {
  const all = []
  for (let next = null, n = 0; !n || next; n++) { const g = await p.ask(S('userLaps'), me.h, next, 100); all.push(...g.items); next = g.next }
  const films = all.filter((x) => x.media?.state === 'ready'), best = near(all), cover = near(films) ?? best, is = await p.ask(S('userFront'), me.h)
  const good = flat([is.best?.id ?? null, is.cover?.id ?? null, is.tracks, is.filmed]) === flat([best?.id ?? null, cover?.id ?? null, places(all), places(films)])
  ok(`${who}: as of all ${all.length} laps they see, ${films.length} of them films`, good)
  if (!good) console.log('     is ', flat([is.best?.id, is.cover?.id, is.tracks, is.filmed]), '\n     not', flat([best?.id, cover?.id, places(all), places(films)]))
}
const everybody = async (when) => { for (const [who, p] of [['themselves', me], ['a follower', fan], ['another', other], ['signed out', nobody]]) await same(`${when}${who}`, p) }
await everybody('')
await holder.ask(S('block'), other.h, true)
await same('the holder of a record is not there for them', other)
await me.ask(S('block'), foe.h, true)
ok('whoever they blocked: nobody is there', await foe.fails('not-found', S('userFront'), me.h))
await me.ask(S('block'), foe.h, false)
await foe.ask(S('block'), me.h, true)
await same('who blocked them', foe)
await db(`UPDATE laps SET visibility = 'private' WHERE author_id = '${me.id}' AND track_id = '${first[3].track.id}'`)
await db(`UPDATE laps SET lap_time_s = 56.5 WHERE id = 'fr${run}-3'`)
await everybody('changed, ')
// However many there are of any kind, a few of each are read.
await db(`WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 3999) INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors, media_state)
  SELECT 'fr${run}-many' || i, '${me.id}', '${first[0].track.id}', 61 + i % 900 / 1000.0, ${now} - i * 1000, 'Senior', 'Dry', CASE i % 4 WHEN 0 THEN 'public' WHEN 1 THEN 'followers' ELSE 'private' END, '[20,20,20]', CASE i % 2 WHEN 0 THEN 'ready' END FROM n`)
await put([`('fr${run}-last', '${me.id}', '${first[0].track.id}', 61, 1, 'Senior', 'Dry', 'public', '[20,20,20]', 0, NULL, NULL)`])
await everybody('with 4,000 more, ')
for (const [who, p] of [['themselves', me], ['a follower', fan], ['another', other]]) {
  const rows = JSON.parse((await p.go(`/api/${S('userFront')}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: me.h }) })).headers.get('x-cost')).reduce((n, x) => n + x[0], 0)
  ok(`${who}: ${rows} rows are read of 4,245 laps`, rows < 1000)
}
ok('somebody who drove nowhere', flat(await me.ask(S('userFront'), other.h)) === flat({ best: null, cover: null, tracks: [], filmed: [] }))

// ---- where they are a regular
const said = async () => (await nobody.ask('more/circle/badges', me.h)).regularAt, days = await db(`SELECT track_id, author_id, COUNT(DISTINCT CAST(created_at / 86400000 AS INTEGER)) FROM laps WHERE track_id IN (${first.map((x) => `'${x.track.id}'`).join()}) AND created_at > ${now - 90 * DAY} AND visibility = 'public' AND demo = 0 AND hidden_at IS NULL AND gone_at IS NULL AND kept_by IS NULL GROUP BY 1, 2`)
const mine = days.filter((r) => r[1] === me.id && r[2] > 1)
ok('a regular where nobody was on more days', flat(await said()) === flat(mine.map((r) => r[0]).sort()) && mine.length === 3)
const [t, , n] = mine[0], more = (k, from, much) => put(Array.from({ length: much }, (_, i) => `('fr${run}-${k}${i}', '${holder.id}', '${t}', 70, ${from - DAY * i}, 'Rental', 'Dry', 'public', '[20,20,20]', 0, NULL, NULL)`))
await more('o', now - 100 * DAY, 60)
ok('not less so by another who was there more, but long ago', (await said()).includes(t))
await more('d', now - 1000, n + 1)
ok('but by one who was on more days', !(await said()).includes(t))
await Promise.all([me, holder].map((p) => p.ask('more/account/close', p.h, true)))
done()
