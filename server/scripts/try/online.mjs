// What the page relies on when it is not alone (SRV-11, web/online): what a visitor reads, the codes it goes by, a lap that is brought, a video on its way.
import { BASE, as, done, ok, sampleLap, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), nobody = await as(), [amy, bob] = await Promise.all([`online_${run}`, `onlin2_${run}`].map((h) => as(h)))
const feed = await nobody.ask('social/feed'), given = await sampleDrive()
ok('Home is read by nobody', feed.items.length > 0 && (await nobody.ask('social/me')) === null)
ok('and a lap, with its telemetry', (await nobody.ask('social/post', given.id)).id === given.id && (await nobody.ask('social/telemetry', given.id)).t.length > 1)
for (const [path, ...args] of [['social/like', given.id, true], ['social/share', {}], ['social/comment', given.id, 'x'], ['social/setMedia', given.id, { state: 'preparing' }]]) ok(`the sign-in is asked for: ${path}`, await nobody.fails('signed-out', path, ...args))
ok('and for a file', (await (await nobody.go('/api/blob', { method: 'PUT', body: new Uint8Array(9) })).json()).error?.code === 'signed-out')

const old = { key: `bring-u-${run}`, track: { name: `Online ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'From before', visibility: 'private', video: true }
const lap = await amy.ask('social/share', old), again = await amy.ask('social/share', old), its = await bob.ask('social/share', old)
ok('brought twice, it is there once', again.id === lap.id && (await amy.ask('social/myLaps', lap.track.id)).length === 1)
ok('the same key of another person is another lap', its.id !== lap.id && its.mine)
ok('it is of the day it was brought', Math.abs(lap.createdAt - Date.now()) < 6e4)
// Another circuit under a name that amy keeps hidden: the name alone is refused, by a code that the page answers with the next one (SRV-28).
const far = (await Promise.all([1, 2, 3, 4, 5, 6].map((n) => sampleLap(n)))).find((p) => !p.trace.logger && Math.abs(p.track.lengthM / given.track.lengthM - 1) > 0.05), other = far && { ...old, key: `bring-v-${run}`, lapTimeS: far.lapTimeS, trace: far.trace, video: false }
ok('a name that a hidden track has is taken, and the next is free', !!far && (await bob.fails('taken', 'social/share', other)) && !!(await bob.ask('social/share', { ...other, track: { name: `Online ${run} 2` } })).id)
ok('and nobody else sees it', (await bob.fails('not-found', 'social/post', lap.id)) && (await nobody.fails('not-found', 'social/post', lap.id)))

const line = 'You stopped the video.', state = async () => (await amy.ask('social/post', lap.id)).media
await amy.ask('social/setMedia', lap.id, { state: 'preparing' })
ok('a video is on its way', (await state())?.state === 'preparing')
await amy.ask('social/setMedia', lap.id, { state: 'failed', line })
ok('it was stopped, in words', (await state())?.state === 'failed' && (await state()).line === line)
await amy.ask('social/setMedia', lap.id, { state: 'preparing' })
ok('and begins again', (await state())?.state === 'preparing')
ok('not by somebody else', await bob.fails('not-found', 'social/setMedia', lap.id, { state: 'failed', line }))
await amy.ask('social/remove', lap.id)
ok('its lap is gone: the page stops sending', await amy.fails('not-found', 'social/setMedia', lap.id, { state: 'preparing' }))

const answer = await amy.go('/api/social/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
ok('no cache keeps an answer', /no-store/.test(answer.headers.get('cache-control') ?? ''))
const sw = await (await fetch(`${BASE}/sw.js`)).text()
ok('the service worker has the page, and no answer or video in its list', sw.includes('assets/') && !/["'`]\/?(api|media)\/[^"'`]/.test(sw.replace("'api/more/push/what'", '')))   // what a notice is about it asks itself, and keeps nowhere (SRV-99.37)
await amy.ask('social/signOut')
ok('signed out, an act asks for the sign-in again', await amy.fails('signed-out', 'social/like', given.id, true))
await bob.ask('social/removeAll')
done()
