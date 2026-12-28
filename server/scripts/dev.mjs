// `npm run dev`: the page and its server at http://localhost:8787, all on this machine, no account. What it keeps is in .state/ (`--fresh` starts over).
// The page is built where something of it changed since.
//   --no-build   the page as it was built last      --no-seed   nobody and nothing there      --port 8790   --state <folder>
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { databaseAt, open, serving } from './state.mjs'

const here = new URL('..', import.meta.url).pathname, args = process.argv.slice(2), has = (a) => args.includes(a), of = (a, d) => (has(a) ? args[args.indexOf(a) + 1] : d)
const state = resolve(of('--state', join(here, '.state'))), port = of('--port', '8787'), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', DO_NOT_TRACK: '1', CI: '1' }
const run = (cmd, a, cwd = here) => { const r = spawnSync(cmd, a, { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status) process.exit(r.status) }
const wrangler = join(here, 'node_modules/.bin/wrangler'), web = join(here, '../web')
if (has('--fresh') && state === join(here, '.state')) rmSync(state, { recursive: true, force: true })
const fresh = !existsSync(state)
/** When something the page is built from was changed last: every file and folder of web/ but what is made there, and of our own src/, which it takes its questions from (a folder too, for what was taken out
 *  of it leaves no other sign). By when it came to be so on this disk (ctime): a copy may bring an older date along. */
const MADE = /^(node_modules|dist.*|docs)$/
const changed = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, f) => (MADE.test(f.name) || (f.isDirectory() && f.name[0] === '.') ? n : Math.max(n, f.isDirectory() ? changed(join(dir, f.name)) : statSync(join(dir, f.name)).ctimeMs)), dir === web ? 0 : statSync(dir).ctimeMs)
const built = join(here, '.wrangler/page-built'), index = join(web, 'dist-online/index.html'), packages = join(web, 'node_modules/.package-lock.json')
/** What else it goes by: the page that lies there, whoever built it, what is in web/ itself, and what is said to the build. */
const beside = () => JSON.stringify([web, statSync(index).mtimeMs, readdirSync(web).filter((f) => !MADE.test(f)).sort(), Object.entries(process.env).filter(([k]) => k.startsWith('VITE_')).sort()])
/** The page as it was built last is the page there is: twenty seconds that every start took. */
const same = () => { try { const was = JSON.parse(readFileSync(built, 'utf8')); return was.beside === beside() && Math.max(changed(web), changed(join(here, 'src')), statSync(packages).ctimeMs) < was.at } catch { return false } }
if (!existsSync(index) || !(has('--no-build') || same())) {
  const at = Date.now()   // what is saved while it is being built is not in it
  rmSync(built, { force: true })
  run('node', ['online/build.mjs'], web)
  mkdirSync(join(here, '.wrangler'), { recursive: true })
  writeFileSync(built, JSON.stringify({ at, beside: beside() }))
}
/** Whether a migration is not in the store yet. Asked of the file itself: wrangler takes seconds to find that there is none. */
const waiting = () => {
  const file = databaseAt(state)
  if (!file) return true
  const db = open(file, true)
  try { const had = new Set(db.prepare('SELECT name FROM d1_migrations').all().map((r) => r.name)); return readdirSync(join(here, 'migrations')).some((f) => f.endsWith('.sql') && !had.has(f)) } catch { return true } finally { db.close() }
}
if (waiting()) run(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--persist-to', state])
if (fresh && !has('--no-seed')) { run(join(web, 'node_modules/.bin/tsx'), ['scripts/seed.ts', join(state, 'seed.sql')]); run(wrangler, ['d1', 'execute', 'pacer', '--local', '--persist-to', state, '--file', join(state, 'seed.sql')]) }
serving(state, port)
// The inspector's address from the system, as it is taken: two servers that began together chose the same one, and one died of it (SRV-94).
const p = spawn(wrangler, ['dev', '--ip', '127.0.0.1', '--port', port, '--inspector-port', '0', '--persist-to', state, '--var', 'STAGE:local', '--show-interactive-dev-session=false', '--test-scheduled'], { cwd: here, env, stdio: 'inherit' })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
// `wrangler dev` never comes by itself with the clean-up (src/cron.ts): files nobody has any more, challenges that end, names and boards that wait. In a state named by --state, which is for trying things, it comes when it is asked for.
if (!has('--state')) { const clean = () => void fetch(`http://127.0.0.1:${port}/__scheduled?cron=*`).catch(() => {}); setTimeout(clean, 6e4).unref(); setInterval(clean, 9e5).unref() }
p.on('exit', (code, sig) => { if (sig) console.error(`wrangler ended by the signal ${sig}`); process.exit(code ?? (sig === 'SIGINT' || sig === 'SIGTERM' ? 0 : 1)) })
