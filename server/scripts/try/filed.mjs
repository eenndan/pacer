// Whoever only a lap file names is no account (SRV-20): then somebody takes that very handle, and nothing of the lap changes, nor is any of it theirs. New on every run.
import { as, done, ok } from '../client.mjs'

const run = Date.now().toString(36).slice(-7), named = `fd_${run}`, [keeper, rival, other] = await Promise.all([`fk_${run}`, `fr_${run}`, 'fd_other'].map((h) => as(h)))
const given = (await other.ask('social/feed')).items.find((p) => !p.trace.logger), S = (m) => `social/${m}`, F = (m, ...a) => keeper.ask(S(m), ...a)
const paced = (s) => { const l = given.trace, k = s / l.t.at(-1), speed = l.speed.map((v) => v / k); return { ...l, t: l.t.map((t, i) => (i === l.t.length - 1 ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const lap = (s, more = {}) => ({ track: { name: `Filed ${run}` }, lapTimeS: s, trace: paced(s), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const own = await F('share', lap(50)), page = (await F('track', own.track.id)).track, third = Math.round(49000 / 3) / 1000
const file = { author: { handle: named, name: 'Only In A File', avatarSeed: 40 }, track: { name: page.name, country: page.country, lengthM: page.lengthM, outline: page.outline }, lapTimeS: 49, sharedAt: Date.now() - 1000, vehicleClass: 'Senior', conditions: 'Dry',
  caption: '', visibility: 'public', sectorsS: [third, third, Math.round((49 - 2 * third) * 1000) / 1000], trace: paced(49) }
const { post: copy } = await F('importPost', file), id = copy.id, who = copy.author
ok('named, and marked as nobody who is here', copy.source === 'file' && who.byFile === true && who.id.startsWith('f:') && who.handle === `~${named}` && who.name === 'Only In A File' && !copy.mine)

/** Every answer the lap stands in, as its keeper reads them. */
const answers = async () => JSON.stringify(await Promise.all([F('post', id), F('trackLaps', own.track.id), F('userLaps', who.handle), F('track', own.track.id), F('leaderboard', own.track.id), F('recordBook', own.track.id), F('lapClocks', own.track.id, 'Senior'),
  F('regulars', own.track.id), F('post', own.id), F('comments', id), keeper.ask('more/circle/lapsOf', [id]), F('activity'), F('unread')]))
await F('comment', id, `Well driven @${named}`)
const was = await answers()
ok('in none of them without the mark', [...was.matchAll(/"name":"Only In A File"/g)].length === [...was.matchAll(/"byFile":true/g)].length && was.includes('"byFile":true'))

const real = await as(named), me = await real.ask(S('me'))
ok('the handle is free to take', me.handle === named && me.id !== who.id && !me.byFile)
await rival.ask(S('rival'), named)
await keeper.ask(S('follow'), named)
ok('somebody takes it, and is followed: every answer about the lap is the same', JSON.stringify(JSON.parse(await answers()).slice(0, 11)) === JSON.stringify(JSON.parse(was).slice(0, 11)))
const profile = await F('user', named)
ok('it counts for nothing of theirs', profile.user.id === me.id && profile.stats.laps === 0 && profile.stats.tracks === 0 && profile.stats.records === 0 && !(await F('userLaps', named)).items.length && !(await real.ask(S('myLaps'), own.track.id)).length)
ok('nor is it news to them, or of them', (await real.ask(S('activity'))).items.every((i) => i.kind === 'follow' && !i.lap) && (await real.ask(S('unread'))) === 1 && !(await rival.ask(S('activity'))).items.length && !(await F('activity')).items.some((i) => i.who.id === me.id))
ok('they have no right to it: not to see, change, hide or delete it', (await Promise.all([['post', id], ['telemetry', id], ['comments', id], ['remove', id], ['editPost', id, { caption: 'mine' }], ['setVisibility', id, 'private'], ['exportPost', id]].map(([m, ...a]) => real.fails('not-found', S(m), ...a)))).every(Boolean))
ok('bringing the file themselves is a copy of their own', await real.ask(S('importPost'), file).then(({ post }) => post.id !== id && post.source === 'file' && !post.mine && post.author.id === who.id))
ok('by the name in the file nobody is reached', (await Promise.all([['user'], ['follow'], ['mute'], ['block'], ['rival']].map(([m]) => keeper.fails('not-found', S(m), who.handle)))).every(Boolean) && await keeper.fails('invalid', S('updateMe'), { handle: who.handle, name: 'X' }))
ok('blocked, the account is gone and the lap is not', await F('block', named).then(() => F('post', id)).then((p) => p.author.id === who.id))
ok('another lap of that driver is still theirs alone', (await F('importPost', { ...file, lapTimeS: 49.5, trace: paced(49.5), sectorsS: [16.5, 16.5, 16.5] })).post.author.handle === who.handle)
ok('its keeper keeps the rights: to delete it', await F('remove', id).then(() => keeper.fails('not-found', S('post'), id)))
done()
