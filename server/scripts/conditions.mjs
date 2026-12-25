// `node scripts/conditions.mjs`: the server as it would start outside of a developer's machine (src/ready.ts), on this one, with each condition of a release
// missing in turn, then with all there. A state and settings of its own in a temporary folder; its secret is made up for the run; no mail leaves (wrangler
// keeps it in a file). What is missing may be read in the log and nowhere else.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { experimental_readRawConfig } from 'wrangler'
import { done, ok } from './client.mjs'
import { databaseAt, open } from './state.mjs'

const here = new URL('..', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'pacer-conditions-')), state = join(dir, 'state'), config = join(dir, 'wrangler.json'), wrangler = join(here, 'node_modules/.bin/wrangler')
const port = await new Promise((yes) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => yes(p)) }) }), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', DO_NOT_TRACK: '1', CI: '1' }
/** The real settings, with these beside them. */
const { rawConfig: { $schema: _, ...base } } = experimental_readRawConfig({ config: join(here, 'wrangler.jsonc') })
const write = ({ mail = true, ...vars }) => writeFileSync(config, JSON.stringify({ ...base, main: join(here, 'src/index.ts'), assets: { ...base.assets, directory: join(here, '../web/dist-online') }, d1_databases: base.d1_databases.map((d) => ({ ...d, migrations_dir: join(here, 'migrations') })),
  vars: { ...base.vars, ...Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== undefined)) }, ...(mail ? { send_email: [{ name: 'EMAIL' }] } : {}) }))
const ALL = { MAIL_FROM: 'pacer@example.test', CODE_KEY: randomBytes(32).toString('hex'), TERMS_URL: 'https://example.test/terms', PRIVACY_URL: 'https://example.test/privacy', LEAST_AGE: '16' }
const ask = (path, { method = 'GET', body = '', ...headers } = {}) => new Promise((yes) => { const r = request({ host: '127.0.0.1', port, path, method, headers: { Origin: `http://127.0.0.1:${port}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (x) => { let s = ''; x.on('data', (b) => (s += b)); x.on('end', () => yes({ status: x.statusCode, text: s })) }); r.on('error', () => yes({ status: 0, text: '' })); r.end(body) })
const post = (path, ...args) => ask(`/api/${path}`, { method: 'POST', body: JSON.stringify({ ...args }) })
let log = '', server = null
/** Started anew each time: what an isolate knows is kept as long as it lives. */
async function start(settings) {
  await stop()
  write(settings)
  log = ''
  server = spawn(wrangler, ['dev', '--config', config, '--ip', '127.0.0.1', '--port', String(port), '--persist-to', state, '--show-interactive-dev-session=false'], { cwd: here, env, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const s of [server.stdout, server.stderr]) s.on('data', (b) => (log += b))
  for (let i = 0; i < 240 && !(await ask('/')).status; i++) await new Promise((r) => setTimeout(r, 250))
}
const stop = () => new Promise((yes) => { if (!server || server.exitCode !== null) return yes(); server.once('exit', yes); server.kill('SIGTERM') })
const PATHS = ['/', '/index.html', '/sw.js', '/core.wasm', '/media/x', '/api/live']
/** Everything is shut with one line that names nothing, and the log says why. */
async function refused(what, settings, why) {
  await start(settings)
  const all = [...await Promise.all(PATHS.map((p) => ask(p))), await post('social/feed'), await post('more/account/local', 'somebody'), await post('more/account/outbox', 'a@example.test'), await post('more/account/sendCode', 'a@example.test')]
  await new Promise((r) => setTimeout(r, 200))
  const said = log.split('\n').filter((l) => l.includes('"at":"ready"')), is = all.every((r) => r.status === 503 && r.text === 'Pacer is not open yet.\n') && said.length > 0 && said.every((l) => l.includes(why))
  ok(`shut: ${what}`, is)
  if (!is) console.log(all.map((r) => `${r.status} ${r.text.slice(0, 80)}`).join('\n'), '\n', log.slice(-1500))
  return said
}
try {
  write(ALL)
  const made = spawnSync(wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--config', config, '--persist-to', state], { cwd: here, env, encoding: 'utf8' })
  if (made.status) throw new Error(made.stderr)
  const bare = await refused('nothing is set, as wrangler.jsonc has it', { mail: false }, 'TERMS_URL')
  ok('all that is missing is named at once', ['EMAIL', 'CODE_KEY', 'TERMS_URL', 'PRIVACY_URL', 'LEAST_AGE'].every((x) => bare[0]?.includes(x)))
  await refused('no mail sender', { ...ALL, mail: false }, 'EMAIL')
  await refused('a secret that is too short', { ...ALL, CODE_KEY: 'short' }, 'CODE_KEY')
  await refused('no terms', { ...ALL, TERMS_URL: undefined }, 'TERMS_URL')
  await refused('a privacy text at no https address', { ...ALL, PRIVACY_URL: 'http://example.test/' }, 'PRIVACY_URL')
  await refused('no least age', { ...ALL, LEAST_AGE: '0' }, 'LEAST_AGE')
  const db = open(databaseAt(state))
  db.prepare("INSERT INTO users (id, handle, name, avatar_seed, created_at, sample) VALUES ('s-1', 'invented', 'Invented', 1, 0, 1)").run()
  await refused('a sample driver', ALL, 'sample rows')
  db.prepare("DELETE FROM users WHERE id = 's-1'").run()

  await start(ALL)
  const page = await ask('/'), code = await post('more/account/sendCode', 'a@example.test'), feed = await post('social/feed')
  ok('all there: the page, a question, a mail', page.status === 200 && page.text.includes('<html') && feed.status === 200 && code.status === 200)
  if (code.status !== 200) console.log(code.text, log.slice(-1500))
  ok('nothing of it kept to be read', db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n === 0 && db.prepare('SELECT COUNT(*) AS n FROM codes').get().n === 1)
  ok('and the local shortcut is not there', (await post('more/account/local', 'somebody')).status === 404 && (await post('more/account/outbox', 'a@example.test')).status === 404 && db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0)
  db.close()

  await start({ ...ALL, STAGE: 'local' })
  const forged = await ask('/', { Host: 'pacer.example', Origin: 'http://pacer.example' })
  ok('STAGE "local" at any other address: shut', forged.status === 503 && (await ask('/')).status === 200)
  if (forged.status !== 503) console.log(forged.status, forged.text.slice(0, 80))
} finally {
  await stop()
  rmSync(dir, { recursive: true, force: true })
}
done()
