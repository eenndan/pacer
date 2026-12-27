// What each question costs on a full store (`node scripts/many.mjs --town --state <folder>`, then the server on it): statements, rows read (what D1 bills), the
// time in the database and the bytes answered; the dearest first. `--why <part of a name>` lists its statements. `--keep <file>` writes the answers down, `--same <file>`
// says which are others now. `--sweep`: what the clean-up reads. Many at a time: crowd.mjs.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { as, cron } from './client.mjs'
import { plans } from './plans.mjs'

// Never by default: that is the server somebody works with, and this one signs in and writes.
if (!process.env.PACER_SERVER) { console.error('Say which server: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }

const args = process.argv.slice(2), of = (a) => (args.includes(a) ? args[args.indexOf(a) + 1] : undefined)
const HANDLE = of('--as') ?? 'many_7', me = await as(HANDLE), nobody = await as()
const track = 'many-1', cls = { vehicleClass: (await me.ask('social/leaderboard', 'many-1'))[0].post.vehicleClass }, [first, second] = (await me.ask('social/leaderboard', track, cls)).map((e) => e.post)
const analysis = (await me.ask('community/analyses/analyses', {})).items[0].id, thread = 'many-1', page2 = (await me.ask('social/feed')).next
const ASKED = {
  Everywhere: [['more/circle/known'], ['more/circle/known', { ties: '', own: '' }], ['more/circle/known', { ties: '', people: '', own: '', fresh: '' }], ['more/circle/reader'], ['social/unread'], ['community/messages/unreadThreads'], ['more/circle/badges', HANDLE], ['social/me'], ['more/kept/since']],
  Home: [['social/feed'], ['social/feed', page2], ['social/feed', null, { scope: 'following' }], ['social/feed', null, { sort: 'pace' }], ['social/feed', null, { trackId: track, conditions: 'Wet' }], ['social/feed', null, { scope: 'following', trackId: track, vehicleClass: 'Rental' }], ['social/feed', null, { scope: 'following', vehicleClass: 'Junior', conditions: 'Wet' }], ['social/feed', null, { scope: 'following', sort: 'pace' }], ['social/feed', null, { clubId: 'many-club-1', vehicleClass: 'Junior', sort: 'pace' }], ['community/stories/stories'], ['community/stories/row', 'many_1'], ['social/rivals'], ['social/records'], ['social/tracks'], ['social/learnFrom'], ['community/analyses/analyses', {}], ['community/puzzle/puzzle']],
  Explore: [['more/boards/meet'], ['social/explore'], ['social/trackPages'], ['social/recordBook'], ['more/boards/records', null, null], ['more/boards/tracks', '', null], ['more/boards/tracks', 'a', null], ['more/boards/where', '', [], null], ['more/boards/art', ['many-1', 'many-2', 'many-3']], ['social/search', ''], ['social/search', 'd'], ['social/search', 'ive'], ['social/search', 'zzzz'], ['social/clubs'], ['more/clubs/page', '', null], ['more/clubs/page', 'd', null], ['more/clubs/mine'], ['social/challenges'], ['more/challenges/page', null, null], ['more/challenges/page', 'finished', null], ['more/challenges/few'], ['community/collections/collections'], ['community/collections/shelf', '', null]],
  Watch: [['social/post', first.id], ['social/telemetry', first.id], ['social/comments', first.id], ['social/comments', 'many-1'], ['community/places/threadAt', 'many-1', 'top', null], ['community/places/gistAt', 'many-1'], ['community/places/placeReactions', first.id], ['social/challengesOf', first.id]],
  Profile: [['social/user', 'many_1'], ['social/userLaps', 'many_1'], ['social/userLaps', 'many_1', null, 100], ['social/userFront', 'many_1'], ['social/userLaps', 'many_1', null, 30, {}], ['social/userLaps', 'many_1', null, 30, { trackId: track }], ['social/progress', 'many_1'], ['social/versus', HANDLE, 'many_1'], ['community/collections/collections', { handle: 'many_1' }], ['community/analyses/analyses', { handle: 'many_1' }], ['community/stories/highlights', 'many_1'], ['more/circle/lapsAt', { handle: 'many_1' }], ['social/goals'], ['social/saved'], ['social/myLaps']],
  Track: [['social/track', track], ['social/leaderboard', track], ['social/leaderboard', track, cls], ['social/leaderboard', track, { clubId: 'many-club-1' }], ['more/boards/names'], ['more/boards/gaps'], ['more/boards/pinned'], ['more/boards/regulars', track], ['more/boards/versus', HANDLE, 'many_1', null], ['more/boards/found', 'd'], ['more/boards/drivers', ''], ['more/boards/people', 'd'], ['community/stories/rings'], ['more/boards/board', track, {}, null], ['more/boards/board', track, cls, null], ['more/boards/board', track, { clubId: 'many-club-1' }, null], ['more/boards/near', track, cls, { first: 1, timeS: first.lapTimeS, userId: first.author.id }], ['more/boards/near', track, {}, { first: 2 }], ['social/recordBook', track], ['social/regulars', track], ['social/trackLaps', track], ['social/lapClocks', track, cls.vehicleClass], ['more/circle/lapsAt', { track, ...cls, best: 30 }], ['more/circle/lapsAt', { boards: 12 }]],
  Compare: [['more/circle/lapsOf', [first.id, second.id]], ['community/analyses/analysis', analysis], ['community/analyses/analysisComments', analysis], ['community/analyses/answersTo', analysis], ['social/myLaps', track, { limit: 1 }]],
  Activity: [['social/activity']],
  Messages: [['community/messages/threads'], ['community/messages/messages', thread], ['community/messages/thread', thread], ['social/mentionable', 'dr']],
  Groups: [['social/club', 'many-club-1'], ['more/clubs/top', 'many-club-1'], ['more/clubs/people', 'many-club-1'], ['more/clubs/ids', 'many-club-1'], ['more/challenges/like', 'many-250'], ['more/circle/lapsAt', { club: 'many-club-1' }], ['social/challenges', 'many-club-1'], ['social/challenge', 'many-250'], ['community/reviews/reviews', 'open'], ['community/reviews/reviews', 'mine'], ['community/duels/duels'], ['community/duels/duel', 'many-1']],
}
const go = async (who, path, a) => { const t = performance.now(), r = await who.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(args.includes('--plans') ? { 'X-Asked': '1' } : {}) }, body: JSON.stringify(Object.fromEntries(a.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) }), text = await r.text(); return { status: r.status, text, ms: performance.now() - t, cost: JSON.parse(r.headers.get('x-cost') ?? '[]') } }

