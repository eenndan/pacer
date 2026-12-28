// The pages' reader: whom I know, laps by the question, never that I was blocked; my own records on every device; Activity.
import { BASE, as, cron, done, ok, sampleDrive } from '../client.mjs'
const nobody = await as(), a = await as('circle_a'), b = await as('circle_b'), R = 'more/circle/reader', AT = 'more/circle/lapsAt'
const none = await nobody.ask(R), mine = await a.ask(R)
ok('signed out: some new laps, nobody known', none.me === null && none.posts.length > 0 && none.posts.length <= 100 && !none.follows.length && none.posts.every((p) => !p.trace && none.people.some((u) => u.id === p.author) && none.tracks.some((t) => t.id === p.track)))
ok('signed in: me and my privacy', mine.me.handle === 'circle_a' && mine.privacy.visibility === 'public' && mine.people.some((u) => u.id === mine.me.id))
ok('no address in anybody', !JSON.stringify(mine).includes('email'))
const p = none.posts.find((x) => !x.demo), who = none.people.find((u) => u.id === p.author), board = await a.ask(AT, { track: p.track, vehicleClass: p.vehicleClass })
ok('a board, that board alone', board.posts.length > 0 && board.posts.every((x) => x.track === p.track && x.vehicleClass === p.vehicleClass))
const best = await a.ask(AT, { track: p.track, vehicleClass: p.vehicleClass, best: 5 })
ok("each driver's best", best.posts.length <= 5 && new Set(best.posts.map((x) => x.author)).size === best.posts.length && Math.min(...best.posts.map((x) => x.lapTimeS)) === Math.min(...board.posts.filter((x) => !x.visibility).map((x) => x.lapTimeS)))
const his = await a.ask(AT, { handle: who.handle })
ok("one driver's laps", his.posts.length > 0 && his.posts.every((x) => x.author === who.id))
ok('a driver without a lap is known all the same', (await a.ask(AT, { handle: 'circle_b' })).people.some((u) => u.handle === 'circle_b'))
ok('words are words', (await a.ask(AT, { text: '%' })).posts.length < 60 && (await a.ask(AT, { text: who.name })).posts.some((x) => x.author === who.id))
ok('boards', (await a.ask(AT, { boards: 4 })).posts.length > 1)
const whole = await a.ask('more/circle/lapsOf', [p.id, p.id, 'nothing'])
ok('laps by id, whole, what is not there left out', whole.length === 1 && whole[0].trace.t.length > 100)
for (const [what, path, x] of [['a list', AT, []], ['a key too many', AT, { sql: 1 }], ['a class there is not', AT, { vehicleClass: "x' OR 1" }], ['a number of thousands', AT, { best: 5000 }], ['ids that are none', 'more/circle/lapsOf', [1, {}]], ['ids without end', 'more/circle/lapsOf', Array.from({ length: 101 }, (_, i) => `x${i}`)]]) ok(`refused: ${what}`, await a.fails('invalid', path, x))
ok('badges of nobody', !(await b.ask('more/circle/badges', 'no_such_one')).regularAt.length && Array.isArray((await b.ask('more/circle/badges', who.handle)).regularAt))
// ---- records on every device
const card = (n, text = '') => ({ c: 'session-cards', id: 'me|x', v: { id: 'me|x', n, text }, at: n }), t = Date.now(), now = async (w) => { let at = null, all = []; for (;;) { const g = await w.ask('more/kept/since', at); all.push(...g.records); at = g.next; if (!at) return { all, from: g.from } } }
const xOf = async (w) => (await now(w)).all.find((r) => r.c === 'session-cards' && r.id === 'me|x')
await a.ask('more/kept/put', [card(t)]); await a.ask('more/kept/put', [card(t - 5000)])
ok('the later of two wins, whichever comes first', (await xOf(a)).v.n === t)
ok("nobody else has it", !(await xOf(b)))
await Promise.all([1, 2, 3, 4].map((i) => a.ask('more/kept/put', [card(t + i)])))
ok('four at once', (await xOf(a)).v.n === t + 4)
await a.ask('more/kept/put', [{ c: 'session-cards', id: 'me|x', v: null, at: t + 9 }])
ok('taken away, and said so', (await xOf(a)).v === null)
const { from: upTo } = await now(a)
ok('asked again from there', (await a.ask('more/kept/since', upTo)).records.length <= (await now(a)).all.length)
await a.ask('more/kept/put', [{ ...card(t), at: Date.now() + 9e9 }])
ok('a clock that runs ahead is held', (await xOf(a)).at <= Date.now() + 2000)
for (const [what, x] of [['a table of the server', [{ ...card(1), c: 'messages' }]], ["a browser's own", [{ ...card(1), c: '~drafts' }]], ['another id inside', [{ ...card(1), id: 'other' }]], ['too large', [card(1, 'x'.repeat(300000))]], ['too many', Array(51).fill(card(1))], ['no list', 'x']]) ok(`not kept: ${what}`, await a.fails('invalid', 'more/kept/put', x))
// What follows a person from device to device (src/follows.ts): each field by itself, and nothing that is not named there.
const field = (c, id, v, at = Date.now(), ver = 1) => ({ c, id, v: { id, ver, v }, at }), look = async (id) => (await now(a)).all.filter((r) => r.c === 'my-look' && r.id === id).at(-1)?.v?.v
await Promise.all([a.ask('more/kept/put', [field('my-look', 'units', 'mph')]), a.ask('more/kept/put', [field('my-look', 'theme', 'light')])])
await a.ask('more/kept/put', [field('my-look', 'units', 'kmh', t - 9e6)])
ok('two settings from two devices at once both stand, an older one of either does not', (await look('units')) === 'mph' && (await look('theme')) === 'light')
ok('a draft is kept', await a.ask('more/kept/put', [field('my-drafts', 'typed.th-1', JSON.stringify({ text: 'Same line', ref: { kind: 'lap', postId: 'p1', at: { atM: 120 } } }))]).then(() => true))
for (const [what, x] of [['a setting nobody knows', field('my-look', 'layout', '{}')], ['a value it cannot have', field('my-look', 'units', 'GX010001.MP4')], ['another kind', field('my-films', 'units', 'mph')], ['another version', field('my-look', 'units', 'mph', t, 2)], ['more than a text', { ...field('my-look', 'units', 'mph'), v: { id: 'units', ver: 1, v: 'mph', lat: 1 } }],
  ['telemetry in a draft', field('my-drafts', 'typed.th-1', '{"text":"x","trace":[1,2]}')], ['a place on Earth in one', field('my-drafts', 'analysis-draft', '{"key":"a b","d":{"notes":[{"lat":51.1,"lon":4.2}]}}')], ['a draft that is a book', field('my-drafts', 'typed.th-1', JSON.stringify({ text: 'x'.repeat(5000) }))], ['a review with a file in it', { c: 'my-reviews', id: 'ra-1', v: { id: 'ra-1', notes: [], file: 'GX' }, at: t }]]) ok(`not kept: ${what}`, await a.fails('invalid', 'more/kept/put', [x]))
