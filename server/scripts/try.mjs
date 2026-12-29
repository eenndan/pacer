// `npm run try`: against a running server (PACER_SERVER), every scripts/try/<part>.mjs, most of them at once, and which questions nobody answers yet.
//   npm run try -- <part of a name> …   those alone · --part 1/2   the first of two parts, each file in exactly one (deal.mjs)
import { readdirSync, readFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { as, BASE } from './client.mjs'
import { deal } from './deal.mjs'
import { stateOf } from './state.mjs'

const here = fileURLToPath(new URL('.', import.meta.url)), asked = process.argv.slice(2), at = asked.indexOf('--part'), [part, parts, more] = at < 0 ? [1, 1] : (asked.splice(at, 2)[1] ?? '').split('/').map(Number)
if (asked.some((a) => a.startsWith('--')) || more !== undefined || !(Number.isInteger(part) && Number.isInteger(parts) && part >= 1 && part <= parts)) { console.error('names, and --part I/N, 1 ≤ I ≤ N'); process.exit(2) }
const src = readFileSync(`${here}../src/methods.ts`, 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const nobody = await as(), paths = [...Object.keys(out.SOCIAL).map((m) => `social/${m}`), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.keys(t).map((m) => `${k}/${a}/${m}`)))]
const missing = (await Promise.all(paths.map(async (p) => ((await nobody.raw(p)).error?.message === 'There is no such question.' ? p : null)))).filter(Boolean)
console.log(`${paths.length - missing.length} of ${paths.length} questions are answered${missing.length ? `; not yet: ${missing.join(' ')}` : ''}`)
// Staff are made on the disk alone, so for the checks of what they do too.
await as('ties_staff')
const made = spawnSync(process.execPath, [`${here}staff.mjs`, 'ties_staff', '--state', stateOf(BASE)], { encoding: 'utf8' })
if (made.status) { console.error(`${made.stderr}Which state is the server at ${BASE} on? PACER_STATE=<folder>`); process.exit(1) }
const files = readdirSync(`${here}try`).filter((f) => f.endsWith('.mjs') && (!asked.length || asked.some((a) => f.includes(a))))
if (!files.length) { console.error(`no part is called ${asked.join(', ')}`); process.exit(2) }
const run = (f) => new Promise((ok) => { const p = spawn(process.execPath, [`${here}try/${f}`], { stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; p.stdout.on('data', (b) => (o += b)); p.stderr.on('data', (b) => (o += b)); p.on('close', (c) => { console.log(c ? `== ${f} FAILED\n${o}` : `ok ${f} (${o.split('\n').filter((l) => l.startsWith('ok')).length} checks)`); ok(c) }) })
const { alone, beside } = deal(files, part, parts), bad = []
if (parts > 1) console.log(`part ${part} of ${parts}: ${alone.length + beside.length} of ${files.length} files`)
for (const f of alone) bad.push(await run(f))
bad.push(...await Promise.all(beside.map(run)))
process.exit(bad.some(Boolean) ? 1 : 0)
