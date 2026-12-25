// What the review (SRV-12) left to be decided and then was: somebody shut out by staff, passkeys, a group that was left, a long leaderboard, five gigabytes.
import { request } from 'node:http'
import { BASE, as, done, ok } from '../client.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api`, uuid = (await (await fetch(`${at}/d1/database`)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/d1/database/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql.slice(0, 200)}: ${a.errors[0].message}`); return a.result[0].results.rows }
const A = 'more/account/', M = 'community/messages/', h = ['bad', 'boss', 'bob', 'cat'].map((x) => `sh_${x}_${run}`), [bad, boss, bob, cat] = await Promise.all(h.map((x) => as(x))), id = (await bad.ask('social/me')).id
await db(`UPDATE users SET staff = 1 WHERE handle = '${h[1]}'`)
const given = (await bob.ask('social/feed')).items.find((p) => !p.trace.logger), mail = `sh_${run}@example.test`
const enter = async (who) => { const of = await who.ask(`${A}sendCode`, mail); return who.ask(`${A}enterCode`, mail, /\d{6}/.exec((await who.ask(`${A}outbox`, mail))[0].subject)[0], 'sign-in', of) }
await db(`UPDATE users SET email = '${mail}' WHERE id = '${id}'`)
const lap = await bad.ask('social/share', { track: { name: `Shut ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: `words${run}`, visibility: 'public' })

// ---- a passkey is taken away by who showed just now who they are
await db(`INSERT INTO passkeys (id, user_id, public_key, name, made_at) VALUES ('k-${run}', '${id}', 'x', 'Old phone', 1)`)
await db(`UPDATE sessions SET made_at = made_at - 660000 WHERE user_id = '${id}'`)
ok('a passkey is not taken away from an open computer', await bad.fails('forbidden', `${A}removePasskey`, `k-${run}`) && (await bad.ask(`${A}passkeys`)).length === 1)
await enter(bad)
ok('but by who has just shown who they are', (await bad.ask(`${A}removePasskey`, `k-${run}`)).length === 0)

// ---- shut out
await db(`UPDATE sessions SET made_at = made_at - 660000 WHERE user_id = '${id}'`)
await boss.ask('more/staff/ban', h[0])
const st = await bad.ask(`${A}state`)
ok('shut out: an old session is nobody’s', st.me === null && !st.shut && await bad.fails('signed-out', `${A}takeOut`) && await bad.fails('signed-out', `${A}close`, h[0]))
const back = await as(), r = await enter(back), now = await back.ask(`${A}state`)
ok('who shows that it is theirs is told so, and is signed in as nobody', r.fresh === false && now.me === null && now.shut?.handle === h[0] && (await back.ask('social/me')) === null)
const src = (await import('node:fs')).readFileSync(new URL('../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const all = [...Object.entries(out.SOCIAL).map(([m, k]) => [`social/${m}`, k]), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.entries(t).map(([m, how]) => [`${k}/${a}/${m}`, how])))]
const MAY = new Set(['takeOut', 'close', 'sendCode', 'enterCode', 'enterPasskey', 'passkeyChallenge', 'local', 'outbox', 'state'].map((m) => A + m).concat('social/signOut')), nobody = await as(), odd = []
// Others write meanwhile, so an answer may move between the two that ask: one that is really another stays so, however often it is asked for.
const alike = async (p) => { for (let n = 0; n < 4; n++) { const [x, y] = await Promise.all([back.raw(p, lap.id), nobody.raw(p, lap.id)]); if (JSON.stringify(x) === JSON.stringify(y)) return true } return false }
for (const [p] of all) if (!MAY.has(p) && !(await alike(p))) odd.push(p)
if (odd.length) console.log(`     ${odd.join(' ')}`)
ok(`every other question (${all.length - MAY.size}) is answered as to somebody signed out`, !odd.length)
const line = (who) => new Promise((yes, no) => { const r = request(`${BASE}/api/live`, { headers: { Origin: BASE, Cookie: who.cookie(), Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13' } }, (x) => { x.resume(); yes(x.statusCode) }); r.on('upgrade', (x, on) => { on.destroy(); yes(101) }); r.on('error', no); r.end() })
ok('no file, and no live line', (await back.go('/api/blob', { method: 'PUT', body: new Uint8Array(20) })).status !== 200 && await line(back) === 401 && await line(bob) === 101)
const took = await back.ask(`${A}takeOut`)
ok('everything may be taken out', took.account[0].handle === h[0] && took.laps.some((l) => l.id === lap.id))
ok('and the account closed', await back.fails('invalid', `${A}close`, 'somebody') && (await back.raw(`${A}close`, h[0])).error === undefined && (await db(`SELECT COUNT(*) FROM users WHERE id = '${id}'`))[0][0] === 0 && (await db(`SELECT COUNT(*) FROM laps WHERE author_id = '${id}'`))[0][0] === 0 && !(await back.ask(`${A}state`)).shut)

// ---- and no new one with the same address
const rows = async () => (await db(`SELECT hash, ends_at FROM shut_out`)), hashes = await rows(), days = (Math.max(...hashes.map((x) => x[1])) - Date.now()) / 864e5
const plain = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mail)))].map((b) => b.toString(16).padStart(2, '0')).join('')
ok('of the address a keyed hash is left for 180 days, and nothing else', days > 179.9 && days <= 180 && !hashes.some(([x]) => x === plain) && (await db(`SELECT COUNT(*) FROM users WHERE email = '${mail}'`))[0][0] === 0 && (await db(`SELECT COUNT(*) FROM outbox WHERE to_email = '${mail}'`))[0][0] === 0)
const no = async (who, what = 'sign-in') => { const of = await who.ask(`${A}sendCode`, mail, what), code = /\d{6}/.exec((await who.ask(`${A}outbox`, mail))[0].subject)[0], wrong = await who.raw(`${A}enterCode`, mail, code === '000000' ? '000001' : '000000', what, of); return [wrong.error?.code, (await who.raw(`${A}enterCode`, mail, code, what, of)).error?.code].join() }
const anew = await as()
ok('no new account with it, and only who has the code is told', await no(anew) === 'invalid,forbidden' && (await anew.ask('social/me')) === null && (await db(`SELECT COUNT(*) FROM users WHERE email = '${mail}'`))[0][0] === 0)
ok('nor is it given to another account', await no(cat, 'email') === 'invalid,forbidden' && (await cat.ask(`${A}state`)).email === null)
await db(`UPDATE shut_out SET ends_at = 1 WHERE ends_at = (SELECT MAX(ends_at) FROM shut_out)`)
const later = await as(), of2 = await later.ask(`${A}sendCode`, mail)
ok('when the time is over it opens one again', (await later.ask(`${A}enterCode`, mail, /\d{6}/.exec((await later.ask(`${A}outbox`, mail))[0].subject)[0], 'sign-in', of2)).fresh === true)
await later.go('/__scheduled?cron=*'); await new Promise((r) => setTimeout(r, 1500))
ok('and is forgotten', !(await rows()).some((x) => x[1] === 1))
const his = await later.ask('social/me'); await later.ask(`${A}close`, his.handle)
ok('who closes without having been shut out leaves nothing', (await rows()).length === hashes.length - 1)

// ---- shut by two of staff at once, and let in again
const eve = await as(`sh_eve_${run}`), boss2 = await as(`sh_boss2_${run}`), hers = await eve.ask('social/share', { track: { name: `Shut ${run}e` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
await db(`UPDATE users SET staff = 1 WHERE handle = 'sh_boss2_${run}'`)
await Promise.all([boss, boss2, boss, boss2].map((b) => b.ask('more/staff/ban', `sh_eve_${run}`)))
const hid = await bob.fails('not-found', 'social/post', hers.id)
await boss.ask('more/staff/ban', `sh_eve_${run}`, false)
ok('shut by two at once and let in again, all of hers is back', hid && (await bob.ask('social/post', hers.id)).id === hers.id)

// ---- a group that was left
const [ann, dan] = await Promise.all(['ann', 'dan'].map((x) => as(`sh_${x}_${run}`))), g = await ann.ask(`${M}startThread`, [h[2], h[3], `sh_dan_${run}`]), inIt = async (who, t) => (await who.ask(`${M}threads`)).items.some((x) => x.id === t)
const first = await ann.ask(`${M}send`, g.id, { text: 'one' })
await bob.ask(`${M}answerRequest`, g.id, true); await bob.ask(`${M}leaveThread`, g.id); await dan.ask(`${M}answerRequest`, g.id, false)
await ann.ask(`${M}send`, g.id, { text: 'two' })
ok('a group is left for good, and a request to one is refused for good', !(await inIt(bob, g.id)) && !(await inIt(dan, g.id)) && await inIt(cat, g.id) && (await bob.ask(`${M}unreadThreads`)) === 0)
ok('nothing of it is open to who left', (await Promise.all([['messages', g.id], ['thread', g.id], ['send', g.id, { text: 'x' }], ['reactToMessage', first.id, 'fire'], ['typing', g.id]].map(([m, ...a]) => bob.fails('not-found', M + m, ...a)))).every(Boolean))
ok('the others see who is still there', (await cat.ask(`${M}thread`, g.id)).people.map((u) => u.handle).join() === `sh_ann_${run}`)
const g2 = await ann.ask(`${M}startThread`, [h[2], h[3], `sh_dan_${run}`]); await ann.ask(`${M}send`, g2.id, { text: 'new' })
ok('one is added to a new one, without the old', g2.id !== g.id && await inIt(bob, g2.id) && (await bob.ask(`${M}messages`, g2.id)).items.length === 1 && !(await inIt(bob, g.id)))
const t = await ann.ask(`${M}startThread`, [h[2]]); await ann.ask(`${M}send`, t.id, { text: 'hi' }); await bob.ask(`${M}leaveThread`, t.id)
const away = await inIt(bob, t.id); await ann.ask(`${M}send`, t.id, { text: 'again' })
ok('a conversation of two is back with the next message', !away && await inIt(bob, t.id))

// ---- five hundred and three on one leaderboard; the reader is the last
const mine = await cat.ask('social/share', { track: { name: `Long ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }), cols = (await db(`SELECT name FROM pragma_table_info('laps')`)).map((x) => x[0]), N = 502
const nth = (set) => cols.map((c) => set[c] ?? `l."${c}"`).join(', '), seq = `WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${N})`
await db(`${seq} INSERT INTO users (id, handle, name, avatar_seed, created_at) SELECT 'u-long${run}-' || i, 'lg' || i || '_${run}', 'Long', 1, 1 FROM s`)
await db(`${seq} INSERT INTO laps (${cols.map((c) => `"${c}"`).join(', ')}) SELECT ${nth({ id: `'l${run}-' || i`, author_id: `'u-long${run}-' || i`, lap_time_s: 'l.lap_time_s - 5 + MAX(i, 2) / 1000.0', poster_key: 'NULL', clip_key: 'NULL', tele_key: 'NULL' })} FROM s, laps l WHERE l.id = '${mine.id}'`)
await db(`INSERT INTO lap_data (lap_id, trace) SELECT l.id, d.trace FROM laps l, lap_data d WHERE l.id LIKE 'l${run}-%' AND d.lap_id = '${mine.id}'`)
const board = await cat.ask('social/leaderboard', mine.track.id), short = await bob.ask('social/leaderboard', mine.track.id), own = board.at(-1)
ok('the first 500, and one’s own with its true place and gap', short.length === 500 && board.length === 501 && own.post.id === mine.id && own.rank === N + 1 && Math.abs(own.gapS - 4.998) < 0.002 && board[0].rank === 1 && board[1].rank === 1 && board[2].rank === 3 && board[0].gapS === 0)
await db(`DELETE FROM users WHERE id LIKE 'u-long${run}-%'`)

// ---- five gigabytes, by eight at once
const catId = (await cat.ask('social/me')).id, jpeg = new Uint8Array(1000); jpeg.set([0xff, 0xd8, 0xff, 0xe0])
await db(`INSERT INTO blobs (key, user_id, size, type, at, used_by) VALUES ('${catId}/full', '${catId}', ${5e9 - 2500}, 'video/mp4', ${Date.now()}, 'none:x')`)
const put = await Promise.all(Array.from({ length: 8 }, () => cat.put(jpeg).then(() => 1, () => 0)))
ok('there is room for two of eight that come at once', put.reduce((a, b) => a + b) === 2 && (await db(`SELECT COUNT(*), SUM(size) FROM blobs WHERE user_id = '${catId}' AND size = 1000`))[0].join() === '2,2000')
await db(`DELETE FROM blobs WHERE key = '${catId}/full'`)
done()
