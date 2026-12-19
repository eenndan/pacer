// The critical-path budget (WEB-PLAN §3.1): index.html plus the entry chunk it loads,
// gzipped, must stay at or under 50 KB. Lazy chunks are listed but not counted.
import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'

const LIMIT = 50 * 1024
const dist = new URL('../dist/', import.meta.url).pathname
const gz = (b) => gzipSync(b, { level: 9 }).length
const kb = (n) => `${(n / 1024).toFixed(1)} KB`

const html = readFileSync(join(dist, 'index.html'))
const entries = [...html.toString().matchAll(/<(?:script|link)[^>]+(?:src|href)="(?:\.\/|\/)?([^"]+\.(?:js|css))"/g)].map((m) => m[1])
let total = gz(html)
console.log(`index.html                        ${kb(html.length)} raw  ${kb(gz(html))} gz`)
for (const e of entries) {
  const b = readFileSync(join(dist, e))
  total += gz(b)
  console.log(`${e.padEnd(34)}${kb(b.length)} raw  ${kb(gz(b))} gz  (critical)`)
}
for (const f of readdirSync(join(dist, 'assets'))) {
  if (entries.includes(`assets/${f}`)) continue
  const b = readFileSync(join(dist, 'assets', f))
  console.log(`assets/${f.padEnd(27)}${kb(b.length)} raw  ${kb(gz(b))} gz  (lazy)`)
}
console.log(`critical path: ${kb(total)} gz (limit ${kb(LIMIT)})`)
if (total > LIMIT) {
  console.error('critical path over budget')
  process.exit(1)
}
