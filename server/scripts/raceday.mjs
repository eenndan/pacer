// A race day on a full store (scripts/many.mjs --city), SRV-99: sixty stand at the track with the same race open, two type a time every few seconds, and each time is told to the club: what the server is asked for by that,
// what of its database each question takes, and what an hour of it comes to at Cloudflare's prices (docs/DEPLOY.md, section 5). It takes its race out again.
//   PACER_SERVER=http://127.0.0.1:<port> node scripts/raceday.mjs [pages open, 60] [seconds, 60] [seconds between two times of one who types, 4] [visitors beside it, 0]
import { as } from './client.mjs'

if (!process.env.PACER_SERVER) { console.error('Say which server: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }
const [open = 60, seconds = 60, every = 4, visitors = 0] = process.argv.slice(2).map(Number), BASE = process.env.PACER_SERVER, club = 'many-race', said = new Map(), end = { at: Infinity }, times = (n, f) => Array.from({ length: n }, (_, i) => f(i)), rest = (ms) => new Promise((r) => setTimeout(r, ms)), DRIVERS = 40, HEATS = 5
async function ask(who, path, ...a) {
  const t = performance.now(), r = await who.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-lines': '1' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) }), text = await r.text(), ms = performance.now() - t
  const s = said.get(path) ?? { n: 0, bad: 0, ms: [], db: 0, rows: 0, wrote: 0, kb: 0 }
  said.set(path, s); s.n++; s.ms.push(ms); s.kb += text.length / 1024; for (const [rows, wrote, db] of JSON.parse(r.headers.get('x-cost') ?? '[]')) { s.rows += rows; s.wrote += wrote; s.db += db }
  if (!r.ok) { s.bad++; if (s.bad === 1) console.log(`     ${r.status} ${path}: ${text.slice(0, 160)}`) }
  return r.ok ? JSON.parse(text).value : null
}
const boss = await as('many_7'), members = (await boss.ask('more/clubs/people', club)).map((u) => u.handle).filter((h) => h !== 'many_7'), people = []
for (let i = 0; i < open; i += 10) people.push(...await Promise.all(members.slice(i, Math.min(open, i + 10)).map((h) => as(h))))
const race = `rc-day-${Date.now().toString(36)}`, day = { k: 'day', title: 'Race day', on: new Date().toISOString().slice(0, 10), heats: HEATS }, key = () => `raceday-${Math.random().toString(36).slice(2)}`
await boss.ask('more/races/put', club, race, [day, ...times(DRIVERS, (i) => ({ k: 'driver', id: `d${i}`, kart: `${i + 1}`, name: `Racer ${i + 1}` })), ...times(DRIVERS * 2, (i) => ({ k: 'time', driver: `d${i % DRIVERS}`, heat: 1 + Math.floor(i / DRIVERS), ms: 42000 + i * 13 }))], key())
// The second pair of hands is one of those who look on.
await boss.ask('more/races/hand', race, (await people[0].ask('social/me')).id, true)

let heard = 0, late = [], typed = new Map()
const pages = await Promise.all(people.map(async (who) => {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/live`, { headers: { Cookie: who.cookie(), Origin: BASE } }), on = { had: 0 }
  // As the page does (web/online/race.tsx, raceKeep.ts): of each word it asks for the race.
  ws.onmessage = (e) => { const m = JSON.parse(e.data); heard++; if (m.names?.includes('races') && performance.now() < end.at) void ask(who, 'more/races/at', race).then((r) => { const now = performance.now(); if (!r) return; for (const t of r.times) { const k = `${t.driver} ${t.heat} ${t.ms}`, at = typed.get(k); if (at && !(on.seen ??= new Set()).has(k)) { on.seen.add(k); late.push(now - at) } } }) }
  await new Promise((r) => { ws.onopen = r; ws.onerror = () => { console.log('     a page hears nothing'); r() } })
  return ws
}))
await Promise.all(people.map((who) => ask(who, 'more/races/at', race)))
said.clear(); heard = 0
const from = performance.now()
end.at = from + seconds * 1000
let n = 0
const types = async (who, first) => { await rest(first); while (performance.now() < end.at) { const i = n++, t = { k: 'time', driver: `d${i % DRIVERS}`, heat: 3 + (Math.floor(i / DRIVERS) % 3), ms: 42000 + i * 17 }; typed.set(`${t.driver} ${t.heat} ${t.ms}`, performance.now()); void ask(who, 'more/races/put', club, race, [t], key()); await rest(every * 1000) } }
const beside = times(visitors, async (i) => { const who = await as(members[(open + i) % members.length]); while (performance.now() < end.at) { const f = await ask(who, 'social/feed', null, { sort: 'newest' }), l = f?.items[i % 8]; await Promise.all([ask(who, 'community/stories/rings'), ask(who, 'more/circle/lapsAt', { boards: 8 }), ...(l ? [ask(who, 'social/post', l.id), ask(who, 'social/recordBook', l.track.id)] : [])]); await rest(1500) } })
await Promise.all([types(boss, 0), types(people[0], every * 500), ...beside])
await rest(2000)
const all = (performance.now() - from) / 1000, sum = (k) => [...said.values()].reduce((m, s) => m + s[k], 0), at = (l, q) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))] ?? 0, is = await boss.ask('more/races/at', race), hour = 3600 / seconds, told = Math.min(200, members.length + 1) * n
console.log(`${open} pages open, ${n} times typed in ${seconds} s: ${sum('n')} asked, ${heard} times a page heard of something, ${sum('bad')} failed`)
console.log(`the database: ${(sum('db') / all / 10).toFixed(1)} % of its time, ${(sum('rows') / n).toFixed(0)} rows read and ${(sum('wrote') / n).toFixed(1)} written a time typed; seen by others: half within ${at(late, 0.5).toFixed(0)} ms, 19 of 20 within ${at(late, 0.95).toFixed(0)}`)
const million = (x) => (x * hour) / 1e6
console.log(`an hour of it: ${million(sum('n')).toFixed(3)} M requests, ${million(sum('rows')).toFixed(1)} M rows read, ${million(sum('wrote')).toFixed(4)} M written, ${million(told).toFixed(3)} M tellings: $${(million(sum('n')) * 0.3 + million(sum('rows')) * 0.001 + million(sum('wrote')) + million(told) * 0.15).toFixed(3)}`)
console.log('  of its time   asked   db ms    rows      KB   half in ms   19 of 20')
for (const [p, s] of [...said].sort((a, b) => b[1].db - a[1].db)) console.log(`${((100 * s.db) / sum('db')).toFixed(1).padStart(10)} % ${String(s.n).padStart(7)} ${(s.db / s.n).toFixed(1).padStart(7)} ${(s.rows / s.n).toFixed(0).padStart(7)} ${(s.kb / s.n).toFixed(1).padStart(7)} ${at(s.ms, 0.5).toFixed(0).padStart(12)} ${at(s.ms, 0.95).toFixed(0).padStart(10)}  ${p}`)
for (const w of pages) w.close()
await boss.ask('more/races/drop', race)
const there = is.times.length === DRIVERS * 2 + n
if (!there) console.log(`     of ${n} times ${is.times.length - DRIVERS * 2} are there`)
process.exit(sum('bad') || !there ? 1 : 0)
