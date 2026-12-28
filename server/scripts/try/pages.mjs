// The long lists a page at a time (SRV-75, `more/boards/{records,tracks,where,art}`) against the whole answers they stand in for: walked to the end they say the same, for
// somebody signed out, with laps of their own, and for one who does not see a record holder.
import { as, done, ok, sampleLap } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), [a, b] = await Promise.all(['a', 'b'].map((x) => as(`pages_${x}${run}`))), nobody = await as()
const flat = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x))
/** `two`: the pages and the whole, asked together. Other parts write meanwhile: what is really another stays so, however often it is asked for. */
async function same(what, two) {
  let x, y
  for (let n = 0; n < 12; n++) { [x, y] = (await two()).map(flat); if (x === y) return ok(what, true); await new Promise((r) => setTimeout(r, 300 * n)) }
  let i = 0; while (x[i] === y[i]) i++
  ok(what, false); console.log('     is ', x.slice(Math.max(0, i - 200), i + 300), '\n     not', y.slice(Math.max(0, i - 200), i + 300))
}
const walk = async (p, path, ...args) => { const out = []; let at = null, one, n = 0; do { one = await p.ask(path, ...args, at); out.push(...one.items); at = one.next } while (at && ++n < 400); return { ...one, items: out } }
const byNew = (l) => [...l].sort((x, y) => y.r.lap.createdAt - x.r.lap.createdAt || (x.r.lap.id < y.r.lap.id ? 1 : -1)), CLASSES = ['Rental', 'Junior', 'Senior', 'Shifter', 'Car', 'Other']
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

const book0 = await nobody.ask('social/recordBook'), driver = book0[0].classes[0].lap.author.handle, given = await sampleLap(1)
const share = (p, key, more) => p.ask('social/share', { key: `pages-${key}-${run}`, track: { id: given.track.id }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: given.vehicleClass, conditions: 'Dry', caption: '', visibility: 'public', ...more })

async function check(who, p) {
  const some = async () => { const book = await p.ask('social/recordBook'); return CLASSES.filter((v) => book.some((t) => t.classes.some((r) => r.vehicleClass === v))) }
  for (const cls of await some()) await same(`${who}: the records of ${cls}`, async () => {
    const [is, book, me] = await Promise.all([walk(p, 'more/boards/records', cls), p.ask('social/recordBook'), p.ask('social/me')])
    const want = byNew(book.flatMap((t) => t.classes.filter((r) => r.vehicleClass === cls).map((r) => ({ track: t.track, r }))))
    const posts = new Map((await p.ask('more/circle/lapsOf', want.slice(0, 60).map((x) => x.r.lap.id))).map((q) => [q.id, q])), own = new Map(me ? (await p.ask('more/circle/ownBests')).map((x) => [`${x.track} ${x.vehicleClass}`, x.id]) : [])
    return [[is.cls, is.classes, is.items.map((x, i) => (i < 60 ? x : { ...x, post: 0 }))], [cls, await some(), want.map((x, i) => { const best = own.get(`${x.track.id} ${cls}`); return { ...x, post: i < 60 ? posts.get(x.r.lap.id) : 0, ...(best ? { mine: best } : {}) } })]]
  })
  await same(`${who}: the tracks, one's own first`, async () => {
    const [is, all] = await Promise.all([walk(p, 'more/boards/tracks', ''), p.ask('social/trackPages')]), bests = new Map((await Promise.all([0, 1000, 2000].map((n) => p.ask('more/circle/bests', all.slice(n, n + 1000).map((t) => t.track.id))))).flat().map((q) => [q.track.id, { id: q.id, lapTimeS: q.lapTimeS }]))
    const want = all.map((t) => { const best = bests.get(t.track.id); return { p: t, ...(best ? { best } : {}) } }), order = [...want.filter((x) => x.best), ...want.filter((x) => !x.best)]
    return [is.items, order]
  })
  const { name } = (await p.ask('social/trackPages')).at(-1).track, part = plain(name).slice(1, 4)
  await same(`${who}: the tracks with "${part}" in them`, async () => {
    const [is, all] = await Promise.all([walk(p, 'more/boards/tracks', part.toUpperCase()), p.ask('social/trackPages')])
    return [is.items.map((x) => x.p.track.id).sort(), all.filter(({ track: t }) => plain(`${t.name} ${t.country}`).includes(part)).map((t) => t.track.id).sort()]
  })
  await same(`${who}: where a lap can be picked`, async () => {
    const [is, all, mine] = await Promise.all([walk(p, 'more/boards/where', '', [given.track.id]), p.ask('social/trackPages'), p.ask('more/boards/mine')]), been = new Set(mine.map((t) => t.id))
    const want = all.flatMap(({ track, laps, drivers }) => { const x = { track, laps, drivers, mine: been.has(track.id), friend: track.id === given.track.id }; return laps > 1 || x.mine || x.friend ? [x] : [] }), by = (l) => [...l].sort((x, y) => (x.track.id < y.track.id ? -1 : 1))
    return [[is.items[0].track.id, by(is.items)], [given.track.id, by(want)]]
  })
}
await check('signed out', nobody)
const mine = await share(a, 'a', { visibility: 'private' })
await check('with a private lap', a)
await a.ask('social/setVisibility', mine.id, 'public')
await check('with a lap that ranks', a)
await b.ask('social/block', driver, true)
await check('with a record holder blocked', b)
ok('whom one blocked is in none of it', !JSON.stringify([await walk(b, 'more/boards/records', null), await walk(b, 'more/boards/tracks', '')]).includes(`"handle":"${driver}"`))

