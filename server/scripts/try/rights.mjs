// Who sees what (SRV-12): a lap of every kind against every question that is read, for five readers. What a reader may not see is in no answer: neither its id nor its
// caption, whatever is asked, by id or in a list. New on every run, and staff is made in this machine's own store.
import { BASE, as, done, ok, sampleDrive } from '../client.mjs'
import { webm } from '../files.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api`, uuid = (await (await fetch(`${at}/d1/database`)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/d1/database/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message); return a.result[0].results.rows }
const name = (x) => `rts_${x}_${run}`, [author, other, follower, blocked, banned, boss] = await Promise.all(['author', 'other', 'fan', 'shut', 'banned', 'boss'].map((x) => as(name(x)))), stranger = await as()
await db(`UPDATE users SET staff = 1 WHERE handle = '${name('boss')}'`)
const given = await sampleDrive(), seg = (kind, b) => [0xff, kind, (b.length + 2) >> 8, (b.length + 2) & 255, ...b]
const jpeg = new Uint8Array([0xff, 0xd8, ...seg(0xdb, Array(65).fill(0)), ...seg(0xc0, [8, 1, 104, 2, 128, 1, 1, 0x11, 0]), ...seg(0xda, [1, 1, 0, 0, 63, 0]), ...Array(300).fill(5), 0xff, 0xd9])
const place = `Rights ${run}`
const share = (who, caption, visibility, k, more = {}) => { const s = Math.round((given.lapTimeS + k) * 1e3) / 1e3, f = s / given.trace.t.at(-1), speed = given.trace.speed.map((v) => v / f)
  const trace = { ...given.trace, t: given.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }
  return who.ask('social/share', { track: { name: place }, lapTimeS: s, trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility, ...more }) }

// ---- the laps: each quicker than the last, so that one that leaks into a rank or a gap shows
await follower.ask('social/follow', name('author'))
const seen = { public: { fan: 1, other: 1, stranger: 1 }, followers: { fan: 1 }, private: {}, hidden: {}, deleted: { author: 0 }, file: { author: 0, other: 1 }, demo: {}, banned: { author: 0 }, 'private track': {} }, laps = {}
const word = (kind) => `${kind.replace(' ', '')}mark${run}`
for (const [i, kind] of Object.keys(seen).entries()) {
  if (kind === 'file') continue
  laps[kind] = await share(kind === 'banned' ? banned : author, `${word(kind)} here`, ['followers', 'private'].includes(kind) || kind === 'private track' ? kind.split(' ')[0] : 'public', -i / 4, kind === 'demo' ? { demo: true } : kind === 'private track' ? { track: { name: `Alone ${word(kind)}` } } : {})
}
for (const kind of ['public', 'followers', 'private']) { const p = await author.ask('social/setMedia', laps[kind].id, { state: 'still', poster: await author.put(jpeg) }); laps[kind].file = p.media.posterUrl }
/** What others write of such a lap: gone with it for all but themselves, who take it along (takeOut). */
const beside = (kind) => `Beside ${run} ${kind}`, shelf = {}, compared = [], asks = []
// Everything somebody can do about a lap while they see it: it must not show it to them once they do not.
for (const [who, some] of [[blocked, ['public', 'hidden', 'deleted']], [follower, ['public', 'followers', 'hidden', 'deleted']], [other, ['public', 'hidden', 'deleted', 'banned']]]) for (const kind of some) {
  const id = laps[kind].id
  for (const [m, ...a] of [['like', id], ['save', id], ['comment', id, `Seen by ${name('x')}`, 10], ['tryCorner', id, 1, 5]]) await who.ask(`social/${m}`, ...a)
  await who.raw('social/setGoal', { postId: id })
  await who.raw('community/places/reactAt', id, 20, 'fire')
  await who.raw('community/stories/addStory', { attach: { kind: 'lap', postId: id } })
  await who.ask('community/collections/collect', shelf[await who.ask('social/me').then((u) => u.handle)] ??= (await who.ask('community/collections/putCollection', { title: `Shelf ${run}`, about: '', visibility: 'public' })).id, id, true, 'kept')
  if (kind !== 'public') compared.push((await who.ask('community/analyses/postAnalysis', { a: id, b: laps.public.id, title: beside(kind), text: '', notes: [{ atM: 10, text: beside(kind) }], visibility: 'public' })).id)
}
const tales = [], club = await author.ask('social/makeClub', { name: `Rights ${run}`, homeTrackId: laps.public.track.id }), challenge = await author.ask('social/makeChallenge', { title: `Rights ${run}`, trackId: laps.public.track.id, vehicleClass: 'Senior', endsAt: Date.now() + 864e5 })
for (const kind of ['public', 'followers', 'private']) tales.push((await author.raw('community/stories/addStory', { attach: { kind: 'lap', postId: laps[kind].id }, words: word(kind) })).value?.id)
// The same said to somebody by name, and by voice: neither their Activity, nor a poll, nor a sound says more than the lap does.
const look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }, voices = {}
const talk = { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound: 'audio/webm' }, sound = webm()
for (const kind of ['public', 'followers', 'private', 'hidden', 'deleted']) await author.ask('social/comment', laps[kind].id, `@${name('other')} @${name('fan')} @${name('shut')} ${word(kind)}`, 20)
for (const kind of ['followers', 'private', 'hidden', 'deleted']) {
  voices[kind] = (await author.ask('community/analyses/postAnalysis', { a: laps[kind].id, b: laps.public.id, title: beside(kind), text: '', notes: [], visibility: 'public', talk: { ...talk, words: beside(kind) }, sound: await author.put(sound) })).id
  tales.push((await author.ask('community/stories/addStory', { poll: { ask: beside(kind), a: { kind: 'lap', postId: laps.public.id }, b: { kind: 'lap', postId: laps[kind].id } } })).id)
}
const thread = await author.ask('community/messages/startThread', [name('other')])
for (const kind of ['public', 'followers', 'private', 'hidden', 'deleted']) await author.ask('community/messages/send', thread.id, { text: 'Look', attach: { kind: 'lap', postId: laps[kind].id } })
for (const kind of ['public', 'hidden', 'deleted']) asks.push((await author.ask('community/reviews/askReview', { postId: laps[kind].id, ask: `${word(kind)} asked`, to: { anyone: true } })).id)
asks.push((await author.ask('community/reviews/askReview', { postId: laps.followers.id, ask: `${word('followers')} asked`, to: { handles: [name('fan')] } })).id)
const { lap } = await author.ask('social/exportPost', laps.private.id)
laps.file = (await other.ask('social/importPost', { ...lap, caption: `${word('file')} here`, lapTimeS: lap.lapTimeS })).post
await author.ask('social/block', name('shut'))
await boss.ask('more/staff/hide', 'lap', laps.hidden.id, true, 'Not here')
await boss.ask('more/staff/ban', name('banned'), true, 'Not here')
await author.ask('social/remove', laps.deleted.id)
await stranger.go('/__scheduled?cron=*')

