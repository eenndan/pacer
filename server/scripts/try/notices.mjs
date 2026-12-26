// Reports about messages, stories and comparisons, from somebody without an account, what staff do and what is told of it, and an objection of somebody shut out (SRV-98).
import { BASE, as, cron, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const A = 'more/account/', M = 'community/messages/', S = 'more/staff/', h = (x) => `nt_${x}_${run}`, mail = (x) => `${h(x)}@example.test`, [bad, bob, cat, boss] = await Promise.all(['bad', 'bob', 'cat', 'boss'].map((x) => as(h(x)))), ids = Object.fromEntries((await db(`SELECT handle, id FROM users WHERE handle LIKE 'nt\\_%\\_${run}' ESCAPE '\\'`)).map(([k, v]) => [k.split('_')[1], v]))
await db(`UPDATE users SET staff = 1, email = '${mail('boss')}' WHERE id = '${ids.boss}'`); await db(`UPDATE users SET email = '${mail('bad')}' WHERE id = '${ids.bad}'`); await db(`UPDATE users SET messages_for = 'everyone' WHERE handle LIKE 'nt\\_%\\_${run}' ESCAPE '\\'`)
const mails = async (to) => boss.ask(`${A}outbox`, to), list = async (done) => (await boss.ask(`${S}reports`, null, done)).items, of = async (id, done) => (await list(done)).find((r) => r.aboutId === id), log = async () => (await boss.ask(`${S}log`)).items
const given = await sampleDrive(), share = (who, name) => who.ask('social/share', { track: { name: `Notices ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: name, visibility: 'public' })
const [his, hers] = [await share(bad, 'His'), await share(bob, 'Hers')]
const t = await bad.ask(`${M}startThread`, [h('bob')]), rude = await bad.ask(`${M}send`, t.id, { text: 'Rude words' }), fine = await bad.ask(`${M}send`, t.id, { text: 'Fine words', replyTo: rude.id })
await bob.ask(`${M}answerRequest`, t.id, true)
const tale = await bad.ask('community/stories/addStory', { attach: { kind: 'lap', postId: his.id }, words: 'Rude story' }), pair = await bad.ask('community/analyses/postAnalysis', { a: his.id, b: hers.id, title: 'Rude title', text: 'Rude text', notes: [], visibility: 'public' })

// ---- what is reported, and by whom
const [r1, r2, r3] = [await bob.ask('social/report', 'message', rude.id, 'Rude or hateful'), await bob.ask('social/report', 'story', tale.id, 'Rude or hateful'), await bob.ask('social/report', 'analysis', pair.id, 'Spam')]
ok('a message, a story and a comparison can be reported, each as it says', r1.text === 'Rude words' && r2.text === 'Rude story' && r3.text === 'Rude title\nRude text' && [r1, r2, r3].every((r) => r.who.handle === h('bad')))
ok('a message only by who is in the conversation, and nobody’s own', await cat.fails('not-found', 'social/report', 'message', rude.id, 'Spam') && await bad.fails('invalid', 'social/report', 'message', rude.id, 'Spam') && await (await as()).fails('signed-out', 'social/report', 'message', rude.id, 'Spam'))
const seen = await of(rude.id)
ok('staff see this one message and nothing else of the conversation', seen.text === 'Rude words' && seen.now.text === 'Rude words' && !JSON.stringify(await list()).includes('Fine words') && await boss.fails('not-found', `${M}messages`, t.id))

// ---- a message out of sight
await boss.ask(`${S}decide`, seen.key, 'hide', 'Not in this tone')
const inIt = async (who) => (await who.ask(`${M}messages`, t.id)).items.find((m) => m.id === rude.id)
ok('hidden, a message is as deleted for the others and still there for who wrote it', (await inIt(bob)).deleted && (await inIt(bob)).text === '' && (await inIt(bad)).text === 'Rude words' && await bob.fails('not-found', `${M}reactToMessage`, rude.id, 'fire') && !JSON.stringify(await bob.ask(`${M}threads`)).includes('Rude words'))
const told = async (who) => (await who.ask('social/activity')).items.filter((i) => i.kind === 'notice').map((i) => i.text)
ok('its author is told, with why and what they can do', (await told(bad)).some((x) => /^A message of yours was taken out of sight/.test(x) && x.includes('Not in this tone') && x.includes('Report a problem')))
await boss.ask(`${S}undo`, seen.key)
ok('taken back it is there again', (await inIt(bob)).text === 'Rude words' && !!(await of(rude.id)))
await boss.ask(`${S}decide`, (await of(rude.id)).key, 'hide'); await boss.ask(`${S}decide`, (await of(tale.id)).key, 'hide'); await boss.ask(`${S}decide`, (await of(pair.id)).key, 'nothing')
ok('a story and a comparison as well', await bob.fails('not-found', 'community/stories/story', tale.id) && (await bad.ask('community/stories/story', tale.id)).id === tale.id && (await bob.ask('community/analyses/analysis', pair.id)).id === pair.id)

// ---- without an account
const guest = await as(undefined, '', `9.${run.length}.${Date.now() % 250}.1`), who = `guest_${run}@example.test`, link = `${BASE}/#/lap/${his.id}`, draft = { where: link, why: 'This lap shows my child, and nobody asked us.', name: 'A Parent', mail: who, true: true }
const got = await guest.ask('more/notices/tell', draft), lapReport = await of(his.id)
ok('somebody without an account reports by a link, and staff have it with the lap, the words and whom to answer', /^[A-Z2-9]{8}$/.test(got.ref) && lapReport.kind === 'lap' && lapReport.said[0].words === draft.why && lapReport.said[0].mail === who && lapReport.lap.id === his.id)
const wait = async (to, n) => { for (let i = 0; i < 40 && (await mails(to)).length < n; i++) await new Promise((r) => setTimeout(r, 50)); return mails(to) }
const first = (await wait(who, 1))[0]
ok('they get its number by mail, and nothing of what was typed', first.subject.includes(got.ref) && !/child|Parent|#\//.test(first.text))
const priv = await bob.ask('social/share', { track: { name: `Notices ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: `secret${run}`, visibility: 'private' })
const blind = await guest.ask('more/notices/tell', { ...draft, where: `#/lap/${priv.id}`, mail: undefined, name: undefined }), blank = await of(blind.ref)
ok('a link to what they may not see says nothing of it, to staff neither', blank.kind === 'notice' && !JSON.stringify(blank).includes(`secret${run}`) && !blank.who)
ok('what is missing is said, and what is none is refused', (await Promise.all([{ ...draft, where: '' }, { ...draft, why: 'x' }, { ...draft, true: false }, { ...draft, mail: 'a@b.cc\r\nBcc: x@y.zz' }, { ...draft, more: 1 }, null, 'x', { ...draft, why: { a: 1 } }].map((d) => guest.fails('invalid', 'more/notices/tell', d)))).every(Boolean))
for (let i = 0; i < 6; i++) await guest.once('more/notices/tell', { ...draft, where: `Nowhere ${i}` })
ok('without end neither, nor mail to one who did not ask', (await guest.once('more/notices/tell', draft)).error?.code === 'unavailable' && (await mails(who)).length <= 3)

// ---- staff are told, and those who reported
const clean = async () => { await db(`DELETE FROM upkeep WHERE k = 'told-staff'`); await cron(); await new Promise((r) => setTimeout(r, 200)) }
await clean()
const news = (await wait(mail('boss'), 1)).filter((m) => /new reports?$/.test(m.subject))
ok('staff get a mail that there are reports: how many and how old, not what', news.length === 1 && /^\d+ waits? for a decision/.test(news[0].text) && !/Rude|child|nt_/.test(news[0].text))
await cron()
ok('and not every quarter of an hour', (await mails(mail('boss'))).filter((m) => /new reports?$/.test(m.subject)).length === 1)
const waits = (await boss.ask(`${A}state`)).waiting
ok('they see in Settings and among the server’s state how many wait', waits >= 1 && (await boss.ask(`${S}health`)).says.some((s) => /reports? waits? for a decision$/.test(s.line)) && (await bob.ask(`${A}state`)).waiting === undefined)
await boss.ask(`${S}decide`, lapReport.key, 'hide', 'It shows a child')
await cron()
ok('a decision is told only after a while, for it may be taken back', !(await mails(who)).some((m) => m.text.includes('taken out of sight')) && !(await told(bob)).some((x) => /you reported/.test(x)))
await db(`UPDATE reports SET done_at = done_at - 700000 WHERE done_at IS NOT NULL AND about_id IN ('${his.id}', '${rude.id}', '${tale.id}', '${pair.id}')`)
await cron(); await cron()
const answer = (await mails(who)).filter((m) => m.text.includes('A person looked')), heard = (await told(bob)).filter((x) => /you reported/.test(x))
ok('then who reported hears what became of it, once: by mail with the reason and what else they can do, or in Activity', answer.length === 1 && answer[0].text.includes('It shows a child') && answer[0].text.includes(got.ref) && /court/.test(answer[0].text) && heard.length === 3 && heard.some((x) => /comparison you reported: it stays/.test(x)) && heard.some((x) => /message you reported: it was taken out of sight/.test(x)))

// ---- shut out, and an objection
const enter = async (w, to) => { const o = await w.ask(`${A}sendCode`, to); return w.ask(`${A}enterCode`, to, /\d{6}/.exec((await mails(to)).find((m) => /^\d{6} /.test(m.subject)).subject)[0], 'sign-in', o) }
ok('who is not shut out has nothing to object to', await bob.fails('invalid', `${A}object`, 'This is wrong, I did nothing.'))
await boss.ask(`${S}ban`, h('bad'), true, 'Rude again and again')
const shutMail = (await (async () => { for (let i = 0; i < 40; i++) { const m = (await mails(mail('bad'))).find((x) => /was shut$/.test(x.subject)); if (m) return m; await new Promise((r) => setTimeout(r, 50)) } })())
ok('an account that is shut is told by mail: why, that a person decided, and how to object', shutMail?.text.includes('Rude again and again') && /no program/.test(shutMail.text) && /object/.test(shutMail.text))
const back = await as(); await enter(back, mail('bad'))
ok('they object, once shown who they are', await back.fails('invalid', `${A}object`, 'no') && (await back.raw(`${A}object`, 'I was joking with a friend of mine.')).error === undefined && (await back.ask(`${A}state`)).shut.handle === h('bad') && (await back.ask(`${A}state`)).objected === true)
await back.ask(`${A}object`, 'I was joking with a friend. Ask Bob.')
const says = (await boss.ask(`${S}objections`)).filter((o) => o.who.handle === h('bad'))
ok('staff have it once, with why it was shut and by whom', says.length === 1 && says[0].text.endsWith('Ask Bob.') && says[0].why === 'Rude again and again' && says[0].shutBy === h('boss'))
await boss.ask(`${S}answer`, says[0].id, false, 'We asked Bob')
ok('it stays shut, and they are told', (await wait(mail('bad'), 2)).some((m) => /stays shut$/.test(m.subject) && m.text.includes('We asked Bob')) && (await bob.fails('not-found', 'social/user', h('bad'))) && !(await boss.ask(`${S}objections`)).some((o) => o.who.handle === h('bad')))
await back.ask(`${A}object`, 'Bob says he does not mind at all.')
await boss.ask(`${S}answer`, (await boss.ask(`${S}objections`)).find((o) => o.who.handle === h('bad')).id, true)
ok('or it is open again', (await bob.ask('social/user', h('bad'))).user.handle === h('bad') && (await boss.fails('not-found', `${S}answer`, says[0].id, true)))

// ---- the log
const did = (await log()).filter((x) => x.by === h('boss') && x.who === h('bad')).map((x) => x.did).reverse()
ok(`all that staff did is written down, in its order (${did.join(', ')})`, did.join() === 'hide,undo,hide,hide,nothing,hide,ban,stays,unban')
ok('and nobody else reads it', (await Promise.all(['log', 'objections', 'reports', 'health'].map((m) => bob.fails('not-found', S + m)))).every(Boolean) && await bob.fails('not-found', `${S}answer`, 'x', true))
await enter(back, mail('bad')); await back.ask(`${A}close`, h('bad'))
const left = JSON.stringify([...await db(`SELECT * FROM staff_log`), ...await db(`SELECT * FROM reports`), ...await db(`SELECT * FROM objections`)])
ok('of a closed account the log says what was done and no more whose it was', !left.includes(ids.bad) && !left.includes(h('bad')) && !left.includes('Rude again') && (await db(`SELECT COUNT(*) FROM staff_log WHERE about_id = 'gone' AND by_id = '${ids.boss}'`))[0][0] >= 9)
await db(`UPDATE reports SET done_at = 1 WHERE mail = '${who}' AND done_at IS NOT NULL`); await cron()
ok('whom to answer is forgotten half a year after', (await db(`SELECT COUNT(*) FROM reports WHERE mail = '${who}' AND done_at IS NOT NULL`))[0][0] === 0)
await db(`UPDATE users SET staff = 0 WHERE id = '${ids.boss}'`)
done()
