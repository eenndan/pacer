// A lap for few, and quicker than all there (SRV-102.9): its driver is told it is their best; who may not see it learns by no question there is, and by nothing their open page hears, that there is one. mine.mjs has the words
// of each answer of one's own; this has every question that is read (of/every.mjs), before it, with it, as it is changed, and after.
import { BASE, as, cron, done, monthOld, ok, sampleDrive } from '../client.mjs'
import { every, moved } from './of/every.mjs'

const run = `${Date.now().toString(36)}${process.pid.toString(36).slice(-1)}f`, h = (x) => `fw_${x}_${run}`, [me, riv, fan, mate, other] = await Promise.all(['me', 'riv', 'fan', 'mate', 'other'].map((x) => as(h(x)))), nobody = await as(), g = await sampleDrive(), at_ = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at_)).json()).result[0].uuid, db = async (sql) => { const a = await (await fetch(`${at_}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message); return a.result[0].results.rows }, told = (l) => { if (l.length) console.log(`     ${l.slice(0, 12).join('\n     ')}`); return !l.length }
await monthOld(me, riv, fan, mate, other)
const share = (w, k, visibility = 'public', more = {}) => { const s = Math.round((g.lapTimeS + k) * 1e3) / 1e3, f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f)
  return w.ask('social/share', { track: { name: `Few ${run}` }, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility, ...more }) }
// ---- everything two drivers can have to do with one another
const open = await share(me, 5), theirs = await share(riv, 4), track = open.track.id, WORD = `fewword${run}`
await share(other, 6)
await fan.ask('social/follow', h('me')); await fan.ask('more/ties/bell', h('me'), true); await riv.ask('social/rival', h('me')); await mate.ask('community/drivers/keepDriver', h('me'))
const club = await mate.ask('social/makeClub', { name: `Few ${run}`, homeTrackId: track }); for (const p of [me, riv]) await p.ask('social/joinClub', club.id)
const cup = await mate.ask('social/makeChallenge', { title: `Few cup ${run}`, trackId: track, vehicleClass: 'Senior', endsAt: Date.now() + 3 * 864e5 })
const duel = await riv.ask('community/duels/askDuel', { handle: h('me'), trackId: track, vehicleClass: 'Senior', format: 'best', days: 7 }); await me.ask('community/duels/answerDuel', duel.id, true)
const two = await me.ask('community/messages/startThread', [h('riv')]); await me.ask('community/messages/send', two.id, { text: 'Friday?' })
const day = await riv.raw('community/days/dayNear', [Date.now() - 864e5, Date.now(), Date.now() + 864e5], { track })
const H = h('me'), people = { riv, fan, mate, other, nobody }, may = { followers: ['fan'], private: [] }
const more = {
  ...Object.fromEntries(['user', 'userLaps', 'userFront', 'progress'].map((m) => [`social/${m}`, [[H], [h('riv')]]])), 'social/challengesOf': [[open.id], [theirs.id]], 'social/versus': [[H, h('riv')], [h('riv'), H], [H, h('other')]], 'more/boards/versus': [[H, h('riv')]],
  'social/post': [[open.id], [theirs.id]], 'social/standing': [[open.id], [theirs.id]], 'social/learnFrom': [[open.id], [theirs.id]], 'social/comments': [[open.id]], 'social/feed': [[null, { trackId: track }], [null, { trackId: track, sort: 'pace' }], [null, { clubId: club.id }]],
  'social/track': [[track]], 'social/recordBook': [[track]], 'social/regulars': [[track]], 'more/boards/regulars': [[track]], 'social/leaderboard': [[track], [track, { vehicleClass: 'Senior' }]], 'more/boards/top': [[track, {}], [track]], 'more/boards/board': [[track, { vehicleClass: 'Senior' }]], 'social/lapClocks': [[track, 'Senior']], 'social/search': [[h('')], [`Few ${run}`]], 'more/boards/found': [[run]],
  'social/club': [[club.id]], ...Object.fromEntries(['people', 'top', 'posts', 'days', 'notes', 'faces'].map((m) => [`more/clubs/${m}`, [[m === 'faces' ? [club.id] : club.id]]])), 'more/clubs/corner': [[club.id, 0]], 'social/challenge': [[cup.id]], 'community/duels/duel': [[duel.id]], 'community/duels/duels': [[h('riv')], [H]], 'community/duels/grounds': [[H], [h('riv')]],
  'more/circle/lapsAt': [[{ track }], [{ club: club.id }], [{ handle: H }]], 'more/circle/lapsOf': [[[open.id, theirs.id]]], 'more/circle/badges': [[H]], 'more/circle/bests': [[[track]]], 'more/circle/outline': [[track]], 'community/drivers/myDrivers': [[]], 'community/messages/messages': [[two.id]], 'community/analyses/analyses': [[{ trackId: track }], [{ handle: H }]],
  'community/days/dayNear': [[[Date.now() - 864e5, Date.now(), Date.now() + 864e5], { track }]],
}
void day
/** What the open page of each hears meanwhile. */
const heard = {}, lines = ['riv', 'fan', 'mate', 'other'].map((x) => { heard[x] = []; const w = new WebSocket(`${BASE.replace('http', 'ws')}/api/live`, { headers: { Cookie: people[x].cookie(), Origin: BASE } }); w.onmessage = (m) => { if (m.data !== 'pong') heard[x].push(m.data) }; return new Promise((yes, no) => { w.onopen = () => yes(w); w.onerror = () => no(new Error('the live line did not open')) }) })
const live = await Promise.all(lines), hush = async () => { await new Promise((r) => setTimeout(r, 700)); return Object.entries(heard).flatMap(([who, all]) => all.splice(0).map((m) => `${who} ${m}`)) }
const look = () => every(people, null, more), without = (got, who) => new Map([...got].filter(([k]) => !who.includes(k.split(' ')[0])))
await cron(); await look()   // what is worked out as somebody asks is there from now on
const was = await look(); await hush()

const few = await share(me, -9, 'private', { caption: WORD })
ok('it is quicker than all there, and its driver\'s best', few.honour?.kind === 'best' && few.honour.byS === 14 && few.honour.stands && few.toRecordS === undefined)
const quiet = async (what) => ok(`${what}: no open page of anybody else hears of it`, told(await hush()))
await quiet('kept to oneself')
for (const f of [() => me.ask('social/editPost', few.id, { caption: `${WORD} two`, vehicleClass: 'Senior', conditions: 'Wet' }), () => me.ask('social/comment', few.id, WORD, 5), () => me.ask('social/save', few.id), () => me.ask('community/analyses/postAnalysis', { a: few.id, b: open.id, title: WORD, text: '', notes: [], visibility: 'private' }),
  () => me.ask('social/comment', few.id, `${WORD} @${h('riv')} look`, 9), () => me.ask('social/editPost', few.id, { caption: `${WORD} with @${h('riv')}` }), () => me.ask('community/analyses/postAnalysis', { a: few.id, b: theirs.id, title: WORD, text: '', notes: [], visibility: 'public' }), () => me.ask('community/stories/addStory', { attach: { kind: 'lap', postId: few.id }, words: WORD })]) await f().catch((e) => ok(`its driver could not: ${e.message}`, false))
await quiet('changed, written under with somebody named, saved, compared with another\'s, and in a story')
await cron()
let now = await look()
const all = await every(people, [[H]], more)
ok('none of the others is told anything else than before, in any question', told(moved(was, now, more)))
ok('nor does its id, nor a word of it, stand anywhere', told([...all].filter(([, v]) => v.includes(few.id) || v.includes(WORD)).map(([k]) => k)))
ok('asked for by its id it is not there', told([...await every(people, [[few.id]], {})].filter(([k, v]) => k.includes(few.id) && v.startsWith('200') && v.includes(WORD)).map(([k]) => k)))

await me.ask('social/setVisibility', few.id, 'followers')
const at = await hush()
ok('for followers: who does not follow hears nothing', told(at.filter((x) => !x.startsWith('fan '))))
await cron(); now = await look()
ok('and is told nothing else than before', told(moved(without(was, may.followers), now, more)))
const his = JSON.parse(now.get(`fan social/userLaps ${JSON.stringify([H])}`).slice(4)).value.items
ok('a follower sees it, congratulated on as their best', his.find((l) => l.id === few.id)?.honour?.kind === 'best' && his.find((l) => l.id === few.id).toRecordS === undefined)
await me.ask('social/setVisibility', few.id, 'private')
const shut = await hush(); ok('closed again: only who could see it hears that it went', told(shut.filter((x) => !x.startsWith('fan '))) && shut.some((x) => x.includes(few.id)))

await me.ask('social/remove', few.id); await quiet('deleted')
now = await look()
ok('and it is as if it had never been', told(moved(was, now, more)))
// ---- by a block, a mute, and what staff hid
const [f1, hid] = [await share(me, -7, 'followers'), await share(me, 7)]
await db(`UPDATE laps SET hidden_at = ${Date.now()} WHERE id = '${hid.id}'`); await hush()
await other.ask('social/mute', H); const muted = await hush()
await other.ask('social/mute', H, false); await other.ask('social/block', H); const cut = await hush()
ok('whoever mutes or blocks them learns of no lap they could not see', told([...muted, ...cut].filter((x) => x.includes(f1.id) || x.includes(hid.id))) && cut.some((x) => x.startsWith('other ') && x.includes(open.id)))
await riv.ask('social/like', open.id); await hush(); await me.ask('social/remove', hid.id); await quiet('one that staff hid, deleted')
const last = await share(me, -8, 'private')
await me.ask('social/removeAll'); const end = await hush()
ok('all of one\'s laps deleted: others hear of those they could see, and of no other', end.some((x) => x.startsWith('fan ') && x.includes(open.id) && x.includes(f1.id)) && told(end.filter((x) => x.includes(last.id) || (x.includes(f1.id) && !x.startsWith('fan ')) || x.startsWith('other '))))
ok('and so does who liked one, and follows nobody', end.some((x) => x.startsWith('riv ') && x.includes(open.id)))
const [l1, l2] = [await share(me, 5), await share(me, -8, 'private')]; await hush()
await me.ask('more/account/close', h('me'), true); const left = await hush()
ok('nor do they as the account is deleted', left.some((x) => x.includes(l1.id)) && told(left.filter((x) => x.includes(l2.id) || x.startsWith('other '))))
// A track somebody added, on which another has a lap for themselves alone: the first deletes all of theirs.
const mine_ = await share(fan, 1, 'public', { track: { name: `Few left ${run}` } }), alone = await share(riv, 1, 'private', { track: { id: mine_.track.id } })
await fan.ask('social/removeAll')
ok('a track whose laps one deleted is not left standing by a lap one may not see', await fan.fails('not-found', 'social/track', mine_.track.id) && (await riv.ask('social/post', alone.id)).track.id === mine_.track.id)
for (const w of live) w.close()
done()
