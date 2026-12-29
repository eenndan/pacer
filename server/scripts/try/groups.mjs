// Clubs and challenges (SRV-7): the cases of web/scripts/contract/suite.ts for them, on laps laid straight into this machine's store, where a clock can be turned.
import { BASE, as, done, ok, cron, sampleDrive, monthOld } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api`, HOUR = 36e5, DAY = 864e5, run = Date.now().toString(36).slice(-6)
const db = async (sql) => { const a = await (await fetch(`${at}/d1/database/${(await (await fetch(`${at}/d1/database`)).json()).result[0].uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`); return a.result[0].results.rows }
const same = (what, a, b) => { const is = JSON.stringify(a) === JSON.stringify(b); ok(what, is); if (!is) console.log('     is ', JSON.stringify(a), '\n     not', JSON.stringify(b)) }
const people = await Promise.all(['a', 'b', 'c', 'd'].map(async (x) => { const p = await as(`groups_${x}${run}`); return Object.assign(p, { me: await p.ask('social/me') }) })), [a, b, c, d] = people, nobody = await as()
await monthOld(...people)
const cls = 'Senior', [track, other] = ['one', 'two'].map((x) => `groups-${run}-${x}`)      // their own, so that no table of another part's checks has these laps
for (const id of [track, other]) await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${id}', '${id}', '${id}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
let n = 0
/** A lap in the store. */
const lap = async (p, s, o = {}) => {
  const id = `groups-${run}-${++n}`, x = { vc: cls, cond: 'Dry', vis: 'public', at: Date.now(), track, ...o }
  await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, open_at, sectors) VALUES ('${id}', '${p.me.id}', '${x.track}', ${s}, ${x.at}, '${x.vc}', '${x.cond}', '${x.vis}', ${x.vis === 'public' ? x.at : 'NULL'}, '[20,20,20]');
    INSERT INTO lap_data (lap_id, trace) SELECT '${id}', trace FROM lap_data LIMIT 1`)
  return id
}
const rows = async (p, id) => (await p.ask('social/challenge', id)).standings.map((s) => [s.rank, s.gapS, s.post.id])

