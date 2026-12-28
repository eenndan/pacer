// `npm run try`: against a running server (PACER_SERVER), every scripts/try/<part>.mjs, most of them at once, and which questions nobody answers yet.
import { readdirSync, readFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { as, BASE } from './client.mjs'
import { stateOf } from './state.mjs'

const here = new URL('.', import.meta.url).pathname, asked = process.argv.slice(2)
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
const run = (f) => new Promise((ok) => { const p = spawn(process.execPath, [`${here}try/${f}`], { stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; p.stdout.on('data', (b) => (o += b)); p.stderr.on('data', (b) => (o += b)); p.on('close', (c) => { console.log(c ? `== ${f} FAILED\n${o}` : `ok ${f} (${o.split('\n').filter((l) => l.startsWith('ok')).length} checks)`); ok(c) }) })
// These hold the whole store against the page's own functions, or one reader's against another's, so nobody may add to it meanwhile, or (places) add to it all the time, or (level) take away laps that others found, or (short) make every lap there short, or (marked) need a figure nobody has worked out yet, or (day) say how long an answer took, which beside twenty others is how long those take, or (health) measure how large all of it is, where front lays in 6 MB beside it and 4 are let pass, or (settled) see that a board still waits for the clean-up, which others call, or (lines) go by the laps on Explore, where laps.mjs shares one whose numbers do not get shorter, or (strangers) clear what everybody was counted for codes, or (wellknown) lay in a thousand laps, 6 MB, while health.mjs watches how large the store is: by themselves, first.
const alone = files.filter((f) => /^(feeds|shut|boards|pages|lately|tracks|places|light|known|level|short|day|order|marked|strangers|sifted|wellknown|health|settled|lines)\.mjs$/.test(f)), bad = []
for (const f of alone) bad.push(await run(f))
bad.push(...await Promise.all(files.filter((f) => !alone.includes(f)).map(run)))
process.exit(bad.some(Boolean) ? 1 : 0)
