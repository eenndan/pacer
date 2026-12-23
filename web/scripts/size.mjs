// The bundle budgets (WEB-PLAN §3.1, §3.8; the ceilings live in budgets.json): index.html plus
// the entry chunk and CSS it loads, gzipped, at or under `critical`; core.wasm under its own; and
// every lazy chunk (workers included) under the ceiling of its name — the file name before the
// content hash. A chunk with no ceiling fails too: a new chunk is a decision, not an accident.
import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'

const web = new URL('..', import.meta.url).pathname
const budgets = JSON.parse(readFileSync(join(web, 'budgets.json'), 'utf8')).bundle
const dist = join(web, 'dist')
const gz = (b) => gzipSync(b, { level: 9 }).length
const kb = (n) => `${(n / 1024).toFixed(1)} KB`
const failures = []
const row = (name, raw, z, limit, note) => {
  const ok = limit !== undefined && z <= limit
  console.log(`${name.padEnd(36)}${kb(raw).padStart(10)} raw ${kb(z).padStart(9)} gz  ${limit === undefined ? 'NO CEILING' : `≤ ${kb(limit)}`.padEnd(11)} ${ok ? 'ok' : 'OVER'}${note ? `  (${note})` : ''}`)
  if (!ok) failures.push(limit === undefined ? `${name}: no ceiling in budgets.json` : `${name}: ${kb(z)} gz > ${kb(limit)}`)
}

const html = readFileSync(join(dist, 'index.html'))
const entries = [...html.toString().matchAll(/<(?:script|link)[^>]+(?:src|href)="(?:\.\/|\/)?([^"]+\.(?:js|css))"/g)].map((m) => m[1])
let total = gz(html)
console.log(`index.html${' '.repeat(26)}${kb(html.length).padStart(10)} raw ${kb(gz(html)).padStart(9)} gz  (critical)`)
for (const e of entries) {
  const b = readFileSync(join(dist, e))
  total += gz(b)
  console.log(`${e.padEnd(36)}${kb(b.length).padStart(10)} raw ${kb(gz(b)).padStart(9)} gz  (critical)`)
}
const wasm = readFileSync(join(dist, 'core.wasm'))
row('core.wasm', wasm.length, gz(wasm), budgets['core.wasm'])
for (const f of readdirSync(join(dist, 'assets')).sort()) {
  if (entries.includes(`assets/${f}`)) continue
  const b = readFileSync(join(dist, 'assets', f))
  const name = f.replace(/-[\w-]{8}(\.\w+)$/, '$1') // boot-DvKoCDMl.css → boot.css
  row(`assets/${f}`, b.length, gz(b), budgets.chunks[name], name)
}
// The client of the developers' reference server (WEB-146, scripts/reference/) and its address are in no build that ships.
for (const f of readdirSync(dist, { recursive: true })) {
  if (/\.(js|html|css|json|webmanifest)$|_headers$/.test(f) && readFileSync(join(dist, f)).includes('pacer-reference')) failures.push(`${f}: the reference server's client is in it`)
}
console.log(`critical path: ${kb(total)} gz (limit ${kb(budgets.critical)})`)
if (total > budgets.critical) failures.push(`critical path ${kb(total)} gz > ${kb(budgets.critical)}`)
if (failures.length) {
  console.error(`\nover budget:\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
