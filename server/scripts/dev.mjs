// `npm run dev`: the page and its server at http://localhost:8787, all on this machine, no account. What it keeps is in .state/ (`--fresh` starts over).
// The page is built where something of it changed since.
//   --no-build   the page as it was built last      --no-seed   nobody and nothing there      --port 8790   --state <folder>
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { page } from './page.mjs'
import { databaseAt, open, servedBy, serving } from './state.mjs'

const here = fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2), has = (a) => args.includes(a), of = (a, d) => (has(a) ? args[args.indexOf(a) + 1] : d)
// By itself wrangler asks Cloudflare where in the world this machine is, for `req.cf`, and npm whether there is a newer wrangler: a server of one's own tells nobody that it runs.
const state = resolve(of('--state', join(here, '.state'))), port = of('--port', '8787'), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_HIDE_BANNER: 'true', DO_NOT_TRACK: '1', CI: '1' }
const lacks = ['web', 'server'].filter((p) => !existsSync(join(here, '..', p, 'node_modules')))
if (lacks.length) { console.error(`What it needs is not installed yet. First, in ${lacks.map((p) => `${p}/`).join(' and in ')}: npm install`); process.exit(1) }
const run = (cmd, a, cwd = here) => { const r = spawnSync(cmd, a, { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] }); if (r.error) console.error(`${cmd} could not be started: ${r.error.message}`); if (r.status !== 0) process.exit(r.status || 1) }
const wrangler = join(here, 'node_modules/.bin/wrangler'), web = join(here, '../web')
if (has('--fresh') && state === join(here, '.state')) rmSync(state, { recursive: true, force: true })
try { page(has('--no-build'), env) } catch (e) { process.exit(e.status ?? 1) }
/** Whether a migration is not in the store yet. Asked of the file itself: wrangler takes seconds to find that there is none. */
const waiting = () => {
  const file = databaseAt(state)
  if (!file) return true
  const db = open(file, true)
  try { const had = new Set(db.prepare('SELECT name FROM d1_migrations').all().map((r) => r.name)); return readdirSync(join(here, 'migrations')).some((f) => f.endsWith('.sql') && !had.has(f)) } catch { return true } finally { db.close() }
}
/** The first store is filled in a folder of its own and takes its place once it is whole: broken off in the middle, by Ctrl+C in a minute in which nothing is said, it was taken for one in use, and Pacer was empty ever after.
 *  What such a one left goes with the next, where its process is gone: folders of that very name, which nobody makes but this. */
function first() {
  const making = `${state}.making-${process.pid}`, name = `${basename(state)}.making-`
  mkdirSync(dirname(state), { recursive: true })
  for (const f of readdirSync(dirname(state))) if (f.startsWith(name) && /^\d+$/.test(f.slice(name.length))) try { process.kill(+f.slice(name.length), 0) } catch (e) { if (e.code === 'ESRCH') rmSync(join(dirname(state), f), { recursive: true, force: true }) }
  rmSync(making, { recursive: true, force: true })
  run(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--persist-to', making])
  if (!has('--no-seed')) { run(join(web, 'node_modules/.bin/tsx'), ['scripts/seed.ts', join(making, 'seed.sql')]); run(wrangler, ['d1', 'execute', 'pacer', '--local', '--persist-to', making, '--file', join(making, 'seed.sql')]) }
  // Two windows, for the first one said nothing: whoever is done first has made it.
  try { renameSync(making, state) } catch (e) { if (!existsSync(state)) throw e; rmSync(making, { recursive: true, force: true }) }
}
if (!existsSync(state)) first(); else if (waiting()) run(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--persist-to', state])
// A second one on the same store would write itself down over the first, which nobody would know of any more (update.mjs).
const on = servedBy(state)
if (on && await fetch(`http://127.0.0.1:${on.port}`).then(() => true, () => false)) { console.error(`It runs already: http://localhost:${on.port}. Ctrl+C in the window where it runs ends it.`); process.exit(1) }
serving(state, port)
// The inspector's address from the system, as it is taken: two servers that began together chose the same one, and one died of it (SRV-94).
const p = spawn(wrangler, ['dev', '--ip', '127.0.0.1', '--port', port, '--inspector-port', '0', '--persist-to', state, '--var', 'STAGE:local', '--show-interactive-dev-session=false', '--test-scheduled'], { cwd: here, env, stdio: 'inherit' })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
// `wrangler dev` never comes by itself with the clean-up (src/cron.ts): files nobody has any more, challenges that end, names and boards that wait. In a state named by --state, which is for trying things, it comes when it is asked for.
if (!has('--state')) { const clean = () => void fetch(`http://127.0.0.1:${port}/__scheduled?cron=*`).catch(() => {}); setTimeout(clean, 6e4).unref(); setInterval(clean, 9e5).unref() }
p.on('exit', (code, sig) => { if (sig) console.error(`wrangler ended by the signal ${sig}`); process.exit(code ?? (sig === 'SIGINT' || sig === 'SIGTERM' ? 0 : 1)) })
