// A club and two rivals as they are asked for since SRV-99 (src/clubbed.ts, src/few.ts `pairsOf`, migrations/0087_clubbed.sql), against what follows from each one's own laps, asked of them one by one: who is
// in it, where they drove, their newest laps, whom one is level with where. For readers who see all of it, some of it and little, and after everything that moves what the store counts of a club.
import { as, BASE, done, ok, sampleLap } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), WHO = ['maker', 'much', 'fan', 'shut', 'out', 'gone', 'none', 'far'], name = (x) => `clubd_${x}${run}`
const p = Object.fromEntries(await Promise.all(WHO.map(async (x) => { const a = await as(name(x)); return [x, Object.assign(a, { id: (await a.ask('social/me')).id, handle: name(x) })] }))), nobody = await as()
/** Straight into this machine's own store: whom staff shut out or hid, laps out of a file, and many laps. */
const explorer = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(explorer)).json()).result[0].uuid
const database = async (sql) => { const r = await (await fetch(`${explorer}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!r.success) throw new Error(r.errors[0].message); return r.result.at(-1).results.rows }
const CLASSES = ['Rental', 'Junior', 'Senior', 'Shifter', 'Car', 'Other'], given = await sampleLap(1), flat = (v) => JSON.stringify(v)
const share = (who, key, at, times, more) => p[who].ask('social/share', { key: `clubd-${key}-${run}`, track: at, lapTimeS: Math.round(given.trace.t.at(-1) * times * 1000) / 1000, trace: { ...given.trace, t: given.trace.t.map((t) => t * times) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })

const club = await p.maker.ask('social/makeClub', { name: `Clubbed ${run}` })
// `much` has laps before they join, the others after: what is counted comes from both sides.
const B = { name: `Clubbed ${run} b` }, A = { name: `clubbed ${run} A` }, C = { name: `Clubbed ${run} C` }, laps = {}
laps.first = await share('much', 'm1', B, 1.2)
const b = { id: laps.first.track.id }
laps.car = await share('much', 'm2', b, 1.3, { vehicleClass: 'Car' })
laps.a = await share('much', 'm3', A, 1.25)
const a = { id: laps.a.track.id }
for (const x of WHO.slice(1, 7)) await p[x].ask('social/joinClub', club.id)
laps.fan = await share('fan', 'f1', b, 1.19)
laps.fan2 = await share('fan', 'f2', a, 1.25, { vehicleClass: 'Rental' })
laps.shut = await share('shut', 's1', C, 1.1)                                     // alone at that track
const c = { id: laps.shut.track.id }
laps.shut2 = await share('shut', 's2', b, 1.15, { vehicleClass: 'Shifter' })       // alone in that class
laps.shut3 = await share('shut', 's3', b, 1.4)
laps.out = await share('out', 'o1', a, 1.05, { vehicleClass: 'Junior' })
laps.gone = await share('gone', 'g1', c, 1.02, { vehicleClass: 'Other' })
laps.secret = await share('much', 'm4', c, 1, { visibility: 'private', vehicleClass: 'Rental' })
laps.some = await share('much', 'm5', c, 1.01, { visibility: 'followers', vehicleClass: 'Car' })
laps.far = await share('far', 'x1', b, 1.12)
await p.fan.ask('social/follow', p.much.handle, true)

const all = async (r, who) => { const out = []; let at = null; do { const one = await r.ask('social/userLaps', who, at, 100); out.push(...one.items); at = one.next } while (at); return out }
const readers = [['signed out', nobody], ['its maker', p.maker], ['one with laps not for all', p.much], ['a follower', p.fan], ['one with a block', p.shut], ['somebody outside', p.far]]
/** Everything a club says, for a reader, by what each of its people has. `kept`: whose laps out of files are in the reader's own. */
async function holds(when, filed = []) {
  await Promise.all(readers.map(async ([who, r]) => {
    const [ids, people, top, whole, found] = await Promise.all([r.ask('more/clubs/ids', club.id), r.ask('more/clubs/people', club.id), r.ask('more/clubs/top', club.id), r.ask('social/club', club.id), r.ask('more/circle/lapsAt', { club: club.id })])
    const members = await database(`SELECT m.user_id, u.handle FROM club_members m JOIN users u ON u.id = m.user_id WHERE m.club_id = '${club.id}' AND m.left_at IS NULL ORDER BY m.joined_at, m.user_id`), them = [], theirs = [], ranked = []
    // Whom the reader does not see has no page, or, where they blocked them, one without laps.
    for (const [id, handle] of members) {
      const u = await r.ask('social/user', handle).catch(() => null)
      if (!u || u.blocked) continue
      them.push(u.user)
      const l = await all(r, handle)
      theirs.push(...l); ranked.push(...l.filter((x) => x.visibility === 'public' && !x.demo && !x.source))
    }
    const hidden = new Set((await database(`SELECT id FROM laps WHERE hidden_at IS NOT NULL AND author_id IN (SELECT user_id FROM club_members WHERE club_id = '${club.id}')`)).flat()), count = ranked.filter((l) => !hidden.has(l.id))
    const boards = [...new Map(count.map((l) => [l.track.id, l.track])).values()].sort((x, y) => x.name.localeCompare(y.name)).map((t) => ({ track: { id: t.id, name: t.name, country: t.country, lengthM: t.lengthM }, classes: CLASSES.filter((v) => count.some((l) => l.track.id === t.id && l.vehicleClass === v)) }))
    ok(`${when}, ${who}: who is in it, in the order they came`, flat(ids.ids) === flat(them.map((u) => u.id)) && flat(people) === flat(them) && flat(whole.people) === flat(them) && flat(top.people) === flat(them.slice(0, 12)) && whole.members === them.length)
    ok(`${when}, ${who}: where they drove, in which classes`, flat(whole.boards) === flat(boards) && flat(top.boards) === flat(boards.map((x) => ({ track: { id: x.track.id, name: x.track.name }, classes: x.classes }))))
    const want = [...new Map([...theirs, ...(r === p.much ? filed : [])].map((l) => [l.id, l.createdAt])).entries()].sort(([, x], [, y]) => y - x), is = found.posts.map((l) => [l.id, l.createdAt])
    // Of some that came in the same moment at the end of the list it does not matter which are in it.
    const last = want.length > 600 ? want[599][1] : 0, sure = want.filter(([, at]) => at > last).map(([id]) => id), may = new Set(want.map(([id]) => id)), has = new Set(is.map(([id]) => id))
    ok(`${when}, ${who}: their newest laps (${want.length})`, is.length === Math.min(600, want.length) && has.size === is.length && sure.every((id) => has.has(id)) && is.every(([id, at]) => may.has(id) && at >= last))
  }))
  const true_ = await database(`SELECT track_id, vehicle_class, COUNT(*) FROM club_members m CROSS JOIN drove d ON d.author_id = m.user_id WHERE m.club_id = '${club.id}' AND m.left_at IS NULL GROUP BY 1, 2 ORDER BY 1, 2`)
  ok(`${when}: the store counts what there is`, flat(await database(`SELECT track_id, vehicle_class, n FROM club_drove WHERE club_id = '${club.id}' ORDER BY 1, 2`)) === flat(true_))
}
await holds('at first')
ok('a private lap and one for followers are there for whom they are', await (async () => { for (const [, r] of readers) { const l = flat((await r.ask('more/circle/lapsAt', { club: club.id })).posts); if (l.includes(laps.secret.id) !== (r === p.much) || l.includes(laps.some.id) !== (r === p.much || r === p.fan)) return false } return true })())
ok('one alone at a track is all there is of it', flat((await nobody.ask('more/clubs/top', club.id)).boards.find((x) => x.track.id === c.id)?.classes) === flat(['Senior', 'Other']))

// ---- blocked either way, shut out, hidden
await p.maker.ask('social/block', p.shut.handle, true)
await p.much.ask('social/block', p.fan.handle, true)
await holds('with blocks')
ok('no track that only one drove whom the reader blocked', flat((await p.maker.ask('more/clubs/top', club.id)).boards.find((x) => x.track.id === c.id)?.classes) === flat(['Other']) && !(await p.maker.ask('more/clubs/top', club.id)).boards.find((x) => x.track.id === b.id).classes.includes('Shifter'))
await database(`UPDATE users SET banned_at = 1 WHERE id = '${p.gone.id}'`)
await database(`UPDATE laps SET hidden_at = 1 WHERE id = '${laps.car.id}'`)
ok('nor one that only one drove who is shut out', !(await p.maker.ask('more/clubs/top', club.id)).boards.some((x) => x.track.id === c.id))
// A lap of somebody shut out takes a place and is left out of the answer (dress.ts), so with fewer than 600 nothing is seen of it.
await holds('with one shut out and a lap hidden')
await database(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('block', '${p.maker.id}', '${p.gone.id}', 1)`)
await holds('with one who is shut out and blocked besides')

// ---- what moves the counts: a lap turned, taken away, somebody who leaves, comes back, closes their account
await p.maker.ask('social/block', p.shut.handle, false)
await p.much.ask('social/block', p.fan.handle, false)
await p.much.ask('social/setVisibility', laps.a.id, 'private')
await p.much.ask('social/setVisibility', laps.secret.id, 'public')
await p.fan.ask('social/remove', laps.fan2.id)
await p.shut.ask('social/joinClub', club.id, false)
await holds('after laps were turned and taken away, and one left')
await share('shut', 's4', a, 1.3, { vehicleClass: 'Other' })
await p.shut.ask('social/joinClub', club.id, true)
await p.out.ask('social/removeAll')
await holds('after they drove elsewhere and came back')
await database(`DELETE FROM users WHERE id = '${p.gone.id}'`)
await holds('after an account was closed')

// ---- more laps than are answered: some that are not everybody's among them, some of one moment, and some out of a file
const cols = (await database(`SELECT name FROM pragma_table_info('laps')`)).flat(), N = 420
const many = async (who, lap, k, what) => {
  const id = `'clubd-${who}${k}-${run}-' || value`, set = { id, author_id: `'${p[who].id}'`, likes: 0, comments: 0, saves: 0, hidden_at: 'NULL', ...what }
  await database(`INSERT INTO laps (${cols.join()}) SELECT ${cols.map((x) => set[x] ?? `l.${x}`).join()} FROM laps l, json_each('[${Array.from({ length: k === 'k' ? 5 : N }, (_, i) => i).join()}]') WHERE l.id = '${lap.id}'`)
  const data = (await database(`SELECT name FROM pragma_table_info('lap_data')`)).flat()
  await database(`INSERT INTO lap_data (${data.join()}) SELECT ${data.map((x) => (x === 'lap_id' ? 'n.id' : `d.${x}`)).join()} FROM laps n, lap_data d WHERE d.lap_id = '${lap.id}' AND n.id LIKE 'clubd-${who}${k}-${run}-%'`)
}
await many('much', laps.first, 'n', { created_at: 'l.created_at - 1000 * (value / 3)', visibility: `CASE value % 5 WHEN 1 THEN 'private' WHEN 2 THEN 'followers' ELSE 'public' END` })
await many('fan', laps.fan, 'n', { created_at: 'l.created_at - 1700 * (value / 40)', visibility: `CASE value % 7 WHEN 1 THEN 'private' ELSE 'public' END` })
await many('much', laps.first, 'k', { created_at: 'l.created_at - 100 * value', kept_by: `'${p.much.id}'`, said_by: `'{"id":"x","handle":"x","name":"X","avatarSeed":1}'` })
const filed = (await database(`SELECT id, created_at FROM laps WHERE kept_by = '${p.much.id}'`)).map(([id, createdAt]) => ({ id, createdAt }))
await holds('of many laps', filed)
await p.maker.ask('social/block', p.fan.handle, true)
await holds('of many laps, with a block', filed)                                 // whose laps are not theirs to see take no place in it
await p.maker.ask('social/block', p.fan.handle, false)
await database(`UPDATE clubs SET hidden_at = 1 WHERE id = '${club.id}'`)
ok('a club hidden by staff: no laps of it, but the reader’s own out of files', !(await nobody.ask('more/circle/lapsAt', { club: club.id })).posts.length && !(await p.maker.ask('more/circle/lapsAt', { club: club.id })).posts.length && (await p.much.ask('more/circle/lapsAt', { club: club.id })).posts.length === filed.length && await nobody.fails('not-found', 'more/clubs/top', club.id))
await database(`UPDATE clubs SET hidden_at = NULL WHERE id = '${club.id}'`)

// ---- two drivers side by side, by the laps of both
await share('far', 'x2', a, 1.21, { vehicleClass: 'Car' })
await share('far', 'x3', c, 1.21, { vehicleClass: 'Rental' })
await share('fan', 'f3', c, 1.23, { vehicleClass: 'Senior' })
await share('fan', 'f4', c, 1.22, { vehicleClass: 'Shifter' })
for (const x of ['much', 'fan', 'shut', 'none']) await p.far.ask('social/rival', p[x].handle, true)
const quick = (l) => [...l].sort((x, y) => x.lapTimeS - y.lapTimeS || x.createdAt - y.createdAt || (x.id < y.id ? -1 : 1))[0]
async function sides(when) {
  const gaps = await p.far.ask('more/boards/gaps'), first = await p.far.ask('more/boards/pinned'), own = (await all(p.far, p.far.handle)).filter((l) => l.visibility === 'public'), want = []
  for (const x of ['much', 'fan', 'shut', 'none']) {
    const u = await p.far.ask('social/user', p[x].handle)
    const l = u.blocked ? [] : (await all(p.far, p[x].handle)).filter((k) => k.visibility === 'public' && k.id !== laps.car.id), tracks = [...new Map(own.filter((o) => l.some((k) => k.track.id === o.track.id)).map((o) => [o.track.id, o.track])).values()].sort((s, t) => s.name.localeCompare(t.name)), side = (k) => [k.id, k.vehicleClass, k.lapTimeS]
    want.push([u.user.id, tracks.flatMap((t) => { const o = own.filter((k) => k.track.id === t.id), k = l.filter((z) => z.track.id === t.id), both = CLASSES.filter((v) => o.some((z) => z.vehicleClass === v) && k.some((z) => z.vehicleClass === v)); return both.length ? both.map((v) => [t.id, v, side(quick(o.filter((z) => z.vehicleClass === v))), side(quick(k.filter((z) => z.vehicleClass === v)))]) : [[t.id, null, side(quick(o)), side(quick(k))]] })])
  }
  const said = (g) => g.map((v) => [v.b.user.id, v.tracks.map((t) => [t.track.id, t.vehicleClass, ...[t.a, t.b].map((k) => [k.id, k.vehicleClass, k.lapTimeS])])]), known = want.filter(([id]) => gaps.some((g) => g.b.user.id === id))
  ok(`${when}: rivals, by class or else by the best of any, by the track's name`, flat(said(gaps)) === flat(known) && gaps.length === (when.includes('blocked') ? 3 : 4) && known.some(([, t]) => t.some((z) => z[1] === null)) && known.some(([, t]) => t.some((z) => z[1] !== null)))
  ok(`${when}: and the first of each`, flat(said(first)) === flat(known.map(([id, t]) => [id, t.slice(0, 1)])))
}
await sides('two drivers')
await p.far.ask('social/block', p.fan.handle, true)
await sides('one of them blocked')
const beside = await p.far.ask('more/boards/versus', p.far.handle, p.fan.handle, null)
ok('beside whom one blocked nothing is said of their laps', beside.total === 0 && !beside.items.length && (await p.none.ask('more/boards/versus', p.far.handle, p.fan.handle, null)).total > 0)

await p.maker.ask('social/closeClub', club.id)
ok('a closed club leaves nothing behind', !(await database(`SELECT 1 FROM club_drove WHERE club_id = '${club.id}'`)).length)
await Promise.all(['much', 'fan', 'shut', 'far'].map((x) => p[x].ask('social/removeAll')))
done()
