// A stand-in for Cloudflare, for playing docs/DEPLOY.md from its first line to the last with nothing real (opening.mjs; SRV-102). It takes the place of `npx wrangler` and of `rclone`, for just those commands that stand in the guide:
// what is "remote" lies in the folder $PACER_STANDIN, "deploy" starts the very settings that would be sent in Miniflare, over https with a certificate of its own, and a mail goes into a file. It knows no account and asks nobody.
//   node cloudflare.mjs wrangler <as typed> | rclone <as typed>
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:https'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'

const at = process.env.PACER_STANDIN, here = fileURLToPath(new URL('..', import.meta.url)), [tool, ...args] = process.argv.slice(2)
const no = (why) => { console.error(`✘ [ERROR] ${why}`); process.exit(1) }, say = (s) => console.log(s)
if (!at) no('PACER_STANDIN names no folder.')
const file = join(at, 'account.json'), acc = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { databases: {}, buckets: {}, mail: [], workers: {} }, keep = () => writeFileSync(file, JSON.stringify(acc, null, 1))
const of = (k) => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1] }, state = join(at, '.wrangler/state'), wrangler = join(here, 'node_modules/.bin/wrangler'), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', DO_NOT_TRACK: '1', CI: '1', WRANGLER_HIDE_BANNER: 'true' }
Object.assign(process.env, { CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_SEND_METRICS: 'false' })
const real = (...a) => { const r = spawnSync(wrangler, a, { cwd: at, env, encoding: 'utf8', maxBuffer: 2 ** 28 }); if (r.status) no((r.stderr || r.stdout).trim().slice(-1500)); return r.stdout }
/** The settings named, held against what there is in the account: another id, or a name nobody made, is refused as it would be there. */
const config = () => {
  const c = of('--config') ?? no('Missing --config: which Worker?'), path = resolve(c); if (!existsSync(path)) no(`Could not read file: ${c}`)
  const s = JSON.parse(readFileSync(path, 'utf8')), [db] = s.d1_databases, [r2] = s.r2_buckets, is = acc.databases[db.database_name]
  if (!is || is.id !== db.database_id) no(`Couldn't find a D1 DB with the name '${db.database_name}' and the id ${db.database_id}`)
  if (!acc.buckets[r2.bucket_name] || (acc.buckets[r2.bucket_name].jurisdiction ?? '') !== (r2.jurisdiction ?? '')) no(`The specified bucket does not exist: ${r2.bucket_name}`)
  if (!acc.mail.includes(s.vars.MAIL_FROM.split('@')[1])) no(`Email sending is not enabled for ${s.vars.MAIL_FROM.split('@')[1]}`)
  return { s, path }
}
/** For what runs here the addresses are left out: with them wrangler takes every question for one at the first. */
const near = ({ s, path }) => { const { routes: _, ...local } = s, from = (p) => resolve(dirname(path), p), to = join(at, `${s.name}.json`); writeFileSync(to, JSON.stringify({ ...local, main: from(s.main), assets: { ...s.assets, directory: from(s.assets.directory) }, d1_databases: s.d1_databases.map((d) => ({ ...d, migrations_dir: from(d.migrations_dir) })) })); return to }
const down = (w) => { if (!w?.pid) return; try { process.kill(w.pid, 'SIGTERM') } catch { return } for (let i = 0; i < 200; i++) { try { process.kill(w.pid, 0) } catch { return } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50) } }
async function up(w) {
  down(w)
  const log = openSync(w.log, 'a'), p = spawn(wrangler, ['dev', '--config', w.near, '--local', '--ip', '127.0.0.1', '--port', String(w.port), '--local-protocol', 'https', '--upstream-protocol', 'https', '--inspector-port', '0', '--persist-to', state, '--show-interactive-dev-session=false', '--test-scheduled', ...Object.entries(w.secrets).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: here, env, stdio: ['ignore', log, log], detached: true })
  closeSync(log); p.unref(); w.pid = p.pid; keep()
  const answers = () => new Promise((yes) => { const r = request({ host: '127.0.0.1', port: w.port, path: '/', rejectUnauthorized: false, headers: { Host: w.host } }, (x) => { x.resume(); yes(x.statusCode) }); r.on('error', () => yes(0)); r.end() })
  for (let i = 0; i < 240; i++) { if (await answers()) return; await new Promise((r) => setTimeout(r, 250)) }
  no(`It does not answer. ${readFileSync(w.log, 'utf8').slice(-800)}`)
}

