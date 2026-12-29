// Reports about messages, stories and comparisons, from somebody without an account, what staff do and what is told of it, and an objection of somebody shut out (SRV-98).
import { BASE, as, cron, done, monthOld, ok, reportsOf, sampleDrive, unbroken } from '../client.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const A = 'more/account/', M = 'community/messages/', S = 'more/staff/', h = (x) => `nt_${x}_${run}`, mail = (x) => `${h(x)}@example.test`, [bad, bob, cat, boss] = await Promise.all(['bad', 'bob', 'cat', 'boss'].map((x) => as(h(x)))), ids = Object.fromEntries((await db(`SELECT handle, id FROM users WHERE handle LIKE 'nt\\_%\\_${run}' ESCAPE '\\'`)).map(([k, v]) => [k.split('_')[1], v]))
await db(`UPDATE users SET staff = 1, email = '${mail('boss')}' WHERE id = '${ids.boss}'`); await db(`UPDATE users SET email = '${mail('bad')}' WHERE id = '${ids.bad}'`); await db(`UPDATE users SET messages_for = 'everyone' WHERE handle LIKE 'nt\\_%\\_${run}' ESCAPE '\\'`)
await monthOld(bob, cat)   // who report more here than one does on a first day
const mails = async (to) => boss.ask(`${A}outbox`, to), list = async (done) => await reportsOf(boss, done), of = async (id, done) => (await list(done)).find((r) => r.aboutId === id), 
  // Page by page: others of these scripts act as staff at the same time, and on a slow machine what this one did first was behind the first fifty.
  log = async () => { const all = []; for (let next = null, n = 0; n < 40; n++) { const p = await boss.ask(`${S}log`, ...(next ? [next] : [])); all.push(...p.items); if (!(next = p.next)) break } return all }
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
await boss.ask(`${S}decide`, (await of(rude.id)).key, 'hide', 'Not here'); await boss.ask(`${S}decide`, (await of(tale.id)).key, 'hide', 'Not here'); await boss.ask(`${S}decide`, (await of(pair.id)).key, 'nothing')
ok('a story and a comparison as well', await bob.fails('not-found', 'community/stories/story', tale.id) && (await bad.ask('community/stories/story', tale.id)).id === tale.id && (await bob.ask('community/analyses/analysis', pair.id)).id === pair.id)

// ---- without an account
await unbroken(36e5, 90)   // sixty an hour, and three mails a day to one address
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
for (let i = 0; i < 60; i++) await guest.once('more/notices/tell', { ...draft, where: `Nowhere ${i}` })
ok('without end neither, nor mail to one who did not ask', (await guest.once('more/notices/tell', draft)).error?.code === 'unavailable' && (await mails(who)).length <= 3)

