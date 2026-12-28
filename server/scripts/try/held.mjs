// The record book the store keeps (SRV-70, migrations/0071_held.sql) against the laps there are: laps come, go, are closed, opened and put into another class by chance and behind the
// server's back, and whatever the book still says has to be so. Then the answers, for somebody who sees everybody and somebody who does not.
import { BASE, as, cron, done, ok, sampleDrive } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, run = Date.now().toString(36).slice(-6), DAY = 864e5
const db = async (sql) => { const a = await (await fetch(`${at}/${(await (await fetch(at)).json()).result[0].uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`); return a.result.at(-1).results.rows }
let seed = 7
const any = (n) => { seed = (seed * 48271) % 2147483647; return seed % n }
const people = await Promise.all(['a', 'b', 'c', 'd', 'e'].map(async (x) => { const p = await as(`held_${x}${run}`); return Object.assign(p, { me: await p.ask('social/me') }) })), [a, b] = people, nobody = await as()
const track = `held-${run}`, other = `held-${run}-2`, CLS = ['Senior', 'Junior']
for (const id of [track, other]) await db(`INSERT INTO tracks (id, name, name_key, length_m, outline, added_at, sample) SELECT '${id}', '${id}', '${id}', length_m, outline, 0, 1 FROM tracks LIMIT 1`)

/** The book out of the laps themselves; `not`: whose are left out. */
const RANKS = "visibility = 'public' AND gone_at IS NULL AND kept_by IS NULL AND demo = 0 AND hidden_at IS NULL"
async function book(t, not = []) {
  const laps = (await db(`SELECT id, author_id, lap_time_s, created_at, vehicle_class FROM laps WHERE track_id = '${t}' AND ${RANKS} ORDER BY created_at, id`)).filter((l) => !not.includes(l[1])), out = {}
  for (const v of CLS) {
    const all = laps.filter((l) => l[4] === v), steps = []
    for (const l of all) if (!steps.length || l[2] < steps.at(-1)[2]) steps.push(l)
    const top = steps.at(-1), rest = all.filter((l) => top && l[1] !== top[1]).sort((x, y) => x[2] - y[2] || x[3] - y[3] || (x[0] < y[0] ? -1 : 1))
    if (top) out[v] = { steps: steps.map((l) => l[0]), second: rest[0]?.[0] ?? null, level: all.filter((l) => l[2] === top[2]).length - 1 }
  }
  return out
}
const kept = async (t) => Object.fromEntries((await db(`SELECT vehicle_class, steps, second, level, lap_id, best_s FROM held WHERE track_id = '${t}'`)).map(([v, steps, second, level, top, best]) => [v, steps === null ? null : { steps: JSON.parse(steps).map((s) => s[0]), second: second && JSON.parse(second)[0], level, top, best }]))
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
/** What is kept and not said to be old is so; `all`: and nothing is old or missing. */
async function right(all) {
  for (const t of [track, other]) {
    const is = await kept(t), has = await book(t)
    for (const v of CLS) { const k = is[v]; if (k ? !same({ steps: k.steps, second: k.second, level: k.level }, has[v]) || k.top !== k.steps.at(-1) : (all || k === undefined) && has[v]) { console.log('    ', t, v, JSON.stringify(k), JSON.stringify(has[v])); return false } }
  }
  // Who holds how many (SRV-99, migrations/0088_order.sql): Explore has it from there.
  const wrong = await odd()
  if (wrong.length) { console.log('     records held', JSON.stringify(wrong)); return false }
  return true
}
const odd = () => db('SELECT author_id, SUM(n) FROM (SELECT author_id, COUNT(*) AS n FROM held WHERE steps IS NOT NULL GROUP BY author_id UNION ALL SELECT author_id, -n FROM holders) GROUP BY author_id HAVING SUM(n) <> 0 UNION ALL SELECT author_id, n FROM holders WHERE n < 1')
let n = 0, good = true
const ids = [], now = Date.now()
for (let round = 0; round < 12 && good; round++) {
  for (let i = 0; i < 12 && good; i++) {
    const what = ids.length < 6 ? 0 : any(8), id = ids[any(ids.length || 1)]
    // Few times and few moments, so that some are level and some are put before others.
    if (what < 3) { const x = `held-${run}-${++n}`; ids.push(x); await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) VALUES ('${x}', '${people[any(5)].me.id}', '${track}', ${50 + any(14) / 10}, ${now - any(40) * DAY}, '${CLS[any(2)]}', 'Dry', '${['public', 'public', 'public', 'private'][any(4)]}', '[20,20,20]'); INSERT INTO lap_data (lap_id, trace) SELECT '${x}', trace FROM lap_data LIMIT 1`) }
    else if (what === 3) { ids.splice(ids.indexOf(id), 1); await db(`DELETE FROM laps WHERE id = '${id}'`) }
    else await db(`UPDATE laps SET ${what === 4 ? `visibility = CASE visibility WHEN 'public' THEN 'private' ELSE 'public' END` : what === 5 ? `vehicle_class = '${CLS[any(2)]}'` : what === 6 ? 'hidden_at = CASE WHEN hidden_at IS NULL THEN 1 END' : `track_id = CASE track_id WHEN '${track}' THEN '${other}' ELSE '${track}' END`} WHERE id = '${id}'`)
    good = await right(false)
  }
  if (good && round % 3 === 2) { await cron(); good = await right(true) }
}
ok('after each of 144 changes by chance what the book says is so, and the sweep fills in the rest', good)

const answers = async (p, not) => {
  let all = true
  for (const t of [track, other]) {
    const has = await book(t, not), said = (await p.ask('social/recordBook', t))[0]?.classes ?? [], is = Object.fromEntries(said.map((r) => [r.vehicleClass, [r.history.map((h) => h.lap.id).reverse(), r.second?.id ?? null]]))
    const by = new Map((await db(`SELECT id, author_id FROM laps WHERE track_id = '${t}'`)))
    for (const v of CLS) if (!same(is[v], has[v] && [has[v].steps, by.get(has[v].second) ?? null])) { all = false; console.log('    ', v, JSON.stringify(is[v]), JSON.stringify(has[v])) }
  }
  return all
}
ok('the record book out of it, signed out', await answers(nobody, []))
await a.ask('social/block', `held_b${run}`, true)
ok('for one who blocked a driver, and for that driver', await answers(a, [b.me.id]) && await answers(b, [a.me.id]) && await answers(nobody, []))
// What each lap says of itself: the record when it came, and by how much.
const honours = async (p, not) => { const laps = (await p.ask('social/trackLaps', track, null, 50)).items, has = await book(track, not); return laps.length > 5 && laps.filter((l) => l.visibility === 'public' && !not.includes(l.author.id)).every((l) => (l.honour?.kind === 'record') === !!has[l.vehicleClass]?.steps.includes(l.id)) }
ok('and each lap that ever held one says so', await honours(nobody, []) && await honours(a, [b.me.id]))
// By pace among a few, with one board after another not worked out: its slower laps once filled the first page, and what other boards have between them was left out.
const byPace = async (filters) => { const out = []; for (let at = null; ;) { const p = await d.ask('social/feed', at, { sort: 'pace', ...filters }); out.push(...p.items); if (!(at = p.next)) return out } }
const d = people[3], few = people.filter((p) => p !== d).map((p) => p.me.id)
for (let i = 0; i < 80; i++) { const x = `held-${run}-more-${i}`; await db(`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, sectors) VALUES ('${x}', '${few[any(4)]}', '${[track, other][any(2)]}', ${52 + any(300) / 100}, ${now - any(40) * DAY}, '${CLS[any(2)]}', 'Dry', 'public', '[20,20,20]'); INSERT INTO lap_data (lap_id, trace) SELECT '${x}', trace FROM lap_data LIMIT 1`) }
await cron()
for (const p of people) if (p !== d) await d.ask('social/follow', p.me.handle, true)
const facts = (l) => l.map((p) => [p.id, p.offRecord]), its = facts((await byPace({})).filter((p) => few.includes(p.author.id)))
let paced = its.length > 60
for (const [t, v] of [track, other].flatMap((x) => CLS.map((y) => [x, y]))) { await db(`UPDATE held SET steps = NULL WHERE track_id = '${t}' AND vehicle_class = '${v}'`); const is = facts(await byPace({ scope: 'following' })), odd = its.findIndex((x, i) => !same(x, is[i])); if (odd >= 0 || is.length !== its.length) { paced = false; console.log('    ', t, v, is.length, its.length, odd, JSON.stringify(is.slice(odd, odd + 3)), JSON.stringify(its.slice(odd, odd + 3))) } await cron() }
ok('by pace among a few: every lap once and in order, whichever board is not worked out', paced)
// Through the server it is right at once, not with the next sweep.
const given = await sampleDrive(), share = (p, name, key) => p.ask('social/share', { key: `held-${run}-${key}`, track: { name }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
const mine = await share(a, `Held ${run}`, 'x'), now_ = async () => (await db(`SELECT steps IS NOT NULL, lap_id, second_by FROM held WHERE track_id = '${mine.track.id}'`))
const one = await now_(), theirs = await share(people[2], `Held ${run}`, 'y'), two = await now_()
await a.ask('social/remove', mine.id)
const three = await now_()
await people[2].ask('social/remove', theirs.id)
ok('shared, shared again and removed: the book follows at once', same([one, two, three, await now_()], [[[1, mine.id, null]], [[1, mine.id, people[2].me.id]], [[1, theirs.id, null]], []]))
await db(`DELETE FROM laps WHERE track_id IN ('${track}', '${other}'); DELETE FROM tracks WHERE id IN ('${track}', '${other}')`)
// A board that comes already worked out, and goes: the server writes none so, but whoever mends the book by hand does.
await db(`INSERT INTO held (track_id, vehicle_class, lap_id, author_id, best_s, at, steps) VALUES ('held-${run}-x', 'Senior', 'x', '${a.me.id}', 1, 0, '[]'), ('held-${run}-x', 'Junior', 'x', '${a.me.id}', 1, 0, '[]')`)
const two_ = (await db(`SELECT n FROM holders WHERE author_id = '${a.me.id}'`))[0]?.[0]
await db(`DELETE FROM held WHERE track_id = 'held-${run}-x' AND vehicle_class = 'Junior'`)
const one_ = (await db(`SELECT n FROM holders WHERE author_id = '${a.me.id}'`))[0]?.[0]
await db(`DELETE FROM held WHERE track_id = 'held-${run}-x'`)
ok('how many each holds: counted with two boards that come, with one that goes, and with the tracks that went', two_ === 2 && one_ === 1 && !(await odd()).length)
// Put wrong by hand: the clean-up counts them once a day.
await db(`INSERT INTO holders VALUES ('${a.me.id}', 7), ('nobody-${run}', 1) ON CONFLICT DO UPDATE SET n = 9; DELETE FROM upkeep WHERE k = 'holders'`)
await cron()
ok('and what is wrong is put right by the clean-up', !(await odd()).length)
ok('and nothing is kept of a track that is gone', !(await db(`SELECT 1 FROM held WHERE track_id IN ('${track}', '${other}')`)).length)
await Promise.all(people.map((p, i) => p.ask('more/account/close', `held_${'abcde'[i]}${run}`, true)))
done()
