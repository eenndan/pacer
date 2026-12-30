// `npm run release -- <what>`: what a release on Cloudflare needs, made and tried on this machine (docs/DEPLOY.md, "The way through"; SRV-102). It deploys nothing, signs in nowhere, and puts no secret into a file.
//   new <name> [<other>]    an empty sheet to fill in: .release/<name>.json. One for trying (`pacer-try`), one for the real one (`pacer`). `<other>`: with the answers of that one, but for the address and the database.
//   form <name>             the same sheet as a page to fill in, in the browser, on this machine alone (form.mjs).
//   ready <name>            of everything that is the owner's, also what no program can see to: ready, or not, for what; what may wait, and what that costs. It takes a second and makes nothing.
//   check <name>            looks at every line of it, makes .release/<name>.wrangler.json of it, builds the page, packs the Worker as a deploy would, starts it here with a made-up secret on an empty
//                           database, and says what is to be typed next, in order. --no-build: the page as it was built last.
//   look <https://address>  asks a server that is out there what a stranger would, and says what is not as it should be. It changes nothing.
import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { request as secure } from 'node:https'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { experimental_readRawConfig } from 'wrangler'
import { ahead, answers, blank, COSTS, HOLDS, howOf, LATER, numberOf, placesOf, SHEET, texts, wordOf } from './sheet.mjs'