// ---- staff are told, and those who reported
const clean = async () => { await db(`DELETE FROM upkeep WHERE k = 'told-staff'`); await cron(); await new Promise((r) => setTimeout(r, 200)) }
const heads = async () => (await db(`SELECT text FROM outbox WHERE to_email = '${mail('boss')}' AND subject LIKE 'Pacer: %new report%'`)).map((r) => r[0]), before = (await heads()).length   // other checks let the clean-up run too
await clean()
let news = []
for (let i = 0; i < 40 && (news = await heads()).length <= before; i++) await new Promise((r) => setTimeout(r, 50))
ok('staff get a mail that there are reports: how many and how old, not what', news.length > before && news.every((x) => /^\d+ waits? for a decision/.test(x) && !/Rude|child|nt_/.test(x)))
await cron()
ok('and not every quarter of an hour', (await heads()).length === news.length)
const waits = (await boss.ask(`${A}state`)).waiting
ok('they see in Settings and among the server’s state how many wait', waits >= 1 && (await boss.ask(`${S}health`)).says.some((s) => /reports? waits? for a decision$/.test(s.line)) && (await bob.ask(`${A}state`)).waiting === undefined)
ok('nothing is hidden and nobody shut out without a word why, and it all stays as it was', (await Promise.all([[`${S}decide`, lapReport.key, 'hide'], [`${S}decide`, lapReport.key, 'ban', '  '], [`${S}hide`, 'lap', his.id, true], [`${S}hideAt`, `#/lap/${his.id}`], [`${S}ban`, h('bad')]].map((q) => boss.raw(...q)))).every((x) => x.error?.code === 'invalid' && /Write why/.test(x.error.message)) && !(await bob.raw('social/post', his.id)).error)
await boss.ask(`${S}decide`, lapReport.key, 'hide', 'It shows a child')
await cron()
ok('a decision is told only after a while, for it may be taken back', !(await mails(who)).some((m) => m.text.includes('taken out of sight')) && !(await told(bob)).some((x) => /you reported/.test(x)))
await db(`UPDATE reports SET done_at = done_at - 700000 WHERE done_at IS NOT NULL AND about_id IN ('${his.id}', '${rude.id}', '${tale.id}', '${pair.id}')`)
await cron(); await cron()
const answer = (await mails(who)).filter((m) => m.text.includes('A person looked')), heard = (await told(bob)).filter((x) => /you reported/.test(x))
ok('then who reported hears what became of it, once: by mail with the reason and what else they can do, or in Activity', answer.length === 1 && answer[0].text.includes('It shows a child') && answer[0].text.includes(got.ref) && /court/.test(answer[0].text) && heard.length === 3 && heard.some((x) => /comparison you reported: it is not there any more/.test(x))   /* with the lap in it, hidden meanwhile */ && heard.some((x) => /message you reported: it was taken out of sight/.test(x)))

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
await enter(back, mail('bad')); await back.ask(`${A}close`, h('bad'), true)
const left = JSON.stringify([...await db(`SELECT * FROM staff_log`), ...await db(`SELECT * FROM reports`), ...await db(`SELECT * FROM objections`)])
ok('of a closed account the log says what was done and no more whose it was', !left.includes(ids.bad) && !left.includes(h('bad')) && !left.includes('Rude again') && (await db(`SELECT COUNT(*) FROM staff_log WHERE about_id = 'gone' AND by_id = '${ids.boss}'`))[0][0] >= 9)
await db(`UPDATE reports SET done_at = 1 WHERE mail = '${who}' AND done_at IS NOT NULL`); await cron()
ok('whom to answer is forgotten half a year after', (await db(`SELECT COUNT(*) FROM reports WHERE mail = '${who}' AND done_at IS NOT NULL`))[0][0] === 0)

// ---- what is told is true
const eve = await as(h('eve')), eid = (await eve.ask('social/me')).id, boss2 = await as(h('kim')), other = await as(undefined, '', `9.${run.length}.${Date.now() % 250}.2`), say = async (where, to) => { await db(`DELETE FROM limits WHERE key LIKE 'notice%|9.${run.length}.%'`); return (await other.ask('more/notices/tell', { ...draft, where, mail: to })).ref }, open = async (ref) => (await list()).find((r) => r.said.some((x) => x.ref === ref)), old = async () => { await db(`UPDATE reports SET done_at = done_at - 700000 WHERE done_at IS NOT NULL AND told_at IS NULL AND (mail LIKE '%${run}%' OR by_id IN (SELECT id FROM users WHERE handle LIKE 'nt\\_%\\_${run}' ESCAPE '\\'))`); await db(`DELETE FROM limits WHERE key LIKE 'answer-mail%'`); await cron() }, last = async (to) => { for (let i = 0; ; i++) { const t = (await mails(to)).find((m) => m.text.includes('A person looked'))?.text; if (t || i > 40) return t ?? ''; await new Promise((r) => setTimeout(r, 50)) } }   // the clean-up another check let run may be at it
await db(`UPDATE users SET staff = 1, email = '${mail('kim')}' WHERE handle = '${h('kim')}'`); await db(`UPDATE users SET email = '${mail('eve')}' WHERE id = '${eid}'`)
const [l1, l2, l3, l4] = await Promise.all(['one', 'two', 'three', 'four'].map((n) => share(eve, n))), [m1, m2, m3] = ['a', 'b', 'c'].map((x) => `true_${x}_${run}@example.test`)
const r1_ = await open(await say('A message to my son, I have no link', m1))
ok('what was told in words alone cannot be "hidden", and is settled as something done', await boss.fails('invalid', `${S}decide`, r1_.key, 'hide') && (await boss.raw(`${S}hideAt`, `${BASE}/#/lap/${l1.id}`, 'It names a child')).value?.kind === 'lap' && (await bob.fails('not-found', 'social/post', l1.id)) && await bob.fails('not-found', `${S}hideAt`, `#/lap/${l2.id}`) && await boss.fails('invalid', `${S}hideAt`, 'nowhere') && !(await boss.raw(`${S}decide`, r1_.key, 'done', 'We took the lap away')).error)
const r2_ = await open(await say(`#/lap/${l2.id}`, m2)); await eve.ask('social/remove', l2.id); await boss.ask(`${S}decide`, r2_.key, 'nothing')
await old()
ok('who reported hears that something was done, and of what its author took away that it is gone: never that it stays', /We did something about it/.test(await last(m1)) && (await last(m1)).includes('We took the lap away') && /not there any more/.test(await last(m2)) && !/It stays/.test(await last(m1) + await last(m2)))

