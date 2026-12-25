// `npm run dev`: the page and its server at http://localhost:8787, all on this machine, no account. What it keeps is in .state/ (`--fresh` starts over).
//   --no-build   the page as it was built last      --no-seed   nobody and nothing there      --port 8790   --state <folder>
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join, resolve } from 'node:path'
import { serving } from './state.mjs'

const here = new URL('..', import.meta.url).pathname, args = process.argv.slice(2), has = (a) => args.includes(a), of = (a, d) => (has(a) ? args[args.indexOf(a) + 1] : d)
const state = resolve(of('--state', join(here, '.state'))), port = of('--port', '8787'), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', DO_NOT_TRACK: '1', CI: '1' }
const run = (cmd, a, cwd = here) => { const r = spawnSync(cmd, a, { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status) process.exit(r.status) }
const wrangler = join(here, 'node_modules/.bin/wrangler'), web = join(here, '../web')
if (has('--fresh') && state === join(here, '.state')) rmSync(state, { recursive: true, force: true })
const fresh = !existsSync(state)
if (!has('--no-build') || !existsSync(join(web, 'dist-online/index.html'))) run('node', ['online/build.mjs'], web)
run(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--persist-to', state])
if (fresh && !has('--no-seed')) { run(join(web, 'node_modules/.bin/tsx'), ['scripts/seed.ts', join(state, 'seed.sql')]); run(wrangler, ['d1', 'execute', 'pacer', '--local', '--persist-to', state, '--file', join(state, 'seed.sql')]) }
serving(state, port)
// The one secret (src/ctx.ts ADDRESS_KEY): made here, and kept with the database, whose hashes are of no use without it.
const key = join(state, 'v3/address-key')
if (!existsSync(key)) writeFileSync(key, randomBytes(32).toString('base64url'), { mode: 0o600 })
const p = spawn(wrangler, ['dev', '--ip', '127.0.0.1', '--port', port, '--persist-to', state, '--var', 'STAGE:local', '--var', `ADDRESS_KEY:${readFileSync(key, 'utf8').trim()}`, '--show-interactive-dev-session=false', '--test-scheduled'], { cwd: here, env, stdio: 'inherit' })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
p.on('exit', (code) => process.exit(code ?? 0))
