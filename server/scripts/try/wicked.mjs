// What came in on one day (28 December 2026), used by people who mean ill (SRV-102): somebody who helps on a race day, "That is me" for another's times, a file of laps that was changed, somebody who is leaving, the list a coach keeps, and
// "See it as others do". Two strangers and a member of the club try; what each may not do is refused or comes to nothing, and what they may is seen by whoever it is about.
import { BASE, as, done, monthOld, ok, sampleDrive } from '../client.mjs'

const run = `${Date.now().toString(36)}${process.pid.toString(36).slice(-1)}w`, h = (x) => `wk_${x}_${run}`, [ruth, help, hana, evil, out] = await Promise.all(['ruth', 'help', 'hana', 'evil', 'out'].map((x) => as(h(x)))), nobody = await as(), g = await sampleDrive(), R = (m) => `more/races/${m}`, A = 'more/account/', DAY = 864e5
await monthOld(ruth, help, hana, evil, out)
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message); return a.result[0].results.rows }
const idOf = async (w) => (await w.ask('social/me')).id, [helpId, hanaId, evilId] = await Promise.all([help, hana, evil].map(idOf)), day_ = (ms) => new Date(ms).toISOString().slice(0, 10), today = day_(Date.now())
for (const [w, k] of [[hana, 'hana'], [evil, 'evil'], [help, 'help']]) await w.ask('social/updateMe', { handle: h(k), name: `${k[0].toUpperCase()}${k.slice(1)} ${run}`, bio: '' })
const club = await ruth.ask('social/makeClub', { name: `Wicked ${run}` }); for (const w of [help, hana, evil]) await w.ask('social/joinClub', club.id)
const day = { k: 'day', title: 'Race day', on: today, heats: 2 }, T = (driver, heat, ms) => ({ k: 'time', driver, heat, ms }), D = (id, name) => ({ k: 'driver', id, kart: id, name }), put = (w, id, ...ops) => w.raw(R('put'), club.id, id, ops), see = (id) => ruth.ask(R('at'), id)

