// A server for each case of the pages' contract suite (web/scripts/social-contract.mjs --target server): contract.ts on a store of its own, seeded with the sample's drivers.
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'

const here = new URL('..', import.meta.url).pathname, wrangler = join(here, 'node_modules/.bin/wrangler'), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', DO_NOT_TRACK: '1', CI: '1' }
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
/** One of them, on 127.0.0.1:`port`, which hands out the page in `site`. */
export async function start({ seeded, site, tmp, port }) {
  const state = mkdtempSync(join(tmp, 'state-'))
  cpSync(seeded.state, state, { recursive: true })
  const child = spawn(wrangler, ['dev', seeded.code, '--config', join(here, 'wrangler.jsonc'), '--no-bundle', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', state, '--assets', site, '--var', 'STAGE:local', '--show-interactive-dev-session=false', '--log-level', 'error'], { cwd: here, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let said = ''
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { said = (said + d).slice(-20000) })
  const gone = new Promise((ok) => child.once('exit', ok)), url = `http://127.0.0.1:${port}/`
  let over = false
  void gone.then(() => { over = true })
  for (let i = 0; ; i++) {
    if (over || i > 300) throw new Error(`the server did not start: ${said.slice(-500)}`)
    if (await fetch(`${url}scripts/contract/index.html`).then((r) => r.ok, () => false)) break
    await new Promise((r) => setTimeout(r, 200))
  }
  return { url, said: () => said, stop: async () => { child.kill('SIGTERM'); await gone } }
}