const all = await a.ask('social/trackPages'), art = await a.ask('more/boards/art', [...all.slice(0, 30).map((t) => t.track.id), 'nowhere'])
ok('the line of a record, else the outline', all.slice(0, 30).every(({ track, record }) => flat(art[track.id]) === flat(record ? { x: record.trace.x, y: record.trace.y, speed: record.trace.speed } : { x: [...track.outline, track.outline[0]].map((p) => p[0]), y: [...track.outline, track.outline[0]].map((p) => p[1]) })) && !('nowhere' in art))
await a.ask('social/updateMe', { name: 'Ann', handle: `pages_a${run}`, vehicleClass: 'Rental' })
ok('first the class one drives', (await a.ask('more/boards/records', null, null)).cls === ((await nobody.ask('more/boards/records', 'Rental', null)).items.length ? 'Rental' : 'Senior'))
// A track only its driver knows is nobody else's to find.
const own = await share(b, 'own', { track: { name: `Pages ${run}` }, visibility: 'private' })
const sees = async (p) => [(await p.ask('more/boards/tracks', `pages ${run}`, null)).items.length, (await p.ask('more/boards/where', `pages ${run}`, [own.track.id], null)).items.length, Object.keys(await p.ask('more/boards/art', [own.track.id])).length]
ok('a track with a private lap alone: its driver finds it, nobody else, not by its id either', flat([await sees(b), await sees(a), await sees(nobody)]) === flat([[1, 1, 1], [0, 0, 0], [0, 0, 0]]))
for (const [path, ...args] of [['records', 'Boat', null], ['records', null, 'xx'], ['records', null, { a: 1 }], ['tracks', '', 7], ['tracks', '', btoa('[1]')], ['where', '', 'x', null], ['where', '', [1], null], ['art', 'x'], ['art', Array(400).fill('a')], ['art', [{}]]]) ok(`refused: ${path} ${JSON.stringify(args).slice(0, 40)}`, await a.fails('invalid', `more/boards/${path}`, ...args))
ok('words that are none find all there is', (await a.ask('more/boards/tracks', { a: 1 }, null)).items.length > 0)
// What a table, a choice and the row of stories have no use for is left out, and nothing else.
const less = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'trace' || k === 'outline' ? undefined : x)))
await a.ask('social/rival', `pages_b${run}`, true)
await same('rivals without lines', async () => [await a.ask('more/boards/rivals'), less(await a.ask('social/rivals'))])
await same('the tracks by name', async () => [await a.ask('more/boards/names'), less(await a.ask('social/tracks'))])
await b.ask('community/stories/addStory', { attach: { kind: 'lap', postId: own.id }, key: `pages-story-${run}` })
ok('their own story among them', (await b.ask('community/stories/rings'))[0]?.mine === true)
for (const p of [a, b]) await same('who has stories', async () => [await p.ask('community/stories/rings'), (await p.ask('community/stories/stories')).map((r) => ({ author: r.author, count: r.stories.length, unseen: r.unseen, ...(r.stories[0].mine ? { mine: true } : {}), ...(r.stories.some((s) => !s.seen && s.body.kind === 'attach' && s.body.attach.laps.some((l) => l.author.id === r.author.id && (l.toRecordS === 0 || (l.honour?.kind === 'record' && l.honour.stands)))) ? { record: true } : {}) }))])
// A club's laps, the newest of its members', and what a track's outline is asked for.
const club = await a.ask('social/makeClub', { name: `Pages ${run}` }), seenIn = async (p) => (await p.ask('more/circle/lapsAt', { club: club.id })).posts.map((x) => x.id)
await b.ask('social/joinClub', club.id, true)
const pub = await share(b, 'club', {}), shut = await share(b, 'shut', { visibility: 'private' })
ok("a club's laps: its members', the newest first, none that is somebody's own", flat([await seenIn(a), await seenIn(b)]) === flat([[pub.id, mine.id], [shut.id, pub.id, own.id, mine.id]]))
await b.ask('social/block', `pages_a${run}`, true)
ok('and none of whom one blocked', flat(await seenIn(b)) === flat([shut.id, pub.id, own.id]))
const two = [(await a.ask('more/circle/lapsAt', { track: given.track.id })).tracks[0], await a.ask('more/circle/outline', given.track.id), await a.ask('more/circle/outline', own.track.id), await b.ask('more/circle/outline', own.track.id)]
ok('a track comes without its outline, which is there when asked for, to whoever may know the track', !('outline' in two[0]) && flat(two[1]) === flat((await a.ask('social/track', given.track.id)).track.outline) && two[2].length === 0 && two[3].length > 1)
await Promise.all([a.ask('more/account/close', `pages_a${run}`, true), b.ask('more/account/close', `pages_b${run}`, true)])
done()
