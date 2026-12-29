// A server for each case of the pages' contract suite (web/scripts/social-contract.mjs --target server): contract.ts on a store of its own, seeded with the sample's drivers.
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('..', import.meta.url)), wrangler = join(here, 'node_modules/.bin/wrangler'), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_HIDE_BANNER: 'true', DO_NOT_TRACK: '1', CI: '1' }
const run = (cmd, a) => { const r = spawnSync(cmd, a, { cwd: here, env, encoding: 'utf8' }); if (r.status) throw new Error(`${a[0]}: ${r.stderr || r.stdout}`) }

/** The store every case begins with, and the server built once, so that a file saved meanwhile starts none of them anew; answers with where they are. */
export function prepare(tmp) {
  const state = join(tmp, 'seeded'), rows = join(tmp, 'seed.sql')
  run(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--persist-to', state])
  run(join(here, '../web/node_modules/.bin/tsx'), ['scripts/seed.ts', rows])
  run(wrangler, ['d1', 'execute', 'pacer', '--local', '--persist-to', state, '--file', rows])
  const code = join(tmp, 'code/index.js')
  run(join(here, 'node_modules/.bin/esbuild'), ['scripts/contract.ts', '--bundle', '--format=esm', '--target=es2023', '--conditions=workerd,worker,browser', '--external:cloudflare:*', '--external:node:*', '--jsx=automatic', '--jsx-import-source=preact', `--outfile=${code}`])
  return { state, code }
}
/** One of them on 127.0.0.1, which hands out the page in `site`. `port`: gives a free one; it is free as it is asked, and may be somebody else's by the time the server takes it: then with the next, three times at most. */
export async function start({ seeded, site, tmp, port }) {
  for (let n = 1; ; n++) try { return await at({ seeded, site, tmp, port: await port() }) } catch (e) { if (n === 3 || !/address already in use|EADDRINUSE/i.test(e.message)) throw e }
}
async function at({ seeded, site, tmp, port }) {
  const state = mkdtempSync(join(tmp, 'state-'))
  cpSync(seeded.state, state, { recursive: true })
  const child = spawn(wrangler, ['dev', seeded.code, '--config', join(here, 'wrangler.jsonc'), '--no-bundle', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', state, '--assets', site, '--var', 'STAGE:local', '--show-interactive-dev-session=false', '--log-level', 'info'], { cwd: here, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let said = ''
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { said = (said + d).slice(-200_000) })
  // Its last word comes after its end; whoever it leaves behind may hold the pipe open, and is waited for a second and no longer.
  const within = (p, ms) => { let t; return Promise.race([p.then(() => true), new Promise((ok) => { t = setTimeout(ok, ms, false) })]).finally(() => clearTimeout(t)) }
  const said_all = new Promise((ok) => child.once('close', ok)), gone = new Promise((ok) => child.once('exit', ok)).then(() => within(said_all, 1000))
  const end_it = async () => { child.kill('SIGTERM'); if (!await within(gone, 10_000)) { child.kill('SIGKILL'); await gone } }
  const url = `http://127.0.0.1:${port}/`
  let over = false
  void gone.then(() => { over = true })
  for (const end = Date.now() + 60_000; ;) {
    if (!over && Date.now() > end) await end_it()
    if (over) throw new Error(`the server did not start: ${said.slice(-1500)}`)
    // Its own word first: whoever has its address may answer too, another case's server as well, or take the question and never answer.
    if (new RegExp(`Ready on .*:${port}\\b`).test(said) && await fetch(`${url}scripts/contract/index.html`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)) break
    await new Promise((r) => setTimeout(r, 200))
  }
  return { url, said: () => said, stop: end_it }
}