// ---- clubs
const name = `Kerb ${run}`, draft = { name: `  Kerb   ${run} `, about: ' Hello ', homeTrackId: track, key: `club-${run}-1` }
const [k, k2] = await Promise.all([a.ask('social/makeClub', draft), a.ask('social/makeClub', draft)]), id = k.id
same('a club made, twice at once with one key', [k.name, k.about, k.homeTrack.id, k.members, k.member, k.mine, k2.id], [name, 'Hello', track, 1, true, true, id])
const race = await Promise.all([a, b, c, d].map((p) => p.raw('social/makeClub', { name: `Race ${run}` })))
same('four want one name: one has it', [race.filter((r) => r.value).length, race.filter((r) => r.error?.code === 'taken').length], [1, 3])
const bad = [[{ name: name.toUpperCase() }, 'taken'], [{ name: '\u200b' }, 'invalid'], [{ name: 7 }, 'invalid'], [{ name: 'x'.repeat(41) }, 'invalid'], [{ name: 'Other', about: 'x'.repeat(161) }, 'invalid'], [{ name: 'Other', homeTrackId: 'nowhere' }, 'not-found'], [{ name: 'Other', key: "x' OR 1" }, 'invalid'], [null, 'invalid']]
ok('what no club may be called', (await Promise.all(bad.map(([x, code]) => a.fails(code, 'social/makeClub', x)))).every(Boolean))
ok('signed out: none made, none joined; there are none by a wrong name', await nobody.fails('signed-out', 'social/makeClub', draft) && await nobody.fails('signed-out', 'social/joinClub', id) && await a.fails('not-found', 'social/joinClub', 'none') && await a.fails('not-found', 'social/club', { x: 1 }) && await a.fails('invalid', 'social/joinClub', id, 'yes'))
await Promise.all([b.ask('social/joinClub', id), b.ask('social/joinClub', id)])
same('joined, twice at once; who came first is first', (await c.ask('social/club', id)).people.map((u) => u.id), [a.me.id, b.me.id])
await db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('block', '${a.me.id}', '${b.me.id}', 1)`)
same('a member blocked: not there for either, there for a third', [(await a.ask('social/club', id)).members, (await b.ask('social/club', id)).people.length, (await c.ask('social/clubs')).find((x) => x.id === id).members], [1, 1, 2])
await db(`DELETE FROM ties WHERE by_id = '${a.me.id}'`)
ok('changed and closed by its maker alone', await b.fails('forbidden', 'social/editClub', id, { name: 'Theirs' }) && await b.fails('forbidden', 'social/closeClub', id) && await a.fails('taken', 'social/editClub', id, { name: `race ${run}` }) && await a.fails('invalid', 'social/editClub', id, { name: ' ' }))
same('a new text, and no home', (({ about, homeTrack, members }) => [about, homeTrack, members])(await a.ask('social/editClub', id, { about: ' New ', homeTrackId: null })), ['New', null, 2])

// ---- a challenge that runs
const make = (p, o = {}) => p.ask('social/makeChallenge', { title: 'Winter  Cup', trackId: track, vehicleClass: cls, conditions: 'Dry', endsAt: Date.now() + 3 * DAY, ...o })
const wrong = [{ title: ' ' }, { vehicleClass: 'Rocket' }, { conditions: 'Snow' }, { startsAt: Date.now() - HOUR }, { endsAt: Date.now() + HOUR / 2 }, { endsAt: Date.now() + 800 * DAY }, { endsAt: 'soon' }]
ok('what no challenge may be', (await Promise.all(wrong.map((o) => a.fails('invalid', 'social/makeChallenge', { title: 'X', trackId: track, vehicleClass: cls, endsAt: Date.now() + DAY, ...o })))).every(Boolean) && await c.fails('forbidden', 'social/makeChallenge', { title: 'X', trackId: track, vehicleClass: cls, endsAt: Date.now() + DAY, clubId: id }))
const early = await lap(a, 50); await new Promise((r) => setTimeout(r, 30))
const x = await make(a), y = await make(a, { clubId: id, endsAt: Date.now() + 5 * DAY })
same('made', [x.title, x.state, x.mine, x.drivers, x.leader, y.club], ['Winter Cup', 'running', true, 0, null, { id, name, member: true }])
const mine = await lap(a, 60), slow = await lap(a, 62), level = await lap(b, 60, { at: Date.now() + 1 }), near = await lap(c, 60.05, { at: Date.now() + 2 })
await lap(c, 55, { vc: 'Junior' }); await lap(c, 55, { cond: 'Wet' }); await lap(c, 55, { track: other }); const followers = await lap(c, 55, { vis: 'followers' })
const all = [[1, 0, mine], [1, 0, level], [3, 0.05, near]]
same('of the track, the class, the weather and the time, public ones', await rows(d, x.id), all)
same("a club's: its people's", await rows(d, y.id), all.slice(0, 2))
same('which quicker lap of mine is not in it, and why; nobody else is told of them', [(await c.ask('more/challenges/missed', x.id)).map((m) => m.why.join()).sort(), await d.ask('more/challenges/missed', x.id)], [['class', 'conditions', 'seen'], []])
same('in the list: drivers, level ones, my place', (({ drivers, level: l, leader, me }) => [drivers, l, leader.id, me])((await c.ask('social/challenges')).find((q) => q.id === x.id)), [3, 2, mine, { rank: 3, gapS: 0.05, postId: near, level: true }])
// SRV-34: what its page says of a lap (open_ms) makes others level with the first, and only the first's own does.
{
  const many = async () => (await c.ask('social/challenges')).find((q) => q.id === x.id).level, far = await lap(d, 60.4, { at: Date.now() + 3 }), was = await many()
  await db(`UPDATE laps SET open_ms = 2000 WHERE id = '${far}'`)
  const his = await many()
  await db(`UPDATE laps SET open_ms = 500 WHERE id = '${mine}'`)
  same('how far a time is known: the slower lap\'s own brings it nothing, the first\'s own counts', [was, his, await many()], [2, 2, 3])
  ok('the order is of the times all the same', (await rows(d, x.id)).map((r) => r[2]).join() === [mine, level, near, far].join())
  await db(`UPDATE laps SET open_ms = NULL WHERE id = '${mine}'; DELETE FROM lap_data WHERE lap_id = '${far}'; DELETE FROM laps WHERE id = '${far}'`)
}
same('where a lap counts; a slower one of the same driver', (await a.ask('social/challengesOf', slow)).map((q) => [q.challenge.id, q.rank, q.of]), [[x.id, null, 3], [y.id, null, 2]])
same('one shared before the start', (await a.ask('social/challengesOf', early)).filter((q) => [x.id, y.id].includes(q.challenge.id)), [])
ok('of a lap I may not see', await d.fails('not-found', 'social/challengesOf', followers))
await db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('block', '${b.me.id}', '${a.me.id}', 1)`)
same('blocked: out of mine, and mine out of theirs', [await rows(a, x.id), await b.fails('not-found', 'social/challenge', x.id), await rows(d, x.id)], [[all[0], [2, 0.05, near]], true, all])
await db(`DELETE FROM ties WHERE by_id = '${b.me.id}'`)
ok('others are in it: only its name may change, and it stays', await a.fails('forbidden', 'social/editChallenge', x.id, { conditions: null }) && await a.fails('forbidden', 'social/dropChallenge', x.id) && await b.fails('forbidden', 'social/editChallenge', x.id, { title: 'B' }) && (await a.ask('social/editChallenge', x.id, { title: 'Cup' })).title === 'Cup')

