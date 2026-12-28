// A lap of a driver whom very many follow (SRV-99): as many are told that it went past them as is worth it, and those first to whom it means most. And whoever wants none of the kind that floods them is not made to
// wait for it on every page. The followers are laid into this machine's own store, and taken out again.
import { BASE, as, done, monthOld, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36).slice(-6), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, MOST = 1000, MORE = 40
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql.slice(0, 200)}: ${a.errors[0].message}`); return a.result[0].results.rows }
const [star, few, near, far] = await Promise.all(['star', 'few', 'near', 'far'].map((x) => as(`wk_${x}_${run}`))), idOf = async (w) => (await w.ask('social/me')).id, [starId, fewId, nearId, farId] = await Promise.all([star, few, near, far].map(idOf))
await monthOld(star, few)
const g = await sampleDrive(); delete g.trace.openMs
const lap = (who, s, track) => { const k = s / g.trace.t.at(-1); return who.ask('social/share', { track, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((x) => x * k) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }) }
const T = g.lapTimeS, one = await lap(near, T + 90, { name: `Well known ${run}` }), track = { id: one.track.id }
await lap(far, T + 95, track)
// Each a tenth slower than the one before; those two are the slowest of all.
const N = MOST + MORE, cols = (await db(`SELECT name FROM pragma_table_info('laps')`)).map((r) => r[0]), set = { id: `'wk${run}-l' || i`, author_id: `'wk${run}-' || i`, lap_time_s: `${T} + 1 + i * 0.05` }
const n = `WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${N})`
await db(`INSERT INTO users (id, handle, name, avatar_seed, created_at) ${n} SELECT 'wk${run}-' || i, 'wk' || i || '_${run}', 'Follower', 1, 1 FROM s`)
await db(`INSERT INTO laps (${cols}) ${n} SELECT ${cols.map((c) => set[c] ?? `l.${c}`)} FROM s, laps l WHERE l.id = '${one.id}'`)
for (const id of [starId]) await db(`INSERT INTO ties (kind, by_id, to_id, at) ${n} SELECT 'follow', 'wk${run}-' || i, '${id}', 1 FROM s`)
await db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('rival', '${nearId}', '${starId}', 1), ('follow', '${farId}', '${starId}', 1), ('follow', '${starId}', '${farId}', 1), ('follow', '${nearId}', '${fewId}', 1), ('follow', '${farId}', '${fewId}', 1)`)
// The ten nearest want nothing of racing.
await db(`INSERT INTO kept (user_id, c, id, v, at) SELECT 'wk${run}-' || value, 'my-look', 'quiet', '{"id":"quiet","ver":1,"v":"race laps"}', 1 FROM json_each('[1,2,3,4,5,6,7,8,9,10]')`)
try {
  const told = async (id) => (await db(`SELECT user_id FROM news WHERE kind = 'rival' AND json_extract(data, '$.by') = '${id}'`)).map((r) => r[0])
  const some = await told((await lap(few, T + 0.9, track)).id)
  ok('of a driver whom two follow both are told, however far behind', some.length === 2 && some.includes(nearId) && some.includes(farId))
  const p = await lap(star, T + 0.5, track), all = await told(p.id)
  ok(`whom ${N + 2} follow, ${MOST} are told (${all.length})`, all.length === MOST)
  ok('whoever pinned them is, and whom they follow as well, though these are the furthest behind', all.includes(nearId) && all.includes(farId))
  ok('and of the others those it came past by the least', all.filter((x) => x.startsWith('wk')).every((x) => +x.split('-')[1] <= MOST - 2 + 10))
  ok('none of the places goes to who switched racing off', !all.some((x) => x.startsWith('wk') && +x.split('-')[1] <= 10))
  await star.ask('social/setVisibility', p.id, 'private')
  ok('closed again, nobody has it any more', (await told(p.id)).length === 0)

  // ---- a flood of what somebody wants none of
  const quiet = (v) => star.ask('more/kept/put', [{ c: 'my-look', id: 'quiet', v: { id: 'quiet', ver: 1, v }, at: Date.now() }]), rows = async () => { const r = await star.go('/api/social/unread', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); return [(await r.json()).value, JSON.parse(r.headers.get('x-cost')).reduce((s, x) => s + x[0], 0)] }
  await star.ask('social/setVisibility', p.id, 'public'); await star.ask('social/seen', Date.now())
  const now = Date.now() + 1000
  await db(`INSERT INTO news (user_id, kind, who_id, at, key, data) WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < 8000) SELECT '${starId}', 'like', 'wk${run}-' || (i % ${N} + 1), ${now} + i, 'like:wk${run}:' || i, json_object('lap', '${p.id}') FROM s`)
  await db(`INSERT INTO news (user_id, kind, who_id, at, key, data) VALUES ('${starId}', 'follow', '${nearId}', ${now} + 7000, 'follow:${nearId}', '{}')`)
  const loud = await rows(); await quiet('laps'); const still = await rows(); await quiet('laps who'); const none = await rows()
  ok(`likes are counted, and without them what is left: ${loud[0]}, ${still[0]}, ${none[0]}`, loud[0] === 100 && still[0] === 1 && none[0] === 0)
  ok(`and not all 8,000 are read for it on every page (${none[1]} rows)`, none[1] < 7000)
} finally {
  await db(`DELETE FROM laps WHERE id LIKE 'wk${run}-l%'`); await db(`DELETE FROM users WHERE id LIKE 'wk${run}-%'`); await db(`DELETE FROM news WHERE user_id = '${starId}'`)
}
done()
