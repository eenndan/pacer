// What each question costs on a full store (`node scripts/many.mjs --town --state <folder>`, then the server on it): statements, rows read (what D1 bills), the
// time in the database and the bytes answered; the dearest first. `--why <part of a name>` lists its statements. `--keep <file>` writes the answers down, `--same <file>`
// says which are others now. `--sweep`: what the clean-up reads. Many at a time: crowd.mjs.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { asked } from './asked.mjs'
import { as, cron } from './client.mjs'
import { plans } from './plans.mjs'

// Never by default: that is the server somebody works with, and this one signs in and writes.
if (!process.env.PACER_SERVER) { console.error('Say which server: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }

const args = process.argv.slice(2), of = (a) => (args.includes(a) ? args[args.indexOf(a) + 1] : undefined)
const HANDLE = of('--as') ?? 'many_7', me = await as(HANDLE), nobody = await as()
const track = 'many-1', cls = { vehicleClass: (await me.ask('social/leaderboard', 'many-1'))[0].post.vehicleClass }, [first, second] = (await me.ask('social/leaderboard', track, cls)).map((e) => e.post)
const analysis = (await me.ask('community/analyses/analyses', {})).items[0].id, thread = 'many-1', page2 = (await me.ask('social/feed')).next
const ASKED = asked({ HANDLE, track, cls, first, second, analysis, thread, page2 })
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
