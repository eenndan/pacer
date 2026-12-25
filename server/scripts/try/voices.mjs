// Between people (SRV-12): who hears a message's voice, what a request shows, how a poll went, what is kept of a person.
import { as, done, ok } from '../client.mjs'

const run = Date.now().toString(36), M = 'community/messages/', T = 'community/stories/', K = 'more/kept/', h = ['ann', 'bob', 'cat', 'dan', 'eve'].map((x) => `vc_${x}_${run}`), [ann, bob, cat, dan, eve] = await Promise.all(h.map((x) => as(x))), nobody = await as()
const feed = [], look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }
for (let at = null, n = 0; n < 12; n++) { const p = await nobody.ask('social/feed', at); feed.push(...p.items); if (!(at = p.next)) break }
const [a, b] = feed.flatMap((x) => feed.filter((y) => x.track.id === y.track.id && x.id !== y.id).map((y) => [x, y]))[0], sound = new Uint8Array(5000)
sound.set([0x1a, 0x45, 0xdf, 0xa3])
const spoken = async (who) => ({ text: 'Listen', attach: { kind: 'compare', a: a.id, b: b.id }, talk: { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Secret words', sound: 'audio/webm' }, sound: await who.put(sound) })
const hears = async (who, id) => (await Promise.all([{}, { method: 'HEAD' }, { headers: { Range: 'bytes=0-9' } }].map(async (w) => { const r = await who.go(`/media/talk/message/${id}`, w); await r.arrayBuffer(); return r.status }))).join()
const YES = '200,200,206', NO = '404,404,404', people = { ann, bob, cat, dan, eve, nobody }, who = async (id) => (await Promise.all(Object.entries(people).map(async ([n, p]) => { const s = await hears(p, id); return s === YES ? n : s === NO ? '' : `${n}?${s}` }))).filter(Boolean).join(' ')

// ---- a request: bob takes messages of those he follows
const t = await ann.ask(`${M}startThread`, [h[1]]), m = await ann.ask(`${M}send`, t.id, await spoken(ann)), got = (await bob.ask(`${M}messages`, t.id)).items[0]
ok('of a stranger the words are read, the voice and what was said in it are not there', got.text === 'Listen' && !got.talk && !JSON.stringify(await bob.ask(`${M}threads`)).includes('Secret') && await who(m.id) === 'ann')
ok('nor is it told that it was read, or that somebody writes', await bob.fails('invalid', `${M}reactToMessage`, m.id, 'fire') && await bob.ask(`${M}unreadThreads`) === 0)
await bob.ask(`${M}answerRequest`, t.id, true)
ok('let in, both hear it, and nobody else', (await bob.ask(`${M}messages`, t.id)).items[0].talk?.words === 'Secret words' && await who(m.id) === 'ann bob')
ok('nobody else reads there', (await Promise.all([cat, nobody].flatMap((p) => [['messages', t.id], ['thread', t.id], ['send', t.id, { text: 'x' }], ['reactToMessage', m.id, 'fire'], ['readThread', t.id, 1], ['leaveThread', t.id], ['answerRequest', t.id, true]].map(async ([q, ...x]) => ['not-found', 'signed-out'].includes((await p.raw(M + q, ...x)).error?.code))))).every(Boolean))
await bob.ask('social/block', h[0])
ok('blocked: the sender alone, whose file it is', await who(m.id) === 'ann' && await ann.fails('not-found', `${M}messages`, t.id) && await bob.fails('not-found', `${M}messages`, t.id))
await bob.ask('social/block', h[0], false)

// ---- a group
const g = await ann.ask(`${M}startThread`, [h[1], h[2], h[3]])
await ann.ask(`${M}send`, g.id, { text: 'all' })
for (const p of [bob, cat, dan]) await p.ask(`${M}answerRequest`, g.id, true)
const v = await cat.ask(`${M}send`, g.id, await spoken(cat))
ok('a group hears it', await who(v.id) === 'ann bob cat dan')
await dan.ask(`${M}leaveThread`, g.id); await bob.ask('social/block', h[2])
ok('not who left, nor who blocked the one who speaks', await who(v.id) === 'ann cat' && !(await bob.ask(`${M}messages`, g.id)).items.some((x) => x.id === v.id) && !(await cat.ask(`${M}thread`, g.id)).people.some((u) => u.handle === h[1]))
await cat.ask('more/undo/unsend', v.id)
ok('taken back, it is heard by nobody else, and says nothing', await who(v.id) === 'cat' && (await ann.ask(`${M}messages`, g.id)).items.find((x) => x.id === v.id).text === '' && !JSON.stringify(await ann.ask(`${M}messages`, g.id)).includes('Secret'))

// ---- a poll
const poll = await ann.ask(`${T}addStory`, { poll: { ask: 'Who?', a: { kind: 'lap', postId: a.id }, b: { kind: 'lap', postId: b.id } } }), votes = async (p) => (await p.ask(`${T}story`, poll.id)).body
await cat.ask(`${T}vote`, poll.id, 1)
const lists = await Promise.all([dan, eve, nobody].map(async (p) => [(await votes(p)), ...(await p.ask(`${T}stories`)).flatMap((r) => r.stories).filter((s) => s.id === poll.id).map((s) => s.body)]))
ok('how it goes is told to nobody who has not voted, by id or in a list', lists.flat().length > 3 && lists.flat().every((x) => !('votes' in x) && !('mine' in x)))
const thrice = await Promise.all([0, 1, 0].map((s) => dan.raw(`${T}vote`, poll.id, s))), after = await votes(dan)
ok('one vote each, also at once', thrice.every((r) => !r.error) && after.votes[0] + after.votes[1] === 2 && (await votes(ann)).votes.join() === after.votes.join())
await dan.ask(`${T}seenStory`, poll.id)
ok('having looked is no vote, and signed out there is none', (await votes(dan)).mine === after.mine && await nobody.fails('signed-out', `${T}vote`, poll.id, 0) && await eve.fails('invalid', `${T}vote`, poll.id, 2))
await ann.ask('social/block', h[4])
ok('who is blocked neither sees it nor votes', await eve.fails('not-found', `${T}story`, poll.id) && await eve.fails('not-found', `${T}vote`, poll.id, 0))

// ---- the page's own records
const rec = (id, x, at = Date.now()) => ({ c: 'session-cards', id, v: x === null ? null : { id, text: x }, at }), all = async (p) => (await p.ask(`${K}since`)).records
await ann.ask(`${K}put`, [rec('one', 'mine')])
ok('are nobody else’s, under the same name too', !(await all(bob)).length && (await bob.ask(`${K}put`, [rec('one', 'his')]), (await all(ann))[0].v.text === 'mine') && (await all(bob))[0].v.text === 'his')
const old = (await bob.ask(`${K}since`)).from
ok('nor by another’s place in them', !(await cat.ask(`${K}since`, old)).records.length && !(await cat.ask(`${K}since`, btoa(JSON.stringify([0, '', ''])))).records.length)
await cat.ask(`${K}put`, Array.from({ length: 50 }, (_, i) => rec(`never${i}`, null)))
ok('what was never there leaves no note of being taken away', !(await all(cat)).length)
await ann.ask(`${K}put`, [rec('one', null, Date.now() + 1), rec('two', 'new')])
ok('what was there does', (await all(ann)).find((r) => r.id === 'one').v === null && (await all(ann)).some((r) => r.id === 'two'))
done()
