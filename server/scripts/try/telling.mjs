// What one is told of (SRV-99): the bell for one driver, a time away, and what waits for an answer. (A week of it, before and after: web/docs/walks/2026-12-28-told-of.md.)
import { as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), name = (x) => `tel_${x}_${run}`, [max, jo, leo, ruth, shy, out] = await Promise.all(['max', 'jo', 'leo', 'ruth', 'shy', 'out'].map((x) => as(name(x)))), given = await sampleDrive(), S = (x) => `social/${x}`, BELL = 'more/ties/bell'
const share = (who, by = 0, more = { track: { id: there } }) => { const k = (given.lapTimeS + by) / given.lapTimeS; return who.ask(S('share'), { lapTimeS: +(given.lapTimeS + by).toFixed(3), trace: { ...given.trace, t: given.trace.t.map((t) => +(t * k).toFixed(3)) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more }) }
const list = async (who) => (await who.ask(S('activity'), null)).items, posted = async (who) => (await list(who)).filter((i) => i.kind === 'posted'), count = (who) => who.ask(S('unread')), look = (who) => who.ask(S('seen'), Date.now())

const there = (await share(ruth, 9, { track: { name: `Telling ${run}` } })).track.id
// The bell.
ok('no bell for somebody not followed', await jo.fails('invalid', BELL, name('max'), true) && await (await as()).fails('signed-out', BELL, name('max'), true) && await max.fails('invalid', BELL, name('max'), true))
for (const p of [jo, leo, shy, out]) await p.ask(S('follow'), name('max'))
await max.ask(S('follow'), name('jo')); await look(max)
const old = await share(max, .7)
const rang = await jo.ask(BELL, name('max'), true)
ok('rung, it is so on their page, for who rang it alone', rang.bell === true && (await jo.ask(S('user'), name('max'))).bell === true && !(await leo.ask(S('user'), name('max'))).bell && !JSON.stringify(await max.ask(S('user'), name('jo'))).includes('bell'))
ok('and whom it is about hears nothing of it', (await count(max)) === 0)
await out.ask(BELL, name('max'), true); await out.ask(S('mute'), name('max'))
await look(jo)
const hidden = await share(max, 0, { track: { id: there }, visibility: 'private' })
ok('a lap for nobody rings no bell', (await posted(jo)).length === 0)
const first = await share(max, .5)
let on = await posted(jo)
ok('a lap: one line, with the lap, and not what was there before the bell', on.length === 1 && on[0].lap.id === first.id && on[0].of === 1 && on[0].who.handle === name('max') && (await count(jo)) === 1)
ok('who follows and rang no bell is told of no lap; nor who muted the driver', (await posted(leo)).length === 0 && (await count(leo)) === 0 && (await posted(out)).length === 0)
await look(jo)
const second = await share(max, .4)
on = await posted(jo)
ok('another that day: the same line, and the bell is still', on.length === 1 && on[0].lap.id === second.id && on[0].of === 2 && (await count(jo)) === 0)
await max.ask(S('setVisibility'), hidden.id, 'followers'); on = await posted(jo)
ok('one from before that is opened now calls nobody again', on.length === 1 && on[0].of === 2 && (await count(jo)) === 0)
await max.ask(S('remove'), second.id); on = await posted(jo)
ok('taken away, it is not counted', on.length === 1 && on[0].of === 1)
await max.ask(S('remove'), first.id); await max.ask(S('setVisibility'), hidden.id, 'private')
await max.ask(S('remove'), old.id)
ok('none left: no line', (await posted(jo)).length === 0)
// Hidden and shown again, or taken away and shared anew: nobody is called twice in a day (it rang each time).
await look(jo)
const shows = []; for (const v of ['public', 'private', 'public', 'private', 'public']) { await max.ask(S('setVisibility'), hidden.id, v); shows.push(await count(jo)); await look(jo) }
ok('they saw that none was left: the next one calls, and hidden and shown again it does not', shows.join() === '1,0,0,0,0', shows)
await max.ask(S('setVisibility'), hidden.id, 'private')
const anew = await share(max, .65)
ok('nor does another in its place, a second time that day', (await count(jo)) === 0 && (await posted(jo)).length <= 1)
await max.ask(S('remove'), anew.id); await max.ask(S('setVisibility'), hidden.id, 'private')
// A lap that goes past the reader says so, and is not told twice.
await share(jo, 2); await look(jo)
await share(max, 1); await share(max, .95)
const past = (await list(jo)).filter((i) => i.who.handle === name('max') && i.kind !== 'follow')
ok('a lap that went past them, and another that day, call once', past.filter((i) => i.kind !== 'posted').length === 1 && (await count(jo)) === 1)
await share(max, .9)
ok('with the bell off, no more', (await jo.ask(BELL, name('max'), false)).bell === undefined && (await posted(shy)).length === 0)
await jo.ask(BELL, name('max'), true); await jo.ask(S('follow'), name('max'), false)
ok('whoever follows no more has no bell, and none when they follow again', !(await jo.ask(S('user'), name('max'))).bell && !(await jo.ask(S('follow'), name('max'), true)).bell)
await shy.ask(BELL, name('max'), true); await max.ask(S('block'), name('shy')); await max.ask(S('block'), name('shy'), false)
ok('a block takes it too', !(await shy.ask(S('user'), name('max'))).bell)

// To whoever switched racing off, that a lap went past them says nothing: the bell does, once. And what is left of the day is told where the lap that went past somebody is taken back.
const [ann, kim, fast] = await Promise.all(['ann', 'kim', 'fast'].map((x) => as(name(x))))
for (const p of [ann, kim]) { await share(p, 4); await p.ask(S('follow'), name('fast')); await p.ask(BELL, name('fast'), true); await look(p) }
await ann.ask('more/kept/put', [{ c: 'my-look', id: 'quiet', v: { id: 'quiet', ver: 1, v: 'race' }, at: Date.now() }])
const quick = await share(fast, 3.5)
ok('racing switched off, the bell is heard', (await count(ann)) === 1 && (await posted(ann)).length === 1 && (await posted(kim)).length === 0 && (await count(kim)) === 1)
await share(fast, 6); await fast.ask(S('remove'), quick.id)
ok('the lap that went past them taken back, the other of that day is told', (await posted(kim)).length === 1 && (await posted(kim))[0].of === 1 && (await count(kim)) === 1)

const [slip, gus] = await Promise.all(['slip', 'gus'].map((x) => as(name(x))))
await gus.ask(S('follow'), name('slip')); await gus.ask(BELL, name('slip'), true)
const slipped = await share(slip, 5); await slip.ask(S('remove'), slipped.id); await look(gus); await share(slip, 5.1); await share(slip, 5.2)
ok('a lap taken back does not silence the day', (await count(gus)) === 1 && (await posted(gus)).length === 1 && (await posted(gus))[0].of === 2)

// What waits for an answer.
const club = await ruth.ask(S('makeClub'), { name: `Telling ${run}`, homeTrackId: there }), iso = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10), waiting = async (who) => ((await who.ask(S('activity'), null)).waiting ?? []).map((i) => i.kind).sort().join()
await leo.ask(S('joinClub'), club.id)
const his = await share(max, .8), day = await ruth.ask('more/clubs/tell', club.id, { text: 'Who comes?', on: iso(3) }); await ruth.ask('more/clubs/tell', club.id, { text: 'Thanks for Sunday' })
const ask = await max.ask('community/reviews/askReview', { postId: his.id, ask: 'Where?', to: { handles: [name('leo')] } }), duel = await jo.ask('community/duels/askDuel', { handle: name('leo'), trackId: there, vehicleClass: 'Senior', format: 'best', days: 7 })
ok('who asked is there, and what was only said is not', await waiting(leo) === 'club,duel,review-asked')
await look(leo)
ok('looked at, nothing is new and they still wait', (await count(leo)) === 0 && await waiting(leo) === 'club,duel,review-asked')
for (let i = 0; i < 24; i++) await (i % 2 ? jo : ruth).ask(S('comment'), his.id, `@${name('leo')} ${i}`)
const page = await leo.ask(S('activity'), null)
ok('...also when they are pages down', page.next && !page.items.some((i) => i.kind === 'duel') && page.waiting.length === 3 && !(await leo.ask(S('activity'), page.next)).waiting)
// A dozen lines that ask nothing pushed out the one that does.
const more = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => as(name(`boss${i}`))))
for (const [i, b] of more.entries()) { const k = await b.ask(S('makeClub'), { name: `Loud ${i} ${run}`, homeTrackId: there }); await leo.ask(S('joinClub'), k.id); for (let n = 0; n < 4; n++) { const w = await b.ask('more/clubs/tell', k.id, { text: `Word ${n}`, ...(i > 2 ? { on: iso(n + 2) } : {}) }); if (i > 2) await leo.ask('more/clubs/answer', w.id, { yes: true }) } }
ok('...also under a dozen lines of clubs that ask nothing, and a dozen days that are answered', await waiting(leo) === 'club,duel,review-asked')
await leo.ask('more/clubs/answer', day.id, { yes: true }); await leo.ask('community/duels/answerDuel', duel.id, false)
ok('answered, they wait no more; a no is an answer', await waiting(leo) === 'review-asked')
await max.ask('community/reviews/closeReview', ask.id)
ok('nor for what is closed', await waiting(leo) === '' && (await list(leo)).every((i) => i.kind !== 'review-asked' || i.off))
ok('and nobody signed out is waited for', !(await (await as()).ask(S('activity'), null)).waiting)

