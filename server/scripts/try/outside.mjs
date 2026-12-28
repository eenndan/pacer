// What a club shows to somebody outside (SRV-98): a word stands in each part of it, and each part is asked for by nobody, by somebody who is not in it, by who follows one of its drivers, and "as anybody" by who runs it.
import { as, done, monthOld, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), h = (x) => `ou_${x}_${run}`, [pat, hana, finn, fan, far] = await Promise.all(['pat', 'hana', 'finn', 'fan', 'far'].map((x) => as(h(x)))), nobody = await as(), g = await sampleDrive(), S = (m) => `social/${m}`, C = (m) => `more/clubs/${m}`
await monthOld(pat, hana, finn, fan, far)
const share = (w, k, caption, visibility = 'public', track = { name: `Outside ${run}` }) => { const s = Math.round((g.lapTimeS + k) * 1e3) / 1e3, f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f)
  return w.ask(S('share'), { track, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility }) }
const open = await share(pat, 1, 'Lap-open'), T = { id: open.track.id }; await share(hana, .5, 'Lap-fans', 'followers', T); await share(hana, .2, 'Lap-own', 'private', T); await share(hana, 2, 'Lap-hana', 'public', T); await share(finn, 3, 'Lap-finn', 'public', T)
// A track that only its driver knows: at home, where nobody drove for all to see.
const yard = await share(pat, 1, 'Lap-yard', 'private', { name: `Yard ${run}` }), day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), key = (t, n) => [t, 'Senior', 'Dry', day(n), day(n)].join('~')
await fan.ask(S('follow'), h('hana'))
const club = await pat.ask(S('makeClub'), { name: `Outside club ${run}`, about: 'Word-about', homeTrackId: T.id }), home = await pat.ask(S('makeClub'), { name: `Yard club ${run}`, about: '', homeTrackId: yard.track.id })
for (const w of [hana, finn]) await w.ask(S('joinClub'), club.id)
await hana.ask(S('joinClub'), home.id)
const post = await pat.ask(C('tell'), club.id, { text: 'Word-news', on: day(5), at: '18:00', trackId: T.id }); await hana.ask(C('answer'), post.id, { yes: true, text: 'Word-answer' })
await pat.ask(C('planDay'), club.id, { day: key(T.id, 9), title: 'Word-day' }); await pat.ask(C('planDay'), club.id, { day: key(yard.track.id, 12), title: 'Word-yardday' })
await hana.ask(C('pinNote'), club.id, { track: T.id, vehicleClass: 'Senior', corner: 1, text: 'Word-note' }); await pat.ask(C('setCover'), club.id, yard.track.id)
await pat.ask(S('makeChallenge'), { title: 'Word-contest', trackId: T.id, vehicleClass: 'Senior', endsAt: Date.now() + 9 * 864e5, clubId: club.id })
// Who runs it chose this week's corner; and a contest is at the track that only they know.
const week = Math.floor((Date.now() - 4 * 864e5) / (7 * 864e5)); await pat.ask(C('chooseCorner'), club.id, { track: T.id, vehicleClass: 'Senior', corner: 1 })
const its = await pat.ask(S('makeChallenge'), { title: 'Word-yardcontest', trackId: yard.track.id, vehicleClass: 'Senior', endsAt: Date.now() + 9 * 864e5, clubId: club.id })
const weeks = [week - 1, week, week + 1], asks = (id) => [[S('club'), id], [C('top'), id], [C('people'), id], [C('ids'), id], [C('days'), id], [C('notes'), id], ...weeks.map((w) => [C('corner'), id, w]), [C('cover'), id], [S('challenges'), id], [S('feed'), null, { clubId: id }], [S('leaderboard'), T.id, { vehicleClass: 'Senior', clubId: id }], ['more/circle/reader', { club: id, tracks: [T.id, yard.track.id], all: true }]]
const inside = [[C('posts'), club.id], [C('who'), post.id]], more = [[C('page'), `Yard club ${run}`], [C('faces'), [club.id, home.id]], [S('clubs')], [S('challenges')], ['more/challenges/page'], [S('challenge'), its.id]]
const all = async (w, list) => (await Promise.all(list.map(async ([q, ...a]) => `${q} ${JSON.stringify(await w.raw(q, ...a))}`))).join('\n')
const looks = async (list) => (await Promise.all(list.map(async ([q, ...a]) => JSON.stringify(await (await pat.go(`/api/${q}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-As': 'anybody' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json())))).join('\n')
const read = [...asks(club.id), ...asks(home.id)], said = { nobody: await all(nobody, [...read, ...inside, ...more]), 'who is not in it': await all(far, [...read, ...inside, ...more]), 'who follows one of its drivers': await all(fan, [...read, ...inside, ...more]), 'who looks as anybody': await looks(read) }
const has = (s, ...w) => w.filter((x) => s.includes(x))
for (const [who, s] of Object.entries(said)) {
  const lacks = ['Word-about', 'Word-day', 'Word-note', 'Word-contest', 'Lap-open', 'Lap-hana', 'Lap-finn', h('finn')].filter((x) => !s.includes(x)), leaks = has(s, 'Word-news', 'Word-answer', 'Lap-own', 'Lap-yard', ...(who === 'who follows one of its drivers' ? [] : ['Lap-fans']), `"${day(5)}"`)
  ok(`${who}: its words, drivers, public laps, planned day, note and contest`, !lacks.length); if (lacks.length) console.log(`     lacks ${lacks.join()}`)
  ok(`${who}: nothing of its news, its date or who comes, nor a lap that is not theirs to see`, !leaks.length); if (leaks.length) console.log(`     has ${leaks.join()}`)
  const track = has(s, `Yard ${run}`, yard.track.id, 'Word-yardday', 'Word-yardcontest')
  ok(`${who}: no track that only its driver knows, by name, by id, or by a day there`, !track.length); if (track.length) console.log(`     has ${track.join()}`)
}
ok('a lap for followers is on no list of the club but the laps of its drivers, and there for who follows', !JSON.stringify(await fan.raw(S('leaderboard'), T.id, { vehicleClass: 'Senior', clubId: club.id })).includes('Lap-fans') && JSON.stringify(await fan.raw(S('feed'), null, { clubId: club.id })).includes('Lap-fans'))
const chosen = (await Promise.all(weeks.map((w) => pat.ask(C('corner'), club.id, w)))).find(Boolean), told = (await Promise.all(weeks.map((w) => far.ask(C('corner'), club.id, w)))).find(Boolean)
ok('the corner of the week is told, and not who chose it: that is who runs the club', chosen?.by && told?.corner === 1 && !('by' in told) && !('by' in (await far.ask(C('top'), club.id))))
ok('its drivers see the contest at that track; one for everybody is not made there, and it says why', (await hana.ask(S('challenge'), its.id)).title === 'Word-yardcontest' && await pat.fails('invalid', S('makeChallenge'), { title: 'All', trackId: yard.track.id, vehicleClass: 'Senior', endsAt: Date.now() + 9 * 864e5 }))
ok('its drivers read its news, and know where it is at home', (await all(hana, inside)).includes('Word-answer') && (await hana.ask(S('club'), home.id)).homeTrack?.name === `Yard ${run}` && (await hana.ask(C('days'), club.id)).length === 2)
ok('somebody outside sees such a club, without a home', (await far.ask(C('top'), home.id)).homeTrack === null && (await far.ask(S('clubs'))).find((k) => k.id === home.id)?.homeTrack === null)
// Who runs it and is not in it any more, and does not know the track it is at home on, changes its words and nothing else.
const mill = await share(hana, 5, 'Lap-mill', 'public', { name: `Mill ${run}` }), third = await pat.ask(S('makeClub'), { name: `Mill club ${run}`, about: '', homeTrackId: mill.track.id }); await hana.ask(S('joinClub'), third.id); await pat.ask(S('joinClub'), third.id, false); await hana.ask(S('setVisibility'), mill.id, 'private')
await pat.ask(S('editClub'), third.id, { about: 'New words' })
ok('a club keeps its home when who runs it changes something else', (await hana.ask(S('club'), third.id)).homeTrack?.name === `Mill ${run}` && (await pat.ask(S('club'), third.id)).homeTrack === null)
const shown = await share(pat, 4, 'Lap-shown', 'public', { id: yard.track.id })
ok('once a lap there is for everybody, so is the track', (await far.ask(C('top'), home.id)).homeTrack?.name === `Yard ${run}` && (await far.ask(C('days'), club.id)).length === 2)
// The list of clubs goes by how many drove at each track for all to see (`tracks.driven`): it says at every turn what the club itself says.
const homeFor = async (w) => { const [one, list, page] = [await w.ask(S('club'), home.id), (await w.ask(S('clubs'))).find((k) => k.id === home.id), (await w.ask(C('page'), `Yard club ${run}`, null)).items.find((k) => k.id === home.id)].map((k) => k?.homeTrack?.name ?? null); return one === list && one === page ? one : `${one}, ${list}, ${page}` }
const turns = [await homeFor(far)]; for (const v of ['private', 'public', 'followers', 'public']) { await pat.ask(S('setVisibility'), shown.id, v); turns.push(await homeFor(far)) }
await far.ask(S('block'), h('pat'), true); turns.push(await homeFor(far)); await far.ask(S('block'), h('pat'), false); turns.push(await homeFor(far)); await pat.ask(S('remove'), shown.id); turns.push(await homeFor(far))
ok('and in the lists: made private, for followers, blocked or taken back it is told no more', turns.map((t) => (t === `Yard ${run}` ? 'told' : t ?? 'no')).join() === 'told,no,told,no,told,no,told,no'); if (turns.some((t) => t?.includes(','))) console.log(turns)
ok('looking changes nothing, and reads no news', (await (await pat.go(`/api/${C('posts')}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-As': 'anybody' }, body: JSON.stringify({ 0: club.id }) })).json()).error?.code === 'forbidden')
done()
