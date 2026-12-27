// A comparison is sent and posted as it stood on the table (SRV-95): the further laps beside the two and the place of the films. Each reader hears of the laps they may see, and of no other.
import { as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), names = ['amy', 'bob', 'cat'].map((h) => `st_${h}_${run}`), [amy, bob, cat] = await Promise.all(names.map((h) => as(h))), given = await sampleDrive()
const share = (who, more = {}) => who.ask('social/share', { key: crypto.randomUUID(), track: { name: `Stood ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const a = await share(amy), track = { id: a.track.id }, b = await share(bob, { track }), c = await share(cat, { track }), own = await share(amy, { track, visibility: 'private' }), far = await share(cat, { track: { name: `Stood far ${run}` } })
const pair = { kind: 'compare', a: a.id, b: b.id }, both = [a.id, b.id]
const send = (attach) => amy.ask('community/messages/startThread', [names[1]]).then((t) => amy.ask('community/messages/send', t.id, { key: crypto.randomUUID(), text: 'Look', attach }).then((m) => [t.id, m]))
const read = async (who, thread, id) => (await who.ask('community/messages/messages', thread)).items.find((m) => m.id === id).attach

const [thread, m] = await send({ ...pair, at: { atM: 40, toM: 90 }, more: [c.id, own.id], standsM: 61.4 }), hers = await read(amy, thread, m.id), his = await read(bob, thread, m.id)
ok('whoever sent it has both further laps and the place', JSON.stringify([hers.ref.more, hers.ref.standsM, hers.ref.at]) === JSON.stringify([[c.id, own.id], 61.4, { atM: 40, toM: 90 }]))
ok('whoever reads it has the lap they may see, and hears nothing of the other', JSON.stringify([his.ref.more, his.ref.standsM]) === JSON.stringify([[c.id], 61.4]) && !JSON.stringify(his).includes(own.id))
ok('and its two laps are the two', his.laps.map((l) => l.id).join() === both.join())
const [, plain] = await send(pair)
ok('one without is as it was', JSON.stringify((await read(bob, thread, plain.id)).ref) === JSON.stringify(pair))
const [, odd] = await send({ ...pair, more: [far.id] }), [, same] = await send({ ...pair, more: [a.id, b.id] })
ok('a lap of another track, or one of the two again, is none', !('more' in (await read(bob, thread, odd.id)).ref) && !('more' in same.attach.ref))
for (const [what, v] of Object.entries({ 'three of them': { more: [c.id, own.id, far.id] }, 'no list': { more: c.id }, 'a number': { more: [7] }, 'a place that is none': { standsM: '12' }, 'off the lap': { standsM: -1 }, 'a field nobody knows': { table: 1 } }))
  ok(`refused: ${what}`, await amy.fails('invalid', 'community/messages/send', thread, { key: crypto.randomUUID(), text: 'x', attach: { ...pair, ...v } }))

const draft = { a: a.id, b: b.id, title: 'T', text: '', notes: [], visibility: 'public' }, x = await amy.ask('community/analyses/postAnalysis', { ...draft, more: [c.id, own.id], standsM: 12.5 }), of = (who) => who.ask('community/analyses/analysis', x.id)
ok('a post has them too', JSON.stringify([x.more, x.standsM]) === JSON.stringify([[c.id, own.id], 12.5]))
const seen = await of(bob)
ok('and a reader what they may see', JSON.stringify([seen.more, seen.standsM]) === JSON.stringify([[c.id], 12.5]) && !JSON.stringify(seen).includes(own.id))
const seenPlain = await amy.ask('community/analyses/postAnalysis', draft)
ok('a post without is as it was', !['more', 'standsM', 'stood'].some((k) => k in seenPlain))
await amy.ask('community/analyses/editAnalysis', x.id, { title: 'U' })
ok('changed, it keeps them', (await of(bob)).more?.join() === c.id)
await cat.ask('social/remove', c.id)
ok('a lap that is gone is gone there', !('more' in (await of(bob))) && !('more' in (await read(bob, thread, m.id)).ref) && !(await read(bob, thread, m.id)).gone)
ok('refused in a post: three, and no list', await amy.fails('invalid', 'community/analyses/postAnalysis', { ...draft, more: [c.id, own.id, far.id] }) && await amy.fails('invalid', 'community/analyses/postAnalysis', { ...draft, more: 'x' }))
const story = await amy.ask('community/stories/addStory', { attach: { ...pair, more: [own.id], standsM: 3 } }), told = await bob.ask('community/stories/story', story.id)
ok('a story: the same', told.body.attach.ref.standsM === 3 && !JSON.stringify(told).includes(own.id))
done()
