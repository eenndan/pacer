// As much of a long answer as a page shows (SRV-81) against the whole it is of: head to head by pages, what is found, the drivers alone, rivals as a table, who drives there most. For somebody
// signed out, for whom a lap is not (private, for followers, of whom one blocked), and for whom it is.
import { as, BASE, done, ok, sampleLap } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), name = (x) => `light_${x}${run}`, [a, b, fan, shut] = await Promise.all(['a', 'b', 'fan', 'shut'].map(async (x) => { const p = await as(name(x)); return Object.assign(p, { id: (await p.ask('social/me')).id }) })), nobody = await as()
/** Straight into this machine's own store: a film is minutes of work to make. */
const explorer = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(explorer)).json()).result[0].uuid, database = async (sql) => { const r = await (await fetch(`${explorer}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!r.success) throw new Error(r.errors[0].message) }
const flat = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x))
/** The part and the whole, asked together. Other parts write meanwhile: what is really another stays so. */
async function same(what, two) {
  let x, y
  for (let n = 0; n < 12; n++) { [x, y] = (await two()).map(flat); if (x === y) return ok(what, true); await new Promise((r) => setTimeout(r, 300 * n)) }
  let i = 0; while (x[i] === y[i]) i++
  ok(what, false); console.log('     is ', x.slice(Math.max(0, i - 200), i + 300), '\n     not', y.slice(Math.max(0, i - 200), i + 300))
}
const walk = async (p, path, ...args) => { const out = []; let at = null, one, first, n = 0; do { one = await p.ask(path, ...args, at); first ??= one; out.push(...one.items); at = one.next } while (at && ++n < 100); return { ...first, items: out, pages: n + 1 } }
const CLASSES = ['Rental', 'Junior', 'Senior', 'Shifter', 'Car', 'Other'], given = await sampleLap(1)
const share = (p, key, at, times, more) => p.ask('social/share', { key: `light-${key}-${run}`, track: at, lapTimeS: Math.round(given.trace.t.at(-1) * times * 1000) / 1000, trace: { ...given.trace, t: given.trace.t.map((t) => t * times) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })

// ---- head to head: at three tracks in every class, a page and a half
const one = await share(a, 'x', { name: `Light ${run} A` }, 1.2), two = await share(a, 'y', { name: `Light ${run} B` }, 1.2), at = [one.track.id, two.track.id, given.track.id], laps = {}
for (const [i, id] of at.entries()) for (const [j, vehicleClass] of CLASSES.entries()) {
  laps[`a${i}${j}`] = await share(a, `a${i}${j}`, { id }, 1.1 + j * 0.01, { vehicleClass })
  laps[`b${i}${j}`] = await share(b, `b${i}${j}`, { id }, 1.1 + j * 0.01 + [-0.01, 0, 0.01][(i + j) % 3], { vehicleClass })
}
const LEVEL = 0.15, wonOf = (tracks) => [-1, 1].map((k) => tracks.filter((t) => { const by = t.a.lapTimeS - t.b.lapTimeS, level = Math.max(LEVEL, t.a.levelS ?? 0, t.b.levelS ?? 0, (t.a.openMs ?? 0) / 1000, (t.b.openMs ?? 0) / 1000); return Math.round(Math.abs(by) * 1000) >= level * 1000 && Math.sign(by) === k }).length)
const versus = (who, p, x = 'a', y = 'b') => same(`${who}: head to head, page by page`, async () => { const [is, all] = await Promise.all([walk(p, 'more/boards/versus', name(x), name(y)), p.ask('social/versus', name(x), name(y))]); return [[is.a, is.b, is.items, is.total, is.won], [all.a, all.b, all.tracks, all.tracks.length, wonOf(all.tracks)]] })
await versus('signed out', nobody)
await versus('of oneself', a)
await versus('the other way round', b, 'b', 'a')
const first = await fan.ask('more/boards/versus', name('a'), name('b'), null), all = await walk(fan, 'more/boards/versus', name('a'), name('b'))
ok('twelve at first, all in the end, the score of all from the start', first.items.length === 12 && all.pages === 2 && all.items.length === 18 && first.total === 18 && flat(first.won) === flat([6, 6]))
await a.ask('social/setVisibility', laps.a00.id, 'private')
await a.ask('social/setVisibility', laps.a01.id, 'followers')
await fan.ask('social/follow', name('a'), true)
for (const [who, p] of [['signed out', nobody], ['a follower', fan], ['the other', b]]) {
  await versus(`${who}, two laps that do not rank`, p)
  const is = await walk(p, 'more/boards/versus', name('a'), name('b')), text = JSON.stringify(is)
  ok(`${who}: neither is on a page or in the count`, is.total === 16 && !text.includes(laps.a00.id) && !text.includes(laps.a01.id) && is.won[0] + is.won[1] <= 12)
}
await versus('their own, two laps that do not rank', a)
const whole = await walk(a, 'more/boards/versus', name('a'), name('b')); ok('for whose they are they count as before (SRV-102)', whole.items.length === 18 && [laps.a00.id, laps.a01.id].every((id) => JSON.stringify(whole).includes(id)))

// ---- rivals, as a table and the first of it
for (const x of ['b', 'fan']) await a.ask('social/rival', name(x), true)
const side = ({ id, vehicleClass, lapTimeS, levelS, openMs }) => ({ id, vehicleClass, lapTimeS, ...(levelS ? { levelS } : {}), ...(openMs ? { openMs } : {}) })
const table = (l) => l.map((v) => ({ a: { user: v.a.user }, b: { user: v.b.user }, tracks: v.tracks.map((t) => ({ track: { id: t.track.id, name: t.track.name }, vehicleClass: t.vehicleClass, a: side(t.a), b: side(t.b) })) }))
await same('the rivals', async () => [await a.ask('more/boards/gaps'), table(await a.ask('social/rivals'))])
await same('and the first of them for Home', async () => [await a.ask('more/boards/pinned'), table(await a.ask('social/rivals')).map((v) => ({ ...v, tracks: v.tracks.slice(0, 1) }))])
ok('nobody else is told them', flat([await nobody.ask('more/boards/gaps'), await b.ask('more/boards/gaps')]) === '[[],[]]')

// ---- a driver's page (SRV-85): what it begins with, and the laps at a track or with a film, against all of their laps
const film = [laps.a00, laps.a01, laps.a10, laps.a25]
await database(`UPDATE laps SET media_state = 'ready' WHERE id IN (${film.map((l) => `'${l.id}'`).join()})`)
const fine = (l) => [...l].sort((x, y) => (x.toRecordS ?? 1e3) / x.lapTimeS - (y.toRecordS ?? 1e3) / y.lapTimeS || y.createdAt - x.createdAt)[0], where = (l) => [...new Map(l.map((x) => [x.track.id, { id: x.track.id, name: x.track.name }])).values()], ready = (l) => l.filter((x) => x.media?.state === 'ready')
const laps1 = async (p, who, only, size = 100) => { const out = []; let at = null; do { const one = await p.ask('social/userLaps', who, at, size, only); out.push(...one.items); at = one.next } while (at); return out }
async function front(who, p, whose = name('a')) {
  await same(`${who}: what a driver's page begins with`, async () => { const [is, all] = await Promise.all([p.ask('social/userFront', whose), laps1(p, whose)]), films = ready(all); return [is, { best: fine(all) ?? null, cover: fine(films) ?? fine(all) ?? null, tracks: where(all), filmed: where(films) }] })
  for (const [what, only, has] of [['at one track', { trackId: at[0] }, (l) => l.track.id === at[0]], ['with a film', { video: true }, (l) => l.media?.state === 'ready'], ['with a film there', { trackId: at[0], video: true }, (l) => l.track.id === at[0] && l.media?.state === 'ready']])
    await same(`${who}: their laps ${what}, page by page`, async () => { const [is, all] = await Promise.all([laps1(p, whose, only, 2), laps1(p, whose)]); return [is, all.filter(has)] })
}
for (const [who, p] of [['signed out', nobody], ['a follower', fan], ['the other', b], ['their own', a]]) {
  await front(who, p)
  const text = JSON.stringify([await p.ask('social/userFront', name('a')), await laps1(p, name('a'), { trackId: at[0] }), await laps1(p, name('a'), { video: true })])
  ok(`${who}: a private lap and one for followers are there for whom they are`, text.includes(laps.a00.id) === (p === a) && text.includes(laps.a01.id) === (p === a || p === fan))
}
const demo = (await nobody.ask('social/post', 's1')).author.handle
await front('of the sample', nobody, demo)
// Quicker than the record and private: no distance to it, so it is the finest for nobody, its driver included.
ok('a lap that does not rank is not the finest', (await a.ask('social/userFront', name('a'))).best.id !== laps.a00.id)
const track1 = await share(shut, 's1', { name: `Light ${run} S` }, 1.3)
ok('there before a block', (await a.ask('social/userFront', name('shut'))).best?.id === track1.id)
await a.ask('social/block', name('shut'), true)
ok('of whom one blocked: nothing', flat(await a.ask('social/userFront', name('shut'))) === flat({ best: null, cover: null, tracks: [], filmed: [] }) && !(await laps1(a, name('shut'), { trackId: track1.track.id })).length)
ok('who is blocked finds nobody there', await shut.fails('not-found', 'social/userFront', name('a')) && await shut.fails('not-found', 'social/userLaps', name('a'), null, 30, { trackId: at[0] }))
await a.ask('social/block', name('shut'), false)
for (const only of [{ sort: 'pace' }, { trackId: 7 }, { video: 'yes' }, [], 'x', { clubId: 'c' }]) ok(`refused: laps narrowed by ${JSON.stringify(only)}`, await a.fails('invalid', 'social/userLaps', name('a'), null, 30, only))
ok('refused: nobody', await a.fails('not-found', 'social/userFront', 'nobody_at_all'))

// ---- finding
const bare = (l) => l.map((t) => ({ ...t, ...(t.record ? { record: { ...t.record, trace: undefined } } : {}) }))
async function finds(who, p) {
  for (const q of ['', 'light', run, `@${name('a')}`.slice(1), 'zzzzq']) {
    await same(`${who}: the first of "${q}"`, async () => { const [is, all] = await Promise.all([p.ask('more/boards/found', q), p.ask('social/search', q)]); return [is, { drivers: all.drivers.slice(0, 6), tracks: bare(all.tracks.slice(0, 6)), total: all.drivers.length + all.tracks.length }] })
    await same(`${who}: drivers of "${q}"`, async () => { const [is, few, all] = await Promise.all([p.ask('more/boards/drivers', q), p.ask('more/boards/people', q), p.ask('social/search', q)]); return [[is, few], [all.drivers, all.drivers.map((d) => d.user)]] })
  }
}
await finds('signed out', nobody)
await finds('signed in', b)

// ---- who drives there most
const most = (who, p) => Promise.all(at.map((id) => same(`${who}: who drives there most`, async () => { const [is, all] = await Promise.all([p.ask('more/boards/regulars', id), p.ask('social/regulars', id)]); return [is, all.slice(0, 6)] })))
await most('signed out', nobody)
await most('signed in', a)

// ---- stories: of all that they are there, of a few what is in them, and the rest by their addresses
const tale = (p, x, laps, k) => p.ask('community/stories/addStory', { ...(laps.length > 1 ? { attach: { kind: 'compare', a: laps[0].id, b: laps[1].id } } : { attach: { kind: 'lap', postId: laps[0].id } }), words: `${x} ${k}`, key: `light-story-${x}${k}-${run}` })
for (let k = 0; k < 5; k++) await tale(b, 'b', k % 2 ? [laps.b10, laps.a10] : [laps[`b1${k}`]], k)
await tale(a, 'a', [laps.a00], 0)                                                        // private: theirs alone
const cut = await tale(a, 'a', [laps.a12], 1), eve = await tale(b, 'b', [laps.a13], 9)
const head = ({ id, at, until, seen, mine }) => ({ id, at, until, ...(seen ? { seen } : {}), ...(mine ? { mine } : {}) })
const tales = (who, p) => same(`${who}: the row, and everything in it by address`, async () => {
  const [is, all] = await Promise.all([p.ask('community/stories/row', name('b')), p.ask('community/stories/stories')]), ids = all.flatMap((r) => r.stories.map((s) => s.id)), rest = []
  for (let i = 0; i < ids.length; i += 20) rest.push(...await p.ask('community/stories/some', ids.slice(i, i + 20)))
  const by = (l) => [...l].sort((x, y) => (x.id < y.id ? -1 : 1)), there = new Set(is.there.map((s) => s.id)), want = all.flatMap((r) => r.stories)
  return [[is.rings, by(rest), by(is.there)], [all.map((r) => ({ ...r, stories: r.stories.map(head) })), by(want), by(want.filter((s) => there.has(s.id)))]]
})
for (const [who, p] of [['signed out', nobody], ['a follower', fan], ['their own', b], ['another', a]]) {
  await tales(who, p)
  const is = await p.ask('community/stories/row', name('b')), own = is.rings.find((r) => r.author.handle === name('b')).stories, i = Math.max(0, own.findIndex((s) => !s.seen)), there = is.there.map((s) => s.id)
  ok(`${who}: the first three are there, and few others`, own.slice(i, i + 3).every((s) => there.includes(s.id)) && is.there.length <= 9)
  ok(`${who}: a story of a lap that is not theirs is in no row, nor by its address`, JSON.stringify(is).includes(laps.a00.id) === (p === a) || !there.length)
}
const secret = (await a.ask('community/stories/stories'))[0].stories[0].id
ok('nor to anybody by its address', flat([await fan.ask('community/stories/some', [secret, eve.id]), await nobody.ask('community/stories/some', [secret])].map((l) => l.map((s) => s.id))) === flat([[eve.id], []]) && (await a.ask('community/stories/some', [secret])).length === 1)
for (const args of [['x'], [Array(21).fill('a')], [[1]], [null]]) ok(`refused: some ${JSON.stringify(args).slice(0, 30)}`, await fan.fails('invalid', 'community/stories/some', ...args))
ok('refused: no name', await fan.fails('invalid', 'community/stories/row', 7))

// ---- clubs and challenges: the pages against the lists they are of
const DAY = 864e5, club = await a.ask('social/makeClub', { name: `Light ${run}` }), cup = (o) => a.ask('social/makeChallenge', { title: `Light ${run}`, trackId: one.track.id, vehicleClass: 'Senior', endsAt: Date.now() + 2 * DAY, ...o })
for (const p of [b, fan, shut]) await p.ask('social/joinClub', club.id)
const [open, ours, later] = [await cup(), await cup({ clubId: club.id }), await cup({ startsAt: Date.now() + DAY, endsAt: Date.now() + 3 * DAY })]
for (const [p, key, times, more] of [[b, 'c1', 1.3], [shut, 'c2', 1.05], [fan, 'c3', 1.02, { visibility: 'private' }]]) await share(p, key, { id: one.track.id }, times, { vehicleClass: 'Senior', ...more })
const STATES = ['running', 'upcoming', 'finished'], seen = (l) => [...l.filter((c) => c.drivers), ...l.filter((c) => !c.drivers)], find = (l, c) => l.find((x) => x.leader && x.state === 'finished' && x.track.id === c.track.id && x.vehicleClass === c.vehicleClass && x.conditions === c.conditions) ?? null
async function groups(who, p) {
  await same(`${who}: the clubs, page by page, and how many`, async () => { const [is, all] = await Promise.all([walk(p, 'more/clubs/page', ''), p.ask('social/clubs')]); return [[is.items, is.total], [all, all.length]] })
  await same(`${who}: those by a name; one's own`, async () => { const [is, mine, all] = await Promise.all([walk(p, 'more/clubs/page', run), p.ask('more/clubs/mine'), p.ask('social/clubs')]); return [[is.items, is.total, mine], [all.filter((c) => c.name.includes(run)), all.filter((c) => c.name.includes(run)).length, all.filter((c) => c.member)]] })
  await same(`${who}: a club's page, its people, their ids`, async () => {
    const [{ by, ...top }, people, ids, { people: all, boards, ...rest }] = await Promise.all([...['top', 'people', 'ids'].map((m) => p.ask(`more/clubs/${m}`, club.id)), p.ask('social/club', club.id)])
    // Who made it is said to those who are in it, and only where they see that person there (SRV-101): not across a block.
    const maker = rest.member ? all.find((u) => u.handle === name('a')) : undefined
    return [[by ?? null, top, people, ids], [maker ?? null, { ...rest, people: all.slice(0, 12), boards: boards.map(({ track: { id, name }, classes }) => ({ track: { id, name }, classes })) }, all, { club: rest, ids: all.map((u) => u.id) }]]
  })
  for (const s of STATES) await same(`${who}: the challenges, ${s}`, async () => { const [is, all] = await Promise.all([walk(p, 'more/challenges/page', s), p.ask('social/challenges')]); return [[is.state, is.items], [s, seen(all.filter((c) => c.state === s))]] })
  await same(`${who}: of the first state there is, and a few of each`, async () => {
    const [is, few, all] = await Promise.all([p.ask('more/challenges/page', null, null), p.ask('more/challenges/few'), p.ask('social/challenges')]), s = STATES.find((x) => all.some((c) => c.state === x))
    return [[is.state, is.items, few], [s, seen(all.filter((c) => c.state === s)).slice(0, 24), [2, 1, 1].flatMap((n, i) => all.filter((c) => c.state === STATES[i]).slice(0, n))]]
  })
  const all = await p.ask('social/challenges'), some = [...all.filter((c) => c.id === open.id), ...(await p.ask('social/challenges', club.id)).filter((c) => c.id === ours.id), ...STATES.flatMap((s) => all.filter((c) => c.state === s && !c.club).slice(0, 4))]
  await same(`${who}: the last one like it`, async () => { const [is, list, theirs] = await Promise.all([Promise.all(some.map((c) => p.ask('more/challenges/like', c.id))), p.ask('social/challenges'), p.ask('social/challenges', club.id)]); return [is, some.map((c) => find(c.id === ours.id ? theirs : list, c))] })
}
const set = await a.ask('community/collections/putCollection', { title: `Light ${run}`, visibility: 'public' })
for (const k of ['a00', 'a01', 'a10', 'a11', 'a12', 'a13', 'a14']) await a.ask('community/collections/collect', set.id, laps[k].id)
const shelf = (who, p) => same(`${who}: collections, as their cards are`, async () => { const [is, all] = await Promise.all([walk(p, 'community/collections/shelf', ''), p.ask('community/collections/collections')]); return [[is.items.map((s) => ({ ...s, of: Math.min(25, s.of) })), is.total], [all.map((s) => ({ ...s, items: s.items.slice(0, 4), of: s.items.length })), all.length]] })
for (const [who, p, n] of [['signed out', nobody, 5], ['a follower', fan, 6], ['its maker', a, 7]]) {
  await shelf(who, p)
  const is = (await p.ask('community/collections/shelf', run, null)).items.find((s) => s.id === set.id)
  ok(`${who}: counted as far as they may see`, is.of === n && is.items.length === 4 && JSON.stringify(is).includes(laps.a00.id) === (p === a))
}
await groups('signed out', nobody)
await groups('its maker', a)
await groups('one in it', fan)
{
  const is = (await walk(fan, 'more/challenges/page', 'running')).items.find((c) => c.id === open.id), own = (await walk(nobody, 'more/clubs/page', run)).items
  ok('a private lap leads nothing and is not counted', is.leader.author.handle === name('shut') && is.drivers === 2 && own.length === 1 && own[0].members === 4)
  ok('one to come is under that alone', !(await walk(fan, 'more/challenges/page', 'running')).items.some((c) => c.id === later.id) && (await walk(fan, 'more/challenges/page', 'upcoming')).items.some((c) => c.id === later.id))
}
for (const [m, ...args] of [['clubs/page', 7, null],  ['clubs/page', 'x'.repeat(201), null], ['clubs/page', '', 'xx'], ['clubs/page', '', btoa('[-1]')], ['challenges/page', 'soon', null], ['challenges/page', 'toString', null], ['challenges/page', null, btoa('["a"]')]]) ok(`refused: ${m} ${JSON.stringify(args).slice(0, 30)}`, await fan.fails('invalid', `more/${m}`, ...args))
for (const args of [[7, null], ['x'.repeat(201), null], ['', 'xx'], ['', btoa('[-1]')]]) ok(`refused: shelf ${JSON.stringify(args).slice(0, 30)}`, await fan.fails('invalid', 'community/collections/shelf', ...args))
for (const m of ['clubs/top', 'clubs/people', 'clubs/ids', 'challenges/like']) ok(`none of that name: ${m}`, await fan.fails('not-found', `more/${m}`, 'nowhere') && await fan.fails('not-found', `more/${m}`, { a: 1 }))

// ---- whom one blocked, and who blocked: in no page, no count, no search
await a.ask('social/block', name('shut'), true)
await share(shut, 'z', { id: one.track.id }, 1)
for (const [who, p, them] of [['who was blocked', shut, 'a'], ['who blocked', a, 'shut']]) {
  await finds(who, p)
  await most(who, p)
  await shelf(who, p)
  const got = JSON.stringify([await p.ask('more/boards/found', run), await p.ask('more/boards/people', run), await p.ask('more/boards/drivers', run), await p.ask('more/boards/regulars', one.track.id), await p.ask('community/collections/shelf', run, null)])
  await groups(who, p)
  const id = p === a ? shut.id : a.id, cards = JSON.stringify([await p.ask('more/clubs/top', club.id), await p.ask('more/clubs/people', club.id), await p.ask('more/clubs/ids', club.id), await walk(p, 'more/challenges/page', 'running'), await p.ask('more/challenges/few')])
  ok(`${who} meets the other in no club and no challenge, nor in how many there are`, !cards.includes(name(them)) && !(await p.ask('more/clubs/ids', club.id)).ids.includes(id) && (await p.ask('more/clubs/top', club.id)).members === 3 && (await walk(p, 'more/challenges/page', 'running')).items.find((c) => c.id === open.id)?.drivers === (p === a ? 1 : undefined))
  ok(`${who} finds the other nowhere`, !got.includes(name(them)) && got.includes(name('b')))
}
for (const p of [shut]) ok('nor their stories', !JSON.stringify([await p.ask('community/stories/row', name('a')), await p.ask('community/stories/row', name('b')), await p.ask('community/stories/some', [cut.id])]).includes(name('a')))
ok('nor head to head', (await shut.fails('not-found', 'more/boards/versus', name('a'), name('b'), null)) && (await shut.fails('not-found', 'more/boards/versus', name('b'), name('a'), null)))
await a.ask('social/rival', name('b'), true)
await b.ask('social/block', name('a'), true)
ok('a rival who blocked one is in the table no more', !JSON.stringify([await a.ask('more/boards/gaps'), await a.ask('more/boards/pinned')]).includes(name('b')))
for (const [path, ...args] of [['versus', name('a'), name('a'), null], ['versus', name('a'), name('fan'), 'xx'], ['versus', name('a'), name('fan'), btoa('[-1]')], ['versus', name('a'), name('fan'), btoa('["a"]')], ['found', 7], ['found', 'x'.repeat(201)], ['drivers', null], ['people', {}]]) ok(`refused: ${path} ${JSON.stringify(args).slice(0, 60)}`, await fan.fails('invalid', `more/boards/${path}`, ...args))
ok('of no track, or what is none, nobody', flat([await fan.ask('more/boards/regulars', 'nowhere'), await fan.ask('more/boards/regulars', { a: 1 })]) === '[[],[]]')
await Promise.all([[a, 'a'], [b, 'b'], [fan, 'fan'], [shut, 'shut']].map(([p, x]) => p.ask('more/account/close', name(x), true)))
done()
