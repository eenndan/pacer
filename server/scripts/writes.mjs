// What each thing a person does costs on a full store (scripts/many.mjs), as cost.mjs has it for what they look at: rows read and written, the dearest first.
// `PACER_SERVER=http://127.0.0.1:<port> node scripts/writes.mjs [--why <part of a name>] [--as <handle>] [--plans]`. Each is undone where it can be. `--close` then closes that account.
import { as } from './client.mjs'
import { does } from './does.mjs'
import { plans } from './plans.mjs'

if (!process.env.PACER_SERVER) { console.error('Say which server: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }
const args = process.argv.slice(2), of = (a) => (args.includes(a) ? args[args.indexOf(a) + 1] : undefined), why = of('--why'), plan = args.includes('--plans') && await plans()
const me = Object.assign(await as(of('--as') ?? 'many_7'), { handle: of('--as') ?? 'many_7' }), rows = []
async function did(name, path, ...a) {
  const t = performance.now(), r = await me.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(plan ? { 'X-Asked': '1' } : {}) }, body: JSON.stringify(Object.fromEntries(a.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) }), text = await r.text(), cost = JSON.parse(r.headers.get('x-cost') ?? '[]')
  rows.push({ name, status: r.status, asks: cost.length, read: cost.reduce((n, x) => n + x[0], 0), wrote: cost.reduce((n, x) => n + x[1], 0), db: cost.reduce((n, x) => n + x[2], 0), ms: performance.now() - t })
  if (why && name.includes(why)) for (const x of cost) console.log(`${String(x[0]).padStart(8)} read ${String(x[1]).padStart(6)} wrote ${x[2].toFixed(1).padStart(6)} ms  ${x[3]}`)
  try { const v = JSON.parse(text); if (plan) await plan.look(name, v.asked ?? []); if (v.error) console.log(`${name}: ${v.error.code}: ${v.error.message}`); return v.value } catch { return text }
}
await does(me, did)
if (args.includes('--close')) { await did('take everything out', 'more/account/takeOut'); await did('close the account', 'more/account/close', me.handle, true) }
rows.sort((a, b) => b.read + b.wrote - a.read - a.wrote)
console.log('    read   wrote  statements  in D1 ms  whole ms')
for (const r of rows) console.log(`${String(r.read).padStart(8)}  ${String(r.wrote).padStart(6)}  ${String(r.asks).padStart(10)}  ${r.db.toFixed(1).padStart(8)}  ${r.ms.toFixed(0).padStart(8)}  ${r.name}${r.status === 200 ? '' : `  ANSWERED ${r.status}`}`)
if (plan) plan.say()
process.exit()
