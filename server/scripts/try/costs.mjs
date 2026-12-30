// What an account of its first days may have, and what one person and one line may cost in a day (SRV-98, src/limit.ts). The days are filled in this machine's own store; what a flood costs in truth: scripts/flood.mjs.
import { readFileSync } from 'node:fs'
import { request } from 'node:http'
import { BASE, as, cron, done, ok, sampleDrive, unbroken } from '../client.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, DAY = 864e5, today = () => Math.floor(Date.now() / DAY), M = 1e6
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const part = () => Math.floor(Math.random() * 256), ip = `${120 + (part() % 80)}.${part()}.${part()}.${part()}`, there = (h, a = ip) => as(h && `${h}_${run}`, '', a)
const far = `8.${part()}.${part()}`
const has = async (key) => (await db(`SELECT COALESCE(SUM(n), 0) FROM limits WHERE key = '${key}|${today()}'`))[0][0], fill = (key, n) => db(`INSERT INTO limits (key, n, ends_at) VALUES ('${key}|${today()}', ${n}, ${(today() + 1) * DAY}) ON CONFLICT (key) DO UPDATE SET n = ${n}`)
const code = async (w, path, ...a) => (await w.once(path, ...a)).error?.code ?? 'ok', years = (id, days) => db(`UPDATE users SET created_at = ${Date.now()} - ${days} * ${DAY} WHERE id = '${id}'`)
await unbroken(864e5, 150)
const amy = await there('cost_a'), id = (await amy.ask('social/me')).id, given = await sampleDrive()

