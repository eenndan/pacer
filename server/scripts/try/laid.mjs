// A posted comparison has its two laps where its author's browser had them by their films (SRV-62): told to whoever may read the post, and gone with either film.
import { BASE, as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), names = ['amy', 'bob', 'cat', 'eve'].map((h) => `ld_${h}_${run}`), nobody = await as(), [amy, bob, cat, eve] = await Promise.all(names.map((h) => as(h)))
const given = await sampleDrive(), of = (id, who = nobody) => who.ask('more/laid/of', id), put = 'more/laid/put'
const share = (who, more = {}) => who.ask('social/share', { key: crypto.randomUUID(), track: { name: `Laid ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const a = await share(amy), track = { id: a.track.id }, b = await share(bob, { track }), other = await share(bob, { track: { name: `Elsewhere ${run}` } })
// A film of nothing: the server reads its boxes alone.
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const x = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!x.success) throw new Error(x.errors[0].message); return x.result[0].results.rows }
const film = async (lap, key) => { await db(`UPDATE laps SET clip_key = '${key}' WHERE id = '${lap.id}'`); return key }
/** An even share of the way at every point, and `cm` more in the middle. */
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const laid = (cm = 0, n = 121, sd = 5) => Array.from({ length: n }, (_, i) => { const w = (32768 + Math.round(cm * Math.sin((Math.PI * i) / (n - 1)))) * 256 + sd; return [18, 12, 6, 0].map((k) => ABC[(w >> k) & 63]).join('') }).join('')

const x = await amy.ask('community/analyses/postAnalysis', { a: a.id, b: b.id, title: 'T', text: '', notes: [], visibility: 'public' })
ok('no film, nothing: as every post was before', (await of(x.id)) === null && (await of(x.id, amy)) === null)
let one = await film(a, `x/${run}a`), two = await film(b, `x/${run}b`)
ok('its author is told that nothing is there yet, nobody else', (await of(x.id, amy)).wants.join() === [b.id, a.id].join() && (await of(x.id, bob)) === null && (await of(x.id)) === null)
const good = laid(300), files = [two, one]
ok('signed out: no', await nobody.fails('signed-out', put, b.id, a.id, files, good))
for (const [what, v] of Object.entries({ nothing: undefined, null: null, number: 7, list: [good], short: good.slice(0, 40), long: laid(0, 600), odd: good.slice(1), letters: `${good.slice(4)}"';-`, 'off the lap': '_'.repeat(good.length), 'one recording of two drivers': `${good}.`, 'going back': good.slice(0, 200) + laid(0).slice(0, 4).replace(/./g, 'A') + good.slice(204) }))
  ok(`refused: ${what}`, await amy.fails('invalid', put, b.id, a.id, files, v))
for (const f of [undefined, 'x', [two], [two, 7], [one, two], [two, `x/${run}c`], [two, one, one]]) ok(`refused, of other films: ${JSON.stringify(f)?.slice(0, 40)}`, await amy.fails('invalid', put, b.id, a.id, f, good))
await film(other, `x/${run}o`)
ok('refused: one lap twice, laps of two tracks, a lap that is not', await amy.fails('invalid', put, a.id, a.id, [one, one], good) && await amy.fails('not-found', put, other.id, a.id, [`x/${run}o`, one], good) && await amy.fails('not-found', put, 'nope', a.id, files, good))
const more = await share(bob, { track }), three = await film(more, `x/${run}m`)
ok('of one recording: the driver of both alone says so', await eve.fails('invalid', put, b.id, more.id, [two, three], `${good}.`) && (await bob.ask(put, b.id, more.id, [two, three], `${good}.`), true))
await eve.ask(put, b.id, a.id, files, laid(-900))
ok("a stranger's word is not the author's", (await of(x.id)) === null && !!(await of(x.id, amy)).wants)
await amy.ask(put, b.id, a.id, files, good)
const same = await Promise.all([amy, bob, cat, nobody].map((w) => of(x.id, w)))
ok('added later, it is there for every reader', same.every((l) => l.at === good && l.on === b.id && l.lap === a.id && !l.by))
await amy.ask(put, a.id, b.id, [one, two], laid(-200))
ok('the other way round it is the same pair, once', (await of(x.id)).on === a.id && (await db(`SELECT COUNT(*) FROM laid WHERE by_id = (SELECT id FROM users WHERE handle = '${names[0]}')`))[0][0] === 1)
await amy.ask(put, b.id, a.id, files, good)

const t = await amy.ask('community/messages/startThread', [names[1]]), m = await amy.ask('community/messages/send', t.id, { text: '', attach: { kind: 'compare', a: a.id, b: b.id } })
ok('in a message: for the two of them', (await of(m.id, bob)).at === good && (await of(m.id, eve)) === null && (await of(m.id)) === null)
const st = await amy.ask('community/stories/addStory', { key: crypto.randomUUID(), attach: { kind: 'compare', a: a.id, b: b.id } }), lone = await amy.ask('community/stories/addStory', { key: crypto.randomUUID(), attach: { kind: 'lap', postId: a.id } })
ok('in a story: for whoever sees it, and none in one of a single lap', (await of(st.id)).at === good && (await of(st.id, bob)).on === b.id && (await of(lone.id)) === null)
const q = await bob.ask('community/reviews/askReview', { postId: b.id, vs: a.id, ask: 'Where?', to: { handles: [names[0]] } })
const look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }, talk = { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound: 'audio/webm' }, sound = new Uint8Array(5000); sound.set([0x1a, 0x45, 0xdf, 0xa3])
const v = await amy.ask('community/reviews/sendReview', q.id, { notes: [], first: 1, summary: 'So', spoken: { a: b.id, b: a.id, talk }, sound: await amy.put(sound) })
ok('in a take by voice: for who may read the request', (await of(v.id, bob)).at === good && (await of(v.id, eve)) === null)
await amy.ask('social/follow', names[1]); await bob.ask('social/follow', names[0])
const d = await amy.ask('community/duels/askDuel', { handle: names[1], trackId: track.id, vehicleClass: 'Senior', format: 'best', days: 7 }).then((k) => bob.ask('community/duels/answerDuel', k.id, true)).catch((e) => ({ why: e.message }))
if (d.id) {
  const was = await of(d.id, cat), his = laid(100)
  await bob.ask(put, a.id, b.id, [one, two], his)
  const now = await of(d.id, cat)
  ok('of a duel: from either of its two, and whose is said', was.at === good && was.by === names[0] && now.at === his && now.by === names[1])
} else ok(`a duel: ${d.why}`, false)

await eve.ask('social/block', names[0], true)
ok('blocked: nothing', (await of(x.id, eve)) === null && (await of(st.id, eve)) === null)
ok('nothing of what is not there', (await of('an-none')) === null && (await of('')) === null && (await of({ a: 1 })) === null)
await bob.ask('social/setVisibility', b.id, 'private')
ok('no wider than its laps', (await of(x.id)) === null && (await of(x.id, amy)) === null && await amy.fails('not-found', put, b.id, a.id, files, good))
await bob.ask('social/setVisibility', b.id, 'public')
// Put away for its small version (SRV-44), a film is the same film.
await db(`INSERT INTO films (lap_id, seen_at, told) VALUES ('${b.id}', 0, 'done') ON CONFLICT (lap_id) DO UPDATE SET told = 'done'`); two = await film(b, `x/${run}s`); await db(`UPDATE films SET told = NULL WHERE lap_id = '${b.id}'`)
ok('a film put away for its small version keeps it', (await of(x.id)).at === good)
await db(`UPDATE laps SET caption = 'x' WHERE id = '${b.id}'`)
ok('and so does a word about the lap', (await of(x.id)).at === good)
two = await film(b, `x/${run}n`)
ok('another film for either lap, and it is gone', (await of(x.id)) === null && !!(await of(x.id, amy)).wants && await amy.fails('invalid', put, b.id, a.id, files, good))
await amy.ask(put, b.id, a.id, [two, one], good)
await bob.ask('social/setMedia', b.id, { state: 'preparing' })
ok('by the page itself as well', (await of(x.id)) === null)
two = await film(b, `x/${run}m`); await amy.ask(put, b.id, a.id, [two, one], good); await amy.ask('social/remove', a.id)
ok('and with the lap', (await db(`SELECT COUNT(*) FROM laid WHERE on_id = '${a.id}' OR lap_id = '${a.id}'`))[0][0] === 0)
// Laps of one and the same time are nobody's order: the feeds' own checks run on this store too.
await Promise.all([amy, bob].map((who) => who.ask('social/removeAll')))
done()
