// A server of a script's own, with settings of its own (conditions.mjs, texts.mjs): the real wrangler.jsonc with these beside it, an empty database in a temporary
// folder, a free port of this machine. No mail leaves: wrangler keeps it in a file. `end` stops it and takes the folder away.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { experimental_readRawConfig } from 'wrangler'

/** Free as it is asked; below those that the system gives to whatever goes out, which took one before the server had it (as web/scripts/online.mjs has it). */
const freePort = async () => { for (;;) { const port = 11_000 + Math.floor(Math.random() * 20_000); if (await new Promise((yes) => { const s = createServer(); s.once('error', () => yes(false)); s.listen(port, '127.0.0.1', () => s.close(() => yes(true))) })) return port } }
/** Every process below this one. */
const under = (pid) => spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number).flatMap((p) => [p, ...under(p)])
/** All that a release needs (src/ready.ts), made up; the secret anew for each run. */
export const RELEASE = { MAIL_FROM: 'pacer@example.test', CODE_KEY: randomBytes(32).toString('hex'), TERMS_URL: 'https://example.test/terms', PRIVACY_URL: 'https://example.test/privacy', TEXTS_VERSION: 'v1', LEAST_AGE: '16' }
/** `on`: a state that is there already, instead of an empty one; it is not taken away. `main`: another beginning than the server's own (cuts.ts). `PACER_OWN_PORT`: where it is to be. */
export async function own(on, main = 'src/index.ts') {
  const here = new URL('..', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'pacer-own-')), state = on ?? join(dir, 'state'), config = join(dir, 'wrangler.json'), wrangler = join(here, 'node_modules/.bin/wrangler')
  const port = +(process.env.PACER_OWN_PORT ?? 0) || await freePort(), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', DO_NOT_TRACK: '1', CI: '1' }
  const { rawConfig: { $schema: _, ...base } } = experimental_readRawConfig({ config: join(here, 'wrangler.jsonc') })
  const write = ({ mail = true, rate, ...vars }) => writeFileSync(config, JSON.stringify({ ...base, main: join(here, main), assets: { ...base.assets, directory: join(here, '../web/dist-online') }, d1_databases: base.d1_databases.map((d) => ({ ...d, migrations_dir: join(here, 'migrations') })),
    vars: { ...base.vars, ...Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== undefined)) }, ...(mail ? { send_email: [{ name: 'EMAIL' }] } : {}), ...(rate ? { ratelimits: Object.entries(rate).map(([name, limit], i) => ({ name, namespace_id: String(1001 + i), simple: { limit, period: 60 } })) } : {}) }))
  const ask = (path, { method = 'GET', body = '', ...headers } = {}) => new Promise((yes) => { const r = request({ host: '127.0.0.1', port, path, method, headers: { Origin: `http://127.0.0.1:${port}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (x) => { let s = ''; x.on('data', (b) => (s += b)); x.on('end', () => yes({ status: x.statusCode, text: s, headers: x.headers })) }); r.on('error', () => yes({ status: 0, text: '' })); r.end(body) })
  let log = '', server = null
  const stop = () => new Promise((yes) => { if (!server || server.exitCode !== null || server.signalCode) return yes(); server.once('exit', yes); server.kill('SIGTERM') })
  /** Started anew each time: what an isolate knows is kept as long as it lives. */
  async function start(settings, more = []) {
    await stop()
    write(settings)
    // An address of its own or of wrangler's inspector may be somebody else's at that moment: again, three times at most. It was waited for a minute, dead.
    for (let n = 1; ; n++) {
      log = ''
      const p = server = spawn(wrangler, ['dev', '--config', config, '--ip', '127.0.0.1', '--port', String(port), '--persist-to', state, '--show-interactive-dev-session=false', ...more], { cwd: here, env, stdio: ['ignore', 'pipe', 'pipe'] })
      for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (log += b))
      for (let i = 0; i < 240 && p.exitCode === null && !(await ask('/')).status; i++) await new Promise((r) => setTimeout(r, 250))
      if (p.exitCode === null || n === 3 || !/address already in use|EADDRINUSE/i.test(log)) return
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
  const end = async () => { await stop(); rmSync(dir, { recursive: true, force: true }) }
  write({})
  const made = spawnSync(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--config', config, '--persist-to', state], { cwd: here, env, encoding: 'utf8' })
  if (made.status) { await end(); throw new Error(made.stderr) }
  /** To strike it down as a power cut does: nothing is finished, and nothing written that was not. Who is to be struck is looked up now, so that the blow itself takes no time. */
  function aim() {
    const all = [server.pid, ...under(server.pid)], gone = new Promise((r) => server.once('exit', r)), lives = (p) => { try { process.kill(p, 0); return true } catch { return false } }
    return async () => { for (const p of all) try { process.kill(p, 'SIGKILL') } catch { /* gone */ } await gone; while (all.some(lives)) await new Promise((r) => setTimeout(r, 20)) }
  }
  return { port, state, config, start, ask, aim, stop, log: () => log, end }
}