const here = fileURLToPath(new URL('..', import.meta.url)), dir = join(here, '.release'), [what, name = '', other = ''] = process.argv.slice(2).filter((a) => !a.startsWith('--')), has = (a) => process.argv.includes(a)
const stop = (why) => { console.error(why); process.exit(1) }
let bad = 0
const ok = (line, is, why = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${line}${!is && why ? `\n       ${why}` : ''}`); return is }
const migrations = readdirSync(join(here, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
/** The real wrangler.jsonc with what is this release's own: what the two have in common cannot come apart. Paths go from .release/. */
function configOf(a, page = `${name}.page`) {
  const { rawConfig: { $schema: _, dev: _dev, ...base } } = experimental_readRawConfig({ config: join(here, 'wrangler.jsonc') })
  const { database_id: _id, ...db } = base.d1_databases[0]
  const at = placesOf(a), days = (k, v) => (v ? { [k]: String(v) } : {})
  return { ...base, name, main: '../src/index.ts', assets: { ...base.assets, directory: `./${page}` }, workers_dev: false, preview_urls: false,
    routes: [a.host, ...(a.turnstileSiteKey ? [`check.${a.host}`] : [])].map((pattern) => ({ pattern, custom_domain: true })),
    d1_databases: [{ ...db, database_name: a.database || name, database_id: a.databaseId, migrations_dir: '../migrations' }],
    r2_buckets: [{ ...base.r2_buckets[0], bucket_name: a.bucket || `${name}-media`, ...(a.jurisdiction ? { jurisdiction: a.jurisdiction } : {}) }],
    send_email: [{ name: 'EMAIL' }],
    ratelimits: [['RATE', 3000], ['RATE_MEDIA', 6000]].map(([n, limit], i) => ({ name: n, namespace_id: String(1001 + i + (name === 'pacer' ? 0 : 1000)), simple: { limit, period: 60 } })),
    vars: { STAGE: 'open', NEEDS: migrations.join(' '), MAIL_FROM: a.mailFrom, TERMS_URL: at.terms, PRIVACY_URL: at.privacy, TEXTS_VERSION: a.textsVersion, LEAST_AGE: String(a.leastAge), CONTACT_MAIL: a.contact, ...(a.turnstileSiteKey ? { TURNSTILE_SITE_KEY: a.turnstileSiteKey } : {}), ...days('FILMS_SMALL_AFTER', a.filmsSmallAfter), ...days('FILMS_COVER_AFTER', a.filmsCoverAfter) } }
}
/** What anybody can see from outside. `ask(path, how)` answers { status, headers, text }. */
async function lookAt(ask, host, { check = false } = {}) {
  const page = await ask('/')
  if (page.status === 503 && /not open yet/.test(page.text)) return ok('it is open', false, `it answers "Pacer is not open yet": something of what it needs is missing. The log says what: npx wrangler tail --config .release/<name>.wrangler.json, then open the page once more and read "missing"`)
  if (!ok('the page comes', page.status === 200 && /<html/i.test(page.text), `it answered ${page.status}: ${page.text.slice(0, 120)}`)) return
  const post = (path, body = '{}') => ask(`/api/${path}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } })
  const [feed, local, outbox, live, media, state] = await Promise.all([post('social/feed'), post('more/account/local', '{"0":"somebody"}'), post('more/account/outbox', '{"0":"a@example.org"}'), ask('/api/live'), ask('/media/x'), post('more/account/state')])
  const v = (r) => { try { return JSON.parse(r.text) } catch { return {} } }
  ok('it answers questions, and its database is there', feed.status === 200 && Array.isArray(v(feed).value?.items), `social/feed: ${feed.status} ${feed.text.slice(0, 120)}`)
  ok('nobody can sign in by a name alone, nor read the mails', local.status === 404 && outbox.status === 404 && v(state).value?.local === false, 'STAGE is "local" there: take it away at once')
  const rules = v(state).value?.rules, mine = (k) => rules?.[k] === `https://${host}/${k}`
  // Those the app shows itself. One of another site is not asked for here: whether anybody can open it a private window says.
  for (const [k, what] of [['terms', 'the rules'], ['privacy', 'the privacy text']]) if (mine(k)) { const t = await ask(`/${k}`); ok(`${what} can be read at /${k}`, t.status === 200 && /<main>/.test(t.text) && !/\[\[|◇|\(Draft/.test(t.text), `it answered ${t.status}: ${t.text.slice(0, 80)}`) }
  ok('nothing is handed out to somebody who may not have it', media.status === 404 && live.status >= 400)
  ok('browsers are told to come over https alone', /max-age=\d{6}/.test(page.headers['strict-transport-security'] ?? ''))
  ok('the page may load nothing of anybody else\'s', /default-src/.test(page.headers['content-security-policy'] ?? ''))
  if (check) { const c = await ask('/', { check: true }); ok('the small window that asks whether a person is there (Turnstile)', c.status === 200 && /challenges\.cloudflare\.com/.test(c.headers['content-security-policy'] ?? ''), 'the second custom domain, check.<address>, is missing or not ready yet (section 8)') }
}
const wrangler = join(here, 'node_modules/.bin/wrangler'), env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', DO_NOT_TRACK: '1', CI: '1', WRANGLER_HIDE_BANNER: 'true' }

const git = (...x) => spawnSync('git', ['-C', here, ...x], { encoding: 'utf8' }).stdout.trim()
function sheetIn(file) {
  const text = readFileSync(file, 'utf8')
  try { return Object.fromEntries(Object.entries(JSON.parse(text)).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) } catch (e) { return stop(/[\u201c\u201d\u201e\u00ab\u00bb]/.test(text) ? `${file} has curly quotation marks (“ ”), as some editors put them in by themselves: they have to be straight ones ("). On a Mac, in TextEdit: Edit, Substitutions, Smart Quotes off. Or fill it in as a page: npm run release -- form ${name}` : `${file} cannot be read: ${e.message}. A comma or a quotation mark is too many or missing, there or at the end of the line before.`) }
}
const settingsOf = (n) => { try { return createHash('sha256').update(readFileSync(join(dir, `${n}.wrangler.json`))).digest('hex') } catch { return null } }
const checkedOf = (n) => { try { return JSON.parse(readFileSync(join(dir, `${n}.checked.json`), 'utf8')) } catch { return null } }
const REWORDED = 'the two texts say something else than when this day was first tried with them. If they were out by then, give them another day: only then is everybody asked again'
/** Which version web/dist-online was last built of, by whom it was built here. */
const BUILT = process.env.PACER_BUILT || join(dir, 'built.json')
/** Which sheet and which version was tried. */
const same = (a) => ({ sheet: createHash('sha256').update(JSON.stringify(Object.keys(SHEET).map((k) => (['alerts', 'backup', 'textsReadBy', 'second', 'urgent'].includes(k) ? null : a[k] ?? null)))).digest('hex'), commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain') !== '' })

if (what === 'new') {
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(name)) stop('A name of small letters: npm run release -- new pacer')
  const file = join(dir, `${name}.json`)
  if (existsSync(file)) stop(`${file} is there already. Fill it in: npm run release -- form ${name}`)
  mkdirSync(dir, { recursive: true })
  const from = other && join(dir, `${other}.json`)
  if (from && !existsSync(from)) stop(`There is no ${from}.`)
  writeFileSync(file, `${JSON.stringify({ ...blank(), ...(from ? { ...sheetIn(from), host: '', databaseId: '', database: '', bucket: '', turnstileSiteKey: '', backup: '' } : {}) }, null, 2)}\n`)
  console.log(`${from ? `A sheet with the answers of ${other}, but for the address, the database, and what is done for each by itself` : 'An empty sheet'}: ${file}\nFill it in, as a page in the browser: npm run release -- form ${name}\nThen: npm run release -- check ${name}`)
} else if (what === 'form') {
  const file = join(dir, `${name}.json`)
  if (!existsSync(file)) stop(`There is no ${file}. First: npm run release -- new ${name || 'pacer'}`)
  const { form } = await import('./form.mjs')
  await form(name, file)
} else if (what === 'ready') {
  const file = join(dir, `${name}.json`)
  if (!existsSync(file)) stop(`There is no ${file}. First: npm run release -- new ${name || 'pacer'}`)
  if (name === 'exercise') stop('This is the exercise: it is never ready, for nothing of it goes out. Delete it: rm -r .release/exercise.*')
  const a = sheetIn(file), is = answers(a), here_ = same(a), list = readFileSync(join(here, '../docs/OWNER-CHOICES.md'), 'utf8'), optional = (x) => ['strangers', 'wait'].includes(x.when)
  const row = (x) => `  - ${x.what}${x.bad === null || x.bad === undefined ? '' : `: ${JSON.stringify(x.bad)} will not do: ${x.why}${optional(x) && !/empty/.test(x.why) ? '. Or leave it empty: friends can come without it' : ''}`}\n    ${howOf(x)}`
  const last = checkedOf(name), again = `npm run release -- check ${name}`
  const version = !last ? `it was not tried yet: ${again}` : last.sheet !== here_.sheet ? `the sheet was changed since it was tried: ${again}` : last.commit !== here_.commit ? `another version is here than the one that was tried: ${again}` : here_.dirty ? 'files here are changed and in no commit: nobody could come back to this version' : last.page !== wordOf(join(dir, `${name}.page`)) ? `the page that would go out is not the one that was tried: ${again}` : last.settings !== settingsOf(name) ? `the settings that would go out (.release/${name}.wrangler.json) are not those that were tried: ${again}` : last.old ? `the page was not built from this version: ${again}, without --no-build` : null
  const early = !is.send.some((x) => x.k === 'textsVersion') && ahead(a.textsVersion), trial = /-try$/.test(name), out = `Is it out already? Then people see the old one until you send it again: npx wrangler deploy --config .release/${name}.wrangler.json`
  const not = [...is.send, ...is.open], late = is.strangers, by = (x) => Object.entries(x).map(([t, says]) => [numberOf(list, t), t, says]).filter(([n]) => n).sort((x, y) => x[0] - y[0])
  console.log(`${name}: ${a.host || 'no address yet'}\n`)
  console.log(not.length || version || early ? `FOR PEOPLE YOU KNOW: NOT READY, for:\n${[...not.map(row), ...(early ? [`  - the two texts hold from ${a.textsVersion} on, and that day is still to come. Who comes before it agrees to something that does not hold yet. Day and month the right way round?`] : []), ...(version ? [`  - ${version}`] : [])].join('\n')}` : `FOR PEOPLE YOU KNOW: READY, as far as this machine can see: all is answered, and this very version was tried here.\nIt cannot see whether it is out, a mail arrives, a backup is there. ${trial ? 'Steps 7 to 10 of docs/DEPLOY.md show that.' : 'Let nobody in before steps 7 to 9 of docs/DEPLOY.md are done here, and step 10 with the copy for trying.'}`)
  if (trial) console.log('\nFOR ANYBODY: this is the copy for trying. Nobody else is meant to come.')
  else console.log(late.length || not.length || version || early ? `\nFOR ANYBODY: NOT READY, for:\n${[...(not.length || version || early ? ['  - all of the above'] : []), ...late.map((x) => `${row(x)}\n    Without: ${x.empty}`)].join('\n')}` : '\nFOR ANYBODY: READY, as far as this machine can see. What it cannot see is the same as above, and section 8.')
  for (const [k, q] of Object.entries(SHEET)) if (q.look && a[k] && !is.send.some((x) => x.k === k) && q.look(a[k], a) && k !== 'textsVersion') console.log(`\nLook, ${q.what.toLowerCase()}, ${a[k]}: ${q.look(a[k], a)}`)
  if (last?.reworded) console.log(`\nLook: ${REWORDED}.`)
  console.log(`\nAs it is while you say nothing, from the first guest on (docs/OWNER-CHOICES.md, by number):\n${by(HOLDS).map(([n, , x]) => `  ${n}. ${x}`).join('\n')}`)
  console.log(`\nTo decide at any time, and nothing is lost by it:\n${by(LATER).map(([n, t, x]) => `  ${n}. ${t}: ${x}`).join('\n')}`)
  const wait = is.wait.filter((x) => x.empty !== 'nothing' && !x.empty.startsWith('nothing:'))
  if (wait.length) console.log(`\nMay wait, and costs meanwhile:\n${wait.map((x) => `  - ${x.what}: ${x.empty}`).join('\n')}`)
  console.log(`\nWhat it costs:\n${COSTS.map(([w, c]) => `  - ${w}: ${c}`).join('\n')}`)
  console.log(`\nTaken from your word, for no program sees it:${['readers', 'hours', 'alerts', 'backup', 'textsReadBy', 'second', 'urgent'].filter((k) => a[k]).map((k) => `\n  - ${SHEET[k].what}: ${a[k]}`).join('') || ' nothing yet'}`)
  console.log(`\nNEXT: ${is.send.length ? `npm run release -- form ${name}   (the id of the database comes with step 5)` : version && !here_.dirty ? again : is.open.length ? `steps 7 to 9 of docs/DEPLOY.md, if they are not done; then what is missing above: npm run release -- form ${name}` : version ? 'git status' : early ? `another day in npm run release -- form ${name}, or wait for that one` : `steps 7 to ${trial ? 10 : 9} of docs/DEPLOY.md, as far as they are not done; the commands stand at the end of: ${again}.${trial ? '' : ' Then you can let people in.'} ${out}`}`)
  process.exit(not.length || version || early ? 1 : 0)
} else if (what === 'check') {
  const file = join(dir, `${name}.json`)
  if (!existsSync(file)) stop(`There is no ${file}. First: npm run release -- new ${name || 'pacer'}`)
  // Made under another name, and put in its place only once all of it is good. What the last good check made stays till then: a server that runs is backed up, looked into and taken back by it.
  const made_ = join(dir, `${name}.wrangler.json`), config = join(dir, `${name}.new.wrangler.json`), fresh = `${name}.new.page`, pages = join(dir, fresh)
  process.once('exit', (code) => { rmSync(config, { force: true }); rmSync(pages, { recursive: true, force: true }); if (code && existsSync(made_)) console.error(`${made_} is still that of the last check that went well: good for a backup and for looking, not for sending this version.`) })
  const a = sheetIn(file), base = a.database || name, bads = answers(a).send
  for (const [k, q] of Object.entries(SHEET)) {
    const x = bads.find((y) => y.k === k)
    // What is not answered yet is no fault.
    if (x && (x.bad === null || x.bad === undefined)) { bad++; console.log(`open ${k}: ${q.what}\n       ${howOf(q)}`) } else if (x) ok(`${k}: ${JSON.stringify(x.bad)}`, false, `${q.what}: ${x.why}${['strangers', 'wait'].includes(q.when) && !/empty/.test(x.why) ? '. Or leave it empty' : ''}`)
    else if (q.when === 'send' && (!q.need || q.need(a)) || a[k]) ok(`${k}: ${JSON.stringify(a[k])}`, true)
  }
  for (const x of bads) if (!(x.k in SHEET)) ok(x.k, false, x.how)
  for (const other of readdirSync(dir).filter((f) => /^[a-z0-9-]+\.json$/.test(f) && f !== `${name}.json`)) { let b = {}; try { b = JSON.parse(readFileSync(join(dir, other), 'utf8')) } catch { /* its own check says so */ }; ok(`another database and another address than ${other}`, !(b.databaseId && b.databaseId === a.databaseId) && b.host !== a.host, 'the one for trying must not be the real one') }
  if (bad) stop(`\n${bad} to answer or to put right, in ${file}, or as a page: npm run release -- form ${name}. What stands under each says how. Then the same again. Nothing was made, and there is nothing wrong with the program.`)
  // Not wrong, but seldom meant.
  const note = (line) => console.log(`look ${line}`)
  if (a.terms && a.terms === a.privacy) note('the terms and the privacy text are one and the same page: is that meant?')
  for (const [k, q] of Object.entries(SHEET)) if (q.look && a[k] && q.look(a[k], a)) note(`${k}: ${JSON.stringify(a[k])}. ${q.look(a[k], a)}`)
  if (a.terms || a.privacy) note('whether the texts at addresses of your own can be read by anybody is not looked at here: open them in a private window')
  const dirty = git('status', '--porcelain')
  ok(`the version is one that is written down: ${git('log', '-1', '--format=%h, %cs')}`, !dirty, `files here are changed and in no commit, so nobody could come back to this version:\n       ${dirty.split('\n').slice(0, 5).join('\n       ')}`)
  if (!has('--no-build')) { console.log('     the page is being built, a minute or two'); const r = spawnSync(process.execPath, ['online/build.mjs'], { cwd: join(here, '../web'), stdio: ['ignore', 'ignore', 'inherit'] }); if (!ok('the page is built', !r.status)) process.exit(1); writeFileSync(BUILT, JSON.stringify({ commit: git('rev-parse', 'HEAD'), page: wordOf(join(here, '../web/dist-online')) })) }
  const old = (() => { try { const b = JSON.parse(readFileSync(BUILT, 'utf8')); return b.commit !== git('rev-parse', 'HEAD') || b.page !== wordOf(join(here, '../web/dist-online')) } catch { return true } })()
  if (old) note('the page is one that was built some other time: good for trying, not for sending')
  // Its own copy of the page, with the two texts in it: `npm run dev` may build another one before this is sent.
  rmSync(pages, { recursive: true, force: true }); cpSync(join(here, '../web/dist-online'), pages, { recursive: true, filter: (f) => !f.endsWith('.DS_Store') })
  let words = null
  try { const both = texts(a, (x) => readFileSync(join(here, '..', x), 'utf8')); words = createHash('sha256').update(JSON.stringify(both)).digest('hex'); for (const [f, t] of Object.entries(both)) writeFileSync(join(pages, f), t); ok(a.terms && a.privacy ? 'the two texts are at addresses of your own' : `the texts are made out of the drafts and your answers: read ${[!a.terms && 'terms.html', !a.privacy && 'privacy.html'].filter(Boolean).join(' and ')} in ${join(dir, `${name}.page`)}`, true) } catch (e) { ok('the texts are made', false, e.message); process.exit(1) }
  const was = checkedOf(name)
  // Said until they have another day, or say again what they said.
  const sameDay = was?.version === a.textsVersion, first = sameDay ? was.first ?? was.words : words, reworded = first !== words
  if (reworded) note(REWORDED)
  writeFileSync(config, `${JSON.stringify(configOf(a, fresh), null, 2)}\n`)
  const packed = spawnSync(wrangler, ['deploy', '--dry-run', '--config', config], { cwd: here, env, encoding: 'utf8' })
  if (!ok(`packed as a deploy would, and sent nowhere: ${/gzip: [\d.]+ \w+/.exec(packed.stdout)?.[0] ?? ''}`, !packed.status, packed.stderr.slice(-800))) process.exit(1)

  // Started as it is, but for its secrets, which are made up, a database of its own here, and its addresses: with them wrangler takes every question for one at the first.
  const near = join(dir, `${name}.here.json`), { routes: _r, ...local } = configOf(a, fresh)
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
    const before = bad
    await lookAt(ask, a.host, { check: !!a.turnstileSiteKey })
    if (bad > before) console.log(log.slice(-1500))
  } finally { await end(); rmSync(state, { recursive: true, force: true }); rmSync(near, { force: true }) }
  if (bad) stop(`\n${bad} not as it should be.`)
  if (name === 'exercise') { rmSync(join(dir, 'exercise.page'), { recursive: true, force: true }); renameSync(pages, join(dir, 'exercise.page')) } else {
    // The page, its settings and what is known of them change places together.
    const now = join(dir, `${name}.page`), page = wordOf(pages); rmSync(join(dir, `${name}.checked.json`), { force: true }); rmSync(now, { recursive: true, force: true }); renameSync(pages, now)
    writeFileSync(config, `${JSON.stringify(configOf(a), null, 2)}\n`); renameSync(config, made_); writeFileSync(join(dir, `${name}.checked.json`), JSON.stringify({ ...same(a), page, settings: settingsOf(name), old, words, first, reworded, version: a.textsVersion }))
  }
  const c = `--config .release/${name}.wrangler.json`
  if (name === 'exercise') { console.log('\nAll of it is as it should be. This was the exercise: stop here. For a real one the commands for Cloudflare would stand here. Delete it: rm -r .release/exercise.*'); process.exit(0) }
  console.log(`
All of it is as it should be here. From now on it is Cloudflare's, by hand, in server/, one after another. Read what each answers before you type the next.

# Its tables. If one fails it is rolled back, and those before it stay: type the same again once the reason is mended.
  npx wrangler d1 migrations apply ${base} --remote ${c}
# The program, the page and the two texts. With each new answer again: until then people see the old ones.
  npx wrangler deploy ${c}
# The first time alone. Make one in another terminal with: openssl rand -hex 32   and keep a copy where the passwords are.
  npx wrangler secret put CODE_KEY ${c}
${a.turnstileSiteKey ? `# The first time alone: the secret of Turnstile.\n  npx wrangler secret put TURNSTILE_SECRET ${c}\n` : ''}${a.notices === 'on' ? `# The first time alone: the key for notices.\n  node scripts/push_key.mjs | npx wrangler secret put PUSH_KEY ${c}\n` : ''}# What a stranger sees.
  npm run release -- look https://${a.host}

Before anybody is let in: npm run release -- ready ${name}
`)
} else if (what === 'look') {
  let url
  try { url = new URL(name) } catch { stop('npm run release -- look https://the.address') }
  if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1') stop('With https:// before it.')
  // Rehearsed with a stand-in for Cloudflare (cloudflare.mjs): the address is known to nobody but this machine.
  const near_ = Number(process.env.PACER_STANDIN_PORT) || 0
  const read = near_ ? (u, { method = 'GET', body = '', headers = {} } = {}) => new Promise((yes) => { const at = new URL(u); if (at.protocol === 'http:') return yes({ status: 308, text: '', headers: { location: u.replace('http:', 'https:') } }); const r = secure({ host: '127.0.0.1', port: near_, path: at.pathname, method, rejectUnauthorized: false, headers: { ...headers, Host: at.host } }, (x) => { let t = ''; x.on('data', (b) => (t += b)); x.on('end', () => yes({ status: x.statusCode, text: t, headers: x.headers })) }); r.on('error', (e) => yes({ status: 0, text: String(e.code), headers: {} })); r.end(body) }) : async (u, init = {}) => { try { const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(20_000), ...init }); return { status: r.status, text: await r.text(), headers: Object.fromEntries(r.headers) } } catch (e) { return { status: 0, text: String(e.cause?.code ?? e.message), headers: {} } } }
  const ask = (path, { method = 'GET', body, headers = {}, check = false } = {}) => { const o = `${url.protocol}//${check ? 'check.' : ''}${url.host}`; return read(o + path, { method, body, headers: { Origin: o, ...headers } }) }
  const first = await ask('/')
  if (first.status === 0) stop(`FAIL nothing answers at ${url.origin} (${first.text}). A new address takes some minutes until it is known everywhere, and its certificate too.`)
  if (url.protocol === 'https:') { const plain = await read(`http://${url.host}/`); ok('asked without https it sends on to https', [301, 307, 308].includes(plain.status) && /^https:/.test(plain.headers.location ?? ''), `it answered ${plain.status}`) }
  await lookAt(ask, url.host, { check: has('--turnstile') })
  console.log(bad ? `\n${bad} not as it should be.` : '\nAll that can be seen from outside is as it should be. Whether a mail arrives only a mail shows: sign in now.')
} else stop('npm run release -- new <name> | form <name> | check <name> [--no-build] | ready <name> | look <https://address>')
process.exit(bad ? 1 : 0)
