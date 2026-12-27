// The feed of certain people, with every filter there is, held against all of it sifted here (SRV-99): by a track, a class or the weather the database once went through everybody's laps for each of them, so each
// filter has a way in of its own now, and each way has to show the same. Sixty drivers whom one follows, for with forty and more the first pages are looked for elsewhere.
import { BASE, as, cron, done, ok, monthOld } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(JSON.stringify(a.errors)); return a.result }
const run = Date.now().toString(36).slice(-6), me = await as(`sift_a${run}`), other = await as(`sift_b${run}`), id = (await me.ask('social/me')).id, now = Date.now(), DAY = 864e5, T = (n) => `sift-${run}-${n}`, U = (n) => `u-sift${run}-${n}`
await monthOld(me, other)
const few = (n) => `WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < ${n})`
await db(`${few(4)} INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${T('t')}' || n, '${T('t')}' || n, '${T('t')}' || n, length_m, outline, 0, 1 FROM r, (SELECT length_m, outline FROM tracks LIMIT 1)`)
await db(`${few(60)} INSERT INTO users (id, handle, name, avatar_seed, created_at) SELECT '${U('')}' || n, 's' || n || '_${run}', 'Sift ' || n, 1, 1 FROM r`)
// Six laps each, at four tracks, some at one and the same moment, some for followers alone; and three of the reader's own, which are no news to them.
const lay = (from, who, n) => db(`${few(n)} INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, open_at, sectors, media_state) SELECT '${T(from)}' || n, ${who}, '${T('t')}' || (n * 7 % 4 + 1), 50 + (n * 37 % 101) / 10.0, ${now} - (n / 2) * ${DAY / 4} - 1000,
  CASE n % 3 WHEN 0 THEN 'Junior' ELSE 'Senior' END, CASE WHEN n % 5 = 0 THEN 'Wet' ELSE 'Dry' END, CASE WHEN n % 11 = 0 THEN 'followers' ELSE 'public' END, ${now} - (n / 2) * ${DAY / 4} - 1000, '[]', CASE WHEN n % 4 = 0 THEN 'ready' END FROM r`)
await lay('l', `'${U('')}' || (n % 60 + 1)`, 360); await lay('o', `'${id}'`, 3)
await db(`INSERT INTO lap_data (lap_id, trace) SELECT l.id, d.trace FROM laps l, (SELECT trace FROM lap_data LIMIT 1) d WHERE l.id LIKE '${T('')}%'`)
await db(`INSERT INTO ties (kind, by_id, to_id, at) SELECT 'follow', '${id}', id, 1 FROM users WHERE id LIKE '${U('')}%'`)
const pages = async (q) => { const out = []; let cur = null; do { const p = await me.ask('social/feed', cur, q); out.push(...p.items); cur = p.next } while (cur && out.length < 999); return out }, ids = (l) => l.map((x) => x.id).join()
const mine = { scope: 'following' }, all = await pages(mine), near = await pages({ ...mine, sort: 'pace' })
ok(`all of theirs are there once, and none of one's own (${all.length})`, all.length === 360 && new Set(all.map((l) => l.id)).size === 360)
ok('by pace the same laps, none twice, the nearest to a record first', near.length === 360 && ids([...near].sort((a, b) => (a.id < b.id ? 1 : -1))) === ids([...all].sort((a, b) => (a.id < b.id ? 1 : -1))) && near.every((l, i) => !i || (l.offRecord ?? 1e9) >= (near[i - 1].offRecord ?? 1e9)))
const since = now - 7 * DAY, filters = [['trackId', T('t2')], ['vehicleClass', 'Junior'], ['conditions', 'Wet'], ['video', true], ['since', since]], off = []
let n = 0
for (let b = 1; b < 32; b++) for (const [sort, whole] of [['newest', all], ['pace', near]]) {
  const f = Object.fromEntries(filters.filter((_, i) => b >> i & 1)), is = await pages({ ...mine, ...f, sort })
  const want = whole.filter((l) => (!f.trackId || l.track.id === f.trackId) && (!f.vehicleClass || l.vehicleClass === f.vehicleClass) && (!f.conditions || l.conditions === f.conditions) && (!f.video || l.media?.state === 'ready') && (!f.since || l.createdAt >= f.since))
  n++; if (ids(is) !== ids(want)) off.push(`${sort} ${JSON.stringify(f)}: ${is.length} for ${want.length}`)
}
if (off.length) console.log(`     ${off.slice(0, 6).join('\n     ')}`)
ok(`each of ${n} filters shows what sifting all of it does`, !off.length)
const week = await pages({ sort: 'pace', since: now - DAY, trackId: T('t2') }), days = (await pages({ sort: 'pace', since: now - DAY })).filter((l) => l.track.id === T('t2'))
ok(`everybody's of a day by pace, from the day's laps as from the track's (${week.length})`, week.length > 0 && ids(week) === ids(days))
// Whoever blocked the second of a board had its record twice on the page. (Of boards that are worked out, which the clean-up does here.)
await cron()
await db(`INSERT INTO ties (kind, by_id, to_id, at) SELECT DISTINCT 'block', '${id}', second_by, 1 FROM held WHERE track_id LIKE '${T('t')}%' AND second_by IS NOT NULL LIMIT 3`)
const then = []
for (let cur = null, i = 0; i < 80 && !(then.at(-1)?.offRecord > 0) && (cur || !i); i++) { const p = await me.ask('social/feed', cur, { sort: 'pace' }); then.push(...p.items); cur = p.next }
ok('by pace no lap stands twice for somebody with a block', new Set(then.map((l) => l.id)).size === then.length)
await db(`DELETE FROM lap_data WHERE lap_id LIKE '${T('')}%'`); await db(`DELETE FROM laps WHERE id LIKE '${T('')}%'`); await db(`DELETE FROM users WHERE id LIKE '${U('')}%'`); await db(`DELETE FROM tracks WHERE id LIKE '${T('t')}%'`)
done()
