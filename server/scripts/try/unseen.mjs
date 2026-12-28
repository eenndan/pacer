// What is counted without being dressed says what the page says (SRV-97): how many are in a club, in the list and on its page, for whoever blocked some of them; and how much is unread, against Activity itself.
import { as, done, ok } from '../client.mjs'

const run = Date.now().toString(36), h = ['a', 'b', 'c', 'd'].map((x) => `unseen_${x}${run}`), [a, b, c, d] = await Promise.all(h.map((x) => as(x)))
const club = await a.ask('social/makeClub', { name: `Unseen ${run}` })
for (const p of [b, c, d]) await p.ask('social/joinClub', club.id, true)
const seen = async (who) => [(await who.ask('social/clubs')).find((k) => k.id === club.id)?.members ?? null, (await who.once('social/club', club.id)).value?.members ?? null, (await who.ask('more/clubs/mine')).find((k) => k.id === club.id)?.members ?? null]
ok('four, in the list, on its page and among one\'s own', JSON.stringify(await seen(a)) === '[4,4,4]')
await Promise.all([a.ask('social/block', h[1], true), c.ask('social/block', h[0], true)])
const three = [await seen(a), await seen(d), await seen(b)]
ok('without whom one blocked and who blocked one; the others count them', JSON.stringify(three) === '[[2,2,2],[4,4,4],[3,3,3]]')
// By the column's whole name: one whom anybody had blocked read no note in any club, and read those of whom they blocked themselves.
await Promise.all([b, d].map((p) => p.ask('more/clubs/pinNote', club.id, { track: 'quillmere', vehicleClass: 'Senior', corner: 1, text: 'Brake later.' })))
const notes = await Promise.all([a, b, c, d].map(async (p) => (await p.ask('more/clubs/notes', club.id)).length))
ok('the notes of whom one blocked are not read, all others are, by whoever is blocked too', notes.join() === '1,2,2,2')
const count = async () => [await d.ask('social/unread'), (await d.ask('social/activity')).items.length]
await Promise.all([a, b, c].map((p) => p.ask('social/follow', h[3])))
ok('three follow, three are unread', JSON.stringify(await count()) === '[3,3]')
await d.ask('social/block', h[0], true)
await d.ask('social/mute', h[1], true)
ok('nothing of whom one blocked; of a muted one what they did with one\'s own', JSON.stringify(await count()) === '[2,2]')
await c.ask('more/account/close', h[2], true)
ok('and nothing of whoever is gone', JSON.stringify(await count()) === '[1,1]')
// Both at the same moment: mostly each is kept, and whoever is away twice was taken off twice.
await Promise.all([b.once('social/block', h[3], true), d.once('social/block', h[1], true)])
const both = [await seen(b), await seen(d)]
ok('two that block each other: everywhere the same', both.every((x) => x[0] !== null && new Set(x).size === 1))
await Promise.all([[a, 0], [b, 1], [d, 3]].map(([p, i]) => p.ask('more/account/close', h[i], true)))
done()