// ---- somebody new, on their first day: five laps, each with a film in two sizes and a picture
const jpeg = new Uint8Array(1000); jpeg.set([0xff, 0xd8, 0xff, 0xe0])
const file = (await amy.put(jpeg)).$blob
let went = 0
for (let i = 0; i < 5; i++) {
  if (!(await amy.once('social/share', { key: `cost-${run}-${i}`, track: { name: `Cost ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })).error) went++
  for (let k = 0; k < 3; k++) await amy.put(jpeg).then(() => went++, () => {})
}
await db(`INSERT INTO blobs (key, user_id, size, type, at, used_by) VALUES ('${id}/five', '${id}', ${5 * 125e6}, 'video/mp4', ${Date.now()}, 'none:x')`)
ok('five laps with films, the largest there can be, and all of their files: nothing is refused on the first day', went === 20 && !(await amy.put(jpeg).then(() => 0, (e) => e.message)))

// ---- room that grows by itself
const room = async (days) => { await years(id, days); await db(`DELETE FROM blobs WHERE key LIKE '${id}/fill%'`); let low = 0, high = 6e9; while (high - low > 1e6) { const mid = Math.floor((low + high) / 2); await db(`INSERT INTO blobs (key, user_id, size, type, at, used_by) VALUES ('${id}/fill', '${id}', ${mid}, 'video/mp4', 1, 'none:x') ON CONFLICT (key) DO UPDATE SET size = ${mid}`); if (await amy.put(jpeg).then(() => true, () => false)) low = mid; else high = mid } return Math.round((low + 5 * 125e6) / 1e8) / 10 }
await db(`DELETE FROM limits WHERE key LIKE 'blob%'`)
const rooms = [await room(0), await room(3), await room(7), await room(400)]
ok(`room for films: ${rooms.join(', ')} GB on the first day, the fourth, after a week, a year`, rooms.join() === '1,2.7,5,5')
await db(`DELETE FROM blobs WHERE key LIKE '${id}/fi%'`)

// ---- what others are told of, or have to look at
const host = await there('cost_h', `${ip}9`.slice(0, 15)), theirs = await host.ask('social/share', { track: { name: `Cost ${run}h` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
await there('cost_i', `${far}.5`)
await host.ask('social/setPrivacy', { messages: 'everyone' })
const talk = await amy.ask('community/messages/startThread', [`cost_h_${run}`]), acts = { message: [300, 3000, 'community/messages/send', talk.id, { text: 'x' }], comment: [80, 600, 'social/comment', theirs.id, 'x', 10], tie: [100, 1000, 'social/follow', `cost_h_${run}`], report: [10, 100, 'social/report', 'lap', theirs.id, 'Spam'] }
const off = []
for (const [what, [first, full, path, ...a]] of Object.entries(acts)) for (const [days, most] of [[0, first], [30, full]]) {
  await years(id, days); await fill(`${what}-day|${id}`, most - 1)
  const got = [await code(amy, path, ...a), await code(amy, path, ...(what === 'tie' ? [`cost_i_${run}`] : a))].join()
  if (what === 'tie') await db(`DELETE FROM ties WHERE by_id = '${id}'`)
  if (got !== 'ok,unavailable') off.push(`${what} on day ${days}: ${got}`)
}
if (off.length) console.log(`     ${off.join('; ')}`)
ok('messages, comments, follows and reports: fewer on the first day, all of them after a week', !off.length)
// Three clubs on the first day: one pressed for twice at once is one, and a name that is taken is none.
await years(id, 0); await db(`DELETE FROM limits WHERE key LIKE 'club%|${id}|%'`)
const club = (n, key) => code(amy, 'social/makeClub', { name: `Cost ${run} ${n}`, ...(key ? { key } : {}) }), clubs = [...await Promise.all([1, 2, 3].map(() => club('a', `club-${run}`))), await club('a'), await club('a'), await club('b'), await club('c'), await club('d')]
ok(`three clubs on the first day, whatever came to nothing beside them (${clubs.join()})`, clubs.join() === 'ok,ok,ok,taken,taken,ok,ok,unavailable')
// One statement for the hour and the day (SRV-99): what the day refuses the hour does not count, and of many at once as many get in as there is room for.
await years(id, 0); await fill(`comment-day|${id}`, 77); await db(`DELETE FROM limits WHERE key LIKE 'comment|${id}|%'`)
const atOnce = await Promise.all(Array.from({ length: 12 }, () => code(amy, 'social/comment', theirs.id, 'x', 10))), hour = (await db(`SELECT SUM(n) FROM limits WHERE key LIKE 'comment|${id}|%'`))[0][0]
ok('twelve comments at once where the day has room for three: three, and the hour counts three', atOnce.filter((x) => x === 'ok').length === 3 && hour === 3 && (await has(`comment-day|${id}`)) === 80)
const dearly = await host.go('/api/social/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: { track: { name: `Cost ${run}h` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'private' } }) }), asks = JSON.parse(dearly.headers.get('x-cost')).filter(([, , , t]) => /INTO limits|^SELECT 1 AS n WHERE NOT|^WITH t \(key, by/.test(t)).length
ok(`a shared lap asks for its limits in three statements (${asks})`, dearly.ok && asks === 3)
await years(id, 0); await fill(`share-day|${id}`, 100)
ok('laps too, and a library brought along stops there instead of trying on', (await code(amy, 'social/share', { track: { name: `Cost ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'private' })) === 'forbidden')

// ---- what questions cost
const before = await has(`cost|${id}`)
await db(`INSERT INTO users (id, handle, name, avatar_seed, created_at) WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < 12000) SELECT 'u-cost${run}-' || i, 'cs' || i || '_${run}', 'Cost', 1, 1 FROM s`)
// By chance, in steps of a quarter of a million (SRV-99.32): of so many the sum is what they cost (limit.ts: a row written as a thousand read, a request as 300), a fifth more or less; asked for until some twenty-five of them are written down, twice and half of it is far outside.
let cost = 0, read = 0
// What one may ask in a minute is not what is looked at here, and it is counted by the store's size: after a long round of tries (from some 420 MB on) these searches were too many of them.
// In a small one too, once the clean-up has folded those names: a search reads 4,400 rows then and not 30,000, and it takes 1,360 of them, where a minute has 600 dear ones and 1,200 of any kind.
const calm = () => db(`DELETE FROM limits WHERE key LIKE 'ask|${id}|%' OR key LIKE 'dear|${id}|%' OR key LIKE 'dear-line|${ip}|%'`)
while (read < 6e6 && await calm()) for (const r of await Promise.all(Array.from({ length: 8 }, () => amy.go('/api/social/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"0":"ost"}' })))) { if (!r.ok) throw new Error(`a search is ${r.status}: ${await r.text()}`); const [rows, wrote] = JSON.parse(r.headers.get('x-cost')).reduce((n, x) => [n[0] + x[0], n[1] + x[1]], [0, 0]); read += rows + 1000 * Math.min(wrote, 100) + 300 }
for (let i = 0; i < 20 && (cost = await has(`cost|${id}`) - before) < read / 2; i++) await new Promise((r) => setTimeout(r, 100))
ok(`questions that read much are counted by what they cost (${(cost / 1e6).toFixed(1)} of ${(read / 1e6).toFixed(1)} million)`, cost > read / 2 && cost < read * 2 && (await has(`cost-new|${ip}`)) >= cost && (await has(`cost-all|${ip}`)) >= cost)
await db(`DELETE FROM users WHERE id LIKE 'u-cost${run}-%'`)
await fill(`cost|${id}`, 60 * M)
const over = await amy.once('social/feed')
ok('who asked too much for a new account waits for tomorrow, and can still sign in, out and leave', over.error?.code === 'forbidden' && /tomorrow/.test(over.error.message) && (await code(amy, 'more/account/state')) === 'ok')
await years(id, 8)
ok('and after a week there is more', (await code(amy, 'social/feed')) === 'ok')

// ---- what is laid into the database
const note = (n) => young2.once('more/kept/put', [{ c: 'drafts', id: `n${n}`, v: { id: `n${n}`, x: 'y'.repeat(200_000) }, at: Date.now() }]), young2 = await there('cost_z', `${far}.3`), zid = (await young2.ask('social/me')).id
await note(1)
let laid = 0
for (let i = 0; i < 20 && !(laid = await has(`stored|${zid}`)); i++) await new Promise((r) => setTimeout(r, 100))
ok(`what is kept is counted by its bytes, for whoever keeps it and for their line (${laid})`, laid > 200_000 && laid < 230_000 && (await has(`stored-new|${far}.3`)) >= laid && (await has(`stored-all|${far}.3`)) >= laid)
await fill(`stored|${zid}`, 10 * M)
ok('ten million of them end the first day, for what is written alone', (await note(2)).error?.code === 'forbidden' && (await code(young2, 'social/feed')) === 'ok')
await years(zid, 8)
const weekOld = (await note(3)).error === undefined; await years(zid, 0); await fill(`stored|${zid}`, 0); await fill(`stored-new|${far}.3`, 60 * M)
ok('after a week there is more; and what a line’s new accounts lay in together has an end', weekOld && (await note(4)).error?.code === 'forbidden')

// Let in on their first bytes and held open until the day is over: what they bring is taken before it is laid in.
await fill(`stored-new|${far}.3`, 0); await fill(`stored|${zid}`, 0)
const slow = (n) => { let end; const body = JSON.stringify({ 0: [{ c: 'drafts', id: `h${n}`, v: { id: `h${n}`, x: 'z'.repeat(200_000) }, at: Date.now() }] }), done = new Promise((yes, no) => { const r = request(`${BASE}/api/more/kept/put`, { method: 'POST', headers: { Origin: BASE, Cookie: young2.cookie(), 'CF-Connecting-IP': `${far}.3`, 'Content-Type': 'application/json', 'Content-Length': body.length } }, (x) => { x.resume(); yes(x.statusCode) }); r.on('error', no); r.write(body.slice(0, 1000)); end = () => r.end(body.slice(1000)) }); return { done, end } }
const heldOpen = Array.from({ length: 6 }, (_, i) => slow(i))
await new Promise((r) => setTimeout(r, 1500)); await fill(`stored|${zid}`, 10 * M - 450_000)
for (const h of heldOpen) h.end()
const ends = await Promise.all(heldOpen.map((h) => h.done))
ok('six questions held open get no more in than there is room for', ends.filter((x) => x === 200).length === 2 && ends.filter((x) => x === 403).length === 4)
await fill(`stored|${zid}`, 0)
await young2.once('more/kept/put', [{ c: 'drafts', id: 'long', v: { id: 'long', x: '\u4e2d'.repeat(50_000) }, at: Date.now() }]); await new Promise((r) => setTimeout(r, 300))
const wide = await has(`stored|${zid}`)
ok(`letters of three bytes count as three (${wide})`, wide > 150_000 && wide < 170_000)

// ---- all who are on one line
const guest = await there(), old = await there('cost_o'), oid = (await old.ask('social/me')).id, young = await there('cost_y'), yid = (await young.ask('social/me')).id
await years(oid, 30); await fill(`cost-new|${ip}`, 600 * M)
const say = async () => [await code(guest, 'social/feed'), await code(young, 'social/feed'), await code(old, 'social/feed')].join()
ok('where guests and new accounts used up what one line has, guests are asked to sign in and those who are there keep a part', (await say()) === 'forbidden,ok,ok')
await fill(`cost|${yid}`, 5 * M)
ok('a small one', (await say()) === 'forbidden,forbidden,ok')
await fill(`cost-all|${ip}`, 2000 * M)
const kept = await say(); await fill(`cost|${oid}`, 20 * M)
ok('and for all together there is an end as well, with a part for each who was there before', kept === 'forbidden,forbidden,ok' && (await say()) === 'forbidden,forbidden,forbidden')
const lines = async () => new Map(await db(`SELECT key, n FROM limits WHERE key LIKE 'ask|${ip}|%' OR key LIKE 'free%|${ip}|%'`)), then = await lines()
for (let i = 0; i < 5; i++) await guest.once('social/feed')
// A row may go meanwhile: it is a minute's, and the clean-up that another file here calls takes those that are over.
const since = [...(await lines())].filter(([key, n]) => n !== then.get(key))
ok(`what is refused then writes nothing${since.length ? `: ${JSON.stringify(since)}` : ''}`, !since.length)
// Within one minute: a counter that ran out is taken away by the clean-up.
await unbroken(6e4, 15)
const often = await there('cost_n', `${far}.9`), nid = (await often.ask('social/me')).id, count = async () => (await db(`SELECT COALESCE(SUM(n), 0) FROM limits WHERE key LIKE 'ask|%' AND instr(key, '${nid}')`))[0][0], had = await count()
let wrote = 0
for (let i = 0; i < 30; i++) wrote += (await Promise.all(Array.from({ length: 10 }, () => often.go('/api/more/kept/since', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })))).reduce((n, r) => n + JSON.parse(r.headers.get('x-cost') ?? '[]').reduce((m, x) => m + x[1], 0), 0)
const counted = await count() - had
ok(`three hundred questions are counted by tens, never as more than they are, and are not a row written each (${counted}, ${wrote} written)`, counted <= 310 && counted > 200 && wrote < 60)
for (const m of [0, 1]) await db(`INSERT INTO limits (key, n, ends_at) VALUES ('ask|${nid}|${Math.floor(Date.now() / 6e4) + m}', 1200, ${Date.now() + 12e4}) ON CONFLICT (key) DO UPDATE SET n = 1200`)
ok('and past what a minute has, not one more is answered', (await Promise.all(Array.from({ length: 30 }, () => often.once('social/feed')))).every((r) => r.error))
const shot = await old.put(jpeg).then(() => 'ok', (e) => e.message)
ok('nor does a file come in, or go out', shot.includes('tomorrow') && (await old.go(`/media/${id}/x`)).status !== 200 && (await amy.go(`/media/${file}`)).status === 503)
const minute = async (key, n) => { const at = Math.floor(Date.now() / 6e4); for (const m of [at, at + 1]) await db(`INSERT INTO limits (key, n, ends_at) VALUES ('${key}|${m}', ${n}, ${(m + 1) * 6e4}) ON CONFLICT (key) DO UPDATE SET n = ${n}`) }
const goes = await code(amy, 'more/account/state'); await minute(`free|${id}`, 60)
ok('signing in and leaving go on, sixty times a minute', goes === 'ok' && (await code(amy, 'more/account/state')) === 'unavailable')
await minute(`free|${id}`, 0)
ok('another line knows nothing of it', (await code(await as(undefined, '', `${ip}8`.slice(0, 15) === ip ? '9.9.9.9' : '9.9.9.8'), 'social/feed')) === 'ok')