// ---- the end: nothing comes in, what goes, goes
const priv = await lap(b, 58, { vis: 'private' }), kind = await lap(c, 58, { vc: 'Junior' }), kindOfA = await lap(a, 58, { vc: 'Junior' })
await a.ask('social/closeChallenge', x.id).then((q) => same('closed: its result stays', [q.state, q.drivers, q.standings[0].post.id], ['finished', 3, mine]))
await a.ask('social/closeChallenge', y.id)
await new Promise((r) => setTimeout(r, 30))
await b.ask('social/setVisibility', priv, 'public'); await c.ask('social/editPost', kind, { vehicleClass: cls }); await a.ask('social/editPost', kindOfA, { vehicleClass: cls }); await lap(d, 40)
same('opened, put into the class, or shared after the end', await rows(d, x.id), all)
const whys = async (p, x) => (await p.ask('more/challenges/missed', x)).map((m) => m.why.join())
same('each hears why theirs is not', [await whys(b, x.id), await whys(a, x.id)], [['late'], ['changed']])
await a.ask('social/setVisibility', mine, 'followers'); same('hidden after the end: out', (await rows(d, x.id))[0], [1, 0, level])
await a.ask('social/setVisibility', mine, 'public'); same('and back, as it was public before', await rows(d, x.id), all)
await c.ask('social/editPost', near, { conditions: 'Wet' }); const out = await rows(d, x.id); await c.ask('social/editPost', near, { conditions: 'Dry' })
same('edited out, and back', [out.length, await rows(d, x.id)], [2, all])
await b.ask('social/joinClub', id, false); await c.ask('social/joinClub', id)
same('of a club: who was in it when it ended', await rows(d, y.id), all.slice(0, 2))
same('who came into the club after it is given no reason but that', await whys(c, y.id), [])
await b.ask('social/joinClub', id)
same('also after coming back', await rows(d, y.id), all.slice(0, 2))
ok('ended: nothing of it changes', await a.fails('forbidden', 'social/editChallenge', x.id, { title: 'X' }) && await a.fails('forbidden', 'social/dropChallenge', x.id))
const news = async (p) => (await db(`SELECT kind, data FROM news WHERE user_id = '${p.me.id}' AND kind IN ('ending', 'ended')`)).filter((r) => [x.id, y.id].includes(JSON.parse(r[1]).challenge)).map((r) => r[0])
same('told of the end, not of a last day it never had', [await news(a), await news(c), await news(d)], [['ended', 'ended'], ['ended'], []])