// ---- every question that is read
const src = (await import('node:fs')).readFileSync(new URL('../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const reads = [...Object.entries(out.SOCIAL).map(([m, k]) => [`social/${m}`, k]), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.entries(t).map(([m, how]) => [`${k}/${a}/${m}`, how])))].filter(([, how]) => how === 'reads').map(([p]) => p)
const track = laps.public.track.id, cls = 'Senior', known = {
  'social/feed': [[], [null, { trackId: track }], [null, { trackId: track, sort: 'pace' }], [null, { scope: 'following' }], [null, { clubId: club.id }]], 'social/search': [[place], [name('')], ['Alone'], ['mark']], 'social/recordBook': [[], [track]], 'social/track': [[track], [laps['private track'].track.id]],
  'social/trackLaps': [[track], [laps['private track'].track.id]], 'social/leaderboard': [[track], [track, { vehicleClass: cls }], [track, { clubId: club.id }], [laps['private track'].track.id]], 'social/regulars': [[track]], 'social/lapClocks': [[track, cls]], 'social/myLaps': [[track]],
  'social/user': [[name('author')], [name('banned')]], 'social/userLaps': [[name('author'), null, 100], [name('banned'), null, 100], [name('other'), null, 100], [name('author'), null, 30, { trackId: track }], [name('author'), null, 30, { video: true }], [name('author'), null, 30, { trackId: laps['private track'].track.id }]], 'social/userFront': [[name('author')], [name('banned')], [name('other')]], 'social/versus': [[name('author'), name('other')], [name('fan'), name('author')], [name('author'), name('banned')]], 'social/progress': [[name('author')], [name('banned')], [name('other')]],
  'social/club': [[club.id]], 'social/challenge': [[challenge.id]], 'social/challenges': [[], [club.id]], 'social/mentionable': [[name('')]], 'more/circle/lapsAt': [[{ track }], [{ track, vehicleClass: cls }], [{ track, best: 50 }], [{ boards: 50 }], [{ handle: name('author') }], [{ club: club.id }], [{ text: 'mark' }], [{ tracks: [laps['private track'].track.id] }]],
  'more/circle/badges': [[name('author')]], 'community/messages/thread': [[thread.id]], 'community/messages/messages': [[thread.id]], 'community/stories/highlights': [[name('author')]], 'community/duels/grounds': [[name('author')]], 'community/duels/duels': [[], [name('author')]], 'more/clubs/days': [[club.id]], 'more/clubs/notes': [[club.id]], 'more/clubs/cover': [[club.id]],
  'community/analyses/analyses': [[], [{ aboutMe: true }], [{ trackId: track }], [{ handle: name('fan') }], ...Object.values(laps).map((l) => [{ lapId: l.id }])], 'community/analyses/analysis': compared.map((x) => [x]), 'community/analyses/analysisComments': compared.map((x) => [x]), 'community/analyses/answersTo': compared.map((x) => [x]),
  'community/collections/collections': [[], [name('fan')], [name('other')], [name('shut')]], 'community/collections/collectionOf': Object.values(shelf).map((x) => [x]), 'community/reviews/reviews': [['open'], ['asked'], ['mine']], 'community/reviews/reviewRequest': asks.map((x) => [x]), 'community/reviews/helped': [[name('author')]],
  'community/collections/shelf': [['', null]], 'more/clubs/page': [['', null], [name(''), null]], 'more/clubs/top': [[club.id]], 'more/clubs/people': [[club.id]], 'more/clubs/ids': [[club.id]], 'more/clubs/came': [[club.id, track, cls]], 'more/races/of': [[club.id]], 'more/challenges/page': [[null, null], ['running', null], ['upcoming', null], ['finished', null]], 'more/challenges/like': [[challenge.id]],
  'community/stories/row': [[name('author')], [name('fan')], [name('other')]], 'community/stories/some': [[tales.filter(Boolean)]],
  'more/boards/versus': [[name('author'), name('other'), null], [name('fan'), name('author'), null], [name('author'), name('banned'), null]], 'more/boards/found': [[place], [name('')], ['Alone'], ['mark']], 'more/boards/drivers': [[name('')]], 'more/boards/people': [[name('')]], 'more/boards/regulars': [[track], [laps['private track'].track.id]],
  'more/account/sessions': [[]], 'more/account/outbox': [['a@example.test']], 'more/staff/reports': [[]],
}
const byLap = new Set(['social/post', 'social/telemetry', 'social/comments', 'social/lesson', 'social/exportPost', 'social/learnFrom', 'social/standing', 'social/challengesOf', 'community/places/placeReactions', 'community/places/commentsAt'])
/** By its id and no more: one's own goal that came of a lap, all one takes along, and what somebody put in a message ("gone", with what it was). */
const notes = new Set(['social/goals', 'more/account/takeOut', 'community/messages/messages', 'community/messages/thread', 'community/messages/threads'])
/** What names a lap, however it is written: its id, its caption, its file, and of the lap on a track of its own the track. */
const signs = Object.fromEntries(Object.entries(laps).map(([k, p]) => [k, [p.id, word(k), beside(k), ...(p.file ? [p.file] : [])]])), may = (kind, who) => (who === 'author' && !('author' in seen[kind])) || !!seen[kind][who]
const people = { stranger, other, fan: follower, shut: blocked, author }, leaks = [], silent = new Set()
let asked = 0
for (const [who, p] of Object.entries(people)) {
  const all = reads.flatMap((path) => (byLap.has(path) ? Object.values(laps).map((l) => [path, [l.id]]) : (known[path] ?? [[], [name('author')], [track]]).map((a) => [path, a])))
  for (const m of ['lapsOf', 'telemetries']) all.push([`more/circle/${m}`, [Object.values(laps).map((l) => l.id)]])
  all.push(['more/circle/bests', [Object.values(laps).map((l) => l.track.id)]], ['more/clubs/faces', [[club.id]]])
  for (let i = 0; i < all.length; i += 12) await Promise.all(all.slice(i, i + 12).map(async ([path, a]) => {
    const r = await p.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, n) => [n, v]))) }), text = await r.text()
    asked++
    if (r.status === 500) leaks.push(`${who} ${path} ${JSON.stringify(a)}: 500`)
    if (text.includes('There is no such question')) silent.add(path)
    for (const [kind, marks] of Object.entries(signs)) if (!may(kind, who)) for (const m of marks) if (text.includes(m) && !((m === laps[kind].id && notes.has(path)) || (m === beside(kind) && path === 'more/account/takeOut'))) leaks.push(`${who} sees ${kind} (${m.slice(0, 12)}) in ${path} ${JSON.stringify(a).slice(0, 80)}`)
  }))
}
if (leaks.length) console.log([...new Set(leaks)].join('\n'))
ok(`nothing shows in ${asked} answers to five readers`, !leaks.length)
if (silent.size) console.log(`     (nobody answers yet: ${[...silent].join(' ')})`)

