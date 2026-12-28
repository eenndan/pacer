// A day (SRV-46): who gets into it, what each may see of it, and what is gone when something is taken back. Laps are laid straight into this machine's store.
import { BASE, as, done, ok } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api`, HOUR = 36e5, DAY = 864e5, run = Date.now().toString(36).slice(-6)
const db = async (sql) => { const a = await (await fetch(`${at}/d1/database/${(await (await fetch(`${at}/d1/database`)).json()).result[0].uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`); return a.result[0].results.rows }
const same = (what, a, b) => { const is = JSON.stringify(a) === JSON.stringify(b); ok(what, is); if (!is) console.log('     is ', JSON.stringify(a), '\n     not', JSON.stringify(b)) }
const person = async (x) => { const p = await as(`day_${x}${run}`); return Object.assign(p, { me: await p.ask('social/me') }) }
const [a, b, c, d, e] = await Promise.all(['a', 'b', 'c', 'd', 'e'].map(person)), nobody = await as()
const [track, other] = ['one', 'two'].map((x) => `day-${run}-${x}`), Q = 'community/days/', now = Date.now(), from = now - 6 * HOUR, date = new Date(from + 12 * HOUR).toISOString().slice(0, 10), starts = [from - DAY, from]
for (const id of [track, other]) await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${id}', '${id}', '${id}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
const tie = (kind, p, ...to) => db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ${to.map((q) => `('${kind}', '${p.me.id}', '${q.me.id}', 1)`).join(', ')} ON CONFLICT DO NOTHING`)
const untie = (kind, p, q) => db(`DELETE FROM ties WHERE kind = '${kind}' AND by_id = '${p.me.id}' AND to_id = '${q.me.id}'`)
let n = 0
const lap = async (p, s, o = {}) => {
  const id = `day-${run}-${++n}`, x = { vc: 'Senior', cond: 'Dry', vis: 'public', at: now - HOUR + n, track, ...o }
  await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, open_at, drove_on, sectors) VALUES ('${id}', '${p.me.id}', '${x.track}', ${s}, ${x.at}, '${x.vc}', '${x.cond}', '${x.vis}', ${x.vis === 'public' ? x.at : 'NULL'}, ${x.on ? `'${x.on}'` : 'NULL'}, '[20,20,20]'); INSERT INTO lap_data (lap_id, trace) SELECT '${id}', trace FROM lap_data LIMIT 1`)
  return id
}
const ids = (p) => p.bests.map((l) => l.id), who = (p) => p.people.map((u) => u.id), found = `${track}~${from}`
// a and b follow each other, a and d too; c follows a, who does not follow back.
await tie('follow', a, b, d); await tie('follow', b, a); await tie('follow', d, a); await tie('follow', c, a)
const a1 = await lap(a, 60), a2 = await lap(a, 61), b1 = await lap(b, 60.03), c1 = await lap(c, 59), d1 = await lap(d, 62, { vis: 'followers' }), hid = await lap(b, 58, { vis: 'private' })
await lap(b, 57, { track: other }); await lap(b, 57, { at: from - HOUR })

// ---- found
const mine = async (p) => (await p.ask(`${Q}days`, starts)).filter((x) => x.track.id === track)
same('found by laps of those who follow each other, on one page', await mine(a).then(([x, ...more]) => [x.id, x.made, x.drivers, x.people[0].id, more.length]), [found, false, 3, a.me.id, 0])
same('one follows, the other does not: c is alone there', await mine(c).then((x) => x.map((y) => [y.people.map((u) => u.id), y.drivers])), [[[c.me.id], 1]])
const f = await a.ask(`${Q}day`, found)
same('each driver\'s best, the quickest first; no private one, no other day or track', [ids(f), f.laps, who(f)], [[a1, b1, d1], 4, [a.me.id, b.me.id, d.me.id]])
same('b sees of d nothing: they do not know each other', ids(await b.ask(`${Q}day`, found)), [hid, a1])
ok('without a lap there, and signed out, there is none', await e.fails('not-found', `${Q}day`, found) && await nobody.fails('signed-out', `${Q}day`, found) && (await nobody.ask(`${Q}days`, starts)).length === 0)
ok('nobody was told, nothing is kept', (await db(`SELECT 1 FROM news WHERE kind = 'day' AND user_id IN ('${a.me.id}', '${b.me.id}', '${d.me.id}')`)).length === 0 && (await db(`SELECT 1 FROM days WHERE track_id = '${track}'`)).length === 0)

const near = (p, at = {}) => p.ask(`${Q}dayNear`, starts, at), brief = (d) => d && [d.id, d.me ?? 'found', d.drivers, d.fits ?? false]
same('where one is: Home, the track, one\'s own lap and a friend\'s tell of the found one', await Promise.all([near(a), near(a, { track }), near(a, { lap: a1 }), near(a, { lap: b1 })]).then((x) => x.map(brief)), Array(4).fill([found, 'found', 3, false]))
same('not of c\'s lap, whom a does not follow; nor to c, who was alone; nor to e and nobody', await Promise.all([near(a, { lap: c1 }), near(c), near(c, { lap: a1 }), near(e, { lap: a1 }), near(nobody), near(nobody, { lap: a1 })]), Array(6).fill(null))
ok('nor of a lap that is not to be seen, and nothing hostile', (await near(a, { lap: hid })) === null && await a.fails('invalid', `${Q}dayNear`, starts, { lap: { x: 1 } }) && await a.fails('invalid', `${Q}dayNear`, starts, { more: 1 }) && await a.fails('invalid', `${Q}dayNear`, 'x', {}) && await nobody.fails('invalid', `${Q}dayNear`, starts, { track: 1 }))

// ---- made
const draft = { trackId: track, from, date, key: `day-${run}-1` }
const [m, twice] = await Promise.all([a.ask(`${Q}makeDay`, draft), a.ask(`${Q}makeDay`, { ...draft, key: `day-${run}-2` })]), id = m.id
same('made twice at once: one, with its maker alone', [twice.id, m.me, who(m), ids(m), m.date], [id, 'in', [a.me.id], [a1], date])
const wrong = [[{ from: now + DAY }, 'invalid'], [{ from: 0 }, 'invalid'], [{ from: 'x' }, 'invalid'], [{ date: '2026-02-30x' }, 'invalid'], [{ date: '2020-01-01' }, 'invalid'], [{ trackId: 'nowhere' }, 'not-found'], [{ trackId: { x: 1 } }, 'invalid'], [{ more: 1 }, 'invalid'], [{ key: "' OR 1" }, 'invalid']]
ok('what no day may be', (await Promise.all(wrong.map(([o, code]) => a.fails(code, `${Q}makeDay`, { ...draft, ...o })))).every(Boolean) && await e.fails('invalid', `${Q}makeDay`, draft) && await nobody.fails('signed-out', `${Q}makeDay`, draft) && await a.fails('invalid', `${Q}days`, [from, from - 1]) && await a.fails('invalid', `${Q}days`, Array(63).fill(1)))
ok('nobody else can open it, whatever they follow', await b.fails('not-found', `${Q}day`, id) && await c.fails('not-found', `${Q}day`, id) && await b.fails('not-found', `${Q}joinDay`, id, true) && await b.fails('not-found', `${Q}sayInDay`, id, 'x') && await nobody.fails('not-found', `${Q}day`, id))
same('whom to ask: those who follow back, with whether they were there', m.askable.map((x) => [x.user.id, x.there]).sort(), [[b.me.id, true], [d.me.id, true]].sort())
ok('only they can be asked', await a.fails('invalid', `${Q}askToDay`, id, [c.me.handle]) && await a.fails('invalid', `${Q}askToDay`, id, []) && await a.fails('invalid', `${Q}askToDay`, id, [b.me.handle, 'nobody_at_all']))
await Promise.all([a.ask(`${Q}askToDay`, id, [b.me.handle]), a.ask(`${Q}askToDay`, id, [b.me.handle, d.me.handle])])
const news = async (p) => (await p.ask('social/activity', null)).items.filter((i) => i.kind === 'day').map((i) => [i.who.id, i.text ?? '', i.trackName])
same('asked twice, told once', await news(b), [[a.me.id, '', track]])
same('it is in b\'s list, first', await mine(b).then(([x]) => [x.id, x.me, x.by.id, x.drivers]), [id, 'asked', a.me.id, 1])
const pre = await b.ask(`${Q}day`, id)
same('b is told of it on Home, at the track and on both laps', await Promise.all([near(b), near(b, { track }), near(b, { lap: b1 }), near(b, { lap: a1 })]).then((x) => x.map(brief)), Array(4).fill([id, 'asked', 1, false]))
ok('a, that only a is in it: b\'s lap is in none yet', (await near(a, { lap: b1 })) === null && (await near(a, { lap: a1 })).id === id)
same('before the yes: who asked, and the laps there that b sees anyway', [pre.me, who(pre), ids(pre), pre.own.length, pre.askable.length, pre.waiting.length], ['asked', [a.me.id], [a1], 0, 0, 0])
ok('and nothing said in it, or put in', await b.fails('forbidden', `${Q}dayTalk`, id) && await b.fails('forbidden', `${Q}putInDay`, id, b1, true) && await b.fails('forbidden', `${Q}dayLink`, id) && await b.fails('forbidden', `${Q}askToDay`, id, [a.me.handle]))
await Promise.all([b.ask(`${Q}joinDay`, id, true), b.ask(`${Q}joinDay`, id, true)])
same('b says yes, twice at once: in, and a hears it once', [(await a.ask(`${Q}day`, id)).drivers, await news(a), (await news(b))[0][1]], [2, [[b.me.id, 'in', track]], 'answered'])
same('b\'s private lap is b\'s alone', [ids(await b.ask(`${Q}day`, id)), ids(await a.ask(`${Q}day`, id))], [[hid, a1], [a1, b1]])

// ---- by a link
const { key } = await b.ask(`${Q}dayLink`, id), L = [id, key]
ok('kept as a hash', (await db(`SELECT hash FROM day_links WHERE day_id = '${id}'`)).every(([h]) => h.length === 64 && !h.includes(key)))
same('signed out, with the link: public laps of who is in it, and that there may be more', await nobody.ask(`${Q}day`, ...L).then((x) => [ids(x), x.by.id, x.me ?? null]), [[a1, b1], b.me.id, null])
ok('a wrong key opens nothing', await c.fails('not-found', `${Q}day`, id, `${key.slice(0, -1)}${key.endsWith('A') ? 'B' : 'A'}`) && await c.fails('not-found', `${Q}day`, id, { x: 1 }) && await c.fails('not-found', `${Q}joinDay`, id, true, ''))
await c.ask(`${Q}joinDay`, id, true, key)
same('c, whom nobody follows, comes in by it', ids(await a.ask(`${Q}day`, id)), [c1, a1, b1])
await d.ask(`${Q}joinDay`, id, true)
same('d\'s lap is for followers: a sees it, b does not, though b sees that d was there', [ids(await a.ask(`${Q}day`, id)).includes(d1), ids(await b.ask(`${Q}day`, id)).includes(d1), who(await b.ask(`${Q}day`, id)).includes(d.me.id)], [true, false, true])
same('by the link it is not said who that is', await nobody.ask(`${Q}day`, ...L).then((x) => [who(x).includes(d.me.id), x.more]), [false, true])
await tie('block', b, e)
ok('blocked by whose link it is: there is no such day', await e.fails('not-found', `${Q}day`, ...L) && await e.fails('not-found', `${Q}joinDay`, id, true, key))
await untie('block', b, e)

// ---- laps in and out
await a.ask(`${Q}putInDay`, id, a1, false)
same('a takes the best out: the next one counts', ids(await b.ask(`${Q}day`, id)), [hid, c1, a2])
await a.ask(`${Q}putInDay`, id, a1, true)
ok('nobody else\'s, and none of another track', await a.fails('not-found', `${Q}putInDay`, id, b1, false) && await b.fails('not-found', `${Q}putInDay`, id, `day-${run}-7`, true))
await c.ask('social/setVisibility', c1, 'private')
ok('a lap closed later is out', !ids(await a.ask(`${Q}day`, id)).includes(c1) && ids(await c.ask(`${Q}day`, id)).includes(c1))
await c.ask('social/setVisibility', c1, 'public')

// ---- words
for (const [p, w] of [[a, ' Wet at noon '], [b, 'Again on Sunday?']]) await p.ask(`${Q}sayInDay`, id, w)
const talk = await c.ask(`${Q}dayTalk`, id)
same('said, plain and in order', talk.map((w) => [w.author.id, w.text]), [[a.me.id, 'Wet at noon'], [b.me.id, 'Again on Sunday?']])
ok('one\'s own can be taken back, no other', await b.fails('not-found', `${Q}unsayInDay`, talk[0].id) && await a.ask(`${Q}unsayInDay`, talk[0].id).then(() => true) && (await c.ask(`${Q}dayTalk`, id)).length === 1 && await a.fails('invalid', `${Q}sayInDay`, id, ' \u200b ') && await a.fails('invalid', `${Q}sayInDay`, id, { x: 1 }))
await tie('block', a, b)
same('one blocks the other: neither is there for the other, both for a third', [who(await a.ask(`${Q}day`, id)).includes(b.me.id), who(await b.ask(`${Q}day`, id)).includes(a.me.id), (await a.ask(`${Q}dayTalk`, id)).length, who(await c.ask(`${Q}day`, id)).length], [false, false, 0, 4])
await untie('block', a, b)

// ---- the end, and who goes
await db(`UPDATE days SET from_at = from_at - ${3 * DAY}, to_at = to_at - ${3 * DAY} WHERE id = '${id}'`)
const cron = () => fetch(`${BASE}/__scheduled?cron=*`)
const overs = async (p) => (await news(p)).filter((x) => x[1] === 'over')
// What fell due in a store that stood still for a while may take the clean-up a moment.
for (let i = 0; i < 20 && !(await overs(c)).length; i++) { await cron(); await new Promise((r) => setTimeout(r, 300)) }
await cron()
same('over: everybody in it hears it once', [await overs(a), await overs(c), (await a.ask(`${Q}day`, id)).state], [[[a.me.id, 'over', track]], [[c.me.id, 'over', track]], 'over'])
ok('over: Home tells of it no more', (await near(a))?.id !== id)
same('a lap shared later fits, and says so to its driver alone', [brief(await near(b, { lap: b1 })), (await near(c, { lap: b1 }))?.id === id], [[id, 'in', 4, true], false])
same('a lap shared later comes in by its driver\'s hand alone', [ids(await a.ask(`${Q}day`, id)), ids(await a.ask(`${Q}putInDay`, id, a1, true))], [[a1], [a1]])
await b.ask(`${Q}joinDay`, id, false)
ok('b leaves: with the words, and the link is worth nothing', (await a.ask(`${Q}day`, id)).drivers === 3 && (await a.ask(`${Q}dayTalk`, id)).length === 0 && await nobody.fails('not-found', `${Q}day`, ...L) && await e.fails('not-found', `${Q}joinDay`, id, true, key))
same('b may come back: a asked once, and is still in', [(await b.ask(`${Q}day`, id)).me, (await b.ask(`${Q}joinDay`, id, true)).me], ['left', 'in'])
await c.ask('more/account/close', c.me.handle, true)
ok('an account closed is out of it', (await a.ask(`${Q}day`, id)).drivers === 3)
const out = await (await a.go('/api/more/account/takeOut', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()
ok('it is in "Take everything out"', out.value.days.some((x) => x.id === id && x.made_by_me) && out.value.dayLaps.length === 1)
for (const p of [a, b, d]) await p.ask(`${Q}joinDay`, id, false)
ok('nobody in it: gone', (await db(`SELECT 1 FROM days WHERE id = '${id}' UNION SELECT 1 FROM day_people WHERE day_id = '${id}'`)).length === 0)

// ---- the day after a night of 23 hours, which begins within the one before
{
  const spring = `day-${run}-spring`, sun = Date.parse('2026-03-29T00:00:00+01:00'), mon = Date.parse('2026-03-30T00:00:00+02:00')
  await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${spring}', '${spring}', '${spring}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
  await lap(a, 60, { track: spring, at: sun + 14 * HOUR }); const next = await lap(a, 61, { track: spring, at: mon + 14 * HOUR })
  const make = (at, day) => a.ask(`${Q}makeDay`, { trackId: spring, from: at, date: day }), one = await make(sun, '2026-03-29'), two = await make(mon, '2026-03-30')
  same('each of the two is a day of its own, and made again it is the same', [two.date, ids(two), two.id === one.id, (await make(mon, '2026-03-30')).id === two.id, (await make(sun + HOUR, '2026-03-29')).id === one.id], ['2026-03-30', [next], false, true, true])
}

// ---- the day of 25 hours, to its last minute. The page says how long a day was: its midnights in Berlin, of the autumn and of the spring; the server is given one of that length.
{
  const was = process.env.TZ
  process.env.TZ = 'Europe/Berlin'
  const { endOf, starts: all } = await import('../../../web/src/days/when.ts'), hours = (iso) => { const s = all(Date.parse(iso)); return [s.length, ...s.slice(1).map((x, i) => (x - s[i]) / HOUR).filter((h) => h !== 24), (endOf(s.at(-2)) - s.at(-2)) / HOUR] }
  same('the page: thirty midnights and the next, one of them 25 or 23 hours before its next', ['2025-10-26T20:00Z', '2025-10-28T10:00Z', '2026-03-29T10:00Z', '2026-06-10T10:00Z'].map(hours), [[31, 25, 25], [31, 25, 24], [31, 23, 23], [31, 24]])
  if (was === undefined) delete process.env.TZ; else process.env.TZ = was
  const autumn = `day-${run}-autumn`, sun = Math.floor(now / DAY) * DAY - 10 * DAY, mon = sun + 25 * HOUR, [sunday, monday] = [sun, sun + DAY].map((t) => new Date(t).toISOString().slice(0, 10)), its = `${autumn}~${sun}~1500`
  await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${autumn}', '${autumn}', '${autumn}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
  await lap(b, 60, { track: autumn, at: sun + 14 * HOUR }); const last = await lap(b, 59, { track: autumn, at: mon - 6e4 }), his = await lap(a, 61, { track: autumn, at: mon - 12e4 }), next = await lap(b, 58, { track: autumn, at: mon })
  const list = async (p) => (await p.ask(`${Q}days`, [sun - DAY, sun, mon, mon + DAY])).filter((x) => x.track.id === autumn).map((x) => [x.id, x.date, x.drivers])
  same('found: a lap of its last hour is that Sunday\'s, one of midnight is Monday\'s', await list(b), [[`${autumn}~${mon}`, monday, 1], [its, sunday, 2]])
  same('and so on its page', await b.ask(`${Q}day`, its).then((x) => [ids(x), x.laps, x.to]), [[last, his], 3, mon])
  same('and on the lap itself', await b.ask(`${Q}dayNear`, [sun, mon], { lap: last }).then((x) => x?.id), its)
  const d = await b.ask(`${Q}makeDay`, { trackId: autumn, from: sun, to: mon, date: sunday }), after = await b.ask(`${Q}makeDay`, { trackId: autumn, from: mon, date: monday })
  same('made: the same, and Monday is another', [ids(d), d.own.filter((l) => l.within).length, ids(after), after.id === d.id], [[last], 2, [next], false])
  ok('no day is longer or shorter than that', await b.fails('invalid', `${Q}makeDay`, { trackId: autumn, from: sun, to: mon + 1, date: sunday }) && await b.fails('invalid', `${Q}makeDay`, { trackId: autumn, from: sun, to: sun + 22 * HOUR, date: sunday }) && await b.fails('not-found', `${Q}day`, `${autumn}~${sun}~1501`) && await b.fails('not-found', `${Q}day`, `${autumn}~${sun}~9999`))
}

// ---- laps that are not to be seen: whoever may not open one gets, to the letter, what they got before there was one. The corners, who gains on whom and the picture are
// worked out in the page of these answers and of the laps in them (days/Corners.tsx, recap.ts), so there is nothing else they could tell by.
{
  const shy = `day-${run}-shy`, [w, x, y, z] = await Promise.all(['w', 'x', 'y', 'z'].map(person))
  await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${shy}', '${shy}', '${shy}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
  // w and x follow each other; y follows x alone; z is in it by the link, and v looks at it with the link, signed out.
  await tie('follow', w, x); await tie('follow', x, w); await tie('follow', y, x)
  const w1 = await lap(w, 60, { track: shy }), x1 = await lap(x, 61, { track: shy }), y1 = await lap(y, 62, { track: shy }), z1 = await lap(z, 63, { track: shy })
  const day = (await x.ask(`${Q}makeDay`, { trackId: shy, from, date })).id, { key } = await x.ask(`${Q}dayLink`, day)
  for (const p of [w, y, z]) await p.ask(`${Q}joinDay`, day, true, key)
  const all = async (p) => JSON.stringify(await Promise.all([p.ask(`${Q}day`, day, key), ...(p === nobody ? [] : [p.ask(`${Q}days`, starts), p.ask(`${Q}dayNear`, starts, {}), p.ask(`${Q}dayNear`, starts, { track: shy }), p.ask(`${Q}dayNear`, starts, { lap: x1 })])]))
  const out = [z, nobody], before = await Promise.all(out.map(all)), fan = await all(y), friend = await all(w)
  const quick = await lap(x, 51.234, { track: shy, vis: 'private' }), fans = await lap(x, 52.345, { track: shy, vis: 'followers' })
  await x.ask(`${Q}putInDay`, day, quick, true); await x.ask(`${Q}putInDay`, day, fans, true)
  same('a private and a followers\' lap, put in by hand: to who may open neither, not a letter has changed', await Promise.all(out.map(all)), before)
  const [ofFan, ofFriend] = [await all(y), await all(w)]
  same('a follower has the followers\' one, and of the private one nothing', [ofFan, ofFriend].map((s) => [s.includes('52.345'), s.includes('51.234'), s.includes(quick)]), Array(2).fill([true, false, false]))
  same('its driver has both', (await x.ask(`${Q}day`, day)).own.filter((l) => l.within).length, 3)
  ok('and the laps themselves, for the corners and the film, are not given out', (await Promise.all([[z, quick], [z, fans], [nobody, quick], [nobody, fans], [y, quick], [w, quick]].map(async ([p, id]) => await p.fails('not-found', 'social/post', id) && await p.fails('not-found', 'social/telemetry', id)))).every(Boolean))
  // Closed afterwards: as if it had never been there.
  await x.ask('social/setVisibility', fans, 'private')
  same('closed for followers too: they have what they had before it', [await all(y), await all(w)], [fan, friend])
  const listens = (p) => new Promise((done, no) => { const s = new WebSocket(`${BASE.replace(/^http/, 'ws')}/api/live`, { headers: { Cookie: p.cookie(), Origin: BASE } }), heard = []; s.onmessage = (e) => { if (e.data !== 'pong') heard.push(JSON.parse(e.data)) }; s.onopen = () => done({ heard, close: () => s.close() }); s.onerror = () => no(new Error('no line')) })
  const line = await listens(z)
  await x.ask('social/setVisibility', x1, 'private')
  for (let i = 0; i < 30 && !line.heard.some((m) => m.gone); i++) await new Promise((r) => setTimeout(r, 100))
  line.close()
  same('a public one closed: z, who follows nobody, is told that it is gone from the open page', line.heard.flatMap((m) => m.gone?.all ?? []), [x1])
  same('and it is in nobody\'s day but its driver\'s', await Promise.all([z, nobody, y, w, x].map(async (p) => ids(await p.ask(`${Q}day`, day, key)).filter((id) => [x1, quick, fans].includes(id)))), [[], [], [], [], [quick]])
  same('the best of the others stands', ids(await z.ask(`${Q}day`, day)), [w1, y1, z1])
}

// ---- the day a lap was driven, where its driver said it (SRV-64): posted three days later it is of that day, and of no other
{
  const late = `day-${run}-late`, today = Math.floor(now / DAY) * DAY, sat = today - 3 * DAY, iso = (t) => new Date(t).toISOString().slice(0, 10), on = iso(sat), all = [sat - DAY, sat, sat + DAY, sat + 2 * DAY, today, today + DAY], [p, q, r] = await Promise.all(['p', 'q', 'r'].map(person))
  await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${late}', '${late}', '${late}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
  await tie('follow', p, q); await tie('follow', q, p)
  const said = await lap(p, 60, { track: late, at: now - 2, on }), there = await lap(q, 61, { track: late, at: sat + 15 * HOUR }), days = async (x) => (await x.ask(`${Q}days`, all)).filter((d) => d.track.id === late).map((d) => [d.id, d.date, d.drivers])
  same('found: it is in the day it was driven, for its driver and for who was there', await Promise.all([days(p), days(q)]), Array(2).fill([[`${late}~${sat}`, on, 2]]))
  same('on the day\'s page, and not on that of the day it was posted', [ids(await q.ask(`${Q}day`, `${late}~${sat}`)), await p.fails('not-found', `${Q}day`, `${late}~${today}`)], [[said, there], true])
  same('and on the lap itself', (await q.ask(`${Q}dayNear`, all, { lap: said }))?.id, `${late}~${sat}`)
  // Its driver alone is told the date.
  const post = await p.ask('social/post', said), others = await Promise.all([q, r, nobody].map((x) => x.ask('social/post', said))), lists = JSON.stringify(await Promise.all([q.ask('social/trackLaps', late), q.ask('social/userLaps', p.me.handle), nobody.ask('social/trackLaps', late), q.ask('social/exportPost', said).catch(() => 0)]))
  same('its driver is told the date, nobody else', [post.droveOn, others.some((x) => 'droveOn' in x), /drove/i.test(lists)], [on, false, false])
  // Nor among one's times at a track (SRV-103), whose own page says it.
  const dates = async (x) => (await x.ask('social/progress', p.me.handle)).flatMap((t) => t.laps).filter((l) => l.id === said).map((l) => l.droveOn ?? null)
  same('nor by a driver\'s times at a track', await Promise.all([p, q, nobody].map(dates)), [[on], [null], [null]])
  same('who is no friend finds no day of it', [await days(r), await r.ask(`${Q}dayNear`, all, { lap: said })], [[], null])
  // One that says nothing goes by its posting, as every lap before.
  const plain = await lap(p, 62, { track: late, at: now - 1 }), made = await p.ask(`${Q}makeDay`, { trackId: late, from: sat, date: on })
  same('made: the day has it at once; one without a day could be put in', [ids(made), made.own.map((l) => [l.id, l.within])], [[said], [[plain, false], [said, true]]])
  const next = await p.ask(`${Q}makeDay`, { trackId: late, from: today, date: iso(today) })
  ok('the day it was posted has the other alone, and it can not be put in there', ids(next).join() === plain && await p.fails('not-found', `${Q}putInDay`, next.id, said, true))
  ok('it can be taken back, by its driver alone, and not said anew', await q.fails('forbidden', 'social/editPost', said, { droveOn: null }) && await p.fails('invalid', 'social/editPost', said, { droveOn: on }) && !('droveOn' in await p.ask('social/editPost', said, { droveOn: null })) && !('editedAt' in await q.ask('social/post', said)) && !ids(await p.ask(`${Q}day`, made.id)).includes(said))
}

// ---- fifty people and five hundred laps
{
  const many = `day-${run}-many`, people = Array.from({ length: 49 }, (_, i) => `u-day${run}${i}`)
  await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${many}', '${many}', '${many}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)
  await lap(a, 70, { track: many })
  const day = (await a.ask(`${Q}makeDay`, { trackId: many, from, date })).id
  await db(`INSERT INTO users (id, handle, name, created_at) SELECT value, 'day_m${run}' || key, 'Driver ' || key, 1 FROM json_each('${JSON.stringify(people)}')`)
  await db(`INSERT INTO day_people (day_id, user_id, asked_at, in_at) SELECT '${day}', value, 1, 1 FROM json_each('${JSON.stringify(people)}')`)
  await db(`WITH RECURSIVE k(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM k WHERE i < 9) INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, open_at, sectors) SELECT 'day-${run}-m' || key || '-' || i, value, '${many}', 60 + key * 0.05 + i, ${now - HOUR} + key, 'Senior', 'Dry', 'followers', NULL, '[20,20,20]' FROM json_each('${JSON.stringify(people)}'), k`)
  // Followers' laps, so that they fill nobody's feed: other parts look for the sample's there at the same time.
  await db(`INSERT INTO ties (kind, by_id, to_id, at) SELECT 'follow', '${a.me.id}', value, 1 FROM json_each('${JSON.stringify(people)}')`)
  await db(`INSERT INTO lap_data (lap_id, trace) SELECT id, (SELECT trace FROM lap_data LIMIT 1) FROM laps WHERE track_id = '${many}' AND id LIKE 'day-${run}-m%'`)
  // Its own time: every other part asks the one server at once, and the slowest of these is how long that queue was (SRV-77). Alone it is 30 ms.
  let p, ms = Infinity
  for (let i = 0; i < 8; i++) { const t = performance.now(); p = await a.ask(`${Q}day`, day); ms = Math.min(ms, performance.now() - t) }
  same('fifty people, 491 laps', [p.drivers, p.laps, p.bests.length], [50, 491, 50])
  ok(`answered in ${ms.toFixed(0)} ms, ${(JSON.stringify(p).length / 1024).toFixed(0)} KB`, ms < 1000)
  const { key: k2 } = await a.ask(`${Q}dayLink`, day)
  ok('there is no place for one more', await e.fails('invalid', `${Q}joinDay`, day, true, k2))
  await db(`DELETE FROM lap_data WHERE lap_id LIKE 'day-${run}-m%'`); await db(`DELETE FROM laps WHERE id LIKE 'day-${run}-m%'`); await db(`DELETE FROM users WHERE id LIKE 'u-day${run}%'`)
}
done()