// ---- its maker is behind, and blocks who leads (SRV-98.24)
const behind = await make(a, { title: 'Behind' }); await lap(b, 57)
await db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('block', '${a.me.id}', '${b.me.id}', 1)`)
ok('they are in it all the same: neither its end nor itself is moved', await a.fails('forbidden', 'social/editChallenge', behind.id, { endsAt: Date.now() + 2 * DAY }) && await a.fails('forbidden', 'social/dropChallenge', behind.id))
await db(`DELETE FROM ties WHERE by_id = '${a.me.id}'`)
await a.ask('social/closeChallenge', behind.id); ok('ended before its day: everybody reads that', (await d.ask('social/challenge', behind.id)).closed === true)

// ---- its last day, by the clock
const z = await make(d, { title: 'Clock' })
await lap(b, 61)
const soon = Date.now() + 5
await new Promise((r) => setTimeout(r, 30))
await lap(d, 59)
await db(`UPDATE challenges SET ends_at = ${soon + DAY} WHERE id = '${z.id}'`)
await cron(); await cron()
const of = async (p) => (await db(`SELECT kind FROM news WHERE user_id = '${p.me.id}' AND key LIKE '%:${z.id}' ORDER BY at`)).map((r) => r[0])
same('its last day: to who was in by then, once', [await of(b), await of(d)], [['ending'], []])
await db(`UPDATE challenges SET ends_at = ${Date.now()} WHERE id = '${z.id}'`)
await cron()
same('its end, to everybody in it', [await of(b), await of(d)], [['ending', 'ended'], ['ended']])

// ---- passed, by laps that are shared as the page does it
const some = await sampleDrive(), T = some.lapTimeS + 1
const paced = (l, s) => { const k = s / l.t.at(-1), speed = l.speed.map((v) => v / k); return { ...l, t: l.t.map((t, i) => (i === l.t.length - 1 ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const shared = (p, at) => { const s = Math.round(at * 1000) / 1000; return p.ask('social/share', { track: { name: `Groups ${run}` }, lapTimeS: s, trace: paced(some.trace, s), vehicleClass: 'Rental', conditions: 'Dry', caption: '', visibility: 'public' }) }
const ring = (await shared(d, T - 5)).track.id, v = await make(a, { title: 'Passing', trackId: ring, conditions: undefined, vehicleClass: 'Rental' })
const passed = async (p) => (await db(`SELECT data FROM news WHERE user_id = '${p.me.id}' AND kind = 'passed' ORDER BY id`)).map((r) => JSON.parse(r[0])).filter((x) => x.challenge === v.id).map((x) => [x.lap, x.by])
const a1 = await shared(a, T); await shared(b, T + 0.5); await shared(b, T)
same('behind me, and level: nothing is told', await passed(a), [])
await db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('mute', '${b.me.id}', '${c.me.id}', 1)`)
const b1 = await shared(b, T - 0.2); await shared(b, T - 0.3); const c1 = await shared(c, T - 0.5)
same('ahead of me: told once a driver; not of one who is muted', [await passed(a), await passed(b), await passed(c)], [[[a1.id, b1.id], [a1.id, c1.id]], [], []])
await c.ask('social/setVisibility', c1.id, 'private')
const shut = await passed(a)
await c.ask('social/setVisibility', c1.id, 'public')
const open = await passed(a)
await c.ask('social/remove', c1.id)
same('taken back when the lap is hidden or deleted, told when it is opened', [shut, open, await passed(a)], [[[a1.id, b1.id]], [[a1.id, b1.id], [a1.id, c1.id]], [[a1.id, b1.id]]])