const news = async (p) => JSON.stringify(await p.ask('social/activity')), told = await news(other)
ok('Activity has what one may see, and counts no more', told.includes(word('public')) && await other.ask('social/unread') === (await other.ask('social/activity')).items.length && (await news(follower)).includes(word('followers')))
const heard = []
for (const [who, p] of Object.entries(people)) for (const [kind, id] of Object.entries(voices)) for (const w of [{}, { method: 'HEAD' }, { headers: { Range: 'bytes=0-9' } }]) { const r = await p.go(`/media/talk/analysis/${id}`, w); await r.arrayBuffer(); if (r.ok !== (kind !== 'deleted' && may(kind, who))) heard.push(`${who} ${kind} ${r.status}`) }
if (heard.length) console.log(heard.join('\n'))
ok('a voice is heard by who may see both laps', !heard.length)

// ---- by id: what is there and not theirs is the same as what never was
const same = [], text = async (p, path, id) => JSON.stringify(await p.raw(path, id))
for (const [who, p] of Object.entries(people)) for (const kind of Object.keys(laps)) for (const path of ['social/post', 'social/telemetry', 'social/comments', 'social/exportPost', 'social/standing', 'social/remove', 'social/like', 'social/setVisibility', 'social/editPost', 'community/places/placeReactions']) if (!may(kind, who)) {
  if (await text(p, path, laps[kind].id) !== await text(p, path, 'u-never-was')) same.push(`${who} ${path} ${kind}`)
}
if (same.length) console.log(same.join('\n'))
ok('a lap that is not theirs is refused as one that never was', !same.length)
ok('those who may see them do', (await follower.ask('social/post', laps.followers.id)).id && (await other.ask('social/post', laps.file.id)).id && (await author.ask('social/post', laps.hidden.id)).id && (await author.ask('social/post', laps.private.id)).id)
const n = async (p) => (await p.ask('social/user', name('author'))).stats.laps
ok('counts are of what the reader sees', await n(stranger) === 1 && await n(other) === 1 && await n(follower) === 2 && await blocked.fails('not-found', 'social/user', name('author')))
const board = await other.ask('social/leaderboard', track), first = await other.ask('social/post', laps.public.id)
ok('ranks and gaps too: a quicker lap nobody sees is ahead of none', board.length === 1 && board[0].rank === 1 && board[0].gapS === 0 && first.toRecordS === 0 && first.honour.stands)
ok('nor does its driver see the banned one', await author.fails('not-found', 'social/user', name('banned')) && await author.fails('not-found', 'social/post', laps.banned.id))

