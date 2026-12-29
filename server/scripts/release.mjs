// `npm run release -- <what>`: what a release on Cloudflare needs, made and tried on this machine (docs/DEPLOY.md, "The way through"; SRV-102). It deploys nothing, signs in nowhere, and puts no secret into a file.
//   new <name>              an empty sheet to fill in: .release/<name>.json. One for trying (`try`), one for the real one (`pacer`).
//   check <name>            looks at every line of it, makes .release/<name>.wrangler.json of it, builds the page, packs the Worker as a deploy would, starts it here with a made-up secret on an empty
//                           database, and says what is to be typed next, in order. --no-build: the page as it was built last.
//   look <https://address>  asks a server that is out there what a stranger would, and says what is not as it should be. It changes nothing.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { experimental_readRawConfig } from 'wrangler'

const here = fileURLToPath(new URL('..', import.meta.url)), dir = join(here, '.release'), [what, name = ''] = process.argv.slice(2).filter((a) => !a.startsWith('--')), has = (a) => process.argv.includes(a)
const stop = (why) => { console.error(why); process.exit(1) }
let bad = 0
const ok = (line, is, why = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${line}${!is && why ? `\n       ${why}` : ''}`); return is }
/** What is asked for, what it is, and whether an answer will do. */
const SHEET = {
  host: ['pacer.example', 'the address people will open: without https:// before it and without a / after it. Choose it once: passkeys belong to it', (v) => /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) && !/\.(example|test|invalid|localhost|workers\.dev)$/.test(v)],
  jurisdiction: ['eu', '"eu", if the data is to stay in the European Union, or "" for wherever Cloudflare puts it. Cannot be changed later', (v) => v === '' || v === 'eu'],
  databaseId: ['', 'the id that "wrangler d1 create" prints, with its four dashes: 8, 4, 4, 4 and 12 signs', (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v) && !/^[0-]+$/.test(v)],
  mailFrom: ['pacer@pacer.example', 'whom the codes come from: an address of your own domain, the one "wrangler email sending enable" took up; none of a mail provider', (v) => !/@(gmail|googlemail|outlook|hotmail|icloud|yahoo|gmx|web|proton(mail)?|me|live)\.[a-z.]+$/i.test(v) && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) && !/\.(example|test)$/.test(v)],
  terms: ['https://', 'where the terms can be read: a whole address that begins with https://', (v) => web(v)],
  privacy: ['https://', 'where the privacy text can be read: a whole address that begins with https://', (v) => web(v)],
  textsVersion: ['', 'a short name for this wording of the two, as 2027-01: with another one everybody is asked again', (v) => /^[\w.-]{1,40}$/.test(v)],
  leastAge: [null, 'how old somebody must be at the least: a number from 13 to 21, without quotation marks', (v) => Number.isInteger(v) && v >= 13 && v <= 21],
  contact: ['', 'an address strangers can write to; it is shown on "Report a problem"', (v) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)],
  database: ['', 'may stay "": the name of the database, where it is another than this sheet\'s (after a breakdown, section 7)', (v) => v === '' || /^[a-z][a-z0-9-]{1,40}$/.test(v), true],
  bucket: ['', 'may stay "": the name of the bucket, where it is another than this sheet\'s and -media', (v) => v === '' || /^[a-z][a-z0-9-]{1,50}$/.test(v), true],
  turnstileSiteKey: ['', 'may stay "": the site key of Turnstile, once it is set up (section 8)', (v) => typeof v === 'string', true],
}
const web = (v) => { try { return new URL(v).protocol === 'https:' && !/\.(example|test)$/.test(new URL(v).hostname) } catch { return false } }
const migrations = readdirSync(join(here, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
/** The real wrangler.jsonc with what is this release's own: what the two have in common cannot come apart. Paths go from .release/. */
function configOf(a) {
  const { rawConfig: { $schema: _, dev: _dev, ...base } } = experimental_readRawConfig({ config: join(here, 'wrangler.jsonc') })
  const { database_id: _id, ...db } = base.d1_databases[0]
  return { ...base, name, main: '../src/index.ts', assets: { ...base.assets, directory: '../../web/dist-online' }, workers_dev: false, preview_urls: false,
    routes: [a.host, ...(a.turnstileSiteKey ? [`check.${a.host}`] : [])].map((pattern) => ({ pattern, custom_domain: true })),
    d1_databases: [{ ...db, database_name: a.database || name, database_id: a.databaseId, migrations_dir: '../migrations' }],
    r2_buckets: [{ ...base.r2_buckets[0], bucket_name: a.bucket || `${name}-media`, ...(a.jurisdiction ? { jurisdiction: a.jurisdiction } : {}) }],
    send_email: [{ name: 'EMAIL' }],
    ratelimits: [['RATE', 3000], ['RATE_MEDIA', 6000]].map(([n, limit], i) => ({ name: n, namespace_id: String(1001 + i + (name === 'pacer' ? 0 : 1000)), simple: { limit, period: 60 } })),
    vars: { STAGE: 'open', NEEDS: migrations.join(' '), MAIL_FROM: a.mailFrom, TERMS_URL: a.terms, PRIVACY_URL: a.privacy, TEXTS_VERSION: a.textsVersion, LEAST_AGE: String(a.leastAge), CONTACT_MAIL: a.contact, ...(a.turnstileSiteKey ? { TURNSTILE_SITE_KEY: a.turnstileSiteKey } : {}) } }
}
/** What anybody can see from outside. `ask(path, how)` answers { status, headers, text }. */
async function lookAt(ask, { check = false } = {}) {
  const page = await ask('/')
  if (page.status === 503 && /not open yet/.test(page.text)) return ok('it is open', false, `it answers "Pacer is not open yet": something of what it needs is missing. The log says what: npx wrangler tail --config .release/<name>.wrangler.json, then open the page once more and read "missing"`)
  if (!ok('the page comes', page.status === 200 && /<html/i.test(page.text), `it answered ${page.status}: ${page.text.slice(0, 120)}`)) return
  const post = (path, body = '{}') => ask(`/api/${path}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } })
  const [feed, local, outbox, live, media, state] = await Promise.all([post('social/feed'), post('more/account/local', '{"0":"somebody"}'), post('more/account/outbox', '{"0":"a@example.org"}'), ask('/api/live'), ask('/media/x'), post('more/account/state')])
  const v = (r) => { try { return JSON.parse(r.text) } catch { return {} } }
  ok('it answers questions, and its database is there', feed.status === 200 && Array.isArray(v(feed).value?.items), `social/feed: ${feed.status} ${feed.text.slice(0, 120)}`)
  ok('nobody can sign in by a name alone, nor read the mails', local.status === 404 && outbox.status === 404 && v(state).value?.local === false, 'STAGE is "local" there: take it away at once')
  ok('nothing is handed out to somebody who may not have it', media.status === 404 && live.status >= 400)
  ok('browsers are told to come over https alone', /max-age=\d{6}/.test(page.headers['strict-transport-security'] ?? ''))
  ok('the page may load nothing of anybody else\'s', /default-src/.test(page.headers['content-security-policy'] ?? ''))
  if (check) { const c = await ask('/', { check: true }); ok('the small window that asks whether a person is there (Turnstile)', c.status === 200 && /challenges\.cloudflare\.com/.test(c.headers['content-security-policy'] ?? ''), 'the second custom domain, check.<address>, is missing or not ready yet (section 8)') }
}
const wrangler = join(here, 'node_modules/.bin/wrangler'), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', DO_NOT_TRACK: '1', CI: '1', WRANGLER_HIDE_BANNER: 'true' }