const [ida, idb] = [(await a.ask('social/me')).id, (await b.ask('social/me')).id]
ok('said to be another person\'s: none, and none taken', await a.fails('signed-out', 'more/kept/since', null, idb) && await a.fails('signed-out', 'more/kept/put', [field('my-look', 'cues', 'cb')], idb) && !(await now(a)).all.some((r) => r.id === 'cues'))
ok('said to be one\'s own: as ever', Array.isArray((await a.ask('more/kept/since', null, ida)).records))
ok('signed out: none', await nobody.fails('signed-out', 'more/kept/since') && await nobody.fails('signed-out', 'more/kept/put', []))
const full = await as('circle_full'), big = (i, n = 240000) => ({ c: 'friend-letters', id: `d${i}`, v: { id: `d${i}`, t: 'x'.repeat(n) }, at: Date.now() })
let said = 0
for (let i = 0; i < 24; i += 4) if ((await full.raw('more/kept/put', [0, 1, 2, 3].map((k) => big(i + k)))).error?.code === 'invalid') said++
ok('five megabytes a person', said > 0 && (await now(full)).all.filter((r) => r.v).length <= 21)
await full.ask('more/kept/put', Array.from({ length: 24 }, (_, i) => ({ ...big(i), v: null, at: Date.now() })))
ok('and room again after', (await full.raw('more/kept/put', [{ ...big(0, 10), at: Date.now() + 1 }])).error === undefined)