// What the clean-up reads (cron.ts), every quarter of an hour.
if (args.includes('--sweep')) {
  const at = `${process.env.PACER_SERVER}/cdn-cgi/local/explorer/api/d1/database`
  await cron()
  const { read, dear } = JSON.parse((await (await fetch(`${at}/${(await (await fetch(at)).json()).result[0].uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: "SELECT v FROM upkeep WHERE k = 'cost'" }) })).json()).result[0].results.rows[0][0])
  console.log(`${read} rows read by the sweep`)
  for (const [r, w, ms, t] of dear) console.log(`${String(r).padStart(8)} read ${String(w).padStart(6)} wrote ${ms.toFixed(1).padStart(7)} ms  ${t}`)
  process.exit()
}
const plan = args.includes('--plans') && await plans()
const rows = [], said = {}, why = of('--why')
for (const [page, all] of Object.entries({ ...ASKED, 'Signed out': [['social/feed'], ['social/explore'], ['more/circle/known', { ties: '', people: '', own: '', fresh: '' }], ['social/leaderboard', track], ['social/user', 'many_1']] })) for (const [path, ...a] of all) {
  const who = page === 'Signed out' ? nobody : me, name = `${page}: ${path.replace(/^(social|community|more)\//, '')}${a.length ? ` ${JSON.stringify(a).slice(1, -1)}` : ''}`
  if (why && !name.includes(why)) continue
  const got = [], times = args.includes('--once') ? 1 : 5
  for (let i = 0; i < times; i++) got.push(await go(who, path, a))
  const r = got.at(-1), q = r.cost.reduce((n, x) => n + x[0], 0), t = got.map((g) => g.ms).sort((x, y) => x - y)[times >> 1]
  said[name] = r.text
  if (plan) await plan.look(name, JSON.parse(r.text).asked ?? [])
  rows.push({ name, status: r.status, asks: r.cost.length, rows: q, db: r.cost.reduce((n, x) => n + x[2], 0), ms: t, kb: r.text.length / 1024 })
  if (why) for (const x of r.cost) console.log(`${String(x[0]).padStart(8)} rows ${x[2].toFixed(1).padStart(6)} ms  ${x[3]}`)
}
rows.sort((a, b) => b.rows - a.rows)
console.log('    rows  statements  in D1 ms  whole ms      KB')
for (const r of rows) console.log(`${String(r.rows).padStart(8)}  ${String(r.asks).padStart(10)}  ${r.db.toFixed(1).padStart(8)}  ${r.ms.toFixed(0).padStart(8)}  ${r.kb.toFixed(0).padStart(6)}  ${r.name}${r.status === 200 ? '' : `  ANSWERED ${r.status}`}`)
if (plan) plan.say()
if (of('--keep')) writeFileSync(of('--keep'), JSON.stringify(said))
if (of('--same') && existsSync(of('--same'))) {
  const was = JSON.parse(readFileSync(of('--same'), 'utf8')), other = Object.keys(said).filter((k) => k in was && was[k] !== said[k])
  console.log(other.length ? `Other answers than before: ${other.join('; ')}` : `All ${Object.keys(said).filter((k) => k in was).length} answers are as before.`)
  if (other.length) process.exitCode = 1
}