// ---- hidden, by the reader alone
await d.ask('social/hideGroup', 'club', id); await d.ask('social/hideGroup', 'challenge', x.id); await d.ask('social/hideGroup', 'challenge', x.id)
const seen = async (p) => [(await p.ask('social/clubs')).some((q) => q.id === id), (await p.ask('social/challenges')).some((q) => [x.id, y.id].includes(q.id))]
same('hidden: off my lists, not off others', [await seen(d), await seen(c)], [[false, false], [true, true]])
same('its page still answers', [(await d.ask('social/club', id)).hidden, (await d.ask('social/challenge', x.id)).hidden, (await d.ask('social/challenges', id)).map((q) => q.id), await d.ask('social/hiddenGroups')], [true, true, [y.id], { clubs: [{ id, name }], challenges: [{ id: x.id, title: 'Cup' }] }])
ok('not my own, nor one there is not', await a.fails('invalid', 'social/hideGroup', 'club', id) && await a.fails('not-found', 'social/hideGroup', 'club', 'none') && await a.fails('invalid', 'social/hideGroup', 'driver', id) && await nobody.fails('signed-out', 'social/hideGroup', 'club', id))
await d.ask('social/hideGroup', 'club', id, false); await d.ask('social/hideGroup', 'challenge', x.id, false)
same('shown again', await d.ask('social/hiddenGroups'), { clubs: [], challenges: [] })

// ---- what its people keep
const day = `${track}~${cls}~Dry~2026-12-01~2026-12-02`
await b.ask('more/clubs/planDay', id, { day, title: 'Club day' }); await b.ask('more/clubs/pinNote', id, { track, vehicleClass: cls, corner: 3, text: ' Brake later ' })
const [days, notes] = [await d.ask('more/clubs/days', id), await d.ask('more/clubs/notes', id)]
same('a day and a note, for everybody', [days.map((q) => [q.club, q.by, q.day, q.title]), notes.map((q) => [q.corner, q.text])], [[[id, b.me.id, day, 'Club day']], [[3, 'Brake later']]])
ok('by members alone, and as they should be', await d.fails('forbidden', 'more/clubs/pinNote', id, { track, vehicleClass: cls, corner: 3, text: 'x' }) && await b.fails('invalid', 'more/clubs/planDay', id, { day: 'x' }) && await b.fails('invalid', 'more/clubs/pinNote', id, { track, vehicleClass: cls, corner: 1.5, text: 'x' }) && await b.fails('invalid', 'more/clubs/pinNote', id, { track, vehicleClass: cls, corner: 3, text: 'x'.repeat(281) }))
await c.ask('more/clubs/drop', notes[0].id)
same("another's note stays", (await a.ask('more/clubs/notes', id)).length, 1)
await b.ask('more/clubs/drop', notes[0].id)
await a.ask('more/clubs/setCover', id, other); await a.ask('more/clubs/setCover', id, track); await a.ask('more/clubs/chooseCorner', id, { track, vehicleClass: cls, corner: 2 })
const week = Math.floor((Date.now() - 4 * DAY) / (7 * DAY))
same('cover and corner, of its maker; the note taken away', [await b.ask('more/clubs/cover', id), (await b.ask('more/clubs/corner', id, week)).corner, await b.fails('forbidden', 'more/clubs/setCover', id, track), (await a.ask('more/clubs/notes', id)).length], [track, 2, true, 0])

// ---- the last one out
const e = await a.ask('social/makeClub', { name: `Empty ${run}` }), cup = await make(a, { clubId: e.id })
const [left, came] = await Promise.all([a.raw('social/joinClub', e.id, false), b.raw('social/joinClub', e.id)])
if (came.value) { ok('one left as another came: it stays', left.value?.members !== 0 && (await c.ask('social/club', e.id)).people[0].id === b.me.id); await b.ask('social/joinClub', e.id, false) }
else ok('one left before another came: it was gone', came.error.code === 'not-found' && left.value === null)
ok('nobody is in it: gone, with its challenges, and its name free', await c.fails('not-found', 'social/club', e.id) && await a.fails('not-found', 'social/challenge', cup.id) && (await c.ask('social/makeClub', { name: `empty ${run}` })).mine)
await a.ask('social/closeClub', id)
ok('closed for everybody', await b.fails('not-found', 'social/club', id) && await b.fails('not-found', 'social/challenge', y.id) && await b.fails('not-found', 'more/clubs/days', id))
await db(`DELETE FROM laps WHERE id LIKE 'groups-${run}-%'`)      // its laps would be on everybody's Home
for (const p of people) for (const l of await p.ask('social/myLaps', ring)) await p.ask('social/remove', l.id)
done()
