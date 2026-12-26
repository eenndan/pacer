// The short answers of boards (SRV-70, `more/boards`) against the long ones they stand in for: Home's records and rivals, the closest records, the first two of a leaderboard.
import { as, done, ok } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), [a, b] = await Promise.all(['a', 'b'].map((x) => as(`boards_${x}${run}`))), nobody = await as()
const same = (what, x, y) => { const is = JSON.stringify(x) === JSON.stringify(y); ok(what, is); if (!is) console.log('     is ', JSON.stringify(x)?.slice(0, 600), '\n     not', JSON.stringify(y)?.slice(0, 600)) }
const records = await nobody.ask('social/records'), home = records.at(-1).track.id
await a.ask('social/updateMe', { name: 'Ann', handle: `boards_a${run}`, homeTrackId: home })
const driver = records[0].author.handle, other = records.map((r) => r.author.handle).find((h) => h !== driver)
const ids = (all) => all.map((p) => p.id), check = async (who, p, at) => {
  const all = await p.ask('social/records'), first = at ? [...all].sort((x, y) => +(y.track.id === at) - +(x.track.id === at)) : all
  same(`${who}: the records of Home are the first five`, await p.ask('more/boards/front'), first.slice(0, 5))
  const book = await p.ask('social/recordBook'), near = book.flatMap((t) => t.classes.flatMap((r) => (r.marginS >= 0.15 ? [{ track: t.track.id, vehicleClass: r.vehicleClass, marginS: r.marginS }] : []))).sort((x, y) => x.marginS - y.marginS), is = await p.ask('more/boards/close')
  ok(`${who}: the closest records`, is.length === Math.min(7, near.length) && is.every((r, i) => r.marginS === near[i].marginS && near.some((n) => n.track === r.track && n.vehicleClass === r.vehicleClass && n.marginS === r.marginS)))
  const t = book[0].track.id, vehicleClass = book[0].classes[0].vehicleClass
  same(`${who}: the first two of a leaderboard`, (await p.ask('more/boards/top', t, { vehicleClass })).filter((e) => !e.post.mine), (await p.ask('social/leaderboard', t, { vehicleClass })).filter((e) => !e.post.mine).slice(0, 2))
  const facts = (l) => l.map((x) => ({ ...x, record: x.record && { ...x.record, trace: 0 } })); same(`${who}: every track`, facts(await p.ask('more/boards/pages')), facts(await p.ask('social/trackPages')))
}
await check('signed out', nobody); await check('signed in', a, home)
await b.ask('social/block', driver, true); await check('with a record holder blocked', b)
const given = (await a.ask('social/feed')).items.find((p) => !p.trace.logger)
const mine = await a.ask('social/share', { key: `boards-${run}`, track: { id: given.track.id }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: given.vehicleClass, conditions: 'Dry', caption: '', visibility: 'private' })
same('where one has been, a private lap too, and nobody else', [await a.ask('more/boards/mine'), await b.ask('more/boards/mine'), await nobody.ask('more/boards/mine')], [[{ id: given.track.id }], [], []])
await a.ask('social/setVisibility', mine.id, 'public')
for (const h of [driver, other]) await a.ask('social/rival', h, true)
const short = (all) => all.slice(0, 4).map((v) => [v.a.user.id, v.b.user.id, v.tracks.slice(0, 1).map((t) => [t.track.id, t.vehicleClass, t.a.id, t.b.id])])
same('rivals: whom, and the first track they share', short(await a.ask('more/boards/pinned')), short(await a.ask('social/rivals')))
ok('without their traces', !JSON.stringify(await a.ask('more/boards/pinned')).includes('"trace"') && !(await nobody.ask('more/boards/pinned')).length)
await Promise.all([a.ask('more/account/close', `boards_a${run}`), b.ask('more/account/close', `boards_b${run}`)])
done()
