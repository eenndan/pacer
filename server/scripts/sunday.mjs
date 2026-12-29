// A Sunday evening on a full store (scripts/many.mjs --city), SRV-99: people who are here at once ask what browsers asked, page by page and as often (evenings written down by web/scripts/online/spent.mjs, one driver each), and some of
// them share a lap, like, comment, follow and write meanwhile. Which questions cost the most in all, how many there are times what one takes, and how much of the one database's time they leave.
//   for h in 2 333 5011 …; do node ../web/scripts/online/spent.mjs http://127.0.0.1:<port> many_$h <folder>/$h.json; done
//   PACER_SERVER=http://127.0.0.1:<port> node scripts/sunday.mjs <folder> [people at once, 200] [seconds, 120] [minutes an evening takes, 20] [laps shared by a hundred people an evening, 30] [--json <file>]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { as } from './client.mjs'

if (!process.env.PACER_SERVER || !process.argv[2]) { console.error('PACER_SERVER=http://127.0.0.1:<port> node scripts/sunday.mjs <folder with evenings>'); process.exit(1) }
const args = process.argv.slice(2), json = args.includes('--json') ? args.splice(args.indexOf('--json'), 2)[1] : null, [folder, ...rest_] = args, [many = 200, seconds = 120, minutes = 20, laps = 30] = rest_.map(Number)
const evenings = readdirSync(folder).filter((f) => /^\d+\.json$/.test(f)).map((f) => { const pages = []; for (const a of JSON.parse(readFileSync(join(folder, f), 'utf8'))) { if (pages.at(-1)?.at !== a.at) pages.push({ at: a.at, all: [] }); pages.at(-1).all.push([a.p, a.body]) } return { handle: `many_${f.slice(0, -5)}`, pages } })
const said = new Map(), end = { at: Infinity }, rest = (ms) => new Promise((r) => setTimeout(r, ms)), times = (n, f) => Array.from({ length: n }, (_, i) => f(i)), one = (a) => a[Math.floor(Math.random() * a.length)]
async function ask(who, path, body) {
  const t = performance.now(), r = await who.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-lines': '1' }, body }), text = await r.text(), ms = performance.now() - t
  if (performance.now() > end.at) return null
  const s = said.get(path) ?? { n: 0, bad: 0, no: 0, ms: [], db: 0, rows: 0, wrote: 0 }
  said.set(path, s); s.n++; s.ms.push(ms); for (const [rows, wrote, db] of JSON.parse(r.headers.get('x-cost') ?? '[]')) { s.rows += rows; s.wrote += wrote; s.db += db }
  if (r.status >= 500) { s.bad++; if (s.bad === 1) console.log(`     ${r.status} ${path}: ${text.slice(0, 160)}`) } else if (!r.ok) s.no++
  return r.ok ? JSON.parse(text).value : null
}
const say = (...a) => JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v])))
// What was driven at one of the sample's tracks goes round the invented ones that have its outline and its length: five of the busiest, so a lap costs here what it costs at the most.
const me = await as('many_7'), all = await me.ask('social/tracks'), line = JSON.stringify(all.find((t) => t.id === 'many-1').outline), given = (await me.ask('social/trackLaps', all.find((t) => !t.id.startsWith('many-') && JSON.stringify(t.outline) === line).id)).items.find((x) => !x.trace.logger), length = all.find((t) => t.id === 'many-1').lengthM, there = all.filter((t) => t.id.startsWith('many-') && JSON.stringify(t.outline) === line && Math.abs(t.lengthM / length - 1) < 0.05).map((t) => t.id)
let shared = 0
const share = (who) => ask(who, 'social/share', say({ key: `sun-${Math.random().toString(36).slice(2)}`, track: { id: one(there) }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: one(['Rental', 'Junior', 'Senior', 'Shifter']), conditions: 'Dry', caption: '', visibility: 'public' })).then((v) => { if (v) shared++ })
const low = (n) => 1 + Math.floor(n * Math.random() ** 3)
/** What somebody does, so often an evening. */
const DOES = [[laps / 100, share], [6, (w) => ask(w, 'social/like', say(`many-${low(200000)}`, true))], [0.6, (w) => ask(w, 'social/comment', say(`many-${low(200000)}`, 'Good lap'))], [0.3, (w) => ask(w, 'social/follow', say(`many_${low(20000)}`, true))], [0.5, (w) => ask(w, 'community/places/reactAt', say(`many-${low(200000)}`, 100, 'fire'))]]
async function person(i) {
  const e = evenings[i % evenings.length], who = await as(e.handle), n = e.pages.length, pause = (minutes * 6e4) / n, first = Math.floor(Math.random() * n)
  await rest(Math.random() * Math.min(pause, 20_000))
  for (let k = first; performance.now() < end.at; k++) {
    const from = performance.now(), todo = [...e.pages[k % n].all]
    // Six at once, as a browser has of one address.
    await Promise.all(times(6, async () => { while (todo.length && performance.now() < end.at) await ask(who, ...todo.shift()) }))
    for (const [often, f] of DOES) if (Math.random() < often / n && performance.now() < end.at) await f(who)
    await rest(Math.min(Math.max(0, pause - (performance.now() - from)), Math.max(0, end.at - performance.now())))
  }
}
const from = performance.now()
end.at = from + seconds * 1000
await Promise.all(times(many, person))
const sum = (k) => [...said.values()].reduce((n, s) => n + s[k], 0), at = (l, q) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))], ms = [...said.values()].flatMap((s) => s.ms), whole = sum('rows') + 1000 * sum('wrote')
console.log(`${many} at once, ${seconds} s of evenings of ${minutes} minutes: ${sum('n')} answers, ${(sum('n') / seconds).toFixed(0)} a second, ${shared} laps shared; half within ${at(ms, 0.5).toFixed(0)} ms, 19 of 20 within ${at(ms, 0.95).toFixed(0)}, the slowest ${at(ms, 1).toFixed(0)}; ${sum('bad')} failed, ${sum('no')} refused`)
console.log(`the database: ${(sum('db') / seconds / 10).toFixed(1)} % of its time, ${(sum('db') / sum('n')).toFixed(2)} ms, ${(sum('rows') / sum('n')).toFixed(0)} rows read and ${(sum('wrote') / sum('n')).toFixed(2)} written an answer`)
console.log('of the cost  of its time   asked     rows    wrote   db ms   half in ms   19 of 20   (cost: a row written as a thousand read)')
for (const [p, s] of [...said].sort((a, b) => b[1].rows + 1000 * b[1].wrote - a[1].rows - 1000 * a[1].wrote).slice(0, 25)) console.log(`${((100 * (s.rows + 1000 * s.wrote)) / whole).toFixed(1).padStart(9)} % ${((100 * s.db) / sum('db')).toFixed(1).padStart(10)} % ${String(s.n).padStart(7)} ${(s.rows / s.n).toFixed(0).padStart(8)} ${(s.wrote / s.n).toFixed(2).padStart(8)} ${(s.db / s.n).toFixed(1).padStart(7)} ${at(s.ms, 0.5).toFixed(0).padStart(12)} ${at(s.ms, 0.95).toFixed(0).padStart(10)}  ${p}`)
if (json) writeFileSync(json, JSON.stringify(Object.fromEntries([...said].map(([p, { ms: _, ...s }]) => [p, s]))))
process.exit(sum('bad') ? 1 : 0)