if (what === 'new') {
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(name)) stop('A name of small letters: npm run release -- new pacer')
  const file = join(dir, `${name}.json`)
  if (existsSync(file)) stop(`${file} is there already. Open it and fill it in.`)
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, `${JSON.stringify({ '//': Object.fromEntries(Object.entries(SHEET).map(([k, [, line]]) => [k, line])), ...Object.fromEntries(Object.entries(SHEET).map(([k, [v]]) => [k, v])) }, null, 2)}\n`)
  console.log(`An empty sheet: ${file}\nFill in what stands under the explanations, then: npm run release -- check ${name}`)
} else if (what === 'check') {
  const file = join(dir, `${name}.json`)
  if (!existsSync(file)) stop(`There is no ${file}. First: npm run release -- new ${name || 'pacer'}`)
  // Made under another name, and put in its place only once all of it is good. What the last good check made stays till then: a server that runs is backed up, looked into and taken back by it.
  const made_ = join(dir, `${name}.wrangler.json`), config = join(dir, `${name}.new.wrangler.json`)
  process.once('exit', (code) => { rmSync(config, { force: true }); if (code && existsSync(made_)) console.error(`${made_} is still that of the last check that went well: good for a backup and for looking, not for sending this version.`) })
  let a
  const text = readFileSync(file, 'utf8')
  try { a = JSON.parse(text) } catch (e) { stop(/[\u201c\u201d\u201e\u00ab\u00bb]/.test(text) ? `${file} has curly quotation marks (“ ”), as some editors put them in by themselves: they have to be straight ones ("). On a Mac, in TextEdit: Edit, Substitutions, Smart Quotes off.` : `${file} cannot be read: ${e.message}. A comma or a quotation mark is too many or missing, there or at the end of the line before.`) }
  for (const [k, [, line, good, may]] of Object.entries(SHEET)) { if (may) a[k] ??= ''; ok(`${k}: ${JSON.stringify(a[k])}`, k in a && good(a[k]), line) }
  const base = a.database || name
  for (const k of Object.keys(a)) if (k !== '//' && !(k in SHEET)) ok(k, false, 'nobody asks for this: a slip of the pen?')
  for (const other of readdirSync(dir).filter((f) => /^[a-z0-9-]+\.json$/.test(f) && f !== `${name}.json`)) { let b = {}; try { b = JSON.parse(readFileSync(join(dir, other), 'utf8')) } catch { /* its own check says so */ }; ok(`another database and another address than ${other}`, !(b.databaseId && b.databaseId === a.databaseId) && b.host !== a.host, 'the one for trying must not be the real one') }
  if (bad) stop(`\n${bad} to put right in ${file}: what stands under each says how. Then the same again. Nothing was made, and there is nothing wrong with the program.`)
  // Not wrong, but seldom meant.
  const note = (line) => console.log(`look ${line}`), from = a.mailFrom.split('@')[1].toLowerCase()
  if (a.terms === a.privacy) note('the terms and the privacy text are one and the same page: is that meant?')
  if (from !== a.host && !a.host.endsWith(`.${from}`)) note(`the codes come from ${from}, and the page is at ${a.host}: is that domain yours too, and taken up for mail in step 5?`)
  note('whether the two texts can be read by anybody is not looked at here: open both in a private window')
  const git = (...x) => spawnSync('git', ['-C', here, ...x], { encoding: 'utf8' }).stdout.trim(), dirty = git('status', '--porcelain')
  ok(`the version is one that is written down: ${git('log', '-1', '--format=%h, %cs')}`, !dirty, `files here are changed and in no commit, so nobody could come back to this version:\n       ${dirty.split('\n').slice(0, 5).join('\n       ')}`)
  writeFileSync(config, `${JSON.stringify(configOf(a), null, 2)}\n`)
  if (!has('--no-build')) { console.log('     the page is being built, a minute or two'); const r = spawnSync(process.execPath, ['online/build.mjs'], { cwd: join(here, '../web'), stdio: ['ignore', 'ignore', 'inherit'] }); if (!ok('the page is built', !r.status)) process.exit(1) }
  const packed = spawnSync(wrangler, ['deploy', '--dry-run', '--config', config], { cwd: here, env, encoding: 'utf8' })
  if (!ok(`packed as a deploy would, and sent nowhere: ${/gzip: [\d.]+ \w+/.exec(packed.stdout)?.[0] ?? ''}`, !packed.status, packed.stderr.slice(-800))) process.exit(1)

  // Started as it is, but for its secrets, which are made up, a database of its own here, and its addresses: with them wrangler takes every question for one at the first.
  const near = join(dir, `${name}.here.json`), { routes: _r, ...local } = configOf(a)
  writeFileSync(near, JSON.stringify(local))
  const state = mkdtempSync(join(tmpdir(), 'pacer-release-')), port = await new Promise((yes) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => yes(p)) }) })
  const ask = (path, { method = 'GET', body = '', headers = {}, check = false } = {}) => new Promise((yes) => { const host = `${check ? 'check.' : ''}${a.host}`, r = request({ host: '127.0.0.1', port, path, method, headers: { Host: host, Origin: `https://${host}`, ...headers } }, (x) => { let s = ''; x.on('data', (b) => (s += b)); x.on('end', () => yes({ status: x.statusCode, text: s, headers: x.headers })) }); r.on('error', () => yes({ status: 0, text: '', headers: {} })); r.end(body) })
  let log = '', p = null
  const start = async () => {
    log = ''
    p = spawn(wrangler, ['dev', '--config', near, '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', state, '--upstream-protocol', 'https', '--show-interactive-dev-session=false', '--var', `CODE_KEY:${randomBytes(32).toString('hex')}`, ...(a.turnstileSiteKey ? ['--var', 'TURNSTILE_SECRET:made-up'] : [])], { cwd: here, env, stdio: ['ignore', 'pipe', 'pipe'] })
    for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (log += b))
    for (let i = 0; i < 240 && p.exitCode === null && !(/Ready on/.test(log) && (await ask('/')).status); i++) await new Promise((r) => setTimeout(r, 250))
  }
  const end = () => new Promise((yes) => { if (!p || p.exitCode !== null) return yes(); p.once('exit', yes); p.kill('SIGTERM') })
  try {
    await start()
    const early = await ask('/')
    ok('before its tables are there it is shut, and its log says so', early.status === 503 && log.includes(migrations.at(-1)), `${early.status} ${log.slice(-600)}`)
    await end()
    const made = spawnSync(wrangler, ['d1', 'migrations', 'apply', base, '--local', '--config', config, '--persist-to', state], { cwd: here, env, encoding: 'utf8' })
    ok(`its tables are made, in ${migrations.length} steps, the last ${migrations.at(-1)}`, !made.status, made.stderr.slice(-600))
    await start()
    const was = bad
    await lookAt(ask, { check: !!a.turnstileSiteKey })
    if (bad > was) console.log(log.slice(-1500))
  } finally { await end(); rmSync(state, { recursive: true, force: true }); rmSync(near, { force: true }) }
  if (bad) stop(`\n${bad} not as it should be.`)
  if (name !== 'exercise') renameSync(config, made_)
  const c = `--config .release/${name}.wrangler.json`
  if (name === 'exercise') { console.log('\nAll of it is as it should be. This was the exercise: stop here. For a real one the commands for Cloudflare would stand here. Delete .release/exercise.json.'); process.exit(0) }
  console.log(`
All of it is as it should be here. From now on it is Cloudflare's, by hand, in server/, one after another. Read what each answers before you type the next.

  npx wrangler d1 migrations apply ${base} --remote ${c}      its tables. If one fails it is rolled back, and those before it stay: type the same again once the reason is mended
  npx wrangler deploy ${c}
  npx wrangler secret put CODE_KEY ${c}      the first time alone. Make one with: openssl rand -hex 32 , and keep a copy where the passwords are${a.turnstileSiteKey ? `\n  npx wrangler secret put TURNSTILE_SECRET ${c}      the first time alone` : ''}
  npm run release -- look https://${a.host}
`)
} else if (what === 'look') {
  let url
  try { url = new URL(name) } catch { stop('npm run release -- look https://the.address') }
  if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1') stop('With https:// before it.')
  const read = async (u, init = {}) => { try { const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(20_000), ...init }); return { status: r.status, text: await r.text(), headers: Object.fromEntries(r.headers) } } catch (e) { return { status: 0, text: String(e.cause?.code ?? e.message), headers: {} } } }
  const ask = (path, { method = 'GET', body, headers = {}, check = false } = {}) => { const o = `${url.protocol}//${check ? 'check.' : ''}${url.host}`; return read(o + path, { method, body, headers: { Origin: o, ...headers } }) }
  const first = await ask('/')
  if (first.status === 0) stop(`FAIL nothing answers at ${url.origin} (${first.text}). A new address takes some minutes until it is known everywhere, and its certificate too.`)
  if (url.protocol === 'https:') { const plain = await read(`http://${url.host}/`); ok('asked without https it sends on to https', [301, 307, 308].includes(plain.status) && /^https:/.test(plain.headers.location ?? ''), `it answered ${plain.status}`) }
  await lookAt(ask, { check: has('--turnstile') })
  console.log(bad ? `\n${bad} not as it should be.` : '\nAll that can be seen from outside is as it should be. Whether a mail arrives only a mail shows: sign in now.')
} else stop('npm run release -- new <name> | check <name> [--no-build] | look <https://address>')
process.exit(bad ? 1 : 0)