// ---- the dearest, so many in a minute: they hold up everybody. In this small store each counts for one of six hundred; how much more in a full one, scripts/flood.mjs shows.
const quick = await there('cost_q', `${far}.6`), qid = (await quick.ask('social/me')).id
await minute(`dear|${qid}`, 600)
const none_ = [await code(quick, 'social/recordBook'), await code(quick, 'social/explore'), await code(quick, 'social/recordBook', theirs.track.id), await code(quick, 'social/feed')].join()
await minute(`dear|${qid}`, 500)
ok('of the dearest questions there is an end in a minute, and of one track’s book and the feed none', none_ === 'unavailable,unavailable,ok,ok' && (await code(quick, 'social/recordBook')) === 'ok')
// Where one types, Search asks four questions at each rest of the letters: at a store of 20,000 drivers seven names typed in 16 s were refused, and guests after half a minute by the other count (SRV-99.35).
const here = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), REST = +/const REST = (\d+)/.exec(here('../../../web/src/social/Search.tsx'))[1], limits = here('../../src/limit.ts'), most = +/const DEAR_A_MINUTE = (\d+)/.exec(limits)[1], any = +/, ASKS = (\d+)/.exec(limits)[1]
const AT_ONCE = 4, counts = ['more/boards/found', 'social/search', 'more/boards/people', 'more/boards/drivers'].map((p) => [p, +new RegExp(`'${p}': (\\d+)`).exec(limits)?.[1]])
ok(`whoever types in Search without a rest for a whole minute is not refused, in a full store either (${counts.map((x) => x.join(' ')).join(', ')})`, REST > 0 && counts.every(([, n]) => n * (6e4 / REST) <= most) && AT_ONCE * (6e4 / REST) <= any)
const typist = await there(undefined, `${far}.77`); await minute(`ask|${far}.77`, 1100)
ok('and guests at one address have as many of any kind as somebody signed in', (await code(typist, 'social/feed')) === 'ok')
const some = await there('cost_r', `${far}.4`), sold = await there('cost_v', `${far}.4`)
await years((await sold.ask('social/me')).id, 30); await minute(`dear-line|${far}.4`, 2400)
ok('new accounts on one line have so many together, and who was there before has their own', (await code(some, 'social/recordBook')) === 'unavailable' && (await code(sold, 'social/recordBook')) === 'ok')

