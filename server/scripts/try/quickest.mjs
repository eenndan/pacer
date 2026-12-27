// The first drivers of a board, each by their quickest lap (SRV-99, src/quickest.ts): it is walked from the quickest on, and where the first of it are all one driver's, further.
import { as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), [amy, bob, cat, nobody] = await Promise.all([...['a', 'b', 'c'].map((x) => as(`quick_${x}_${run}`)), as()]), given = (await sampleDrive()).trace
const paced = (s) => { const k = s / given.t.at(-1), speed = given.speed.map((v) => v / k); return { ...given, t: given.t.map((t, i) => (i === given.t.length - 1 ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const share = (who, s, more = {}) => who.ask('social/share', { track: { name: `Quickest ${run}` }, lapTimeS: s, trace: paced(s), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const first = await share(amy, 50), track = first.track.id, mine = [first]
for (let i = 1; i < 14; i++) mine.push(await share(amy, 50 + i / 10))
const his = await share(bob, 55), again = await share(bob, 55), hers = await share(cat, 56), wet = await share(cat, 54, { conditions: 'Wet' }), other = await share(cat, 51, { vehicleClass: 'Junior' })
await share(cat, 49, { visibility: 'private' })
const of = async (who, best, more = { vehicleClass: 'Senior' }) => (await who.ask('more/circle/lapsAt', { track, best, ...more })).posts.map((p) => p.id).sort().join(), is = (...l) => l.map((x) => x.id).sort().join()
ok('one driver with fourteen laps before anybody else is one of them, and the others follow', await of(nobody, 1) === is(first) && await of(nobody, 2) === is(first, wet) && await of(nobody, 3) === is(first, wet, his) && await of(nobody, 30) === is(first, wet, his))
const long = await Promise.all(Array.from({ length: 33 }, (_, i) => share(amy, 60 + i / 100, { vehicleClass: 'Shifter' })))
const behind = await share(bob, 70, { vehicleClass: 'Shifter' }), last = await share(cat, 71, { vehicleClass: 'Shifter' }), shifter = { vehicleClass: 'Shifter' }
ok('one with more laps than are walked through: whoever is behind them all is found all the same', await of(nobody, 1, shifter) === is(long[0]) && await of(nobody, 2, shifter) === is(long[0], behind) && await of(nobody, 3, shifter) === is(long[0], behind, last))
ok('of two level laps the first', !(await of(amy, 30)).includes(again.id))
ok('in the dry alone, and whatever the class', await of(nobody, 3, { vehicleClass: 'Senior', conditions: 'Dry' }) === is(first, his, hers) && await of(nobody, 3, {}) === is(first, his, other))
ok('a private one is not among them, for its driver neither', await of(cat, 30) === is(first, wet, his))
// The boards somebody was on last: here the three of this track that were driven on, by class and weather.
const boards = async (who) => (await who.ask('more/circle/lapsAt', { track, boards: 8 })).posts.map((p) => p.id).sort().join()
ok('the last boards, each with every driver’s best of it', await boards(nobody) === is(first, his, hers, wet, other, long[0], behind, last))
await bob.ask('social/mute', `quick_c_${run}`)
ok('without whom the reader muted', await boards(bob) === is(first, his, long[0], behind) && await boards(nobody) === is(first, his, hers, wet, other, long[0], behind, last))
// A driver's figures come from what the store counts of the laps that rank, and from the others the reader may see (src/profile.ts).
const figures = async (who, x) => { const { laps, tracks, records } = (await who.ask('social/user', `quick_${x}_${run}`)).stats; return `${laps} ${tracks} ${records}` }
ok('a driver’s laps, tracks and records, and one’s own private lap to oneself', await figures(nobody, 'a') === '47 1 2' && await figures(nobody, 'c') === '4 1 1' && await figures(cat, 'c') === '5 1 1' && await figures(cat, 'b') === '3 1 0')
await bob.ask('social/block', `quick_a_${run}`)
ok('blocked, either way: passed over, and the next takes the place', await of(bob, 2) === is(wet, his) && await of(amy, 2) === is(first, wet) && await of(amy, 3) === is(first, wet) && await of(nobody, 3) === is(first, wet, his))
ok('the record of whom one does not see is none, and passes on', await figures(bob, 'b') === '3 1 1' && await figures(bob, 'a') === '0 0 0' && await figures(nobody, 'b') === '3 1 0')
for (const who of [amy, bob, cat]) await who.ask('social/removeAll')
ok('nobody there: none', await of(nobody, 30) === '')
done()
