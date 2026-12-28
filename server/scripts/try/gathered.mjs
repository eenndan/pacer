// What a page asks at once (SRV-17, web/online/gather.ts) answers as its questions one by one, and nothing more.
import { as, done, ok, sampleDrive, sampleLap } from '../client.mjs'

const run = Date.now().toString(36), [amy, bob, nobody] = await Promise.all([as(`gather_${run}`), as(`gathe2_${run}`), as()])
const [given, other] = await Promise.all([sampleDrive(), sampleLap(47)]), same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const draft = (n, more = {}) => ({ key: `gather-${n}-${run}`, track: { name: `Gathered ${n} ${run}` }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const open = await amy.ask('social/share', draft(1)), shut = await amy.ask('social/share', draft(2, { visibility: 'private' })), ids = [given.id, other.id, open.id, shut.id, 'nothing']
const mine = await amy.ask('more/circle/telemetries', ids), theirs = await bob.ask('more/circle/telemetries', ids)
ok('telemetries are what each is by itself', Object.keys(mine).length === 4 && (await Promise.all(Object.entries(mine).map(async ([id, t]) => same(t, await amy.ask('social/telemetry', id))))).every(Boolean))
ok('without a private one of somebody else', !(shut.id in theirs) && open.id in theirs && !(shut.id in await nobody.ask('more/circle/telemetries', ids)))
for (const [what, v] of [['too many', Array(21).fill(0).map((_, i) => `x${i}`)], ['no list', 'x'], ['no text', [1]]]) ok(`telemetries: ${what}`, await amy.fails('invalid', 'more/circle/telemetries', v))
const tracks = [open.track.id, shut.track.id, given.track.id], bests = await amy.ask('more/circle/bests', tracks), one = await Promise.all(tracks.map((t) => amy.ask('social/myLaps', t, { limit: 1 })))
ok('bests are the first of myLaps', one.flat().length === 2 && bests.length === 2 && one.flat().every((p) => same(p, bests.find((b) => b.id === p.id))))
ok('and one’s own alone', (await bob.ask('more/circle/bests', tracks)).length === 0 && (await nobody.ask('more/circle/bests', tracks)).length === 0)
ok('one’s own bests, whoever sees them', same((await amy.ask('more/circle/ownBests')).map((x) => x.id).sort(), [open.id, shut.id].sort()) && (await nobody.ask('more/circle/ownBests')).length === 0)
const club = await amy.ask('social/makeClub', { name: `Gathered ${run}` }), faces = (who) => who.ask('more/clubs/faces', [club.id, 'nothing'])
await bob.ask('social/joinClub', club.id)
ok('a club’s faces are the first of its people', same(await faces(nobody), { [club.id]: (await nobody.ask('social/club', club.id)).people.slice(0, 5) }))
await amy.ask('social/block', `gathe2_${run}`)
ok('without whom one blocked', (await faces(amy))[club.id].length === 1 && (await faces(bob))[club.id].length === 1)
await Promise.all([amy.ask('social/removeAll'), amy.ask('social/closeClub', club.id)])
done()
