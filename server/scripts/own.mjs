// A server of a script's own, with settings of its own (conditions.mjs, texts.mjs): the real wrangler.jsonc with these beside it, an empty database in a temporary
// folder, a free port of this machine. No mail leaves: wrangler keeps it in a file. `end` stops it and takes the folder away.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { freemem, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { experimental_readRawConfig } from 'wrangler'

/** Free as it is asked; below those that the system gives to whatever goes out, which took one before the server had it (as web/scripts/online.mjs has it). */
const freePort = async () => { for (;;) { const port = 11_000 + Math.floor(Math.random() * 20_000); if (await new Promise((yes) => { const s = createServer(); s.once('error', () => yes(false)); s.listen(port, '127.0.0.1', () => s.close(() => yes(true))) })) return port } }
/** Every process below this one. */
const under = (pid) => spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number).flatMap((p) => [p, ...under(p)])
/** How a process ended, and the memory free once it had: one that is killed for want of it says nothing itself. */
export const ending = (code, sig) => `${sig ? `signal ${sig}` : `exit code ${code}`}, ${Math.round(freemem() / 2 ** 20)} MB of memory free`
/** The last it wrote. */
export const last = (text, n = 40) => text.trimEnd().split('\n').slice(-n).map((l) => `        ${l.slice(0, 400)}`).join('\n')
/** All that a release needs (src/ready.ts), made up; the secret anew for each run. */
export const RELEASE = { MAIL_FROM: 'pacer@example.test', CODE_KEY: randomBytes(32).toString('hex'), TERMS_URL: 'https://example.test/terms', PRIVACY_URL: 'https://example.test/privacy', TEXTS_VERSION: 'v1', LEAST_AGE: '16' }
/** `on`: a state that is there already, instead of an empty one; it is not taken away. `main`: another beginning than the server's own (cuts.ts). `PACER_OWN_PORT`: where it is to be. */
export async function own(on, main = 'src/index.ts') {
  const here = fileURLToPath(new URL('..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-own-')), state = on ?? join(dir, 'state'), config = join(dir, 'wrangler.json'), wrangler = join(here, 'node_modules/.bin/wrangler')
  const port = +(process.env.PACER_OWN_PORT ?? 0) || await freePort(), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_HIDE_BANNER: 'true', DO_NOT_TRACK: '1', CI: '1' }
  const { rawConfig: { $schema: _, ...base } } = experimental_readRawConfig({ config: join(here, 'wrangler.jsonc') })
  const write = ({ mail = true, rate, ...vars }) => writeFileSync(config, JSON.stringify({ ...base, main: join(here, main), assets: { ...base.assets, directory: join(here, '../web/dist-online') }, d1_databases: base.d1_databases.map((d) => ({ ...d, migrations_dir: join(here, 'migrations') })),
    vars: { ...base.vars, ...Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== undefined)) }, ...(mail ? { send_email: [{ name: 'EMAIL' }] } : {}), ...(rate ? { ratelimits: Object.entries(rate).map(([name, limit], i) => ({ name, namespace_id: String(1001 + i), simple: { limit, period: 60 } })) } : {}) }))
  const ask = (path, { method = 'GET', body = '', ...headers } = {}) => new Promise((yes) => { const r = request({ host: '127.0.0.1', port, path, method, headers: { Origin: `http://127.0.0.1:${port}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (x) => { let s = ''; x.on('data', (b) => (s += b)); x.on('end', () => yes({ status: x.statusCode, text: s, headers: x.headers })) }); r.on('error', () => yes({ status: 0, text: '' })); r.end(body) })
  let log = '', server = null, meant = null   // meant: the one that is being ended here
  const stop = () => new Promise((yes) => { meant = server; if (!server || server.exitCode !== null || server.signalCode) return yes(); server.once('exit', yes); server.kill('SIGTERM') })
  /** Started anew each time: what an isolate knows is kept as long as it lives. */
  async function start(settings, more = []) {
    await stop()
    write(settings)
    // Its address may be somebody else's at that moment: again, three times at most. Wrangler's inspector takes one too, the first free one from 9229 on as it looks, and of two servers that
    // began together one died of it (SRV-94): with 0 the system gives it one as it is taken.
    for (let n = 1; ; n++) {
      log = ''
      const p = server = spawn(wrangler, ['dev', '--config', config, '--ip', '127.0.0.1', '--port', String(port), '--persist-to', state, '--inspector-port', '0', '--show-interactive-dev-session=false', ...more], { cwd: here, env, stdio: ['ignore', 'pipe', 'pipe'] })
      for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (log += b))
      const gone = () => p.exitCode !== null || p.signalCode !== null
      // Its own word first: whoever has the port may answer too.
      const ready = new RegExp(`Ready on .*:${port}\\b`)
      let up = false
      for (let i = 0; i < 240 && !gone() && !(up = ready.test(log) && !!(await ask('/')).status); i++) await new Promise((r) => setTimeout(r, 250))
      if (up && !gone()) { p.once('exit', (code, sig) => { if (meant !== p) { console.log(`FAIL the server ended by itself: ${ending(code, sig)}\n${last(log)}`); process.once('exit', () => { process.exitCode = 1 }) } }); return }
      if (n === 3 || !gone() || !/address already in use|EADDRINUSE/i.test(log)) { const how = gone() ? `ended: ${ending(p.exitCode, p.signalCode)}` : 'does not answer in a minute'; await stop(); throw new Error(`the server ${how}\n${last(log)}`) }
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
  const end = async () => { await stop(); rmSync(dir, { recursive: true, force: true }) }
  write({})
  const made = spawnSync(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--config', config, '--persist-to', state], { cwd: here, env, encoding: 'utf8' })
  if (made.status) { await end(); throw new Error(made.stderr) }
  /** To strike it down as a power cut does: nothing is finished, and nothing written that was not. Who is to be struck is looked up now, so that the blow itself takes no time. */
  function aim() {
    meant = server
    const all = [server.pid, ...under(server.pid)], gone = new Promise((r) => server.once('exit', r)), lives = (p) => { try { process.kill(p, 0); return true } catch { return false } }
    return async () => { for (const p of all) try { process.kill(p, 'SIGKILL') } catch { /* gone */ } await gone; while (all.some(lives)) await new Promise((r) => setTimeout(r, 20)) }
  }
  return { port, state, config, start, ask, aim, stop, log: () => log, end }
}