// ---- somebody who helps on a race day
const r1 = `rc-${run}-aaaaaaaaaa`
await put(ruth, r1, day, D('1', 'Jo'), D('2', 'Mo'), D('3', ''), T('1', 1, 43000), T('1', 2, 42900), T('2', 1, 43100), T('3', 1, 44000)); await ruth.ask(R('hand'), r1, helpId, true)
await put(help, r1, T('2', 2, 43300)); await put(help, r1, D('9', ''))
await put(help, r1, { k: 'out', id: '1' }); let r = await see(r1)
ok('a helper takes nobody out who has a name: they and their times stay', r.drivers.some((d) => d.id === '1') && r.times.filter((t) => t.driver === '1').length === 2)
await put(help, r1, { k: 'out', id: '9' }); ok('but a kart nobody has and nothing is typed for', !(await see(r1)).drivers.some((d) => d.id === '9'))
await put(help, r1, D('4', ''), T('4', 1, 44000), { k: 'out', id: '3' }, { k: 'out', id: '4' }); await put(help, r1, D('G', 'Gone soon'), T('G', 1, 44000), { k: 'out', id: '3' }, { k: 'out', id: 'G' }, { k: 'out', id: '4' }); r = await see(r1)
ok('two karts do not vouch for one another, and a name made up for it stays with the times', r.times.some((t) => t.driver === 'G' && t.ms === 44000) && r.drivers.some((d) => d.id === 'G')); await put(ruth, r1, { k: 'out', id: 'G' }, D('3', ''), T('3', 1, 44000), { k: 'strike', driver: '3', heat: 1, ms: 44000, why: 'Cut' })
await put(help, r1, T('2', 1, 44000), { k: 'out', id: '3' }); ok('a kart without a name goes once its times stand with whoever drove it', !(await see(r1)).drivers.some((d) => d.id === '3') && (await see(r1)).times.some((t) => t.driver === '2' && t.ms === 44000))
ok('nor do they call the day another, or put it on another day', (await put(help, r1, { ...day, title: 'Mine now' })).error?.code === 'forbidden' && (await put(help, r1, { ...day, on: '2030-01-01' })).error?.code === 'forbidden' && (await see(r1)).on === today)
await put(ruth, r1, { k: 'final', on: true }); await put(help, r1, D('1', 'Mo'), D('2', 'Jo')); ok('nor change two names about once it is final', (await see(r1)).drivers.find((d) => d.id === '1').name === 'Jo'); ok('nor say that what is final is not', (await put(help, r1, { k: 'final', on: false })).error?.code === 'forbidden' && !!(await see(r1)).final)
await put(help, r1, { k: 'strike', driver: '1', heat: 1, ms: 43000, why: 'Because' }); r = await see(r1)
ok('what they strike out stays to be read, with whose doing it was', r.times.find((t) => t.ms === 43000)?.struck?.why === 'Because' && r.hands[r.times.find((t) => t.ms === 43000).cut].id === helpId)
await put(ruth, r1, { k: 'strike', driver: '2', heat: 1, ms: 43100, why: 'Seen by the marshal' }); await put(help, r1, { k: 'strike', driver: '2', heat: 1, ms: 43100, why: 'Nothing' }); ok('nor put another reason in the place of the organiser\'s', (await see(r1)).times.find((t) => t.ms === 43100).struck.why === 'Seen by the marshal')
await help.ask(R('put'), club.id, r1, [T('2', 2, 43210)], 'late-sending')
ok('they let nobody else in, and delete no day', await help.fails('forbidden', R('hand'), r1, evilId, true) && await help.fails('forbidden', R('drop'), r1))
await db(`UPDATE races SET on_date = '${day_(Date.now() - 5 * DAY)}', at = ${Date.now() - 5 * DAY} WHERE id = '${r1}'`)
ok('"for that day alone": some days after it they type no more, and it is said so', (await put(help, r1, T('1', 1, 40000))).error?.code === 'forbidden' && !(await help.ask(R('at'), r1)).may && !(await see(r1)).times.some((t) => t.ms === 40000))
ok('a sending that had arrived is still answered as one that had', !(await help.raw(R('put'), club.id, r1, [T('2', 2, 43210)], 'late-sending')).error)
ok('whoever runs the club still does, and lets nobody in to it any more', !(await put(ruth, r1, T('1', 2, 42800))).error && await ruth.fails('forbidden', R('hand'), r1, evilId, true) && !(await ruth.raw(R('hand'), r1, helpId, false)).error)
await db(`UPDATE races SET at = ${Date.now() - DAY} WHERE id = '${r1}'`); await ruth.ask(R('hand'), r1, helpId, true); ok('a day of long ago that is written down now has its three days too', !(await put(help, r1, T('1', 2, 42850))).error)
ok('a member who was never let types nothing, takes nobody out, strikes nothing', (await Promise.all([T('1', 1, 39000), { k: 'out', id: '1' }, { k: 'strike', driver: '1', heat: 2, ms: 42900, why: 'x' }].map((o) => put(evil, r1, o)))).every((x) => x.error?.code === 'forbidden'))
const r3 = `rc-${run}-cccccccccc`, may = async () => !!(await help.ask(R('at'), r3)).may; await put(ruth, r3, day, D('1', 'Jo'), T('1', 1, 43000)); await ruth.ask(R('hand'), r3, helpId, true)
await put(ruth, r3, { ...day, on: day_(Date.now() + DAY) }); ok('a day put right by one leaves who helps where they are', await may())
await put(ruth, r3, { ...day, on: day_(Date.now() + 30 * DAY) }); ok('put off for a month it is another day: they are let type again, or not', !(await may()) && (await put(help, r3, T('1', 1, 42000))).error?.code === 'forbidden'); await ruth.ask(R('hand'), r3, helpId, true); ok('and can be', await may())
await db(`UPDATE races SET on_date = '${day_(Date.now() - 40 * DAY)}', at = ${Date.now() - 40 * DAY} WHERE id = '${r3}'`); await put(ruth, r3, { ...day, on: today }); ok('one long over that is moved to today gives nobody back a right that had ended', !(await may()) && (await put(help, r3, T('1', 1, 42000))).error?.code === 'forbidden')
ok('two strangers are not told that there is such a day', await out.fails('not-found', R('at'), r1) && await nobody.fails('signed-out', R('at'), r1) && (await out.raw(R('put'), club.id, r1, [T('1', 1, 39000)])).error?.code === 'forbidden')

