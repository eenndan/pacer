// A film in two sizes (SRV-44): the small one goes with the large one, is seen by the same people, and goes when it goes. What becomes of films nobody looks at: scripts/films.mjs.
import { as, done, ok } from '../client.mjs'
import { mp4 } from '../files.mjs'

const run = Date.now().toString(36), nobody = await as(), [amy, bob] = await Promise.all([as(`films_${run}`), as('films_bob')])
const given = (await nobody.ask('social/feed')).items.find((p) => !p.trace.logger), lapTimeS = given.lapTimeS, durationS = lapTimeS + 0.5
delete given.trace.openMs
const lap = await amy.ask('social/share', { track: { name: `Films ${run}` }, lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', video: true })
const t = given.trace.t.map((v) => v + 0.1), large = () => mp4({ w: 1280, h: 720, s: durationS, also: 'soun' }), little = (o = {}) => mp4({ s: durationS, ...o })
const film = async (b = large()) => ({ state: 'ready', video: await amy.put(b), bytes: b.length, width: 1280, height: 720, durationS, fps: 29.97, t }), small = async (b = little(), more = {}) => ({ video: await amy.put(b), bytes: b.length, width: 640, height: 360, ...more })
const set = (u) => amy.ask('social/setMedia', lap.id, u), refused = async (s, u) => amy.fails('invalid', 'social/setMedia', lap.id, { ...(u ?? await film()), small: s })

ok('refused: larger than the large one, another shape, another length', (await refused(await small(little({ w: 1280, h: 720 }), { width: 1280, height: 720 }))) && (await refused(await small(little({ w: 480, h: 360 }), { width: 480 }))) && (await refused(await small(little({ s: durationS + 9 })))))
ok('refused: other figures than its file’s, a field nobody knows, nothing', (await refused(await small(little(), { bytes: 5 }))) && (await refused(await small(little({ w: 320, h: 180 })))) && (await refused(await small(little(), { lat: 1 }))) && (await refused(null)) && (await refused({ video: 'x' })))
const u = await film()
ok('refused: the large one twice', await refused({ video: u.video, bytes: u.bytes - 1, width: 640, height: 360 }, u))
const theirs = little(), key = await bob.put(theirs)
ok('refused: somebody else’s file', (await amy.raw('social/setMedia', lap.id, { ...(await film()), small: { video: key, bytes: theirs.length, width: 640, height: 360 } })).error !== undefined)

const has = (await set({ ...(await film()), small: await small() })).media.video, seen = (await bob.ask('social/post', lap.id)).media, get = async (who, url) => (await who.go(url)).status
ok('both are there, for whoever sees the lap', seen.video.small.url !== seen.video.url && seen.video.small.width === 640 && seen.video.small.bytes < seen.video.bytes && await get(bob, seen.video.small.url) === 200 && await get(nobody, seen.video.url) === 200)
const part = await bob.go(has.small.url, { headers: { Range: 'bytes=100-199' } })
ok('in pieces', part.status === 206 && (await part.arrayBuffer()).byteLength === 100)
await amy.ask('social/setVisibility', lap.id, 'private')
ok('nor for anybody else once the lap is private', await get(bob, has.small.url) === 404 && await get(nobody, has.small.url) === 404 && await get(amy, has.small.url) === 200)
await amy.ask('social/setVisibility', lap.id, 'public')

ok('that it stays is its driver’s word', (await bob.fails('forbidden', 'more/films/keep', lap.id)) && (await nobody.fails('signed-out', 'more/films/keep', lap.id)) && (await amy.fails('invalid', 'more/films/keep', lap.id, 'x')) && (await amy.fails('not-found', 'more/films/keep', 'x')))
await amy.ask('more/films/keep', lap.id)
ok('and is told to them alone', (await amy.ask('social/post', lap.id)).media.kept === true && !('kept' in (await bob.ask('social/post', lap.id)).media))
await amy.ask('more/films/keep', lap.id, false)
ok('and can be taken back', !('kept' in (await amy.ask('social/post', lap.id)).media))

const next = (await set(await film())).media.video
ok('another film without a small one: the old small one is gone', !next.small && await get(bob, has.small.url) === 404 && await get(bob, has.url) === 404)
const last = (await set({ ...(await film()), small: await small() })).media.video
await amy.ask('social/remove', lap.id)
ok('with the lap both go', await get(bob, last.url) === 404 && await get(bob, last.small.url) === 404)
done()
