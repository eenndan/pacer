// As much of a long answer as a page shows (SRV-81) against the whole it is of: head to head by pages, what is found, the drivers alone, rivals as a table, who drives there most. For somebody
// signed out, for whom a lap is not (private, for followers, of whom one blocked), and for whom it is.
import { as, done, ok, sampleLap } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), name = (x) => `light_${x}${run}`, [a, b, fan, shut] = await Promise.all(['a', 'b', 'fan', 'shut'].map((x) => as(name(x)))), nobody = await as()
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
for (const [who, p] of [['signed out', nobody], ['a follower', fan], ['the other', b], ['their own', a]]) {
  await versus(`${who}, two laps that do not rank`, p)
  const is = await walk(p, 'more/boards/versus', name('a'), name('b')), text = JSON.stringify(is)
  ok(`${who}: neither is on a page or in the count`, is.total === 16 && !text.includes(laps.a00.id) && !text.includes(laps.a01.id) && is.won[0] + is.won[1] <= 12)
}

// ---- rivals, as a table and the first of it
for (const x of ['b', 'fan']) await a.ask('social/rival', name(x), true)
const side = ({ id, vehicleClass, lapTimeS, levelS, openMs }) => ({ id, vehicleClass, lapTimeS, ...(levelS ? { levelS } : {}), ...(openMs ? { openMs } : {}) })
const table = (l) => l.map((v) => ({ a: { user: v.a.user }, b: { user: v.b.user }, tracks: v.tracks.map((t) => ({ track: { id: t.track.id, name: t.track.name }, vehicleClass: t.vehicleClass, a: side(t.a), b: side(t.b) })) }))
await same('the rivals', async () => [await a.ask('more/boards/gaps'), table(await a.ask('social/rivals'))])
await same('and the first of them for Home', async () => [await a.ask('more/boards/pinned'), table(await a.ask('social/rivals')).map((v) => ({ ...v, tracks: v.tracks.slice(0, 1) }))])
ok('nobody else is told them', flat([await nobody.ask('more/boards/gaps'), await b.ask('more/boards/gaps')]) === '[[],[]]')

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

// ---- whom one blocked, and who blocked: in no page, no count, no search
await a.ask('social/block', name('shut'), true)
await share(shut, 'z', { id: one.track.id }, 1)
for (const [who, p, them] of [['who was blocked', shut, 'a'], ['who blocked', a, 'shut']]) {
  await finds(who, p)
  await most(who, p)
  const got = JSON.stringify([await p.ask('more/boards/found', run), await p.ask('more/boards/people', run), await p.ask('more/boards/drivers', run), await p.ask('more/boards/regulars', one.track.id)])
  ok(`${who} finds the other nowhere`, !got.includes(name(them)) && got.includes(name('b')))
}
ok('nor head to head', (await shut.fails('not-found', 'more/boards/versus', name('a'), name('b'), null)) && (await shut.fails('not-found', 'more/boards/versus', name('b'), name('a'), null)))
await a.ask('social/rival', name('b'), true)
await b.ask('social/block', name('a'), true)
ok('a rival who blocked one is in the table no more', !JSON.stringify([await a.ask('more/boards/gaps'), await a.ask('more/boards/pinned')]).includes(name('b')))
for (const [path, ...args] of [['versus', name('a'), name('a'), null], ['versus', name('a'), name('fan'), 'xx'], ['versus', name('a'), name('fan'), btoa('[-1]')], ['versus', name('a'), name('fan'), btoa('["a"]')], ['found', 7], ['found', 'x'.repeat(201)], ['drivers', null], ['people', {}]]) ok(`refused: ${path} ${JSON.stringify(args).slice(0, 60)}`, await fan.fails('invalid', `more/boards/${path}`, ...args))
ok('of no track, or what is none, nobody', flat([await fan.ask('more/boards/regulars', 'nowhere'), await fan.ask('more/boards/regulars', { a: 1 })]) === '[[],[]]')
await Promise.all([[a, 'a'], [b, 'b'], [fan, 'fan'], [shut, 'shut']].map(([p, x]) => p.ask('more/account/close', name(x))))
done()
