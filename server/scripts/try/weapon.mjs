// What two agents found who attacked the reports, the codes and the limits without having written them (SRV-102): reports as a flood, as something to bury another's words under, as a way to keep what was
// taken away, and what they tell of who reported, of what was closed and of who has left.
import { request } from 'node:http'
import { BASE, as, cron, done, monthOld, ok, sampleDrive, unbroken } from '../client.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const A = 'more/account/', M = 'community/messages/', S = 'more/staff/', T = 'more/notices/tell', h = (x) => `wp_${x}_${run}`, [ann, bob, cat, boss, kim] = await Promise.all(['ann', 'bob', 'cat', 'boss', 'kim'].map((x) => as(h(x))))
const id = async (w) => (await w.ask('social/me')).id, [annId, bobId, catId] = await Promise.all([ann, bob, cat].map(id))
await db(`UPDATE users SET messages_for = 'everyone' WHERE handle LIKE 'wp\\_%\\_${run}' ESCAPE '\\'`); await db(`UPDATE users SET staff = 1 WHERE handle IN ('${h('boss')}', '${h('kim')}')`)
await monthOld(ann, bob, cat)
const given = await sampleDrive(), share = (who, caption, visibility = 'public') => who.ask('social/share', { track: { name: `Weapon ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility })
const seen = async (of, done) => { for (let at = null; ;) { const p = await boss.ask(`${S}reports`, at, done), r = p.items.find((x) => x.aboutId === of); if (r || !p.next) return r; at = p.next } }
const draft = (where, why, more = {}) => ({ where, why, true: true, ...more }), told = async (who) => (await who.ask('social/activity')).items.filter((i) => i.kind === 'notice').map((i) => i.text)
const line = `2001:db8:${(Date.now() % 65535).toString(16)}`, guest = (n) => as(undefined, '', `${line}:${n.toString(16)}::1`)

// ---- a flood
await unbroken(864e5, 120)   // what is full here is so again further down
const l1 = await share(ann, 'One'), link = `#/lap/${l1.id}`, from = await Promise.all(Array.from({ length: 45 }, (_, n) => guest(n + 1)))
await from[0].ask(T, draft(link, 'TRUE: this shows my child, who did not agree.'))
const flood = []; for (const g of from.slice(1)) flood.push(await g.once(T, draft(link, 'Junk junk junk junk')))
ok('a paddock behind one line can report: forty-five of them, one after the other', flood.every((x) => !x.error))
await db(`UPDATE limits SET n = 299 WHERE key LIKE 'notice-line|${line}|%'`)
const last2 = [await (await guest(200)).once(T, draft('Somewhere', 'The last one of the day.')), await (await guest(201)).once(T, draft('Somewhere', 'One more than that.'))]
ok('but a line of IPv6 has three hundred a day, from however many of its networks', !last2[0].error && last2[1].error?.code === 'unavailable')
const r1 = await seen(l1.id)
ok('who writes forty times buries nobody else’s words, and staff are told how many are without an account', r1.said.some((x) => x.words.startsWith('TRUE')) && r1.said.length === 20 && r1.unread === 25 && r1.guests === 45 && r1.times === 45)
const all = await boss.ask(`${S}said`, r1.key)
ok('all of it can be read, by staff alone', all.items.length === 45 && all.items[0].words.startsWith('TRUE') && all.next === null && await bob.fails('not-found', `${S}said`, r1.key))

// ---- opened again and again
await boss.ask(`${S}decide`, r1.key, 'nothing')
await db(`UPDATE reports SET told_at = done_at WHERE about_id = '${l1.id}' AND done_at IS NOT NULL`)   // so many answers would be in the way of other checks', for fifty go at a time
await bob.ask('social/report', 'lap', l1.id, 'Spam')
const r2 = await seen(l1.id)
ok('reported by another once it was settled: staff see that it was, and how', r2.before?.outcome === 'nothing' && r2.times === 1)
await boss.ask(`${S}decide`, r2.key, 'nothing')
const again = await bob.raw('social/report', 'lap', l1.id, 'Rude or hateful')
ok('by the same one it is not open again while it is as it was, and they are told where to say why', again.error?.code === 'invalid' && /Report a problem/.test(again.error.message) && !(await seen(l1.id)))
await bob.ask('social/unreport', `lap:${l1.id}`)
ok('nor once they took their report back', (await bob.raw('social/report', 'lap', l1.id, 'Spam')).error?.code === 'invalid' && !(await bob.ask('social/reports')).some((r) => r.id === `lap:${l1.id}`))
await ann.ask('social/editPost', l1.id, { caption: 'Another caption' })
ok('but once it is another thing', !(await bob.raw('social/report', 'lap', l1.id, 'Rude or hateful')).error && !!(await seen(l1.id)))
const [n1, n2] = [await bob.ask(T, draft(link, 'Here is why that was wrong.')), await bob.ask(T, draft(link, 'And here is one more reason.'))]
ok('and with why; its number stays the same', n1.ref === n2.ref && (await seen(l1.id)).said.some((x) => x.ref === n1.ref && x.words.endsWith('reason.')))

// ---- a way to keep what was taken away
const t = await ann.ask(`${M}startThread`, [h('bob')]), say = (text) => ann.ask(`${M}send`, t.id, { text }), [m1, m2] = [await say(`hidden${run}`), await say(`unsent${run}`)]
await bob.ask(`${M}answerRequest`, t.id, true)
const l2 = await share(ann, `closed${run}`)
for (const [k, x] of [['message', m1.id], ['message', m2.id], ['lap', l2.id]]) await bob.ask('social/report', k, x, 'Rude or hateful')
ok('one reads what one reported while it is there', JSON.stringify(await bob.ask('social/reports')).includes(`closed${run}`))
await boss.ask(`${S}decide`, (await seen(m1.id)).key, 'hide', 'Not here'); await ann.ask('more/undo/unsend', m2.id); await ann.ask('social/setVisibility', l2.id, 'private')
const kept = await bob.ask('social/reports'), words = JSON.stringify(kept)
ok('hidden, unsent or closed since: that one reported it, and nothing of what it said', !['hidden', 'unsent', 'closed'].some((x) => words.includes(x + run)) && [m1.id, m2.id, l2.id].every((x) => kept.some((r) => r.id.endsWith(x) && r.reason)))
ok('who wrote a hidden message is not told what the one other in there called it', (await told(ann)).some((x) => /^A message of yours was taken/.test(x)) && !(await told(ann)).some((x) => /Rude or hateful/.test(x)))

// ---- settled while nobody could look
const lx = await share(ann, 'Now and then'); await bob.ask('social/report', 'lap', lx.id, 'Spam'); await ann.ask('social/setVisibility', lx.id, 'private'); await boss.ask(`${S}decide`, (await seen(lx.id)).key, 'nothing'); await ann.ask('social/setVisibility', lx.id, 'public')
ok('closed until it was settled, and there again: it can be reported again', !(await bob.raw('social/report', 'lap', lx.id, 'Spam')).error && !!(await seen(lx.id)))
const near_ = await as(undefined, '', `${line}:9999::1`), old_ = await as(h('cat'), '', `${line}:8888::1`)
ok('who has an account for some while can tell a problem from a line where others told too many', (await near_.once(T, draft('Somewhere', 'Something is wrong there.'))).error?.code === 'unavailable' && !!(await old_.once(T, draft('Somewhere', 'Something is wrong there.'))).value?.ref)

// ---- settled while it said something else, or changed since in what a report does not say
const lw = await share(ann, 'Foul words'); await bob.ask('social/report', 'lap', lw.id, 'Spam'); await ann.ask('social/editPost', lw.id, { caption: 'Nice words' }); await boss.ask(`${S}decide`, (await seen(lw.id)).key, 'nothing'); await ann.ask('social/editPost', lw.id, { caption: 'Foul words' })
const two = await ann.ask('community/analyses/postAnalysis', { a: l1.id, b: lx.id, title: 'Two', text: '', notes: [], visibility: 'public' }); await bob.ask('social/report', 'analysis', two.id, 'Spam'); await boss.ask(`${S}decide`, (await seen(two.id)).key, 'nothing')
const still = await bob.raw('social/report', 'analysis', two.id, 'Spam'); await ann.ask('community/analyses/editAnalysis', two.id, { notes: [{ atM: 10, text: 'Foul note' }] })
ok('put away for staff and put back, or a note added since: it can be reported again', !(await bob.raw('social/report', 'lap', lw.id, 'Spam')).error && still.error?.code === 'invalid' && !(await bob.raw('social/report', 'analysis', two.id, 'Spam')).error)
await cat.ask('social/report', 'driver', h('ann'), 'Spam'); await boss.ask(`${S}decide`, (await seen(annId)).key, 'nothing')
ok('a driver one reported is named in one’s list', (await cat.ask('social/reports')).some((r) => r.kind === 'driver' && r.who?.handle === h('ann')))
await unbroken(36e5, 15)
const at4 = `7.8.${Date.now() % 250}.7`; for (let i = 0; i < 2; i++) await (await as(undefined, '', at4)).once(T, draft('Somewhere', 'Something is wrong there.'))
await db(`UPDATE limits SET n = 60 WHERE key LIKE 'notice|${at4}|%'`)
ok('a guest’s address has sixty an hour', (await (await as(undefined, '', at4)).once(T, draft('Somewhere', 'Something is wrong there.'))).error?.code === 'unavailable')
ok('nor is an hour’s share of an old account anybody else’s', !(await (await as(h('cat'), '', at4)).once(T, draft('Somewhere else', 'Something is wrong there.'))).error)

// ---- what the answer tells
// Before one follower alone: in everybody's feed it would break what other checks ask meanwhile.
await cat.ask('social/follow', h('ann')); const broken = await share(ann, 'Broken', 'followers'); await cat.ask('social/report', 'lap', broken.id, 'Spam'); await boss.ask(`${S}decide`, (await seen(broken.id)).key, 'nothing'); await db(`UPDATE laps SET mentions = '{' WHERE id = '${broken.id}'`); await db(`UPDATE reports SET done_at = 2 WHERE about_id = '${broken.id}'`)
const lf = await share(ann, 'For followers'), lh = await share(ann, 'Hidden and closed')
for (const x of [lf, lh]) await bob.ask('social/report', 'lap', x.id, 'Spam')
await ann.ask('social/setVisibility', lf.id, 'followers'); await boss.ask(`${S}decide`, (await seen(lf.id)).key, 'nothing'); await boss.ask(`${S}decide`, (await seen(lh.id)).key, 'hide', 'Not here'); await ann.ask('social/setVisibility', lh.id, 'private')
await boss.ask(`${S}decide`, (await seen(l2.id)).key, 'nothing')
const l3 = await share(ann, 'Blocked'), l4 = await share(ann, 'There')
await bob.ask('social/report', 'lap', l3.id, 'Spam'); await cat.ask('social/report', 'lap', l4.id, 'Spam')
await boss.ask(`${S}decide`, (await seen(l3.id)).key, 'nothing', 'I looked at it'); await boss.ask(`${S}decide`, (await seen(l4.id)).key, 'nothing'); await ann.ask('social/block', h('bob'))
await db(`UPDATE reports SET done_at = done_at - 700000 WHERE about_id IN ('${annId}', '${l2.id}', '${l3.id}', '${l4.id}', '${lf.id}', '${lh.id}')`); await cron(); await cron()
const [hears, other] = [(await db(`SELECT key, data FROM news WHERE user_id = '${bobId}' AND key LIKE 'report:lap:%'`)), await told(cat)]
ok('of what was closed or shut to them who reported hears that it is there no more, as of what was deleted', [l2.id, l3.id, lf.id, lh.id].every((x) => hears.some(([k, d]) => k.endsWith(x) && JSON.parse(d).report === 'gone')) && other.some((x) => /it stays/.test(x)))
ok('and not what staff wrote of it; a driver is answered as they are; one that cannot be read holds up no other', !hears.some(([, d]) => d.includes('I looked at it')) && JSON.parse((await db(`SELECT data FROM news WHERE user_id = '${catId}' AND key = 'report:driver:${annId}'`))[0][0]).report === 'nothing')
await db(`UPDATE laps SET mentions = NULL WHERE id = '${broken.id}'`)
await ann.ask('social/block', h('bob'), false)

// ---- staff, and themselves
const l5 = await share(boss, 'Of staff')
await cat.ask('social/report', 'lap', l5.id, 'Spam')
const own = await seen(l5.id)
ok('staff do not see who reported them, and another of staff decides it', own.by === undefined && await boss.fails('invalid', `${S}decide`, own.key, 'nothing') && !(await kim.raw(`${S}decide`, own.key, 'nothing')).error)

const l7 = await share(boss, 'Of staff too'); await cat.ask('social/report', 'lap', l7.id, 'Spam'); const own7 = (await seen(l7.id)).key; await kim.ask(`${S}decide`, own7, 'hide', 'Not here')
ok('nor do they take back what another decided', await boss.fails('invalid', `${S}undo`, own7) && await boss.fails('invalid', `${S}hide`, 'lap', l7.id, false) && !(await kim.raw(`${S}undo`, own7)).error)

// ---- a comparison one of whose laps was closed
const [la, lc] = [await share(ann, 'Hers'), await share(cat, 'His')], pair = await cat.ask('community/analyses/postAnalysis', { a: lc.id, b: la.id, title: 'Two', text: 'before', notes: [], visibility: 'public' })
await bob.ask('social/report', 'analysis', pair.id, 'Spam'); await ann.ask('social/setVisibility', la.id, 'private')
await cat.raw('community/analyses/editAnalysis', pair.id, { visibility: 'private' })
ok('though its author can close it', (await db(`SELECT visibility FROM analyses WHERE id = '${pair.id}'`))[0][0] === 'private')
ok('is closed to staff too, and cannot be written on by who does not see it any more', await cat.fails('not-found', 'community/analyses/editAnalysis', pair.id, { text: `later${run}` }) && !(await db(`SELECT text FROM analyses WHERE id = '${pair.id}'`))[0][0].includes('later') && (await seen(pair.id)).now.closed === true && !(await seen(pair.id)).now.text)

// ---- what goes to open pages
const listen = (who) => new Promise((yes, no) => { const got = [], r = request(`${BASE}/api/live`, { headers: { Origin: BASE, Cookie: who.cookie(), Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13' } }); r.on('upgrade', (_, s) => { s.on('data', (b) => got.push(b.toString('latin1'))); yes({ got, end: () => s.destroy() }) }); r.on('error', no); r.end() })
const g = await ann.ask(`${M}startThread`, [h('bob'), h('cat')]), m3 = await ann.ask(`${M}send`, g.id, { text: 'To both' })
await cat.ask(`${M}answerRequest`, g.id, true); await cat.ask(`${M}leaveThread`, g.id); await cat.ask('social/follow', h('ann'))
const before = (await (await cat.go(`/api/${A}takeOut`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).value.conversations.find((x) => x.id === g.id), l6 = await share(ann, 'Closed', 'private'), ear = await listen(cat), near = await listen(bob)
await ann.ask(`${M}send`, g.id, { text: 'Without cat' }); await new Promise((r) => setTimeout(r, 500)); near.got.length = ear.got.length = 0
await boss.ask(`${S}hide`, 'message', m3.id, true, 'Not here'); await boss.ask(`${S}hideAt`, `#/lap/${l6.id}`, 'Not here'); await new Promise((r) => setTimeout(r, 1000))
ok('hidden in a group one has left, or a closed lap: nothing is told of it', near.got.some((x) => x.includes('threads')) && !ear.got.some((x) => x.includes('threads') || x.includes(l6.id)))
ear.end(); near.end()
await cat.ask('social/mute', h('bob')); await bob.ask('social/block', h('cat')); await db(`UPDATE users SET handle = 'wq_bob_${run}' WHERE id = '${bobId}'`)
const out = (await (await cat.go(`/api/${A}takeOut`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).value
ok('all of one’s own does not say how somebody is called now who blocked one, nor when a group one left last spoke', out.ties.find((x) => x.to_id === bobId).handle === null && before.last_at === null && out.conversations.find((x) => x.id === g.id).last_at === null)

// ---- of a closed account
const [n3, n4] = [await cat.ask(T, draft(`The page of my cousin, I am ${h('cat')}, phone 0123${run}`, 'It says where I live.')), await cat.ask(T, draft('Somewhere else', `My name is ${h('cat')}.`, { name: h('cat'), mail: `other_${run}@example.test` }))]
await boss.ask(`${S}decide`, (await seen(n4.ref)).key, 'done'); await cat.ask('social/unreport', `notice:${n4.ref}`)
const c1 = await ann.ask('social/comment', lc.id, 'On his lap', 10); await bob.raw('social/report', 'comment', c1.id, 'Spam')
await cat.ask(`${A}close`, h('cat'), true)
const rest = JSON.stringify(await db(`SELECT was, words, name, mail FROM reports`))
const stays = [h('cat'), `0123${run}`, `other_${run}`, lc.id, catId].filter((x) => rest.includes(x))
ok(`nothing is left of what they told in their own words, of who they are, nor which lap was theirs${stays.length ? `, but ${stays.join()}` : ''}`, !stays.length && !!n3.ref && !!annId)
done()