// ---- two of staff at once
let odd = 0
for (let i = 0; i < 6; i++) {
  await bob.ask('social/report', 'lap', l3.id, 'Spam')
  const { key } = await of(l3.id), two = await Promise.all([boss.raw(`${S}decide`, key, 'nothing'), boss2.raw(`${S}decide`, key, 'hide', 'Not here')]), gone = await bob.fails('not-found', 'social/post', l3.id), is = await of(l3.id, true)
  if (two.filter((x) => !x.error).length !== 1 || (is.outcome === 'hide') !== gone) odd++
  await boss.ask(`${S}undo`, is.key)
  if (await bob.fails('not-found', 'social/post', l3.id)) odd++
}
ok('two of staff who decide at once: the first has it, and what is said of it is what was done', !odd)

// ---- hidden for itself, while its author is shut out
await boss.ask(`${S}ban`, h('eve'), true, 'For a while')
await boss.ask(`${S}decide`, (await of(l3.id)).key, 'hide', 'Shows a child')
ok('that cannot be taken back while the account is shut, and the report stays settled', await boss.fails('invalid', `${S}undo`, (await of(l3.id, true)).key) && (await of(l3.id, true)).outcome === 'hide')
const her = await as(); await enter(her, mail('eve')); await her.ask(`${A}object`, 'It was my brother who wrote that.')
const { id: ob } = (await boss.ask(`${S}objections`)).find((o) => o.who.handle === h('eve')), both = await Promise.all([boss.raw(`${S}answer`, ob, true), boss2.raw(`${S}answer`, ob, false), boss.raw(`${S}answer`, ob, true), boss2.raw(`${S}answer`, ob, false)])
await new Promise((r) => setTimeout(r, 300))
ok('an objection is answered once, with one mail', both.filter((x) => !x.error).length === 1 && (await mails(mail('eve'))).filter((m) => /open again$|stays shut$/.test(m.subject)).length === 1)
await boss.ask(`${S}ban`, h('eve'), false)
ok('open again, what was hidden for itself stays so, and the rest is back', await bob.fails('not-found', 'social/post', l3.id) && (await bob.ask('social/post', l4.id)).id === l4.id)

