// What a flood costs (SRV-98): `PACER_SERVER=... node scripts/flood.mjs` against a server on a full store (`many.mjs --city`). For a whole minute of the clock (the limits go by it) one line asks the dearest questions as fast as it can, as guests and with
// accounts made on the way, and somebody else on another line asks who they are. Said are the rows read, how long the other one waited, and after how much of it the day would be over for that line (src/limit.ts).
// Never against a server that is not this machine's own.
import { as, BASE } from './client.mjs'

if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(BASE) || !process.env.PACER_SERVER) { console.error('Say which server of this machine: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }
const S = +(process.env.S ?? 60), part = () => Math.floor(Math.random() * 256), ip = `${150 + (part() % 50)}.${part()}.${part()}.7`, run = Date.now().toString(36), other = await as(`flood_o${run}`, '', '9.9.9.9')
const DEAREST = [['social/recordBook'], ['social/explore'], ['social/feed', null, { sort: 'pace' }], ['more/boards/found', 'd'], ['social/search', 'ive']]
const tried = async (name, who) => {
  let n = 0, no = 0, rows = 0, ms = 0
  if (S === 60) await new Promise((r) => setTimeout(r, 6e4 - (Date.now() % 6e4)))
  const wait = [], end = Date.now() + S * 1000, why = new Map()
  const ask = async (k) => { for (let i = k; Date.now() < end; i++) {
    const [path, ...a] = DEAREST[i % DEAREST.length], r = await who[k % who.length].go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...a }) }), t = await r.text()
    if (r.status === 200) n++; else { no++; const m = JSON.parse(t).error.message; why.set(m, (why.get(m) ?? 0) + 1); await new Promise((r) => setTimeout(r, 5)) }
    for (const x of JSON.parse(r.headers.get('x-cost') ?? '[]')) { rows += x[0]; ms += x[2] }
  } }
  const look = async () => { while (Date.now() < end) { const t = performance.now(); await other.once('social/me'); wait.push(performance.now() - t); await new Promise((r) => setTimeout(r, 200)) } }
  await Promise.all([...Array(8).keys()].map(ask).concat(look()))
  wait.sort((a, b) => a - b)
  console.log(`${name}: ${n} answered and ${no} refused in ${S} s, ${(rows / 1e6).toFixed(1)} M rows read, the database busy for ${(ms / 1000).toFixed(1)} s; somebody else waited ${wait[wait.length >> 1].toFixed(0)} ms (${wait.at(-1).toFixed(0)} at most)`)
  for (const [m, k] of why) console.log(`     ${k} times: ${m}`)
}
await tried('a guest', [await as(undefined, '', ip)])
await tried('eight new accounts', await Promise.all([...Array(8).keys()].map((i) => as(`flood_${i}${run}`, '', ip))))