// ---- films and accounts from one line
await unbroken(864e5, 60)
await db(`DELETE FROM limits WHERE key LIKE 'cost%'`)
await fill(`sent-new|${ip}`, 10e9 - 500)
const own = await young.put(jpeg).then(() => 'ok', (e) => e.message)
await fill(`sent-own|${yid}`, 250e6)
ok('one line sends no more films in a day than one may, by new accounts, beside what each has for themselves', own === 'ok' && (await young.put(jpeg).then(() => 'ok', (e) => e.message)).startsWith('Your network'))
await fill(`sent-new|${ip}`, 100); await fill(`sent|${ip}`, 30e9)
ok('where the line as a whole is full, what is refused takes nothing of what its new accounts have', (await young.put(jpeg).then(() => 'ok', (e) => e.message)).startsWith('Your network') && (await has(`sent-new|${ip}`)) === 100)
await fill(`sent-new|${ip}`, 0); await fill(`sent|${ip}`, 0)
await db(`INSERT INTO blobs (key, user_id, size, type, at) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3200) SELECT '${yid}/dead' || i, '${yid}', 1, 'image/jpeg', 1 FROM n`); await cron()
ok('thousands of files that belong to nothing go in one round of the clean-up', (await db(`SELECT COUNT(*) FROM blobs WHERE key LIKE '${yid}/dead%'`))[0][0] === 0)
await db(`INSERT INTO blobs (key, user_id, size, type, at, used_by) VALUES ('${yid}/full', '${yid}', 999999500, 'video/mp4', 1, 'none:x')`)
const none = [await young.put(jpeg).then(() => 'ok', (e) => e.message)]; await db(`DELETE FROM blobs WHERE key = '${yid}/full'`); none.push(await young.put(new Uint8Array(900)).then(() => 'ok', (e) => e.message))
ok('what one has no room for, and what is no film, takes nothing of what the others there may send', none[0].startsWith('Your 1 GB are full') && none[1].startsWith("That file can't") && (await has(`sent-new|${ip}`)) === 0 && (await has(`sent|${ip}`)) === 0)
await fill(`join-up|${ip}`, 200)
const joins = await there(), mail = `cost_${run}@example.test`, of = await joins.ask('more/account/sendCode', mail), six = /\d{6}/.exec((await joins.ask('more/account/outbox', mail))[0].subject)[0], full = await joins.once('more/account/enterCode', mail, six, 'sign-in', of)
ok('nor makes accounts without end', full.error?.code === 'unavailable' && /new accounts/.test(full.error.message) && (await db(`SELECT COUNT(*) FROM users WHERE email = '${mail}'`))[0][0] === 0)
const one8 = await as(undefined, '', `${far}.8`), to8 = `line_${run}@example.test`
let got8 = 0
for (let i = 0; i < 14; i++) { await db(`UPDATE codes SET ends_at = 1 WHERE email = '${to8}'`); await db(`DELETE FROM limits WHERE key LIKE 'code-from|%'`); if ((await code(one8, 'more/account/sendCode', to8)) === 'ok') got8++ }
ok('codes that are refused take nothing of what a line may have sent', got8 === 8 && (await has(`code-line-day|${far}.8`)) === 8)
// Of IPv6 all of a /48 is one line, with three times as much: a host's customer has 65,536 networks in it.
await fill('cost-new|2001:db8:7', 600 * M)
const six1 = await as(undefined, '', '2001:db8:7:1::1'), one = await code(six1, 'social/feed'); await fill('cost-new|2001:db8:7', 1800 * M)
ok('an IPv6 host with many networks is one line', one === 'ok' && (await code(await as(undefined, '', '2001:db8:7:ffff::9'), 'social/feed')) === 'forbidden')
const min = Math.floor(Date.now() / 6e4), of6 = async () => (await db(`SELECT COUNT(*) FROM limits WHERE key LIKE 'free|2001:db8:7:%'`))[0][0]
await db(`INSERT INTO limits (key, n, ends_at) VALUES ('free-line|2001:db8:7|${min}', 300, ${Date.now() + 1e5}), ('free-line|2001:db8:7|${min + 1}', 300, ${Date.now() + 1e5}) ON CONFLICT (key) DO UPDATE SET n = 300`)
const nets = await Promise.all(['a', 'b', 'c'].map(async (x) => code(await as(undefined, '', `2001:db8:7:${x}::1`), 'more/account/state')))
ok('and leaves no row for each of them once it is refused', nets.every((x) => x === 'unavailable') && (await of6()) === 0)
await fill('code-line-day|2001:db8:7', 900); await fill('cost-new|2001:db8:7', 0)
const [six2, six3] = await Promise.all(['2001:db8:7:d::1', '2001:db8:8::1'].map((x) => as(undefined, '', x)))
ok('nor has it codes sent without end, network by network', (await code(six2, 'more/account/sendCode', `v6_${run}@example.test`)) === 'unavailable' && (await code(six3, 'more/account/sendCode', `v6_${run}@example.test`)) === 'ok')
await db(`DELETE FROM limits WHERE key LIKE '%2001:db8:7|%'`)
done()
