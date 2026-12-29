// `npm run size` (WEB-227): what the built page (dist/) weighs, gzipped, against the few limits of budgets.json. A file on its own has none.
//   first   JS and CSS before Home's first picture: what index.html names, and with it every chunk of `home` and all those need
//   page    the most any one later step brings on top of that: a page opened, a sheet, a panel
//   worker  the largest worker · wasm  the core · all  every JS and CSS file there is, for a jump nobody meant
//           `all` is no first load and nobody fetches it in one go; pages of their own keep adding to it (1,710 KB, 1,800 from SRV-49 to SRV-71).
// `npm run size -- --all` lists every file. `-- --of dist-online` weighs the app of a server (online/build.mjs), which has no limits yet.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
import { mapOf } from './map-plugin.mjs'
import { WHOLE } from './names-plugin.mjs'

const web = fileURLToPath(new URL('..', import.meta.url)), of = process.argv.includes('--of') ? process.argv[process.argv.indexOf('--of') + 1] : 'dist', free = of !== 'dist', dist = join(web, of), { limits, home } = JSON.parse(readFileSync(join(web, 'budgets.json'), 'utf8')).size
const kb = (n) => `${(n / 1024).toFixed(1)} KB`, whole = existsSync(join(WHOLE, `${of}.json`)) ? JSON.parse(readFileSync(join(WHOLE, `${of}.json`), 'utf8')) : {}, plain = (f) => (whole[f] ? `${whole[f]}.js` : f.replace(/-[\w-]{5,7}(\.\w+)$/, '$1'))   // boot-DvKoCDM.css → boot.css
const assets = readdirSync(join(dist, 'assets')).filter((f) => /\.(js|css)$/.test(f)), text = new Map(assets.map((f) => [f, readFileSync(join(dist, 'assets', f), 'utf8')]))
const gz = new Map(assets.map((f) => [f, gzipSync(text.get(f), { level: 9 }).length])), sum = (set) => [...set].reduce((n, f) => n + (gz.get(f) ?? 0), 0)

/** What each import() of the page brings: the chunk, and all it leads to by the table of chunk-plugin.mjs. */
const steps = new Map(), html = readFileSync(join(dist, 'index.html'), 'utf8'), entry = text.get(/<script[^>]+src="[^"]*assets\/([^"]+\.js)"/.exec(html)[1])
const file = new Map(Object.entries(mapOf(html).imports).map(([k, f]) => [k, f.split('/').pop()])), named = [...file.values()]
const parts = /["'`]((?:[\da-z,]* ){200,}[\da-z,]*)["'`]/.exec(entry)[1].split(' ')
const take = (i, all = new Set()) => { if (!all.has(named[i])) { all.add(named[i]); for (const d of parts[i]?.split(',').filter(Boolean) ?? []) take(parseInt(d, 36), all) } return all }
for (const js of text.values()) for (const [, of] of js.matchAll(/import\("([\w.-]+)"\)/g)) if (file.has(of)) steps.set(file.get(of), take(named.indexOf(file.get(of))))
const failures = []
const first = new Set([...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="[^"]*assets\/([^"]+\.(?:js|css))"/g)].map((m) => m[1]))
for (const name of home) {
  const of = [...steps.keys()].find((f) => plain(f) === `${name}.js`)
  if (of) for (const f of steps.get(of)) first.add(f)
  else failures.push(`no chunk '${name}' is asked for any more: put what Home opens with into size.home of budgets.json`)
}
const later = [...steps].map(([f, all]) => [f, sum([...all].filter((x) => !first.has(x)))]).sort((a, b) => b[1] - a[1])
const workers = assets.filter((f) => f.includes('.worker-')).map((f) => [f, gz.get(f)]).sort((a, b) => b[1] - a[1])

if (process.argv.includes('--all')) for (const f of [...assets].sort((a, b) => gz.get(b) - gz.get(a))) console.log(`${first.has(f) ? 'first' : '     '}  ${kb(gz.get(f)).padStart(9)}  ${plain(f)}`)
const row = (key, what, n) => {
  console.log(`${free ? '    ' : n > limits[key] ? 'OVER' : 'ok  '}  ${what.padEnd(56)}${kb(n).padStart(10)}  ${free ? `(${kb(limits[key])} is the limit of dist)` : `≤ ${kb(limits[key])}`}`)
  if (!free && n > limits[key]) failures.push(`${what}: ${kb(n)} > ${kb(limits[key])}`)
}
row('first', `first load, ${first.size} files`, sum(first) + gzipSync(html, { level: 9 }).length)
row('page', `the largest later step: ${plain(later[0][0])}`, later[0][1])
row('worker', `the largest worker: ${plain(workers[0][0])}`, workers[0][1])
row('wasm', 'core.wasm', gzipSync(readFileSync(join(dist, 'core.wasm')), { level: 9 }).length)
row('all', `all JS and CSS, ${assets.length} files`, sum(assets))
console.log(`      next: ${later.slice(1, 5).map(([f, n]) => `${plain(f)} ${kb(n)}`).join(' · ')}`)
console.log(`      the first load's largest: ${[...first].sort((a, b) => gz.get(b) - gz.get(a)).slice(0, 6).map((f) => `${plain(f)} ${kb(gz.get(f))}`).join(' · ')}`)
// The client of the developers' reference server (WEB-146, scripts/reference/) and its address are in no build that ships.
for (const f of readdirSync(dist, { recursive: true })) if (/\.(js|html|css|json|webmanifest)$|_headers$/.test(f) && readFileSync(join(dist, f)).includes('pacer-reference')) failures.push(`${f}: the reference server's client is in it`)
// A chunk that names files it takes nothing from: Rollup's list of what its imports bring (vite.config.ts, SRV-89). A few are there for what they do, and so are the icons (icon-plugin.mjs).
const idle = [...text].filter(([f]) => f.endsWith('.js') && !f.includes('.worker-')).reduce((n, [, js]) => n + (js.match(/\bimport"(?!iconsMore")[^"]+"/g)?.length ?? 0), 0)
if (idle > 100) failures.push(`${idle} imports that take nothing: is output.hoistTransitiveImports false in vite.config.ts?`)
if (failures.length) { console.error(`\n${failures.join('\n')}`); process.exit(1) }
