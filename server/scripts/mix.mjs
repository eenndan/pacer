// What gives way first when many are here at once (SRV-99): people of a full store (scripts/many.mjs --city), each on a visit of ten pages, asking what the pages ask, as often and side by side (taken off a
// browser, web/scripts/online/visit.mjs). D1 answers one question at a time, so the database is full when its time is: said is what of it each question takes, and what a visit takes in all.
//   PACER_SERVER=http://127.0.0.1:<port> node scripts/mix.mjs [people at once, 20] [seconds, 40] [ms between two pages, 1000]
import { as } from './client.mjs'

if (!process.env.PACER_SERVER) { console.error('Say which server: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }
const [many = 20, seconds = 40, rest = 1000] = process.argv.slice(2).map(Number), S = (m, ...a) => [`social/${m}`, ...a], C = (m, ...a) => [`community/${m}`, ...a], M = (m, ...a) => [`more/${m}`, ...a], times = (n, f) => Array.from({ length: n }, (_, i) => f(i))
/** The first are known to many, as in the store: the tracks and drivers people look at are the ones others look at. */
const low = (n) => 1 + Math.floor(n * Math.random() ** 3), CLASSES = ['Rental', 'Junior', 'Senior', 'Shifter', 'Car', 'Other'], one = (a) => a[Math.floor(Math.random() * a.length)]
const every = [S('me'), S('unread'), S('activity', null), C('messages/unreadThreads')], tele = (n, k) => times(n, () => M('circle/telemetries', times(k, () => `many-${low(200000)}`))), best = () => times(4, () => M('circle/lapsAt', { track: `many-${low(1500)}`, vehicleClass: one(CLASSES), best: 30 }))
const ago = times(30, (i) => new Date().setUTCHours(0, 0, 0, 0) - i * 864e5), VISIT = {
  Home: ({ handle, lap, track, marks }) => [...every, S('feed', null, { video: false, sort: 'newest', scope: 'everyone' }), M('circle/known', { ties: marks.ties ?? '', own: marks.own ?? '' }), M('circle/known', { fresh: marks.fresh ?? '' }), C('stories/rings'), M('kept/since', null), S('learnFrom'), S('explore'), M('challenges/few'), M('circle/lapsAt', { boards: 8 }), S('post', lap),
    C('places/gistAt', lap), S('myLaps', track), S('recordBook', track), C('days/dayNear', ago), C('duels/duels'), C('analyses/analyses', {}, null), M('circle/lapsOf', times(6, () => `many-${low(200000)}`)), S('track', track), M('circle/telemetries', [lap]), M('circle/badges', handle), C('puzzle/puzzle')],
  Explore: ({ handle }) => [...every, S('feed', null, {}), C('reviews/helped', handle), C('analyses/analyses', { handle }), ...best(), C('collections/shelf', '', null), ...tele(6, 14)],
  Records: () => [...every, M('boards/records', null, null)],
  Tracks: () => [...every, M('boards/tracks', '', null)],
  Track: ({ popular: t, cls }) => [...every, S('track', t), M('boards/regulars', t), M('clubs/at', t), S('recordBook', t), S('myLaps', t, { ranked: true, limit: 1 }), C('days/dayNear', ago, t), M('circle/lapsOf', times(6, () => `many-${low(200000)}`)), M('boards/board', t, { vehicleClass: cls }, null)],
  Lap: ({ lap, track, cls, driver }) => [...every, S('post', lap), C('places/gistAt', lap), S('track', track), S('recordBook', track), S('myLaps', track), S('challengesOf', lap), C('places/placeReactions', lap), S('user', driver), M('boards/near', track, { vehicleClass: cls }, { first: 1 }), M('boards/near', track, { vehicleClass: cls, conditions: 'Dry' }, { first: 2 }), S('userLaps', driver, null, 24, { trackId: track }), S('telemetry', lap), ...tele(2, 1), S('userLaps', driver), S('learnFrom', lap), C('analyses/analyses', { lapId: lap })],
  Driver: ({ handle, driver }) => [...every, S('userFront', driver), S('user', driver), C('stories/rings'), S('versus', handle, driver), S('userLaps', driver, null, 30, {}), M('circle/lapsAt', { handle: driver }), C('analyses/analyses', { handle: driver }), C('stories/highlights', driver), M('circle/badges', driver), C('reviews/helped', driver), ...best(), ...tele(7, 12)],
  Activity: ({ lap }) => [...every, S('learnFrom'), S('explore'), S('like', lap, true)],
  Messages: ({ marks }) => [...every, C('messages/threads', null), M('circle/known', { people: marks.people ?? '' })],
  Search: () => [...every, M('boards/found', one([...'abcdefgh'])), M('boards/people', one(['dr', 'driver a', 'va']))],
  Club: () => { const c = `many-club-${low(1000)}`; return [...every, M('clubs/top', c), M('circle/lapsAt', { club: c }), S('challenges', c)] },
  Me: ({ handle }) => [...every, S('userFront', handle), S('user', handle), C('stories/rings'), S('userLaps', handle, null, 30, {}), C('analyses/analyses', { handle }), M('circle/badges', handle), S('learnFrom'), M('clubs/mine'), ...best()],
}
const said = new Map(), end = { at: Infinity }
let visits = 0, all = 0
async function ask(p, [path, ...a]) {
  const t = performance.now(), r = await p.who.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-lines': '1' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) }), text = await r.text(), ms = performance.now() - t
  if (performance.now() > end.at) return
  const s = said.get(path) ?? { n: 0, bad: 0, ms: [], db: 0, rows: 0, kb: 0 }, cost = JSON.parse(r.headers.get('x-cost') ?? '[]')
  said.set(path, s); s.n++; all++; s.ms.push(ms); s.kb += text.length / 1024; for (const [rows, , db] of cost) { s.rows += rows; s.db += db }
  // One that names what is not there is an answer as well.
  if (r.status >= 500) { s.bad++; if (s.bad === 1) console.log(`     ${r.status} ${path}: ${text.slice(0, 200)}`) }
  if (path === 'more/circle/known' && r.ok) for (const [k, v] of Object.entries(JSON.parse(text).value)) if (v?.v) p.marks[k] = v.v
  if (path === 'social/feed' && r.ok) { const l = one(JSON.parse(text).value.items); if (l) Object.assign(p, { lap: l.id, track: l.track.id, cls: l.vehicleClass, driver: l.author.handle }) }
}
async function person(i) {
  const handle = `many_${i ? low(20000) : 7}`, p = { who: await as(handle), handle, marks: {}, lap: `many-${low(200000)}`, track: `many-${low(1500)}`, cls: 'Rental', driver: `many_${low(20000)}` }, names = Object.keys(VISIT)
  // Not all at the same page.
  for (let k = i; performance.now() < end.at; k++) {
    // A page asks for six things at once, as a browser does of one address.
    const todo = VISIT[names[k % names.length]]({ ...p, popular: `many-${low(1500)}` })
    await Promise.all(times(6, async () => { while (todo.length && performance.now() < end.at) await ask(p, todo.shift()) }))
    if (k % names.length === names.length - 1) visits++
    await new Promise((r) => setTimeout(r, rest * (0.5 + Math.random())))
  }
}
end.at = performance.now() + seconds * 1000 + many * 40
const from = performance.now()
await Promise.all(times(many, async (i) => { await new Promise((r) => setTimeout(r, i * 40)); await person(i) }))
const took = (Math.min(performance.now(), end.at) - from) / 1000, sum = (k) => [...said.values()].reduce((n, s) => n + s[k], 0), at = (l, q) => l.sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))], ms = [...said.values()].flatMap((s) => s.ms), pages = Object.keys(VISIT).length
console.log(`${many} at once, ${took.toFixed(0)} s: ${all} answers, ${(all / took).toFixed(0)} a second; half within ${at(ms, 0.5).toFixed(0)} ms, 19 of 20 within ${at(ms, 0.95).toFixed(0)}, the slowest ${at(ms, 1).toFixed(0)}; ${sum('bad')} failed`)
console.log(`the database: ${(sum('db') / took / 10).toFixed(0)} % of its time, ${(sum('db') / all).toFixed(2)} ms and ${(sum('rows') / all).toFixed(0)} rows an answer`)
console.log('  of its time   asked   db ms    rows      KB   half in ms   19 of 20')
for (const [p, s] of [...said].sort((a, b) => b[1].db - a[1].db).slice(0, 22)) console.log(`${((100 * s.db) / sum('db')).toFixed(1).padStart(10)} % ${String(s.n).padStart(7)} ${(s.db / s.n).toFixed(1).padStart(7)} ${(s.rows / s.n).toFixed(0).padStart(7)} ${(s.kb / s.n).toFixed(1).padStart(7)} ${at(s.ms, 0.5).toFixed(0).padStart(12)} ${at(s.ms, 0.95).toFixed(0).padStart(10)}  ${p}`)
process.exit(sum('bad') ? 1 : 0)