// ---- files
const file = async (p, url, more = {}) => { const r = await p.go(url, more); await r.arrayBuffer(); return r }, tag = (await file(author, laps.followers.file)).headers.get('etag'), ways = [{}, { method: 'HEAD' }, { headers: { Range: 'bytes=0-3' } }, { headers: { 'If-None-Match': tag } }]
const got = async (p, kind) => (await Promise.all(ways.map((w) => file(p, laps[kind].file, w)))).map((r) => r.status).join()
ok('a file goes with its lap: whole, its head, a part, and by its tag', await got(author, 'private') === '200,200,206,200' && await got(follower, 'followers') === '200,200,206,304' && (await Promise.all([[other, 'followers'], [stranger, 'followers'], [blocked, 'public'], [follower, 'private'], [stranger, 'private']].map(([p, k]) => got(p, k)))).every((x) => x === '404,404,404,404'))
await author.ask('social/setVisibility', laps.followers.id, 'private')
ok('and is lost with it at once; the browser asks each time', await got(follower, 'followers') === '404,404,404,404' && /no-cache/.test((await file(author, laps.followers.file)).headers.get('cache-control')))
await other.ask('social/follow', name('author'))
await author.ask('social/setVisibility', laps.followers.id, 'followers')
await other.ask('social/follow', name('author'), false)
ok('who follows no more sees no more', await other.fails('not-found', 'social/post', laps.followers.id) && await got(other, 'followers') === '404,404,404,404')