// ---- settled anew, and what cannot be done
await bob.ask('social/report', 'lap', l4.id, 'Spam'); await boss.ask(`${S}decide`, (await of(l4.id)).key, 'nothing'); await old()
await db(`UPDATE laps SET caption = 'four, and rude' WHERE id = '${l4.id}'`)   // as it was it is not open again (weapon.mjs)
await bob.ask('social/report', 'lap', l4.id, 'Spam'); await boss.ask(`${S}decide`, (await of(l4.id)).key, 'hide', 'Not here'); await old()
const lapSaid = (await told(bob)).filter((x) => /lap you reported/.test(x))
ok('settled another way the second time, whoever reported hears that, and no more the first', lapSaid.filter((x) => /taken out of sight/.test(x)).length >= 1 && !lapSaid.some((x) => /it stays/.test(x)))
await boss.ask(`${S}undo`, (await of(l4.id, true)).key); await boss.ask(`${S}decide`, (await of(l4.id)).key, 'nothing')
await boss.ask(`${S}ban`, h('eve'), true, 'Not here'); const h2 = await as(); await enter(h2, mail('eve')); await h2.ask(`${A}object`, 'Once more, it was not me.')
await db(`CREATE TRIGGER nt_no BEFORE UPDATE OF banned_at ON users WHEN NEW.banned_at IS NULL AND NEW.id = '${eid}' BEGIN SELECT RAISE(ABORT, 'no'); END`)
const ob2 = async () => (await boss.ask(`${S}objections`)).find((o) => o.who.handle === h('eve')), broke = await boss.raw(`${S}answer`, (await ob2()).id, true); await db(`DROP TRIGGER nt_no`)
ok('an answer that could not be carried out leaves the objection open', !!broke.error && !!(await ob2()) && !(await boss.raw(`${S}answer`, (await ob2()).id, true)).error && (await bob.ask('social/user', h('eve'))).user.handle === h('eve'))
await db(`UPDATE laps SET caption = 'four, once more' WHERE id = '${l4.id}'`)
await bob.ask('social/report', 'lap', l4.id, 'Spam'); await boss.ask(`${S}decide`, (await of(l4.id)).key, 'hide', 'Not here'); const bobs = (await of(l4.id, true)).key; await boss.ask(`${S}hide`, 'lap', l4.id, false); await cat.ask('social/report', 'lap', l4.id, 'Spam')
await boss.ask(`${S}ban`, h('eve'), true, 'Not here'); await boss.ask(`${S}undo`, bobs).catch(() => {}); const cats = (await db(`SELECT done_at FROM reports WHERE about_id = '${l4.id}' AND by_id = '${ids.cat}'`))[0][0]; await boss.ask(`${S}ban`, h('eve'), false)
ok('what cannot be undone settles nobody else’s report', cats === null)
await boss.ask(`${S}decide`, (await of(l4.id)).key, 'nothing', `Eve of ${h('eve')} explained`); await old()
ok('(what staff wrote is read by whoever reported)', JSON.stringify(await db(`SELECT data FROM news WHERE user_id = '${ids.cat}'`)).includes(`Eve of ${h('eve')}`))

// ---- an address somebody else typed, and a closed account
await unbroken(864e5, 45)   // three a day, and the others tomorrow
for (let i = 0; i < 6; i++) await say(`Nowhere ${i}`, m3)
await db(`UPDATE reports SET done_at = 1 + ${Date.now()} - 700000, outcome = 'nothing' WHERE mail = '${m3}'`); await db(`DELETE FROM limits WHERE key LIKE 'answer-mail%'`); const had = (await mails(m3)).length; await cron(); await cron()
ok('a decision is a mail like the first: three a day to one address, and each says what to do if it was not you', (await db(`SELECT COUNT(*) FROM outbox WHERE to_email = '${m3}' AND text LIKE '%A person looked%'`))[0][0] === 3 && (await db(`SELECT COUNT(*) FROM reports WHERE mail = '${m3}' AND told_at IS NULL AND tell_at > ${Date.now()}`))[0][0] === 3 && had > 0 && (await mails(m3)).every((m) => m.text.includes('there is nothing to do')))
const r4 = await say(`#/lap/${l4.id}`, m3.replace('_c_', '_d_')); await boss.ask(`${S}decide`, (await open(r4)).key, 'nothing', `Eve of ${h('eve')} explained`)
await say(`#/lap/${l4.id}`, m3.replace('_c_', '_e_'))
const again = await as(); await enter(again, mail('eve')); await again.ask(`${A}close`, h('eve'), true); await old()
ok('of a closed account no words are left, neither theirs nor about them, and who reported hears that it is gone', !JSON.stringify(await db(`SELECT data FROM news`)).includes(h('eve')) && !JSON.stringify(await db(`SELECT * FROM reports WHERE about_id = '${l4.id}'`)).match(/Eve of|my child/) && /not there any more/.test(await last(m3.replace('_c_', '_e_'))))
await db(`UPDATE users SET staff = 0 WHERE id = '${ids.boss}' OR handle = '${h('kim')}'`)
done()