// ---- Activity
const act = 'social/activity' /* circle_a and circle_b share no lap: other tries like the newest ones */, A = (await a.ask('social/me')), un = async () => a.ask('social/unread')
await b.ask('social/block', 'circle_a', false); await a.ask('social/mute', 'circle_b', false); await a.ask('social/block', 'circle_b', false)
await b.ask('social/follow', 'circle_a', false); await a.ask('social/seen', Date.now())
ok('all read', (await un()) === 0)
await b.ask('social/follow', 'circle_a', true)
const got = await a.ask(act)
ok('followed: told, and unread', got.items[0].kind === 'follow' && got.items[0].who.handle === 'circle_b' && (await un()) === 1 && got.seenAt < got.items[0].at)
await a.ask('social/seen', got.items[0].at); await a.ask('social/seen', 5)
ok('seen only moves forward', (await un()) === 0 && (await a.ask(act)).seenAt === got.items[0].at)
await b.ask('social/follow', 'circle_a', false)
ok('taken back: gone', !(await a.ask(act)).items.some((i) => i.kind === 'follow' && i.who.handle === 'circle_b'))
await b.ask('social/follow', 'circle_a', true); await a.ask('social/block', 'circle_b', true)
ok('blocked: nothing of theirs', !(await a.ask(act)).items.some((i) => i.who.handle === 'circle_b') && !(await a.ask(R)).people.some((u) => u.handle === 'circle_b') && (await a.ask(R)).blocked.length === 1)
const hers = await b.ask(R)
ok('the one blocked is not told', !hers.blocked.length && !hers.follows.includes(A.id) && !hers.people.some((u) => u.id === A.id))
await a.ask('social/block', 'circle_b', false)
ok('signed out: none', (await nobody.ask(act)).items.length === 0 && (await nobody.ask('social/unread')) === 0 && await nobody.fails('signed-out', 'social/seen', 5))
ok('refused: a time that is none', await a.fails('invalid', 'social/seen', 'now') && await a.fails('invalid', act, 'x'))
// ---- laps, goals and challenges in Activity, between two people of this run
const run = Date.now().toString(36).slice(-6), DAY = 864e5, [d, e, f] = await Promise.all(['d', 'e', 'f'].map((x) => as(`circle_${x}${run}`))), [D, E] = await Promise.all([d, e].map((w) => w.ask('social/me')))
const local = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, turn = async (id, at) => { const { result } = await (await fetch(local)).json(); await fetch(`${local}/${result[0].uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: `UPDATE challenges SET ends_at = ${at} WHERE id = '${id}'` }) }); await cron() }
const from = await sampleDrive(), T = from.lapTimeS + 1
const paced = (l, s) => { const k = s / l.t.at(-1), speed = l.speed.map((v) => v / k); return { ...l, t: l.t.map((x, i) => (i === l.t.length - 1 ? s : Math.round(x * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const shares = (w, at, vehicleClass = 'Senior') => { const s = Math.round(at * 1000) / 1000; return w.ask('social/share', { track: { name: `Circle ${run}` }, lapTimeS: s, trace: paced(from.trace, s), vehicleClass, conditions: 'Dry', caption: '', visibility: 'public' }) }
// Words as they are typed (SRV-99): without the marks and the letters a keyboard has not, by the handle, in another script, in a caption.
{
  const w = await as(`circle_w${run}`), id = (await w.ask('social/me')).id
  await w.ask('social/updateMe', { name: `Jürgen Straßmüller${run}`, handle: `circle_w${run}` })
  const lap = await w.ask('social/share', { track: { name: `Круг Łódź${run}` }, lapTimeS: 60, trace: paced(from.trace, 60), vehicleClass: 'Senior', conditions: 'Dry', caption: `Første ガレージ${run} – “ok”`, visibility: 'public' })
  const finds = async (text) => (await nobody.ask(AT, { text })).posts.some((x) => x.id === lap.id), all = async (...t) => (await Promise.all(t.map(finds))).every(Boolean), none = async (...t) => !(await Promise.all(t.map(finds))).some(Boolean)
  ok('a lap by its driver as typed, and as written', await all(`strassmuller${run}`, `STRASSMÜLLER${run}`, `Straßmüller${run}`, `assmuller${run}`))
  ok('by the handle, with its sign and without', await all(`circle_w${run}`, `@circle_w${run}`, `ircle_W${run}`))
  ok('by its track and its caption, in any script', await all(`круг lodz${run}`, `ガレージ${run}`, `ｶﾞﾚｰｼﾞ${run}`, `forste ガレージ${run}`))
  ok('and with ue for ü, whichever of them was written', await all(`strassmueller${run}`, `Straßmueller${run}`, `juergen strassmueller${run}`))
  ok('and by nothing else', await none(`strasmuller${run}`, `straßmüllerx${run}`, `lodz${run} forste`, `${run} circle_w`, ' '))
  const named = async (text) => (await nobody.ask('social/search', text)).drivers.some((d) => d.user.id === id), at = async (text) => (await nobody.ask('social/search', text)).tracks.some((t) => t.track.id === lap.track.id)
  ok('the driver and the track themselves too', (await Promise.all([`jurgen strassmuller${run}`, `ßmüller${run}`, `@circle_w${run}`].map(named))).every(Boolean) && (await Promise.all([`lodz${run}`, `ŁÓDŹ${run}`, `КРУГ łodz${run}`].map(at))).every(Boolean))
  // Whom a mention offers is found by the same words: neither follows the other.
  const x = await as(`circle_x${run}`), offers = async (text) => (await x.ask('social/mentionable', text)).some((u) => u.id === id), words = [`jurgen strassmuller${run}`, `STRASSMÜLLER${run}`, `strassmueller${run}`, `@circle_w${run}`, `ircle_w${run}`, `ssmuller${run}`]
  ok('and whoever mentions them finds them by every one of these', (await Promise.all(words.map(offers))).every(Boolean) && (await Promise.all(words.map(named))).every(Boolean) && !(await offers(`strasmuller${run}`)))
  await w.ask('social/block', `circle_x${run}`, true)
  ok('but not somebody who blocked them', !(await Promise.all(words.map(offers))).some(Boolean))
  // Names folded by the rule there was before are folded again, by the clean-up.
  const db = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(db)).json()).result[0].uuid, q = async (sql) => { const r = await (await fetch(`${db}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!r.success) throw new Error(JSON.stringify(r)) }
  // Another part's clean-up may come in between, and has done it then before anybody looked: laid down anew, a few times at most.
  const old = `UPDATE finds SET text = replace(text, 'ss', 'ß') WHERE kind = 'user' AND id = '${id}'; DELETE FROM parts WHERE kind = 'user' AND id = '${id}'; DELETE FROM upkeep WHERE k LIKE 'folded%'`
  let before = true
  for (let n = 0; before && n < 5; n++) { await q(old); before = await named(`strassmuller${run}`) }
  await cron()
  ok('and one whose name was laid down before, after the clean-up', !before && await named(`strassmuller${run}`))
  await w.ask('more/account/close', `circle_w${run}`, true)
}
const told = async (w, kind) => (await w.ask(act)).items.filter((i) => i.kind === kind)
const d1 = await shares(d, T); await shares(e, T + 2)
await d.ask('social/rival', E.handle)
const cup = await e.ask('social/makeChallenge', { title: `Cup ${run}`, trackId: d1.track.id, vehicleClass: 'Senior', endsAt: Date.now() + 3 * DAY })
const d2 = await shares(d, T - 0.5); await e.ask('social/setGoal', { trackId: d1.track.id, vehicleClass: 'Senior', timeS: Math.round((T - 0.9) * 1000) / 1000 }); await new Promise((r) => setTimeout(r, 5))
await shares(e, T + 1)
const e1 = await shares(e, T - 1), pair = (i) => i?.lap?.id === d2.id && i.by?.id === e1.id && i.who.id === E.id
const [beaten, rival, passed, goal] = [await told(d, 'beaten'), await told(d, 'rival'), await told(d, 'passed'), await told(e, 'goal')]
ok('a record beaten, and passed in a challenge, with both laps; a record is not told twice', beaten.some(pair) && !rival.length && passed.some((i) => pair(i) && i.challenge.id === cup.id && i.challenge.title === cup.title))
const j = await shares(d, T, 'Junior'); await shares(f, T - 3, 'Junior'); const ahead = await shares(e, T - 1, 'Junior'), theRival = async () => (await told(d, 'rival')).some((i) => i.lap.id === j.id && i.by.id === ahead.id && i.who.id === E.id)
ok('a rival ahead, the record another’s', await theRival())
// Whom one follows and did not pin (SRV-101): once as they go past, not for each quicker lap, not for a lap from before one followed them; and as a rival's where they are both.
{
  const [g, x, y] = await Promise.all(['g', 'x', 'y'].map((w) => as(`circle_${w}${run}`))), Y = await y.ask('social/me'), news = async () => (await told(g, 'rival')).map((i) => [i.who.id, i.lap.id, i.by.id, i.followed])
  await shares(x, T - 4, 'Other')      // the record is nobody's here
  const own = await shares(g, T, 'Other'); await shares(y, T + 1, 'Other')
  await shares(x, T - 5, 'Other'); await g.ask('social/follow', `circle_x${run}`); await g.ask('social/follow', Y.handle)
  const past = await shares(y, T - 1, 'Other'), after = await shares(y, T - 2, 'Other')
  await shares(x, T - 6, 'Other')
  const once = await news()
  ok('whom I follow went past me: told once, and as somebody I follow', JSON.stringify(once) === JSON.stringify([[Y.id, own.id, past.id, true]]) && after.id !== past.id)
  const count = () => g.ask('social/unread'), quiet = (v) => g.ask('more/kept/put', [field('my-look', 'quiet', v)]), all = await count()
  await quiet('laps race'); const without = await count(), list = (await news()).length
  await quiet('laps who'); const others = await count(); await quiet(null)
  ok('what is put away is not counted, and is in the list still', all === 1 && without === 0 && list === 1 && others === 1 && await count() === 1)
  ok('only parts there are can be put away', (await Promise.all(['race,talk', 'all', 'race race race race race race', '', 'race '].map((v) => g.fails('invalid', 'more/kept/put', [field('my-look', 'quiet', v)])))).every(Boolean))
  await shares(x, T - 4, 'Shifter'); await shares(g, T, 'Shifter')
  const near = []; for (const s of [0.02, 0.03, 1, 1.5]) near.push((await shares(y, T - s, 'Shifter')).id)
  ok('level with me, and then ahead: both are told, and nothing between or after', JSON.stringify((await news()).map((i) => i[2]).filter((id) => near.includes(id))) === JSON.stringify([near[2], near[0]]))
  await g.ask('social/mute', Y.handle)
  ok('muted: nothing of it', !(await news()).length)
  await g.ask('social/mute', Y.handle, false); await g.ask('social/rival', Y.handle)
  const mine = await shares(g, T - 3, 'Other'), again = await shares(y, T - 3.5, 'Other')
  ok('pinned as well: told once, as a rival', JSON.stringify((await news())[0]) === JSON.stringify([Y.id, mine.id, again.id, undefined].map((v) => v ?? null)) && (await news()).length === 4)
}
ok('a goal reached: to its driver', goal.length === 1 && goal[0].lap.id === e1.id && goal[0].who.id === E.id && !(await told(d, 'goal')).length)
await e.ask('social/setVisibility', e1.id, 'private'); await e.ask('social/setVisibility', ahead.id, 'private')
ok('its lap hidden: none of the three', !(await told(d, 'beaten')).some(pair) && !(await theRival()) && !(await told(d, 'passed')).length)
await e.ask('social/setVisibility', e1.id, 'public')
await turn(cup.id, Date.now() + DAY)   // its last day begins now: whoever was in by then is told
const [ending] = await told(d, 'ending')
ok('its last day: where one stands', ending?.challenge.id === cup.id && ending.rank === 2 && ending.of === 2 && ending.who.id === D.id)
await turn(cup.id, Date.now())
const [ended] = await told(d, 'ended'), [won] = await told(e, 'ended')
ok('its end: where one came', ended?.rank === 2 && won?.rank === 1 && won.challenge.title === cup.title)
const saidOf = async (kind, open) => (await told(d, kind)).find((i) => i.open?.kind === open && i.who.id === E.id)?.text
await e.ask('community/analyses/postAnalysis', { a: e1.id, b: d2.id, title: 'Two of us', text: '', notes: [{ atM: 50, text: 'Here' }], visibility: 'public' })
ok('a comparison with my lap: its title', (await saidOf('analysis', 'analysis')) === 'Two of us')
const want = await d.ask('community/reviews/askReview', { postId: d2.id, vs: e1.id, ask: 'Where?', to: { handles: [E.handle] } })
ok('asked for a review: the question', (await told(e, 'review-asked')).some((i) => i.text === 'Where?' && i.open.id === want.id && i.who.id === D.id))
done()
