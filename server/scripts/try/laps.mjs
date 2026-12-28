// One lap (SRV-3). Its driver is new each time (an hour's files are counted). Each run makes tracks of its own, so it holds on a store that has seen it before.
import { as, done, ok, sampleDrive } from '../client.mjs'
import { holds, jpeg, mp4 as mp4Of } from '../files.mjs'

const run = Date.now().toString(36), her = `laps_${run}`, nobody = await as(), [amy, bob, cat, dan] = await Promise.all([her, 'laps_bob', 'laps_cat', 'laps_dan'].map((h) => as(h)))
const given = await sampleDrive(), name = `Laps ${run}`
delete given.trace.openMs   // whoever shared the newest one may have said it, and its drift
delete given.trace.drift
/** The sample's lap driven in another time. */
const paced = (l, s) => { const k = s / l.t.at(-1), speed = l.speed.map((v) => v / k); return { ...l, t: l.t.map((t, i) => (i === l.t.length - 1 ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const draft = (s, more = {}) => ({ track: { name }, lapTimeS: s, trace: paced(given.trace, s), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const share = (who, s, more) => who.ask('social/share', draft(s, more)), pause = () => new Promise((r) => setTimeout(r, 5))
const base = given.lapTimeS

const first = await share(amy, base, { caption: 'Hello @laps_bob and @nobody_here', setup: { kartType: 'Two-stroke', weightKg: 171.23, weightFor: 'private' } }), track = first.track.id
ok('a lap is shared, first there: a record', first.mine && first.honour?.kind === 'record' && first.sectorsS.length === 3 && first.toRecordS === 0 && first.track.name === name)
ok('who is named is somebody there is', first.mentions?.length === 1 && first.mentions[0].user.handle === 'laps_bob')
const seen = await bob.ask('social/post', first.id)
for (const droveOn of ['2026-02-30', '2999-01-01', '1 May', 20260501, null]) ok(`no such day: ${droveOn}`, await amy.fails('invalid', 'social/share', draft(base, { droveOn })))
ok('the day it was driven is kept where it is said', (await share(amy, base + 9, { droveOn: '2026-05-01', visibility: 'private', track: { name: `Laps day ${run}` } })).droveOn === '2026-05-01')
ok('its weight is its driver’s alone', first.setup.weightKg === 171.2 && first.setup.weightFor === 'private' && seen.setup.kartType === 'Two-stroke' && !('weightKg' in seen.setup) && !seen.mine)
await pause()
const second = await share(bob, base - 1, { track: { name: name.toUpperCase() } })
ok('the same name is the same track', second.track.id === track && second.honour.byS === 1)
const key = `laps-${run}-key`, twice = await Promise.all([0, 1, 2].map(() => share(cat, base + 2, { key, track: { name: `${name} b` } })))
ok('the same key at once makes one lap', new Set(twice.map((p) => p.id)).size === 1 && (await share(cat, base + 2, { key })).id === twice[0].id)
const both = await Promise.all([amy, bob, cat].map((w, i) => share(w, base + i / 100, { track: { name: `${name} c` } })))
ok('one new name at once is one track', new Set(both.map((p) => p.track.id)).size === 1)
ok('signed out', await nobody.fails('signed-out', 'social/share', draft(base)))
const bad = { 'another time': { lapTimeS: base + 1 }, 'a field nobody knows': { lat: 1 }, 'a place in the trace': { trace: { ...draft(base).trace, lat: 1 } }, 'not about its middle': { trace: { ...draft(base).trace, x: given.trace.x.map((x) => x + 50) } }, 'a class': { vehicleClass: 'Tank' },
  'a session of nothing': { session: { bestN: 1, laps: [null, null] } }, 'a session of words': { session: { bestN: 1, laps: [{ n: 1, timeS: base }, { n: 2, timeS: 'x' }] } }, 'a weight': { setup: { weightKg: 5 } }, 'no track': { track: {} }, 'an empty name': { track: { name: ' \u200b ' } }, 'a caption that is none': { caption: { a: 1 } }, 'a key': { key: 'x' },
  'a telemetry of another lap': { telemetry: { ...draft(base).trace, speed: given.trace.speed.map(() => 9), minSpeed: 9, maxSpeed: 9 } } }
for (const [what, more] of Object.entries(bad)) ok(`refused: ${what}`, await amy.fails('invalid', 'social/share', draft(base, more)))
ok('refused: no draft', (await amy.fails('invalid', 'social/share')) && (await amy.fails('invalid', 'social/share', [])))
ok('a track that is not there', await amy.fails('not-found', 'social/share', draft(base, { track: { id: 'x' } })))
const elsewhere = (await nobody.ask('social/tracks')).find((x) => x.id !== given.track.id && x.id.length < 20 && !x.name.startsWith('Laps ')), around = (l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, k === 't' || k === 'd' ? [...v].reverse().map((x) => v.at(-1) - x) : Array.isArray(v) && v.length === l.t.length ? [...v].reverse() : v]))
ok('refused: a lap of another track, by its number and by its name', (await amy.fails('invalid', 'social/share', draft(base, { track: { id: elsewhere.id } }))) && (await amy.fails('taken', 'social/share', draft(base, { track: { name: elsewhere.name } }))))
const back = around(draft(base).trace)
ok('refused: the other way round; on a track of its own it is one', (await amy.raw('social/share', draft(base, { trace: back }))).error?.message.includes('the other way') && (await share(cat, base, { trace: back, track: { name: `${name} back` } })).id)
const whole = await share(amy, base + 3, { telemetry: { ...paced(given.trace, base + 3), g: { across: given.trace.t.map(() => 0.5), along: given.trace.t.map(() => 0), source: 'accl' } } })
ok('telemetry in full; without it the trace', (await bob.ask('social/telemetry', whole.id)).g.across[0] === 0.5 && (await bob.ask('social/telemetry', first.id)).t.length === given.trace.t.length)
const hidden = await share(amy, base - 5, { visibility: 'private' })
ok('a private lap is not there, and ranks nowhere; for whose it is it is their best', (await bob.fails('not-found', 'social/post', hidden.id)) && (await bob.fails('not-found', 'social/telemetry', hidden.id)) && hidden.honour?.kind === 'best' && (await bob.ask('social/post', second.id)).toRecordS === 0)
ok('the demo is shared with nobody', (await share(amy, base - 6, { demo: true })).visibility === 'private')
const mine = await amy.ask('social/myLaps', track)
ok('my laps, the quickest first', mine.length === 4 && mine.every((p, i) => !i || p.lapTimeS >= mine[i - 1].lapTimeS) && (await amy.ask('social/myLaps', track, { ranked: true, limit: 1 }))[0].id === first.id && !(await nobody.ask('social/myLaps', track)).length)
ok('another’s lap stays', await bob.fails('forbidden', 'social/remove', first.id))
ok('a deleted lap is gone, and its key makes no other', await cat.ask('social/remove', twice[0].id).then(async () => (await cat.fails('not-found', 'social/remove', twice[0].id)) && (await cat.fails('not-found', 'social/share', draft(base, { key })))))
await bob.ask('social/remove', second.id)
ok('the record is the other’s again', (await amy.ask('social/post', first.id)).honour.stands)

// ---- its video ----------------------------------------------------------------------------------
// A time of this run alone: a copy of an older run's would be the same lap.
const lasts = Math.round((base + 10 + (Date.now() % 1e5) / 1e3) * 1e3) / 1e3
const mp4 = (o = {}) => mp4Of({ s: lasts + 0.5, ...o })
const film = await share(amy, lasts, { video: true }), t = film.trace.t.map((v) => v + 0.1), figures = (b, more = {}) => ({ bytes: b.length, width: 640, height: 360, durationS: lasts + 0.5, fps: 29.97, t, ...more })
const ready = async (b, more) => ({ state: 'ready', video: await amy.put(b), ...figures(b, more) }), set = (u, id = film.id) => amy.ask('social/setMedia', id, u), refused = async (u) => amy.fails('invalid', 'social/setMedia', film.id, u)
ok('a video is on its way', film.media.state === 'preparing' && !film.media.video)
const pic = await set({ state: 'preparing', poster: await amy.put(jpeg()) }), one = await set(await ready(mp4({ also: 'soun' })))
ok('its picture, then its video', pic.media.posterUrl && one.media.state === 'ready' && one.media.posterUrl === pic.media.posterUrl && one.media.video.t.length === t.length)
const part = await bob.go(one.media.video.url, { headers: { Range: 'bytes=0-7' } })
ok('whoever sees the lap sees it, by range', part.status === 206 && (await part.arrayBuffer()).byteLength === 8)
const two = await set(await ready(mp4({ first: false })))
ok('an index at the end; the old file is let go', two.media.video.url !== one.media.video.url && (await bob.go(one.media.video.url)).status === 404 && (await bob.go(two.media.video.url)).status === 200)
ok('refused: another size of picture', await refused(await ready(mp4({ w: 320 }))))
ok('refused: another length', await refused(await ready(mp4({ s: lasts + 9 }))))
ok('refused: another codec', await refused(await ready(mp4({ codec: 'hvc1' }))))
ok('refused: a track of places', await refused(await ready(mp4({ also: 'meta' }))))
ok('refused: a track of places beside picture and sound alike', await refused(await ready(mp4({ also: 'data', where: true }))))
ok('refused: other bytes, times that go back, too few', (await refused(await ready(mp4(), { bytes: 5 }))) && (await refused(await ready(mp4(), { t: [...t].reverse() }))) && (await refused(await ready(mp4(), { t: t.slice(1) }))))
ok('refused: a file cut short', await refused(await ready(mp4().slice(0, 200))))
ok('refused: a picture of 65 535 points, a picture for a video', (await refused({ state: 'still', poster: await amy.put(jpeg(65535, 65535)) })) && (await refused(await ready(jpeg()))))
ok('what was there stays', (await amy.ask('social/post', film.id)).media.video.url === two.media.video.url)
const bytesOf = async (who, url) => new Uint8Array(await (await who.go(url)).arrayBuffer()), placed = [mp4({ also: 'soun', where: true }), mp4({ first: false, where: true }), mp4({ codec: 'avc3', also: 'soun', where: true })], shot = jpeg(640, 360, true)
const flac = await set(await ready(mp4({ also: 'soun', pack: 'fLaC' })))
ok('a sound packed in a way not known here stays as it is', holds(await bytesOf(amy, flac.media.video.url), 'how it is packed'))
for (const [i, b] of placed.entries()) {
  const url = (await set(await ready(b))).media.video.url, kept = await bytesOf(bob, url)
  ok(`no place is left in a video (${i + 1}), its film is as it was`, holds(b) && !holds(kept) && !holds(kept, 'xyz') && kept.length === b.length && kept.filter((x) => x === 7).length >= 1000 && (i || kept.filter((x) => x === 8).length >= 1000))
}
const still = await bytesOf(bob, (await set({ state: 'preparing', poster: await amy.put(shot) })).media.posterUrl)
ok('nor in a picture', holds(shot) && Buffer.from(still).equals(Buffer.from(jpeg())))
ok('refused: a picture without an end', await refused({ state: 'still', poster: await amy.put(jpeg().slice(0, 200)) }))
ok('another’s lap', await bob.fails('forbidden', 'social/setMedia', film.id, { state: 'failed', line: 'x' }))
ok('a failure keeps the picture', await set({ state: 'failed', line: 'It stopped.' }).then(({ media: m }) => m.state === 'failed' && m.line === 'It stopped.' && m.posterUrl && !m.video))

// ---- its words, who sees it ------------------------------------------------------------------------
await dan.ask('social/share', draft(base + 1, { visibility: 'private' }))
const edited = await amy.ask('social/editPost', first.id, { caption: 'Now @laps_cat', vehicleClass: 'Junior', setup: { kartType: null, tyres: { n: 3, of: 'laps' } } })
ok('its words and tags', edited.caption === 'Now @laps_cat' && edited.vehicleClass === 'Junior' && edited.editedAt && edited.mentions[0].user.handle === 'laps_cat' && edited.setup.tyres.n === 3 && !edited.setup.kartType && edited.setup.weightKg === 171.2)
const quiet = await share(amy, base + 4)
ok('a weight changed is not told', !(await amy.ask('social/editPost', quiet.id, { setup: { weightKg: 180 } })).editedAt)
ok('refused: what was driven, another’s', (await amy.fails('invalid', 'social/editPost', first.id, { lapTimeS: 1 })) && (await amy.fails('invalid', 'social/editPost', first.id, { conditions: 'Snow' })) && (await bob.fails('forbidden', 'social/editPost', first.id, {})))
ok('two halves at once are both kept', await Promise.all([amy.ask('social/editPost', quiet.id, { caption: 'one' }), amy.ask('social/editPost', quiet.id, { conditions: 'Wet' })]).then(() => amy.ask('social/post', quiet.id)).then((p) => p.caption === 'one' && p.conditions === 'Wet'))
await dan.ask('social/follow', her).catch(() => console.log('     (nobody can follow yet)'))
await amy.ask('social/setVisibility', quiet.id, 'followers')
ok('for followers: a stranger is told nothing', (await bob.fails('not-found', 'social/post', quiet.id)) && (await dan.ask('social/post', quiet.id)).id === quiet.id && (await amy.fails('invalid', 'social/setVisibility', quiet.id, 'friends')))
ok('and back', (await amy.ask('social/setVisibility', quiet.id, 'public')).visibility === 'public' && (await bob.ask('social/post', quiet.id)).id === quiet.id)
const n = await amy.ask('social/weighed')
ok('no weight on any lap', n >= 2 && (await amy.ask('social/unweigh')) === n && (await amy.ask('social/weighed')) === 0 && !(await amy.ask('social/post', quiet.id)).setup)

// ---- as a file ------------------------------------------------------------------------------------
await set(await ready(mp4()))
await set({ state: 'preparing', poster: await amy.put(jpeg()) })
await set(await ready(mp4()))
const out = await amy.ask('social/exportPost', film.id), got = await Promise.all([out.clip, out.poster].map(async (x) => new Uint8Array(await (await amy.go(x)).arrayBuffer())))
ok('out: the lap and where its files are', out.lap.clip.bytes === got[0].length && got[1][0] === 0xff && !('id' in out.lap) && (await bob.fails('forbidden', 'social/exportPost', film.id)))
const bring = async (who, lap = out.lap) => who.ask('social/importPost', lap, { clip: await who.put(got[0]), poster: await who.put(got[1]) }), came = await bring(bob)
ok('in: the same lap, by its driver’s name', came.added && came.post.source === 'file' && came.post.author.name === her && came.post.author.handle === `~${her}` && came.post.author.byFile && !came.post.mine && came.post.media.video && came.post.track.id === film.track.id)
ok('again it is the one that is here; at its driver’s, their own', !(await bring(bob)).added && (await bring(amy)).post.id === film.id)
ok('nobody else’s, ranked nowhere, in no count', (await amy.fails('not-found', 'social/post', came.post.id)) && (await amy.go(came.post.media.video.url)).status === 404 && !came.post.honour && !(await amy.ask('social/feed')).items.some((p) => p.id === came.post.id) && !(await bob.ask('social/myLaps', track)).some((p) => p.id === came.post.id))
const all = await Promise.all([bring(cat), bring(cat)])
ok('two at once are one', all[0].post.id === all[1].post.id && all.filter((x) => x.added).length === 1)
const { clip: _, ...bare } = out.lap, far = { ...out.lap, clip: { ...out.lap.clip, bytes: placed[0].length } }
const letter = await dan.ask('social/importPost', far, { clip: await dan.put(placed[0]), poster: await dan.put(shot) })
ok('no place comes in with a file', letter.added && !holds(await bytesOf(dan, letter.post.media.video.url)) && !holds(await bytesOf(dan, letter.post.media.posterUrl)))
const spy = mp4({ also: 'meta', where: true })
ok('nor does a track of them', await dan.ask('social/remove', letter.post.id).then(async () => dan.fails('invalid', 'social/importPost', { ...far, clip: { ...far.clip, bytes: spy.length } }, { clip: await dan.put(spy), poster: await dan.put(shot) })))
ok('refused: without its video, of another track, with a tag', (await bob.fails('invalid', 'social/importPost', out.lap)) && (await bob.fails('invalid', 'social/importPost', { ...bare, track: { ...bare.track, lengthM: bare.track.lengthM * 3 } })) && (await bob.fails('invalid', 'social/importPost', { ...bare, caption: '<b>x</b>' })) && (await nobody.fails('signed-out', 'social/importPost', bare)))
ok('a copy is its keeper’s to delete', await bob.ask('social/remove', came.post.id).then(() => bob.fails('not-found', 'social/post', came.post.id)))

// ---- everything -----------------------------------------------------------------------------------
const alone = await share(amy, base, { track: { name: `${name} alone` } }), counted = await amy.ask('social/removeAll')
ok('everything I shared', counted.laps >= 5 && !(await amy.ask('social/myLaps', track)).length && (await bob.fails('not-found', 'social/post', film.id)))
ok('with the tracks nobody else drove', await bob.fails('not-found', 'social/share', draft(base, { track: { id: alone.track.id } })))
ok('and what others have stays', (await cat.ask('social/post', all[0].post.id)).source === 'file' && (await bob.ask('social/post', both[1].id)).toRecordS === 0)
// ---- how far a time is known (SRV-34): said with the lap, bounded, and no gain to whoever says it
{
  const on = { track: { name: `Laps ${run} open` } }, said = (s, openMs, more = {}) => ({ ...on, trace: { ...paced(given.trace, s), openMs }, ...more }), told = (id) => bob.ask('social/post', id)
  for (const v of [0, -1, 1.5, 2001, '400', null, [400], true, { a: 1 }]) ok(`refused: ${JSON.stringify(v)} ms`, await amy.fails('invalid', 'social/share', draft(base, said(base, v))))
  const lead = await share(amy, base, on), t = lead.track.id
  await pause()
  const slow = await share(cat, base + 0.3, said(base + 0.3, 2000, { track: { id: t } }))
  ok('an old lap says nothing', !('openMs' in lead) && !('openMs' in lead.trace) && !('levelS' in lead))
  ok('it is told with the lap, the same to all', slow.trace.openMs === 2000 && slow.openMs === 2000 && (await told(slow.id)).openMs === 2000)
  ok('a slower lap gains nothing by it', !slow.honour && slow.toRecordS === 0.3)
  const book = async () => (await nobody.ask('social/recordBook')).find((r) => r.track.id === t).classes.find((r) => r.vehicleClass === 'Senior')
  let r = await book()
  ok('nor beside the record', r.lap.id === lead.id && r.marginS === 0.3 && !('levelS' in r))
  await pause()
  const quick = await share(bob, base - 0.2, said(base - 0.2, 400, { track: { id: t } }))
  r = await book()
  ok('the quickest holds the record, and it is said to be level', quick.honour.kind === 'record' && quick.honour.stands && quick.honour.levelS === 0.4 && r.lap.id === quick.id && r.levelS === 0.4 && r.history[0].levelS === 0.4)
  await pause()
  const mine = await share(bob, base - 1, said(base - 1, 400, { track: { id: t } }))
  ok('far enough: beaten, by so much', mine.honour.byS === 0.8 && mine.honour.levelS === 0.4)
  const full = { ...paced(given.trace, base + 3), openMs: 300 }
  ok('its telemetry says the same', (await bob.ask('social/telemetry', (await share(dan, base + 3, { track: { id: t }, telemetry: full })).id)).openMs === 300)
}
// ---- how far its GPS had drifted (SRV-40): kept as it was said, held to its form
{
  const on = { track: { name: `Laps ${run} drift` } }, drift = Array.from({ length: 66 }, (_, i) => (i % 2 ? -12 : i)), said = (d) => ({ ...on, trace: { ...paced(given.trace, base), drift: d } })
  for (const v of [[], drift.slice(2), [...drift, 0, 0], drift.map((d) => d + 0.5), drift.map(() => 1001), 'x', null, { 0: 1 }]) ok(`refused as a drift: ${JSON.stringify(v).slice(0, 20)}`, await amy.fails('invalid', 'social/share', draft(base, said(v))))
  const one = await share(amy, base, said(drift)), same = (d) => JSON.stringify(d) === JSON.stringify(drift)
  ok('a lap and its telemetry keep the drift, the same to all', same(one.trace.drift) && same((await bob.ask('social/post', one.id)).trace.drift) && same((await bob.ask('social/telemetry', one.id)).drift))
  ok('one without it has none', !('drift' in first.trace))
}
done()