// ---- a track nobody else has a lap on
const alone = laps['private track'].track.id
// What each of them answers to such an id is what it answers to one that never was, word for word. A server that could not answer at all is asked again: that is no way to a
// track. Failed once in SRV-49's runs, not again in eight hundred, alone and beside others: what was answered is printed now.
const naming = [['social/share', draftOf], ['social/makeClub', async (id) => ({ name: `Peek ${run}`, homeTrackId: id })], ['social/makeChallenge', async (id) => ({ title: 'Peek', trackId: id, vehicleClass: cls, endsAt: Date.now() + 864e5 })], ['social/updateMe', async (id) => ({ handle: name('other'), name: 'Other', homeTrackId: id })],
  ['community/duels/askDuel', async (id) => ({ handle: name('author'), trackId: id, vehicleClass: cls, format: 'best', days: 7 })], ['social/setGoal', async (id) => ({ trackId: id, vehicleClass: cls, timeS: 20 })],
  ['community/days/makeDay', async (id) => ({ trackId: id, from: Date.now() - 216e5, date: new Date(Date.now() + 216e5).toISOString().slice(0, 10) })]]
const answered = async (m, d, n = 0) => { const a = await other.raw(m, d); return a.error?.code === 'unavailable' && n < 5 ? (await new Promise((r) => setTimeout(r, 1000)), answered(m, d, n + 1)) : a }
const refused = await Promise.all(naming.map(async ([m, d]) => { const [is, never] = await Promise.all([alone, 'u-never-was'].map(async (id) => answered(m, await d(id)))); return { m, is, well: is.error?.code === 'not-found' && JSON.stringify(is) === JSON.stringify(never) } }))
for (const x of refused) if (!x.well) console.log(`     ${x.m} answered ${JSON.stringify(x.is).slice(0, 200)}`)
ok('a track only its driver knows cannot be named by id', refused.every((x) => x.well))
// As somebody's home track either: whoever is found by name is said with it (SRV-91), as on their page.
await author.ask('social/updateMe', { handle: name('author'), name: 'Author', homeTrackId: alone })
const homes = []
for (const [m, ...a] of [['social/mentionable', name('author')], ['social/user', name('author')], ['social/mute', name('author')], ['social/hidden'], ['social/follow', name('author')], ['more/boards/people', name('author')], ['more/boards/drivers', name('author')], ['social/post', laps.public.id]]) homes.push([m, JSON.stringify(await other.raw(m, ...a))])
await Promise.all(['follow', 'mute'].map((m) => other.ask(`social/${m}`, name('author'), false)))
for (const [m, said] of homes) if (said.includes(alone) || !said.includes(name('author'))) console.log(`     ${m}: ${said.slice(0, 200)}`)
ok('nor told as where its driver is at home, but to them', homes.every(([, said]) => said.includes(name('author')) && !said.includes(alone)) && (await author.ask('social/me')).homeTrackId === alone)
async function draftOf(id) { return { track: { id }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: cls, conditions: 'Dry', caption: '', visibility: 'private' } }
// ---- Undo is for who deleted it
const said = (await follower.ask('social/comments', laps.public.id)).find((x) => x.author.handle === name('fan'))
ok('a comment nobody deleted is not brought back, nor told again', await other.fails('not-found', 'social/restoreComment', said.id))
// ---- a club staff has hidden: who is in it does not show by their laps
const inClub = async () => (await other.ask('more/circle/lapsAt', { club: club.id }).then((r) => JSON.stringify(r), () => '')).includes(laps.public.id), before = await inClub()
await boss.ask('more/staff/hide', 'club', club.id, true, 'Not here')
ok('the laps of a hidden club are not asked for by it', before && !(await inClub()))
// ---- a track nobody named is not shown to others by a lap that was brought as one's own
const nameless = await share(other, '', 'private', 9, { track: { name: `My track ${Date.now() % 1e9}` } }), widen = () => other.raw('social/setVisibility', nameless.id, 'followers'), tooSoon = await widen()
await other.ask('social/renameTrack', nameless.track.id, `Named ${run}`)
ok('a made-up name of a track is given a real one before others see a lap there', tooSoon.error?.code === 'invalid' && !(await widen()).error)
done()