// ---- "That is me", of somebody else's times
const r2 = `rc-${run}-bbbbbbbbbb`; await put(ruth, r2, day, D('7', 'John Smith'), T('7', 1, 42000), D('8', `Hana ${run}`), T('8', 1, 42500))
ok('nobody takes the place of who is known', await evil.fails('taken', R('me'), r2, '8', true))
await evil.ask(R('me'), r2, '7', true); ok('said of somebody nobody knows: whoever keeps the day sees who says so', (await see(r2)).drivers.find((d) => d.id === '7').user === evilId)
const boards = async () => JSON.stringify(await Promise.all([['social/user', h('evil')], ['social/userLaps', h('evil')], ['social/progress', h('evil')], ['more/clubs/top', club.id], ['social/records']].map(([q, a]) => hana.raw(q, a)))); ok('and it counts for nothing anywhere else', !/"lapTimeS":42[,.}]/.test(await boards()) && !(await boards()).includes('John Smith'))
let again = 0; await ruth.ask(R('hand'), r2, helpId, true); for (let i = 0; i < 4; i++) { await help.ask(R('me'), r2, '8', false); await hana.ask(R('me'), r2, '8', true) } ok('a helper cannot keep somebody from their own place', (await see(r2)).drivers.find((d) => d.id === '8').user === hanaId)
for (let i = 0; i < 8; i++) { await ruth.ask(R('me'), r2, '7', false); if (!(await evil.raw(R('me'), r2, '7', true)).error) again++ }
ok(`told that it is not them they say it again ${again} times, and no more`, again <= 1 && !(await see(r2)).drivers.find((d) => d.id === '7').user)
await evil.ask('social/updateMe', { handle: h('evil'), name: 'John Smith', bio: '' }); const twin = await as(h('twin')); await twin.ask('social/updateMe', { handle: h('twin'), name: 'John Smith', bio: '' }); await twin.ask('social/joinClub', club.id); ok('and another says it, to be seen', !(await twin.raw(R('me'), r2, '7', true)).error); await twin.ask(`${A}close`, h('twin'), true)
const john = (await see(r2)).drivers.find((d) => d.id === '7'); ok('somebody who took another\'s name, said they are them and closed the account: the times stay', !!john && (await see(r2)).times.some((t) => t.driver === '7'))

