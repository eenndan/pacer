// What stands before whoever keeps order alone (SRV-98, web/docs/walks/2026-12-29-one-who-keeps-order.md): a child first, however much waits; what is known of whose it is and of who reports; the same words, the same time; a word
// to its author in place of hiding; and what was done by a name taken back. What is decided and told: notices.mjs.
import { BASE, as, cron, done, monthOld, ok, sampleDrive } from '../client.mjs'
const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, S = 'more/staff/', h = (x) => `kp_${x}_${run}`.slice(0, 20)
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const N = ['boss', 'ann', 'ben', 'cid', 'dan', 'eve', 'fay', 'ad1', 'ad2'], W = Object.fromEntries(await Promise.all(N.map(async (x) => [x, await as(h(x))]))), { boss, ann, ben, cid, dan, eve, fay, ad1, ad2 } = W, ids = Object.fromEntries(await Promise.all(N.map(async (x) => [x, (await W[x].ask('social/me')).id])))
await db(`UPDATE users SET staff = 1, email = '${h('boss')}@example.test' WHERE id = '${ids.boss}'`); await monthOld(ann, ben, cid, dan, eve)
const g = await sampleDrive(), T = { name: `Keeper ${run}` }, share = (w, more = {}) => w.ask('social/share', { track: T, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const list = async () => { const all = []; let open; for (let next = null, n = 0; n < 60; n++) { const p = await boss.ask(`${S}reports`, next); open ??= p.open; all.push(...p.items); if (!(next = p.next)) break } return { all, open } }, of = async (id) => (await list()).all.find((r) => r.aboutId === id)
const first = await share(ann), copy = await share(ben), slip = await share(cid, { lapTimeS: g.lapTimeS, caption: 'Another track' }); await db(`UPDATE laps SET created_at = created_at - 950400000 WHERE id = '${first.id}'`); await db(`UPDATE laps SET created_at = created_at + 5000 WHERE id = '${slip.id}'`)

// ---- what stands first
for (let i = 0; i < 31; i++) await db(`INSERT INTO reports (id, by_id, kind, about_id, reason, at, was) VALUES ('kp-${run}-${i}', '${ids.dan}', 'lap', 'none-${run}-${i}', 'Spam', ${1000 + i}, '{}')`)
await ann.ask('social/report', 'lap', copy.id, 'A child is shown, named or written to'); await dan.ask('social/report', 'lap', slip.id, 'Something else')
await (await as()).ask('more/notices/tell', { where: 'Messages', why: `He is back, as ${h('ad1')}, and writes to her again.`, true: true })
let all = await list(); await (await as()).ask('more/notices/tell', { where: `#/lap/${slip.id}`, why: 'My son is in it.', true: true }); ok('so does a lap that somebody without an account wrote about', (await of(slip.id)).first === true && (await of(slip.id)).kind === 'lap'); await db(`DELETE FROM reports WHERE about_id = '${slip.id}' AND words IS NOT NULL`)
const firsts = all.all.filter((r) => r.first), place = (id) => all.all.findIndex((r) => r.aboutId === id)
ok('a child, and what was told in words, stand before 31 that wait longer; the rest by how long they wait', place(copy.id) >= 0 && place(copy.id) < firsts.length && all.all.slice(0, firsts.length).every((r) => r.first) && place(`none-${run}-0`) >= firsts.length && place(`none-${run}-30`) < place(slip.id))
// All there are, and what is tried beside this reports things meanwhile, between one page and the next: counted again until nobody did.
const even = (x) => new Set(x.all.map((r) => r.key)).size === x.all.length && x.open.all === x.all.length && x.open.first === x.all.filter((r) => r.first).length
let counted = all; for (let n = 0; n < 20 && !even(counted); n++) counted = await list()
ok('over all pages each once, and as many as it says', even(counted))
await db(`DELETE FROM reports WHERE id LIKE 'kp-${run}-%'`)

// ---- what is known
let r = await of(copy.id); ok('the same time by somebody before: whose, how long before, and the lap', r.twin?.handle === h('ann') && r.twin.id === first.id && Math.round(r.twin.before / 864e5) === 11); ok('and the first of them is told of no copy', (await dan.ask('social/report', 'lap', first.id, 'Spam'), !(await of(first.id)).twin))
await db(`UPDATE laps SET visibility = 'private' WHERE id = '${first.id}'`); ok('nor is a lap that is its driver\'s alone', !(await of(copy.id)).twin); await db(`UPDATE laps SET visibility = 'public' WHERE id = '${first.id}'`)
const word = (await list()).all.find((x) => x.kind === 'notice' && x.said.some((s) => s.words.includes(h('ad1')))); ok('whom the words name can be reached, and is somebody of a day', word.named?.length === 1 && word.named[0].who.handle === h('ad1') && Date.now() - word.named[0].them.since < 864e5 && !word.named[0].shut)
const AD = `Slicks from 39 a set ${run}`, said = []; for (const w of [ad1, ad2]) for (const l of [first, copy, slip]) said.push([w, await w.ask('social/comment', l.id, AD)])
await eve.ask('social/report', 'comment', said[0][1].id, 'Spam'); await eve.ask('social/report', 'comment', said[4][1].id, 'Spam'); r = await of(said[0][1].id)
ok('the same words three times, and by another too', r.same?.times === 3 && r.same.others === 1, JSON.stringify(r.same)); ok('nobody without any has them', !(await of(copy.id)).same)
const club = await dan.ask('social/makeClub', { name: `Keepers ${run}`, about: '' }); for (const w of [eve, fay]) await w.ask('social/joinClub', club.id)
const fine = await cid.ask('social/comment', first.id, 'See you on Thursday.'); for (const w of [dan, eve]) await w.ask('social/report', 'driver', h('cid'), 'Rude or hateful'); await fay.ask('social/report', 'comment', fine.id, 'Rude or hateful')
r = await of(ids.cid); ok('who reports is named, with the age of an account of today, and that all three are in one club', r.from.by.map((x) => x.handle).join() === [h('dan'), h('eve')].join() && r.from.club?.n === 3 && r.from.club.of === 3 && r.from.club.name === `Keepers ${run}` && r.them.open === 3, JSON.stringify([r.from, r.them]))
await ann.ask('social/report', 'driver', h('boss'), 'Spam'); r = await of(ids.boss); ok('of oneself it is not told by whom', !!r && !r.from && !r.by)
ok('and none of it to anybody else', await ann.fails('not-found', `${S}reports`, null) && await ann.fails('not-found', `${S}log`, null))

// ---- a word, and it stays
const slipped = await of(slip.id), texts = async (w) => (await w.ask('social/activity')).items.map((i) => i.text ?? '')
ok('nothing is written without words', await boss.fails('invalid', `${S}decide`, slipped.key, 'tell') && await boss.fails('invalid', `${S}decide`, word.key, 'tell', 'x'))
await boss.ask(`${S}decide`, slipped.key, 'tell', 'I think this was the other track.')
ok('its author reads it, and the lap is there as before', (await texts(cid)).some((t) => /about your lap: “I think this was the other track\.”/.test(t)) && !!(await dan.ask('social/post', slip.id)).id && !(await of(slip.id)))
await db(`UPDATE reports SET done_at = done_at - 3600000 WHERE about_id = '${slip.id}'`); await db(`UPDATE staff_log SET at = at - 3600000 WHERE about_id = '${slip.id}'`); await cron(); ok('who reported it hears that something was done, and not what was written', await (async () => { for (let i = 0; i < 20; i++) { const t = await texts(dan); if (t.some((x) => /lap you reported: we did something/.test(x))) return !t.some((x) => x.includes('other track')); await new Promise((ok) => setTimeout(ok, 300)) } return false })())
const settled = (await boss.ask(`${S}reports`, null, true)).items.find((x) => x.aboutId === slip.id); await boss.ask(`${S}undo`, settled.key); ok('taken back, it is not there any more', !(await texts(cid)).some((t) => t.includes('other track')) && !!(await of(slip.id)))
await boss.ask(`${S}decide`, (await of(slip.id)).key, 'tell', 'Once more.'); await dan.ask('social/report', 'comment', (await cid.ask('social/comment', first.id, 'Rude')).id, 'Rude or hateful')
r = (await list()).all.find((x) => x.text === 'Rude' && x.who.handle === h('cid')); ok('the next time it is known that they were written to, once: what was taken back does not count', r.them.told === 1 && r.them.hidden === 0, JSON.stringify(r.them)); await boss.ask(`${S}decide`, r.key, 'hide', 'Rude'); r = await of(fine.id); ok('and that something was hidden, and why', r.them.hidden === 1 && r.them.last?.why === 'Rude')

// ---- one after the other, about one thing: each counts, and what is taken back is that alone
const them = async () => (await of(fine.id)).them, again = async () => { await db(`UPDATE laps SET caption = caption || '!' WHERE id = '${slip.id}'`); await dan.ask('social/report', 'lap', slip.id, 'Spam'); return (await of(slip.id)).key }, last = async () => (await boss.ask(`${S}reports`, null, true)).items.find((x) => x.aboutId === slip.id).key
await boss.ask(`${S}decide`, await again(), 'nothing'); const t2 = await them(); await boss.ask(`${S}undo`, await last())
ok('written to, and then found to be nothing: both are known; that taken back, the word stands, and is still to be read', t2.told === 1 && t2.nothing === 1 && (await them()).told === 1 && (await them()).nothing === 0 && (await texts(cid)).some((t) => t.includes('Once more.')), JSON.stringify([t2, await them()]))
await cid.ask('social/setVisibility', slip.id, 'private'); ok('of what is its driver\'s alone nobody is written that it can be seen', await boss.fails('invalid', `${S}decide`, (await of(slip.id)).key, 'tell', 'x')); await cid.ask('social/setVisibility', slip.id, 'public')
await boss.ask(`${S}decide`, (await of(slip.id)).key, 'hide', 'Hidden for once'); const hid = (await boss.ask(`${S}log`, null)).items.find((x) => x.did === 'hide' && x.aboutId === slip.id); await boss.ask(`${S}back`, hid.id)
ok('taken back in the log, the report is open again, and nobody hears that it was hidden', hid.on === true && !!(await of(slip.id)) && !!(await dan.ask('social/post', slip.id)).id && !(await boss.ask(`${S}log`, null)).items.some((x) => x.aboutId === slip.id && x.on))
const danger = await cid.ask('social/comment', first.id, 'I will be waiting for you.'); await dan.ask('social/report', 'comment', danger.id, 'Threatens somebody'); ok('a threat stands first', (await of(danger.id)).first === true)
await (await as()).ask('more/notices/tell', { where: '#/u/%', why: `Write to mum@${h('ann')}.example, he is 14 and drives an X30 ${run}. Ask @${h('ben')}.`, true: true }); ok('an address of a mail, an age and a class are nobody', (await list()).all.find((x) => x.said.some((s) => s.words.includes(`X30 ${run}`))).named.map((x) => x.who.handle).join() === h('ben'))

// ---- by a name, and back
await db(`UPDATE users SET email = '${h('ad1')}@example.test' WHERE id = '${ids.ad1}'`); ok('nobody by that name, and nothing is settled', await boss.fails('not-found', `${S}mean`, word.key, '@nobody_of_that', 'x') && await boss.fails('invalid', `${S}mean`, word.key, 'the lap', 'x') && !!(await list()).all.find((x) => x.key === word.key))
await boss.ask(`${S}mean`, word.key, `@${h('ad1')}`, 'You wrote to her again.')
const line = async () => (await boss.ask(`${S}log`, null)).items.filter((x) => x.who === h('ad1')); ok('what was done by a name stands in the log, to be taken back', (await line())[0].did === 'ban' && (await line())[0].on === true && (await of(said[0][1].id)).them.shut === 1)
ok('and the report is settled with it', !(await list()).all.some((x) => x.key === word.key))
await boss.ask(`${S}back`, (await line())[0].id); ok('taken back once, with the report', !(await line()).some((x) => x.on) && (await of(said[0][1].id)).them.shut === 0 && !!(await dan.ask('social/user', h('ad1'))).user && !!(await list()).all.find((x) => x.key === word.key), JSON.stringify(await line()))
const post = async () => (await boss.ask('more/account/outbox', `${h('ad1')}@example.test`)).map((m) => m.subject); ok('and they get a mail that says so', await (async () => { for (let i = 0; i < 20; i++) { if ((await post()).includes('Your Pacer account is open again')) return true; await new Promise((ok) => setTimeout(ok, 200)) } return false })())
await boss.ask(`${S}mean`, word.key, `http://x/#/lap/${copy.id}`, 'A child is in it.'); const gone = (await dan.raw('social/post', copy.id)).error; await boss.ask(`${S}undo`, word.key); ok('a link hides what it names, and "Undo" at the report brings both back', !!gone && !!(await dan.ask('social/post', copy.id)).id && !!(await list()).all.find((x) => x.key === word.key))
await boss.ask(`${S}hide`, 'lap', copy.id, true, 'Hidden before'); await boss.ask(`${S}mean`, word.key, `#/lap/${copy.id}`, 'Once more.'); ok('hidden already, the report is settled all the same', !(await list()).all.some((x) => x.key === word.key)); await boss.ask(`${S}undo`, word.key); ok('and taken back it leaves that hidden', !!(await dan.raw('social/post', copy.id)).error)

// ---- why, in ten words
const odd = await share(ben, { caption: 'Odd' }), WHY = 'Cut the last corner, look at 0:41', why = async () => (await of(odd.id))?.said ?? []
await ann.ask('social/report', 'lap', odd.id, 'Not a real lap', `  ${WHY} `); r = await of(odd.id)
ok('what is wrong with it, in their words, stands beside the reason for staff', r.said.length === 1 && r.said[0].words === WHY && r.said[0].of === 'Not a real lap' && !r.said[0].ref, JSON.stringify(r.said)); ok('and puts it before nothing: it is no letter', !r.first && !r.guests)
ok('its driver reads nothing of it, and who wrote it finds it with their reports', !JSON.stringify([await ben.ask('social/activity'), await ben.ask('social/post', odd.id), await ben.ask('social/reports')]).includes('Cut the last') && (await ann.ask('social/reports')).find((x) => x.lap?.id === odd.id)?.note === WHY)
ok('a page of it, or what is no text, is not taken', await dan.fails('invalid', 'social/report', 'lap', odd.id, 'Spam', 'x'.repeat(121)) && await dan.fails('invalid', 'social/report', 'lap', odd.id, 'Spam', { a: 1 }) && (await why()).length === 1)
await ann.ask('social/report', 'lap', odd.id, 'Spam'); ok('said again without, the old words are not beside the new reason', (await why()).length === 0); await ann.ask('social/report', 'lap', odd.id, 'Not a real lap', WHY)
await ann.ask('more/notices/tell', { where: `#/lap/${odd.id}`, why: 'It says so in the film, at the end.', true: true }); ok('who then says more keeps both', (await why())[0].words === `It says so in the film, at the end.\n${WHY}` && !!(await why())[0].ref, JSON.stringify(await why()))
await ann.ask('social/report', 'lap', odd.id, 'Spam', 'And an advertisement'); ok('nor does a short word take the place of a letter', (await why())[0].words.startsWith('It says so') && (await why())[0].words.endsWith('And an advertisement'))
await boss.ask(`${S}decide`, (await of(odd.id)).key, 'hide', 'Not a lap of one round.'); ok('hidden, its driver is told what staff wrote, and not what was told of it', (await texts(ben)).some((t) => t.includes('Not a lap of one round.')) && !(await texts(ben)).some((t) => /Cut the last|in the film|advertisement/.test(t)))
await ann.ask('social/unreport', `lap:${odd.id}`); ok('taken back, the words go', (await db(`SELECT words FROM reports WHERE about_id = '${odd.id}' AND by_id = '${ids.ann}'`)).every((x) => x[0] === null))
await db(`UPDATE laps SET hidden_at = NULL, caption = 'Odd again' WHERE id = '${odd.id}'`); await ann.ask('social/report', 'lap', odd.id, 'Not a real lap', WHY); r = await of(odd.id); ok('and a word after a letter that was taken back is no letter', !r.first && r.said.length === 1 && !r.said[0].ref && r.said[0].of === 'Not a real lap', JSON.stringify(r.said))
await db(`DELETE FROM reports WHERE by_id IN (${Object.values(ids).map((x) => `'${x}'`).join()}) AND done_at IS NULL`); await db(`UPDATE users SET staff = 0 WHERE id = '${ids.boss}'`)
done()
