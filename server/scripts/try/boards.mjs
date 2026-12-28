// The short answers of boards (SRV-70, `more/boards`) against the long ones they stand in for: Home's records and rivals, the closest records, the first two of a leaderboard.
import { as, done, ok, sampleLap } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), [a, b] = await Promise.all(['a', 'b'].map((x) => as(`boards_${x}${run}`))), nobody = await as()
const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y)
/** `two`: the short answer and what it is to be out of the long one, asked together. Other parts write meanwhile: what is really another stays so, however often it is asked for. */
async function same(what, two) {
  let x, y
  for (let n = 0; n < 6; n++) { [x, y] = await two(); if (eq(x, y)) return ok(what, true); await new Promise((r) => setTimeout(r, 300 * n)) }
  ok(what, false); console.log('     is ', JSON.stringify(x)?.slice(0, 600), '\n     not', JSON.stringify(y)?.slice(0, 600))
}
const records = await nobody.ask('social/records'), home = records.at(-1).track.id
await a.ask('social/updateMe', { name: 'Ann', handle: `boards_a${run}`, homeTrackId: home })
const driver = records[0].author.handle, other = records.map((r) => r.author.handle).find((h) => h !== driver)
const check = async (who, p, at) => {
  const pair = (short, long, of, is = (v) => v) => async () => { const [x, y] = await Promise.all([p.ask(...short), p.ask(...long)]); return [is(x), of(y)] }
  await same(`${who}: the records of Home are the first five`, pair(['more/boards/front'], ['social/records'], (all) => (at ? [...all].sort((x, y) => +(y.track.id === at) - +(x.track.id === at)) : all).slice(0, 5)))
  // Of equal margins either may come first: by name, then.
  const order = (l) => [...l].sort((x, y) => x.marginS - y.marginS || (x.track + x.vehicleClass < y.track + y.vehicleClass ? -1 : 1)), facts3 = (r) => [r.marginS, r.track, r.vehicleClass]
  await same(`${who}: the closest records`, async () => {
    const [is, book] = await Promise.all([p.ask('more/boards/close'), p.ask('social/recordBook')]), near = order(book.flatMap((t) => t.classes.flatMap((r) => (r.marginS >= 0.15 ? [{ track: t.track.id, vehicleClass: r.vehicleClass, marginS: r.marginS }] : [])))), last = near[6]?.marginS ?? Infinity
    return [[is.map((r) => r.marginS), is.filter((r) => r.marginS < last).length, order(is).filter((r) => r.marginS < last).map(facts3)], [near.slice(0, 7).map((r) => r.marginS), near.filter((r) => r.marginS < last).length, near.filter((r) => r.marginS < last).map(facts3)]]
  })
  const t = records[0].track.id, vehicleClass = records[0].vehicleClass, others = (l) => l.filter((e) => !e.post.mine)
  await same(`${who}: the first two of a leaderboard`, pair(['more/boards/top', t, { vehicleClass }], ['social/leaderboard', t, { vehicleClass }], (l) => others(l).slice(0, 2), others))
  const facts = (l) => l.map((x) => ({ ...x, record: x.record && { ...x.record, trace: undefined } })); await same(`${who}: every track`, pair(['more/boards/pages'], ['social/trackPages'], facts, facts))
}
await check('signed out', nobody); await check('signed in', a, home)
await b.ask('social/block', driver, true); await check('with a record holder blocked', b)
const given = await sampleLap(1)      // not the newest of the feed: that may be another part's, on a track it counts the laps of
const mine = await a.ask('social/share', { key: `boards-${run}`, track: { id: given.track.id }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: given.vehicleClass, conditions: 'Dry', caption: '', visibility: 'private' })
ok('where one has been, a private lap too, and nobody else', eq([await a.ask('more/boards/mine'), await b.ask('more/boards/mine'), await nobody.ask('more/boards/mine')], [[{ id: given.track.id }], [], []]))
await a.ask('social/setVisibility', mine.id, 'public')
for (const h of [driver, other]) await a.ask('social/rival', h, true)
const short = (all) => all.slice(0, 4).map((v) => [v.a.user.id, v.b.user.id, v.tracks.slice(0, 1).map((t) => [t.track.id, t.vehicleClass, t.a.id, t.b.id])])
await same('rivals: whom, and the first track they share', async () => (await Promise.all([a.ask('more/boards/pinned'), a.ask('social/rivals')])).map(short))
ok('without their traces', !JSON.stringify(await a.ask('more/boards/pinned')).includes('"trace"') && !(await nobody.ask('more/boards/pinned')).length)
await Promise.all([a.ask('more/account/close', `boards_a${run}`, true), b.ask('more/account/close', `boards_b${run}`, true)])
done()