// Away.
const away = (who, at) => who.ask('more/kept/put', [{ c: 'my-look', id: 'away', v: { id: 'away', ver: 1, v: at === null ? null : String(at) }, at: Date.now() }])
await look(leo); await away(leo, Date.now() + 7 * 864e5)
await jo.ask(S('comment'), (await share(leo, 3)).id, 'Nice'); await ruth.ask('more/clubs/tell', club.id, { text: 'One more thing' })
const thread = await jo.ask('community/messages/startThread', [name('leo')]); await leo.ask(S('follow'), name('jo')); await jo.ask('community/messages/send', thread.id, { text: 'Back soon?' })
ok('away: nothing is counted, and all of it is in the list', (await count(leo)) === 0 && (await list(leo)).filter((i) => ['comment', 'club'].includes(i.kind) && i.text !== 'Who comes?').length >= 2)
ok('a message is', (await leo.ask('community/messages/unreadThreads')) === 1)
await away(leo, Date.now() - 1000)
const after = await count(leo)
ok('over by itself, it is counted', after === 2, after)
await away(leo, Date.now() + 864e5); await away(leo, null)
ok('and so when they say that they are back', (await count(leo)) === 2)
ok('no other word is taken for a time', !(await leo.raw('more/kept/put', [{ c: 'my-look', id: 'away', v: { id: 'away', ver: 1, v: 'for ever' }, at: Date.now() }])).value || (await count(leo)) === 2)
done()