// ---- laps out of a file that was changed: what the page would send of it (web/online/fromFile.ts)
const lap = (more = {}) => ({ key: `bring-${Math.random().toString(36).slice(2)}`, track: { name: `Wicked ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, telemetry: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'private', ...more }), send = (x) => evil.raw('social/share', x)
const hers = await hana.ask('social/share', lap({ visibility: 'public', caption: 'Hers' })), t = g.trace
const bad = { 'a time that is not its line\'s': lap({ lapTimeS: 12 }), 'a clock that goes back': lap({ trace: { ...t, t: t.t.map((v, i) => (i === 5 ? t.t[7] : i === 7 ? t.t[5] : v)) } }), 'a line of ten million': lap({ trace: { ...t, lengthM: 1e7 } }), 'columns of other lengths': lap({ trace: { ...t, x: t.x.slice(1) } }), 'no numbers': lap({ trace: { ...t, speed: t.speed.map(String) } }), 'more samples than there may be': lap({ trace: { ...t, ...Object.fromEntries(['t', 'speed', 'x', 'y'].map((k) => [k, Array.from({ length: 5000 }, (_, i) => t[k][Math.min(t[k].length - 1, i)])])) } }),
  'a day to come': lap({ droveOn: '2031-01-01' }), 'no day': lap({ droveOn: '2026-13-45' }), 'whose it is': lap({ author: hanaId }), 'when it was shared': lap({ createdAt: 1 }), 'a place in it': lap({ trace: { ...t, lat: 47 } }), 'a session of 600': lap({ session: { bestN: 1, laps: Array.from({ length: 600 }, (_, i) => ({ n: i + 1, timeS: 50 })) } }), 'a class there is not': lap({ vehicleClass: 'Rocket' }), 'a key that is none': lap({ key: '../x' }) }
const went = []; for (const [what, x] of Object.entries(bad)) if (!(await send(x)).error) went.push(what)
ok(`${Object.keys(bad).length} ways of changing a lap in the file are refused${went.length ? `, but for ${went.join(', ')}` : ''}`, !went.length)
const one = (await send(lap({ key: 'bring-same' }))).value, two = (await send(lap({ key: 'bring-same', caption: 'Again' }))).value; ok('the same one twice is one', one?.id === two?.id)
ok('the key of another\'s lap is no way to it', (await send(lap({ key: hers.id }))).value?.id !== hers.id && (await hana.ask('social/post', hers.id)).caption === 'Hers')
const theirs = (await send(lap({ visibility: 'public', caption: 'Hers, as mine' }))).value; ok('another\'s lap handed in as one\'s own is by whoever handed it in, of today, and takes no record from it', theirs.author.id === evilId && theirs.createdAt > Date.now() - 6e4 && (await nobody.ask('social/track', hers.track.id)).record.id === hers.id && theirs.honour?.kind !== 'record')
const file = await out.raw('social/importPost', { ...(await hana.ask('social/exportPost', hers.id)).lap, author: { handle: h('hana'), name: 'Hana', avatarSeed: 1 } }), copy = file.value?.post
ok('one brought as a friend\'s file is seen by whoever brought it alone, and cannot be opened to others', !!copy && await hana.fails('not-found', 'social/post', copy.id) && await evil.fails('not-found', 'social/post', copy.id) && await nobody.fails('not-found', 'social/post', copy.id) && (await out.raw('social/setVisibility', copy.id, 'public')).error?.code === 'forbidden')

// ---- somebody who is leaving
await hana.ask('social/follow', h('evil')); await evil.ask('community/drivers/keepDriver', h('hana')); await evil.ask('social/like', hers.id); const line = await evil.ask('social/comment', hers.id, 'before', 5); void line
await hana.ask(`${A}close`, h('hana'))
const never = h('never'), as_ = (v, x) => JSON.stringify(v).replaceAll(x, '…')
const odd = []; for (const q of ['social/user', 'social/userLaps', 'social/progress', 'social/follow', 'social/rival', 'social/block', 'social/mute', 'community/drivers/keepDriver', 'community/messages/startThread', 'community/beside/beside', 'more/ties/bell']) { const a = (x) => (q.endsWith('startThread') ? [[x]] : [x]), [x, y] = [await evil.raw(q, ...a(h('hana'))), await evil.raw(q, ...a(never))]; if (as_(x, h('hana')) !== as_(y, never)) odd.push(`${q}: ${as_(x, h('hana')).slice(0, 120)} / ${as_(y, never).slice(0, 120)}`) }
ok('asked for by name, who is leaving is answered as somebody there never was', !odd.length); if (odd.length) console.log(`     ${odd.join('\n     ')}`)
ok('nothing can be done to what is theirs', await evil.fails('not-found', 'social/comment', hers.id, 'after') && await evil.fails('not-found', 'social/like', hers.id) && await evil.fails('not-found', 'social/telemetry', hers.id) && await evil.fails('not-found', 'social/report', 'lap', hers.id, 'Spam'))
ok('nor can their name be had meanwhile', (await evil.raw('social/updateMe', { handle: h('hana'), name: 'x', bio: '' })).error?.code === 'taken')
r = await see(r2); ok('on the race day the times stay, without the name', r.times.some((x) => x.driver === '8') && !JSON.stringify(r).includes(`Hana ${run}`) && !JSON.stringify(r).includes(hanaId))
const takes = await evil.raw(R('me'), r2, '8', true); ok('nor does anybody become them there', takes.error?.code === 'taken' || !(await see(r2)).drivers.find((d) => d.id === '8').user)
ok('a coach\'s list has them no more, nor what was told them', !JSON.stringify(await evil.ask('community/drivers/myDrivers')).includes(hanaId))
const back = await as(h('hana')); await back.ask(`${A}comeBack`); ok('had back, nothing of it was done to them', (await nobody.ask('social/post', hers.id)).caption === 'Hers' && !(await nobody.ask('social/comments', hers.id)).some((x) => x.text === 'after'))

// ---- the list a coach keeps, and what they told
const ask = await back.ask('community/reviews/askReview', { lapId: hers.id, ask: 'Where?', people: [h('evil')] }).catch(() => null), hid = await back.ask('social/share', lap({ caption: 'For me' }))
ok('a driver is not told on whose lists they are', !JSON.stringify(await back.ask(`${A}takeOut`)).includes(`"kind":"mine","to_id":"${hanaId}"`) && !(await back.ask('social/activity')).items.some((x) => JSON.stringify(x).includes('mine')))
ok('the list says nothing of a lap that is the driver\'s own alone', !JSON.stringify(await evil.ask('community/drivers/myDrivers')).includes(hid.id)); void ask
await back.ask('social/block', h('evil')); ok('a block takes them off it, for good', !JSON.stringify(await evil.ask('community/drivers/myDrivers')).includes(hanaId) && (await back.ask('social/block', h('evil'), false), !JSON.stringify(await evil.ask('community/drivers/myDrivers')).includes(hanaId)))

// ---- "See it as others do"
const looks = (w, as2, path, ...a) => w.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-As': as2 }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) }).then(async (x) => ({ status: x.status, text: await x.text() }))
ok('nobody else can be looked at as, by an id, a name or a word', (await Promise.all([hanaId, h('hana'), 'staff', 'me', '', 'Follower', 'follower,anybody', 'as-follower'].map((v) => looks(evil, v, 'social/user', h('hana'))))).every((x) => x.status !== 200))
await evil.ask('social/follow', h('hana')); const f1 = await back.ask('social/share', lap({ visibility: 'followers', caption: `secret${run}` })); const as1 = await Promise.all(['follower', 'anybody'].flatMap((v) => [['social/userLaps', h('hana')], ['social/post', f1.id], ['social/feed', null, { scope: 'following' }], ['social/feed'], ['more/clubs/posts', club.id]].map((q) => looks(evil, v, ...q))))
ok('as "a follower" one is one\'s own follower, and sees nothing of what others keep for theirs', as1.every((x) => !x.text.includes(f1.id) && !x.text.includes(`secret${run}`)))
ok('though they follow and see it themselves', (await evil.ask('social/post', f1.id)).id === f1.id)
ok('nor is a race day looked at so, by a member either', (await evil.ask(R('at'), r2)).id === r2 && (await Promise.all([[R('of'), club.id], [R('at'), r2]].flatMap(([q, a]) => ['follower', 'anybody'].map((v) => looks(evil, v, q, a))))).every((x) => x.status === 403))
ok('it writes nothing and sends no file', (await Promise.all([['social/like', hers.id], ['social/share', lap()], [`${A}close`, h('evil'), true], ['social/removeAll'], [`${A}takeOut`], ['more/staff/reports']].map((q) => looks(evil, 'anybody', ...q)))).every((x) => x.status === 403) && (await evil.go('/api/blob', { method: 'PUT', headers: { 'X-As': 'anybody' }, body: 'x' })).status !== 200)
ok('signed out there is nobody to look as', (await looks(nobody, 'follower', 'social/user', h('hana'))).status === 401)
done()
