// One lap (SRV-3). Each run makes tracks of its own, so it holds on a store that has seen it before.
import { as, done, ok } from '../client.mjs'

const run = Date.now().toString(36), nobody = await as(), [amy, bob, cat, dan] = await Promise.all(['laps_amy', 'laps_bob', 'laps_cat', 'laps_dan'].map((h) => as(h)))
const given = (await nobody.ask('social/feed')).items.find((p) => !p.trace.logger), name = `Laps ${run}`
/** The sample's lap driven in another time. */
const paced = (l, s) => { const k = s / l.t.at(-1), speed = l.speed.map((v) => v / k); return { ...l, t: l.t.map((t, i) => (i === l.t.length - 1 ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const draft = (s, more = {}) => ({ track: { name }, lapTimeS: s, trace: paced(given.trace, s), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const share = (who, s, more) => who.ask('social/share', draft(s, more)), pause = () => new Promise((r) => setTimeout(r, 5))
const base = given.lapTimeS

const first = await share(amy, base, { caption: 'Hello @laps_bob and @nobody_here', setup: { kartType: 'Two-stroke', weightKg: 171.23, weightFor: 'private' } }), track = first.track.id
ok('a lap is shared, first there: a record', first.mine && first.honour?.kind === 'record' && first.sectorsS.length === 3 && first.toRecordS === 0 && first.track.name === name)
ok('who is named is somebody there is', first.mentions?.length === 1 && first.mentions[0].user.handle === 'laps_bob')
const seen = await bob.ask('social/post', first.id)
ok('its weight is its driver’s alone', first.setup.weightKg === 171.2 && first.setup.weightFor === 'private' && seen.setup.kartType === 'Two-stroke' && !('weightKg' in seen.setup) && !seen.mine)
await pause()
const second = await share(bob, base - 1, { track: { name: name.toUpperCase() } })
ok('the same name is the same track', second.track.id === track && second.honour.byS === 1)
const key = `laps-${run}-key`, twice = await Promise.all([0, 1, 2].map(() => share(cat, base + 2, { key, track: { name: `${name} b` } })))
ok('the same key at once makes one lap', new Set(twice.map((p) => p.id)).size === 1 && (await share(cat, base + 2, { key })).id === twice[0].id)
const both = await Promise.all([amy, bob, cat].map((w) => share(w, base, { track: { name: `${name} c` } })))
ok('one new name at once is one track', new Set(both.map((p) => p.track.id)).size === 1)
ok('signed out', await nobody.fails('signed-out', 'social/share', draft(base)))
const bad = { 'another time': { lapTimeS: base + 1 }, 'a field nobody knows': { lat: 1 }, 'a place in the trace': { trace: { ...draft(base).trace, lat: 1 } }, 'not about its middle': { trace: { ...draft(base).trace, x: given.trace.x.map((x) => x + 50) } }, 'a class': { vehicleClass: 'Tank' },
  'a session of nothing': { session: { bestN: 1, laps: [null, null] } }, 'a session of words': { session: { bestN: 1, laps: [{ n: 1, timeS: base }, { n: 2, timeS: 'x' }] } }, 'a weight': { setup: { weightKg: 5 } }, 'no track': { track: {} }, 'an empty name': { track: { name: ' \u200b ' } }, 'a caption that is none': { caption: { a: 1 } }, 'a key': { key: 'x' },
  'a telemetry of another lap': { telemetry: { ...draft(base).trace, speed: given.trace.speed.map(() => 9), minSpeed: 9, maxSpeed: 9 } } }
for (const [what, more] of Object.entries(bad)) ok(`refused: ${what}`, await amy.fails('invalid', 'social/share', draft(base, more)))
ok('refused: no draft', (await amy.fails('invalid', 'social/share')) && (await amy.fails('invalid', 'social/share', [])))
ok('a track that is not there', await amy.fails('not-found', 'social/share', draft(base, { track: { id: 'x' } })))
const whole = await share(amy, base + 3, { telemetry: { ...paced(given.trace, base + 3), g: { across: given.trace.t.map(() => 0.5), along: given.trace.t.map(() => 0), source: 'accl' } } })
ok('telemetry in full; without it the trace', (await bob.ask('social/telemetry', whole.id)).g.across[0] === 0.5 && (await bob.ask('social/telemetry', first.id)).t.length === given.trace.t.length)
const hidden = await share(amy, base - 5, { visibility: 'private' })
ok('a private lap is not there, and ranks nowhere', (await bob.fails('not-found', 'social/post', hidden.id)) && (await bob.fails('not-found', 'social/telemetry', hidden.id)) && !hidden.honour && (await bob.ask('social/post', second.id)).toRecordS === 0)
ok('the demo is shared with nobody', (await share(amy, base - 6, { demo: true })).visibility === 'private')
const mine = await amy.ask('social/myLaps', track)
ok('my laps, the quickest first', mine.length === 4 && mine.every((p, i) => !i || p.lapTimeS >= mine[i - 1].lapTimeS) && (await amy.ask('social/myLaps', track, { ranked: true, limit: 1 }))[0].id === first.id && !(await nobody.ask('social/myLaps', track)).length)
ok('another’s lap stays', await bob.fails('forbidden', 'social/remove', first.id))
ok('a deleted lap is gone, and its key makes no other', await cat.ask('social/remove', twice[0].id).then(async () => (await cat.fails('not-found', 'social/remove', twice[0].id)) && (await cat.fails('not-found', 'social/share', draft(base, { key })))))
await bob.ask('social/remove', second.id)
ok('the record is the other’s again', (await amy.ask('social/post', first.id)).honour.stands)
done()
