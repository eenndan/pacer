// What is said under a comparison, in a duel, in a day and in a review can be reported by itself, and taken out of sight (SRV-98).
import { BASE, as, cron, done, monthOld, ok, reportsOf, sampleDrive, unbroken } from '../client.mjs'
import { webm } from '../files.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const C = 'community/', S = 'more/staff/', h = (x) => `sd_${x}_${run}`, [bad, bob, cat, boss] = await Promise.all(['bad', 'bob', 'cat', 'boss'].map((x) => as(h(x))))
await db(`UPDATE users SET staff = 1 WHERE handle = '${h('boss')}'`); await monthOld(bad, bob, cat)
const given = await sampleDrive(), share = (who, more = {}) => who.ask('social/share', { track: { name: `Said ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
await unbroken(864e5, 60)   // a day is made of a lap that was driven on it
const his = await share(bad), hers = await share(bob, { track: { id: his.track.id } })
await bad.ask('social/follow', h('bob')); await bob.ask('social/follow', h('bad'))
// Each: where it is said, who sees it there, and who does not.
const pair = await bob.ask(`${C}analyses/postAnalysis`, { a: his.id, b: hers.id, title: 'Two', text: '', notes: [], visibility: 'public' })
const duel = await bob.ask(`${C}duels/askDuel`, { handle: h('bad'), trackId: his.track.id, vehicleClass: 'Senior', format: 'best', days: 7 }); await bad.ask(`${C}duels/answerDuel`, duel.id, true)
const from = Math.floor(Date.now() / 864e5) * 864e5, day = await bob.ask(`${C}days/makeDay`, { key: `said-${run}`, from, date: new Date(from).toISOString().slice(0, 10), trackId: his.track.id })
await bob.ask(`${C}days/askToDay`, day.id, [h('bad')])
await bad.ask(`${C}days/joinDay`, day.id, true)
const q = await bob.ask(`${C}reviews/askReview`, { postId: hers.id, vs: his.id, ask: 'Where?', to: { handles: [h('bad')] } })
await bad.ask(`${C}analyses/commentAnalysis`, pair.id, 'Rude under it'); await bad.ask(`${C}duels/sayInDuel`, duel.id, 'Rude in a duel'); await bad.ask(`${C}days/sayInDay`, day.id, 'Rude in a day')
await bad.ask(`${C}reviews/sendReview`, q.id, { notes: [{ atM: 20, kind: 'try', text: 'Rude note' }], first: 1, summary: 'Rude review' })
const reviewed = async (who) => (await who.ask(`${C}reviews/reviewRequest`, q.id)).reviews
const places = { 'analysis-comment': { all: (who) => who.ask(`${C}analyses/analysisComments`, pair.id), text: 'Rude under it', open: true }, 'duel-word': { all: (who) => who.ask(`${C}duels/duelTalk`, duel.id), text: 'Rude in a duel', open: true },
  'day-word': { all: (who) => who.ask(`${C}days/dayTalk`, day.id), text: 'Rude in a day' }, review: { all: reviewed, text: 'Rude review\nRude note' } }
const reports = async (done) => await reportsOf(boss, done), news = async (who) => (await who.ask('social/activity', null)).items.map((n) => n.text ?? '').join('\n')
ok('she hears of the review as it comes', (await news(bob)).includes('Rude review'))
for (const [kind, x] of Object.entries(places)) {
  const [one] = await x.all(bob), id = one.id, r = await bob.raw('social/report', kind, id, 'Rude or hateful')
  ok(`${kind}: reported as it was, with whose it is`, r.value?.text === x.text && r.value.who.handle === h('bad'))
  ok(`${kind}: nobody reports their own, and only who sees it`, await bad.fails('invalid', 'social/report', kind, id, 'Spam') && await (await as()).fails('signed-out', 'social/report', kind, id, 'Spam') && (x.open || await cat.fails('not-found', 'social/report', kind, id, 'Spam')))
  const got = (await reports()).find((y) => y.kind === kind && y.aboutId === id)
  ok(`${kind}: staff have it, then and now`, got?.text === x.text && got.now.text === x.text && !got.now.hidden)
  if (!got) continue
  await boss.ask(`${S}decide`, got.key, 'hide', 'Not in this tone')
  ok(`${kind}: out of sight for others, not for who wrote it`, (await x.all(bob)).length === 0 && (await x.all(bad)).length === 1 && (await reports(true)).find((y) => y.aboutId === id).now.hidden === true)
  ok(`${kind}: who wrote it hears of it, and why`, /^(A comment( in a (duel|day))?|A comparison|A review) of yours was taken out of sight/m.test(await news(bad)) && (await news(bad)).includes('Not in this tone'))
  ok(`${kind}: out of sight it is not reported again`, await bob.fails('not-found', 'social/report', kind, id, 'Spam'))
  if (kind === 'analysis-comment') ok('nor counted', (await bob.ask(`${C}analyses/analysis`, pair.id)).commentCount === 0)
  if (kind === 'review') ok('nor in her Activity, nor as an answer', !(await news(bob)).includes('Rude review') && (await bob.ask(`${C}reviews/reviewRequest`, q.id)).state === 'open')
  await boss.ask(`${S}undo`, (await reports(true)).find((y) => y.aboutId === id).key)
  ok(`${kind}: and taken back it is there again`, (await x.all(bob)).length === 1 && (kind !== 'analysis-comment' || (await bob.ask(`${C}analyses/analysis`, pair.id)).commentCount === 1))
  await boss.ask(`${S}decide`, got.key, 'nothing')
}
await db(`UPDATE reports SET done_at = done_at - 700000 WHERE done_at IS NOT NULL AND told_at IS NULL AND by_id IN (SELECT id FROM users WHERE handle IN ('${h('bob')}', '${h('cat')}'))`); await cron()   // its own alone: another check waits for that hour
ok('whoever reported hears what became of it, by names people use', /comment you reported: it stays/.test(await news(bob)) && /review you reported: it stays/.test(await news(bob)) && !/duel-word|day-word|analysis-comment you/.test(await news(bob)))
await db(`UPDATE day_words SET text = text || '!' WHERE id = '${(await places['day-word'].all(bob))[0].id}'`)   // as it was it is not open again (weapon.mjs)
await bob.ask('social/report', 'day-word', (await places['day-word'].all(bob))[0].id, 'Spam'); await cat.ask('social/report', 'analysis-comment', (await places['analysis-comment'].all(cat))[0].id, 'Spam'); await cat.ask('social/report', 'driver', h('bob'), 'Spam')
await db(`UPDATE reports SET at = at + 60000 WHERE by_id = (SELECT id FROM users WHERE handle = '${h('cat')}') AND kind = 'analysis-comment'`)
const queue = (await reports()).filter((r) => r.who?.handle === h('bad') || r.who?.handle === h('bob')).map((r) => r.kind)
ok(`new reports stand behind those that wait: nobody buries one (${queue.join()})`, queue.join() === 'day-word,driver,analysis-comment')
// Said again with another reason, a report has waited as long; and what nobody changed does not look changed.
await bob.ask('social/report', 'day-word', (await places['day-word'].all(bob))[0].id, 'Something else')
ok('reported again it keeps its place', (await reports()).filter((r) => r.who?.handle === h('bad') || r.who?.handle === h('bob')).map((r) => r.kind).join() === queue.join())
const q2 = await cat.ask('social/share', { track: { id: his.track.id }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }).then((l) => cat.ask(`${C}reviews/askReview`, { postId: l.id, ask: 'And here?', to: { anyone: true } }))
const look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }, talk = { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound: 'audio/webm' }
const bare = await bad.ask(`${C}reviews/sendReview`, q2.id, { notes: [{ atM: 20, kind: 'try', text: 'Only a note' }], first: 1, summary: '' }), th = await bad.ask(`${C}messages/startThread`, [h('bob')]), voiced = await bad.ask(`${C}messages/send`, th.id, { text: 'Listen', attach: { kind: 'compare', a: his.id, b: hers.id }, talk, sound: await bad.put(webm()) })
await cat.ask('social/report', 'review', bare.id, 'Spam'); await bob.ask('social/report', 'message', voiced.id, 'Spam')
const same = (await reports()).filter((r) => r.aboutId === bare.id || r.aboutId === voiced.id)
ok(`an empty line or a voice does not look like a change (${same.map((r) => JSON.stringify(r.now.text)).join()})`, same.length === 2 && same.every((r) => r.text === r.now.text))
// What was said by voice stands beside it in words, and counts as said.
const sound = await bad.put(webm()), told = await cat.ask('social/share', { track: { id: his.track.id }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'Two', visibility: 'public' }).then((l) => cat.ask(`${C}reviews/askReview`, { postId: l.id, vs: his.id, ask: 'By voice?', to: { anyone: true } }).then((k) => bad.ask(`${C}reviews/sendReview`, k.id, { notes: [], first: 1, summary: '', spoken: { a: l.id, b: his.id, talk: { ...talk, words: 'I will find you' } }, sound })).catch((e) => e))
await cat.ask('social/report', 'review', told.id, 'Rude or hateful')
const spoke = (await reports()).find((r) => r.aboutId === told.id), heard = (await reports()).find((r) => r.aboutId === voiced.id)
ok(`staff read what was said by voice, in a review and in a message, and it does not look changed (${JSON.stringify(spoke?.text)})`, spoke?.text === '(with a voice)\nI will find you' && spoke.now.text === spoke.text && heard.text === 'Listen\n(with a voice)\nHere.\n(with a compare)')
// Two decisions about one thing: the list says the last, and takes back the last.
const said2 = (await places['day-word'].all(bob))[0].id, mine = async (who) => (await db(`SELECT id FROM reports WHERE about_id = '${said2}' AND by_id = (SELECT id FROM users WHERE handle = '${h(who)}')`))[0][0]
await boss.ask(`${S}decide`, await mine('bob'), 'nothing'); await cat.fails('not-found', 'social/report', 'day-word', said2, 'Spam')
await db(`INSERT INTO reports (id, by_id, kind, about_id, reason, at, was, done_at, outcome) SELECT 'later-${run}', (SELECT id FROM users WHERE handle = '${h('cat')}'), kind, about_id, reason, at + 1000, was, done_at - 5000, 'done' FROM reports WHERE id = '${await mine('bob')}'`)
ok('of two decisions about one thing the last is told', (await reports(true)).find((r) => r.aboutId === said2).outcome === 'nothing')
// Shut out and let in again: what they said goes and comes with them, but for what was hidden by itself.
const anew = () => db(`DELETE FROM reports WHERE done_at IS NOT NULL AND by_id = (SELECT id FROM users WHERE handle = '${h('bob')}')`)   // what was settled and is as it was is not open again for him (weapon.mjs)
await anew()
const word = (await places['duel-word'].all(bob))[0]; await bob.ask('social/report', 'duel-word', word.id, 'Spam')
await boss.ask(`${S}hide`, 'duel-word', word.id, true, 'Rude')
const ids = Object.fromEntries(await Promise.all(Object.entries(places).filter(([k]) => k !== 'duel-word').map(async ([k, x]) => [k, (await x.all(bob))[0].id])))
await bad.ask(`${C}duels/sayInDuel`, duel.id, 'Another in a duel'); ids['duel-word'] = (await places['duel-word'].all(bob))[0].id
await boss.ask(`${S}ban`, h('bad'), true, 'Rude')
ok('shut out: nor does a report give it to who has the id', (await Promise.all(Object.entries(ids).map(([kind, id]) => bob.fails('not-found', 'social/report', kind, id, 'Spam')))).every(Boolean))
ok('shut out: nothing of theirs is read', (await Promise.all(Object.values(places).filter((x) => x !== places['duel-word']).map((x) => x.all(bob).catch(() => [])))).every((l) => !l.length))
await boss.ask(`${S}ban`, h('bad'), false)
ok('let in again: all of it but what was hidden by itself', (await places['analysis-comment'].all(bob)).length === 1 && (await places['day-word'].all(bob)).length === 1 && (await reviewed(bob)).length === 1 && (await places['duel-word'].all(bob)).map((w) => w.text).join() === 'Another in a duel')
// Whose account is closed: a report keeps nothing of what they wrote.
await anew()
for (const [kind, x] of Object.entries(places)) if (kind !== 'duel-word') await bob.ask('social/report', kind, (await x.all(bob))[0].id, 'Spam')
const once = await as(h('bad')), back = await once.ask(`${C}days/sayInDay`, day.id, 'Rude and taken back').then(async () => (await places['day-word'].all(bob)).find((w) => w.text === 'Rude and taken back'))
await bob.ask('social/report', 'day-word', back.id, 'Spam'); await once.ask(`${C}days/unsayInDay`, back.id)
ok('one that was taken back stands in the report until then, for staff and not for who reported it', (await reports()).some((r) => r.text === 'Rude and taken back') && !(await bob.ask('social/reports')).some((r) => r.text === 'Rude and taken back'))
await once.ask('more/account/close', h('bad'), true)
ok('closed: the reports keep nothing of what they wrote', !/Rude (under|in a|review|note|and)|sd_bad/.test(JSON.stringify(await db(`SELECT was, words FROM reports WHERE by_id = (SELECT id FROM users WHERE handle = '${h('bob')}')`))))
done()