if (tool === 'wrangler') {
  const [a, b, c] = args, two = `${a} ${b}`
  if (a === 'login') say('Successfully logged in. (a stand-in: nobody was asked)')
  else if (a === 'whoami') say('You are logged in with an API Token of a stand-in.\n│ Account Name │ Account ID │\n│ Rehearsal    │ 00000000000000000000000000000000 │')
  else if (two === 'd1 create') { if (acc.databases[c]) no(`A database with that name already exists: ${c}`); acc.databases[c] = { id: randomUUID(), jurisdiction: of('--jurisdiction') }; keep(); say(`✅ Successfully created DB '${c}'\n\nTo access your new D1 Database in your Worker, add the following snippet to your configuration file:\n{\n  "d1_databases": [\n    {\n      "binding": "DB",\n      "database_name": "${c}",\n      "database_id": "${acc.databases[c].id}"\n    }\n  ]\n}`) }
  else if (a === 'r2' && b === 'bucket' && c === 'create') { const n = args[3]; if (acc.buckets[n]) no(`The bucket you tried to create already exists: ${n}`); acc.buckets[n] = { jurisdiction: of('--jurisdiction') }; keep(); say(`✅ Created bucket '${n}'`) }
  else if (a === 'email' && b === 'sending') { const d = args.at(-1); if (c === 'enable') { if (!acc.mail.includes(d)) acc.mail.push(d); keep(); say(`Email sending enabled for ${d}`) } else say(`DNS records for ${d}: SPF, DKIM, DMARC (a stand-in)`) }
  else if (a === 'd1' && b === 'migrations' && c === 'apply') { if (!args.includes('--remote')) no('Not --remote: that is this machine\'s, not the one out there.'); const x = config(); if (args[3] !== x.s.d1_databases[0].database_name) no(`Couldn't find a D1 DB with the name or binding '${args[3]}'`); say(real('d1', 'migrations', 'apply', args[3], '--local', '--config', near(x), '--persist-to', state)) }
  else if (a === 'd1' && b === 'execute') { if (!args.includes('--remote')) no('Not --remote.'); const x = config(), how = of('--file') ? ['--file', resolve(of('--file'))] : ['--command', of('--command')]; say(real('d1', 'execute', c, '--local', '--config', near(x), '--persist-to', state, ...how)) }
  else if (a === 'd1' && b === 'export') { const x = config(), to = resolve(of('--output')); real('d1', 'export', c, '--local', '--config', near(x), '--output', to); say(`Downloaded to ${to}`) }
  else if (a === 'deploy') {
    const x = config(), n = x.s.name, was = acc.workers[n], w = acc.workers[n] = { secrets: was?.secrets ?? {}, port: Number(process.env.PACER_STANDIN_PORT) || was?.port || no('PACER_STANDIN_PORT names no port.'), host: x.s.routes[0].pattern, log: join(at, `${n}.log`), pid: was?.pid, near: near(x) }
    await up(w); say(`Uploaded ${n}\nDeployed ${n} triggers\n${x.s.routes.map((r) => `  ${r.pattern} (custom domain)`).join('\n')}\n  schedule: ${x.s.triggers.crons.join(', ')}`)
  } else if (a === 'secret' && b === 'put') { const { s } = config(), w = acc.workers[s.name] ?? no(`There is no Worker ${s.name} yet.`), v = readFileSync(0, 'utf8').trim(); if (!v) no('Empty.'); w.secrets[c] = v; await up(w); say(`✨ Success! Uploaded secret ${c}`) }
  else if (a === 'secret' && b === 'delete') { const { s } = config(), w = acc.workers[s.name]; delete w.secrets[c]; await up(w); say(`✨ Success! Deleted secret ${c}`) }
  else if (a === 'tail') { const { s } = config(); say(readFileSync(acc.workers[s.name].log, 'utf8').slice(-6000)) }
  else if (a === 'delete') { const { s } = config(); down(acc.workers[s.name]); delete acc.workers[s.name]; keep(); say(`Successfully deleted ${s.name}`) }
  else no(`The stand-in does not know "wrangler ${args.join(' ')}". Is it in docs/DEPLOY.md? Then it has to learn it (server/scripts/cloudflare.mjs).`)
} else if (tool === 'rclone') {
  const [a, from, to] = args, bucket = (x) => { const n = /^r2:([\w-]+)$/.exec(x)?.[1]; return n && (acc.buckets[n] ? n : no(`directory not found: ${n}`)) }
  if (a === 'config') { acc.rclone = true; keep(); say('[r2]\ntype = s3') } else {
    if (!acc.rclone) no('didn\'t find section in config file ("r2")')
    const w = Object.values(acc.workers)[0] ?? no('No Worker yet.'), p = await getPlatformProxy({ configPath: w.near, persist: { path: join(state, 'v3') } })
    try {
      const all = []; for (let cursor; ;) { const l = await p.env.MEDIA.list({ cursor }); all.push(...l.objects.map((o) => o.key)); if (!l.truncated) break; cursor = l.cursor }
      if (a === 'lsf') say([...new Set(all.map((k) => (k.includes('/') ? `${k.split('/')[0]}/` : k)))].join('\n'))
      else if (a === 'sync' && bucket(from)) { const gone = of('--backup-dir'), next = `${to}.new`; rmSync(next, { recursive: true, force: true }); mkdirSync(next, { recursive: true }); for (const k of all) { mkdirSync(dirname(join(next, k)), { recursive: true }); writeFileSync(join(next, k), Buffer.from(await (await p.env.MEDIA.get(k)).arrayBuffer())) } if (existsSync(to)) { mkdirSync(dirname(gone), { recursive: true }); cpSync(to, gone, { recursive: true }); rmSync(to, { recursive: true }) } renameSync(next, to) }
      else no(`The stand-in does not know "rclone ${args.join(' ')}".`)
    } finally { await p.dispose() }
  }
} else no('node cloudflare.mjs wrangler <as typed> | rclone <as typed>')
