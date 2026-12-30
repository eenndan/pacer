// `npm run trouble`: what goes wrong once a server is open (docs/DEPLOY.md, "What goes wrong"; SRV-102), each made to happen here, on servers and stores of its own in a temporary folder with made-up people: a backup read
// back into an empty server, with what people did since it was made; the upkeep three days away; a store nearly full, and full; a Worker before its migrations. And before that the release itself, as release.mjs makes it. Three minutes.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import { jpeg, mp4 } from './files.mjs'
import { RELEASE, own } from './own.mjs'
import { databaseAt, open, tables } from './state.mjs'

const here = fileURLToPath(new URL('.', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-trouble-')), at = (x) => join(dir, x), DAY = 864e5
process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'   // it tells nobody that it runs (SRV-102.31)
const node = (script, ...a) => spawnSync(process.execPath, [join(here, script), ...a], { encoding: 'utf8', env: { ...process.env, NODE_NO_WARNINGS: '1' } }), must = (r) => { if (r.status) throw new Error(`${r.stdout}\n${r.stderr}`); return r.stdout }, rest = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0, server = null, state = at('one')
const ok = (what, is, why) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`); if (!is && why) console.log(`     ${String(typeof why === 'function' ? why() : why).slice(0, 1500)}`) }
const sql = (text, ...a) => { const db = open(databaseAt(state)); try { return /^\s*SELECT/i.test(text) ? db.prepare(text).all(...a) : db.prepare(text).run(...a) } finally { db.close() } }
const LOCAL = { STAGE: 'local', mail: false }, start = (settings) => server.start(settings, ['--test-scheduled'])
const clean = async () => { const from = Date.now(); await server.ask('/__scheduled?cron=*'); for (let i = 0; i < 150 && !sql("SELECT 1 FROM upkeep WHERE k = 'cron' AND at >= ?", from).length; i++) await rest(200); await rest(300); return JSON.parse(sql("SELECT v FROM upkeep WHERE k = 'cron'")[0]?.v ?? '{"failed":["it did not run"]}') }
/** The mails' texts, which wrangler keeps in files. */
const said_ = () => [...server.log().matchAll(/Text: (\S+\.txt)/g)].map((m) => readFileSync(m[1], 'utf8')).join('\n')
const calls = async (what, n = 1) => { const has = () => (server.log().match(/the server needs somebody/g) ?? []).length; for (let i = 0; i < 30 && has() < n; i++) await rest(100); await rest(200); return has() === n && said_().includes(what) }
/** Another server on another folder, at the same address: whoever is signed in stays so. */
const on = async (folder) => { const port = server.port; await server.end(); state = at(folder); process.env.PACER_OWN_PORT = String(port); server = await own(state) }

const SHEET = join(here, '../.release/trouble-try.json'), MADE = SHEET.replace('.json', '.wrangler.json'), release = (...a) => node('release.mjs', ...a), good = (r, ...lines) => lines.every((l) => (r.stdout + r.stderr).includes(l))
try {
  // ---- the release, as it would be sent
  rmSync(SHEET, { force: true })
  const blank = release('new', 'trouble-try'), empty = release('check', 'trouble-try')
  ok('an empty sheet is made, and refused line by line; nothing is made of it', !blank.status && empty.status && good(empty, 'open host', 'open jurisdiction', 'open databaseId', 'open mailFrom', 'open name', 'open address', 'open readers', 'open hours', 'open textsVersion', 'open leastAge', 'open contact', 'Nothing was made') && !existsSync(MADE), empty.stdout + empty.stderr)
  writeFileSync(SHEET, JSON.stringify({ host: 'pacer.example.org', jurisdiction: 'eu', databaseId: '3f1c2a90-1111-4222-8333-444455556666', mailFrom: 'pacer@example.org', terms: 'https://example.org/terms', privacy: 'https://example.org/privacy', textsVersion: '2027-01', leastAge: 16, contact: 'hello@example.org', turnstileSiteKey: 'made-up' }))
  const filled = release('check', 'trouble-try', '--no-build')
  // In a checkout somebody works in it says that the version is in no commit: that alone may be so here.
  ok('filled in, it is packed as a deploy would, shut before its tables are there, and opens with them', good(filled, 'ok   packed as a deploy would', 'ok   before its tables are there it is shut', 'ok   its tables are made', 'ok   it answers questions', 'ok   nobody can sign in by a name alone', 'ok   the small window') && (filled.stdout.match(/^FAIL .*/gm) ?? []).every((l) => l.includes('written down')), filled.stdout + filled.stderr)

  must(node('many.mjs', '--state', state, '--people', '120', '--laps', '700', '--tracks', '12'))
  server = await own(state)
  process.env.PACER_SERVER = `http://127.0.0.1:${server.port}`
  const { as } = await import('./client.mjs?trouble')
  await start(LOCAL)
  const p = Object.fromEntries(await Promise.all(['ann', 'ben', 'kim', 'lou', 'mia', 'nan', 'boss'].map(async (h) => [h, await as(`tr_${h}`)]))), nobody = await as()
  sql(`UPDATE users SET created_at = ${Date.now() - 40 * DAY} WHERE handle LIKE 'tr_%'`); sql("UPDATE users SET staff = 1, email = 'boss@example.test' WHERE handle = 'tr_boss'")
  // A sample's lap is refused by a release, so nobody of the sample is here from now on; a lap of its shape is.
  const given = (await p.ann.ask('social/feed')).items.find((x) => !x.trace.logger)
  const share = (who, caption, more = {}) => who.ask('social/share', { track: { name: 'Trouble' }, lapTimeS: given.lapTimeS, trace: given.trace, telemetry: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public', video: false, ...more })
  const film = async (who, lap) => { const b = mp4({ s: given.lapTimeS + 0.5 }), video = await who.put(b); await who.ask('social/setMedia', lap.id, { state: 'preparing', poster: await who.put(jpeg()) }); return who.ask('social/setMedia', lap.id, { state: 'ready', video, bytes: b.length, width: 640, height: 360, durationS: given.lapTimeS + 0.5, fps: 30, t: given.trace.t }) }
  const laps = {}
  for (const h of ['ann', 'kim', 'lou', 'mia', 'nan']) laps[h] = await film(p[h], await share(p[h], `Of ${h}`, { video: true }))
  // As fine a lap as is taken: as many samples as there may be, each with every figure a number has.
  const N = 1001, fine = Array.from({ length: N }, (_, i) => i / (N - 1)), x = fine.map((f) => 200 * Math.sin(6.283185307179586 * f)), y = fine.map((f) => 100 * Math.cos(6.283185307179586 * f)), speed = fine.map((f) => 20 + 7 * Math.sin(17 * f)), mid = (v) => { const m = (Math.max(...v) + Math.min(...v)) / 2; return v.map((k) => k - m) }, X = mid(x), Y = mid(y)
  const line = { t: fine.map((f) => (f === 1 ? given.lapTimeS : f * given.lapTimeS)), x: X, y: Y, speed, lengthM: X.slice(1).reduce((s, _, i) => s + Math.hypot(X[i + 1] - X[i], Y[i + 1] - Y[i]), 0), minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }
  const finest = await p.ann.raw('social/share', { track: { name: 'Trouble, fine' }, lapTimeS: given.lapTimeS, trace: line, vehicleClass: 'Senior', conditions: 'Dry', caption: 'As fine as it goes', visibility: 'public', video: false })
  ok('a lap as fine as is taken is there too', !finest.error, () => JSON.stringify(finest.error))
  const club = await p.ann.ask('social/makeClub', { name: 'Trouble club' })
  for (const h of ['ben', 'kim', 'lou']) await p[h].ask('social/joinClub', club.id)
  await p.ben.ask('social/follow', 'tr_ann'); await p.lou.ask('social/like', laps.ann.id); await p.ben.ask('social/comment', laps.ann.id, 'It’s; "quoted" -- said\nin two lines', 10); await p.lou.ask('social/comment', laps.ann.id, 'From somebody who leaves', 12)
  const thread = await p.ben.ask('community/messages/startThread', ['tr_ann']); await p.ben.ask('community/messages/send', thread.id, { text: 'Friday?' })
  const until = await p.kim.ask('more/account/close', 'tr_kim'); await p.nan.ask('more/account/close', 'tr_nan')

  // ---- the backup, made as on Cloudflare: the export by wrangler, the files one by one
  const there = async (who, url) => { const r = await who.go(url), b = new Uint8Array(await r.arrayBuffer()); return `${r.status} ${b.length} ${createHash('sha256').update(b).digest('hex')}` }
  const track = laps.ann.track.id, asked = [['social/feed'], ['social/recordBook'], ['social/trackPages'], ['social/leaderboard', track], ['social/track', track], ['social/user', 'tr_ann'], ['social/userLaps', 'tr_ann'], ['social/userLaps', 'many_7'], ['social/comments', laps.ann.id], ['social/clubs'], ['social/club', club.id], ['more/clubs/people', club.id], ['community/messages/threads'], ['community/messages/messages', thread.id], ['social/post', laps.ann.id], ['social/telemetry', laps.ann.id], ['social/user', 'tr_kim'], ['social/post', laps.kim.id], ['social/search', 'Trouble']]
  const answers = async () => { const out = {}; for (const [k, who] of [['ann', p.ann], ['ben', p.ben], ['nobody', nobody]]) for (const a of asked) out[`${k} ${JSON.stringify(a)}`] = JSON.stringify(await who.raw(...a)); for (const h of ['ann', 'kim']) for (const url of [laps[h].media.video.url, laps[h].media.posterUrl]) out[`${h}'s ${url}`] = await there(p.ben, url); return out }
  const differs = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => { let i = 0; while (a[k][i] === b[k][i] && i < a[k].length) i++; return `${k}: ${a[k].slice(Math.max(0, i - 60), i + 60)} / ${b[k].slice(Math.max(0, i - 60), i + 60)}` })
  await clean()
  for (let last = -1, n = 0; n !== last;) { last = n; for (const w of [p.ann, p.ben, nobody]) await w.raw('social/recordBook'); n = sql('SELECT COUNT(*) AS n FROM laps_between')[0].n }
  const said = await answers(), counts = () => Object.fromEntries(tables(databaseAt(state)).filter((t) => !/^(_cf_|sqlite_|upkeep|limits|health|outbox|codes)/.test(t)).map((t) => [t, sql(`SELECT COUNT(*) AS n FROM "${t}"`)[0].n])), had = counts()
  ok('closed before the backup: nobody sees them', /not-found/.test(said[`ben ${JSON.stringify(['social/user', 'tr_kim'])}`]) && said[`kim's ${laps.kim.media.video.url}`].startsWith('404'))
  await server.stop()
  mkdirSync(at('from/.wrangler'), { recursive: true }); symlinkSync(state, at('from/.wrangler/state')); cpSync(server.config, at('from/wrangler.json'))
  must(spawnSync(join(here, '../node_modules/.bin/wrangler'), ['d1', 'export', 'pacer', '--local', '--config', at('from/wrangler.json'), '--output', at('pacer.sql')], { cwd: at('from'), encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } }))
  ok(`exported: ${(statSync(at('pacer.sql')).size / 1e6).toFixed(1)} MB`, statSync(at('pacer.sql')).size > 1e6)

  // ---- what people do after it was made; then all is lost but the files, which are of today
  await start(LOCAL)
  await p.lou.ask('more/account/close', 'tr_lou'); await p.mia.ask('more/account/close', 'tr_mia', true)
  const nan = await as('tr_nan'); await nan.ask('more/account/comeBack')
  await server.stop()
  { const x = await getPlatformProxy({ configPath: server.config, persist: { path: join(state, 'v3') }, remoteBindings: false })
    for (let cursor; ;) { const l = await x.env.MEDIA.list({ cursor }); for (const o of l.objects) { mkdirSync(dirname(at(`files/${o.key}`)), { recursive: true }); writeFileSync(at(`files/${o.key}`), new Uint8Array(await (await x.env.MEDIA.get(o.key)).arrayBuffer())) } if (!l.truncated) break; cursor = l.cursor }
    await x.dispose() }
  const away = node('away.mjs', at('pacer.sql'), '--files', at('files'), '--state', at('two'))
  ok('the backup is read back into an empty server, and found whole', !away.status && /each as long as it was/.test(away.stdout), away.stdout + away.stderr)
  await on('two')
  const now = counts(), lack = Object.keys(had).filter((t) => had[t] !== now[t])
  ok(`every count is as it was: ${had.users} drivers, ${had.laps} laps, ${had.comments} comments, ${Object.values(had).reduce((a, b) => a + b, 0)} rows in ${Object.keys(had).length} tables`, !lack.length, () => lack.map((t) => `${t}: ${had[t]}, now ${now[t]}`).join('\n     '))
  await start(LOCAL)
  const d1 = differs(said, await answers())
  ok(`${Object.keys(said).length} answers and files are as before, club, comments, messages and pictures, by people still signed in; whoever had closed it stays hidden`, !d1.length, () => d1.join('\n     '))
  ok('closed after the backup: in the backup they are open, as was to be feared', !(await p.ben.raw('social/user', 'tr_lou')).error && !(await p.ben.raw('social/user', 'tr_mia')).error)
  sql('UPDATE users SET leaves_at = ? WHERE handle = ?', Date.now() - DAY, 'tr_nan')   // as in a copy of more than two weeks before
  sql("DELETE FROM upkeep WHERE k = 'restored'")   // and nobody has said yet that it was put back
  const first = await clean()
  ok('who had it back after the backup is not deleted, though in it their days are over', sql("SELECT leaves_at AS at FROM users WHERE handle = 'tr_nan'")[0]?.at > Date.now() + 13 * DAY)
  ok('the first clean-up closes them again, and deletes who did not want to wait', !first.failed.length && (await p.ben.fails('not-found', 'social/user', 'tr_lou')) && (await p.ben.fails('not-found', 'social/post', laps.lou.id)) && (await there(p.ben, laps.lou.media.video.url)).startsWith('404') && !sql("SELECT 1 FROM users WHERE handle = 'tr_mia'").length && !JSON.stringify(await p.ben.ask('social/comments', laps.ann.id)).includes('somebody who leaves'), JSON.stringify(first))
  ok('until the same day as they were told', sql("SELECT leaves_at AS at FROM users WHERE handle = 'tr_lou'")[0].at === until)
  const [lou, nan2] = [await as('tr_lou'), await as('tr_nan')]; await lou.ask('more/account/comeBack'); await nan2.ask('more/account/comeBack')
  // Pressed twice, in two windows: the second must not leave a note that closes it again.
  for (let i = 0; i < 4; i++) { const a = await as('tr_lou'); await a.ask('more/account/close', 'tr_lou'); const two = await Promise.all([as('tr_lou'), as('tr_lou')]); await Promise.all(two.map((w) => w.raw('more/account/comeBack'))); sql("DELETE FROM limits WHERE key LIKE 'leave%' OR key LIKE 'come-back%'") }
  await clean()
  ok('they can still have it back, and then it stays', !(await p.ben.raw('social/user', 'tr_lou')).error && !(await p.ben.raw('social/user', 'tr_nan')).error && sql("SELECT COUNT(*) AS n FROM users WHERE leaves_at IS NOT NULL")[0].n === 1)

  // ---- three days without the upkeep, on a server as it is out there
  const cup = await p.ann.ask('social/makeChallenge', { title: 'Trouble cup', trackId: track, vehicleClass: 'Senior', endsAt: Date.now() + 2 * DAY })
  await p.ben.ask('social/deleteComment', (await p.ben.ask('social/comments', laps.ann.id)).items?.[0]?.id ?? '').catch(() => {})
  await p.ben.put(jpeg())
  sql('UPDATE users SET leaves_at = ? WHERE handle = ?', Date.now() + 2 * DAY, 'tr_kim'); sql("DELETE FROM users WHERE sample = 1"); for (const t of ['tracks', 'clubs', 'challenges']) sql(`UPDATE ${t} SET sample = 0`)
  await server.stop()
  { const db = open(databaseAt(state)); for (const t of tables(databaseAt(state)).filter((n) => !/^(_cf_|sqlite_|d1_)/.test(n))) for (const c of db.prepare(`PRAGMA table_info("${t}")`).all()) if (/INT/i.test(c.type)) db.exec(`UPDATE OR IGNORE "${t}" SET "${c.name}" = "${c.name}" - ${3 * DAY} WHERE "${c.name}" BETWEEN 1600000000000 AND 2200000000000`); db.close() }
  await start(RELEASE)
  const cur = await p.ben.raw('social/feed')
  ok('three days without the clean-up: it is open, and somebody is told by mail that it has stopped', !cur.error && await calls('The clean-up has stopped'), () => `${JSON.stringify(cur).slice(0, 200)} ${server.log().slice(-1200)}`)
  for (let i = 0; i < 5; i++) await p.ben.raw('social/unread')
  ok('once, whoever asks after that', await calls('', 1))
  ok('what was over meanwhile is over for whoever looks, before any clean-up', (await (await p.ben.ask('social/challenges')).items ?? await p.ben.ask('social/challenges')).every((k) => k.id !== cup.id || k.endsAt < Date.now()) && await p.ben.fails('not-found', 'social/user', 'tr_kim'))
  const late = await clean()
  ok('the first one after it does all that waited, and nothing of it fails', !late.failed.length && !sql("SELECT 1 FROM users WHERE handle = 'tr_kim'").length && !sql('SELECT 1 FROM limits WHERE ends_at < ?', Date.now() - DAY).length, JSON.stringify(late))
  const twice = sql('SELECT user_id, key, COUNT(*) AS n FROM news GROUP BY user_id, key HAVING n > 1').length
  await clean()
  ok('and the files of who is gone go with the next', !sql('SELECT 1 FROM blobs WHERE used_by IS NULL AND at < ?', Date.now() - DAY).length)
  ok('nobody is told anything twice', !twice && !sql('SELECT user_id, key, COUNT(*) AS n FROM news GROUP BY user_id, key HAVING n > 1').length && await calls('', 1))

  // ---- nearly full
  await start({ ...RELEASE, DB_MOST: '1' })
  sql("DELETE FROM upkeep WHERE k = 'called'"); await clean()
  ok('a database that is nearly full: staff is told by mail', await calls('% full, and cannot be made larger'), () => server.log().slice(-1200))
  const NO = /no room on this server/i, no = (r) => NO.test(r.error?.message ?? '')
  const long = await p.ann.raw('social/share', { track: { id: track }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'No room', visibility: 'public', video: false }), word = await p.ann.raw('social/comment', laps.ann.id, 'A word still goes', 5)
  ok('a lap is refused with the reason, a word and all else goes on', no(long) && !word.error && !(await p.ben.raw('social/like', laps.ann.id)).error, () => JSON.stringify([long, word]).slice(0, 600))

  // ---- full
  await server.stop()
  { const file = databaseAt(state), db = open(file); for (const t of tables(file).filter((n) => !/^(_cf_|sqlite_)/.test(n))) db.exec(`CREATE TRIGGER full_${t} BEFORE INSERT ON "${t}" BEGIN SELECT RAISE(ABORT, 'Exceeded maximum DB size'); END`); db.exec(`UPDATE sessions SET made_at = ${Date.now()}`); db.close() }
  await start(LOCAL)
  const wrong = [], reads = [...asked.filter((a) => !JSON.stringify(a).includes('kim')), ['social/me'], ['social/activity'], ['social/explore'], ['social/records'], ['social/rivals'], ['social/learnFrom', laps.ann.id], ['more/boards/meet'], ['more/boards/records', null, null], ['more/circle/reader'], ['more/account/state'], ['community/puzzle/puzzle'], ['community/days/days', [Date.now() - DAY, Date.now()]], ['more/account/takeOut']]
  for (let i = 0; i < 12; i++) for (const [k, who] of [['ann', p.ann], ['ben', p.ben], ['nobody', nobody]]) for (const a of reads) { if (a[1] === undefined && a[0] === 'more/account/takeOut' && k !== 'ben') continue; const r = await who.raw(...a); if (r.error && !['signed-out', 'not-found'].includes(r.error.code) && !(a[0].endsWith('takeOut') && i > 5)) wrong.push(`${k} ${a[0]}: ${r.error.message}`) }
  ok(`a database that is full: ${reads.length} questions, asked twelve times each, are answered as before, and who is signed in just now can take all of theirs along`, !wrong.length, () => [...new Set(wrong)].join('\n     '))
  ok('a picture comes too', (await there(p.ben, laps.ann.media.posterUrl)).startsWith('200'))
  const w2 = await p.ben.raw('social/comment', laps.ann.id, 'No more', 5)
  ok('what cannot be kept is refused, with the reason', no(w2), JSON.stringify(w2))
  const guess = await Promise.all(Array.from({ length: 4 }, () => nobody.raw('more/account/enterCode', 'boss@example.test', '000000', 'sign-in', 'x')))
  ok('and codes cannot be guessed at uncounted', guess.every((r) => r.error), JSON.stringify(guess).slice(0, 300))
  await server.end(); server = null

  // ---- a Worker that is there before its tables, or with half of them
  delete process.env.PACER_OWN_PORT
  server = await own(); state = server.state
  const all = readdirSync(join(here, '../migrations')).filter((f) => f.endsWith('.sql')).sort(), NEEDS = all.join(' ')
  { const db = open(databaseAt(state)); for (const m of all.slice(-7)) db.prepare('DELETE FROM d1_migrations WHERE name = ?').run(m); db.close() }
  await start({ ...RELEASE, NEEDS })
  const from = `http://127.0.0.1:${server.port}`, early = release('look', from)
  ok('looked at from outside, a shut one is said to be shut, and where the reason stands', early.status === 1 && good(early, 'wrangler tail'), early.stdout + early.stderr)
  const shut = await Promise.all([server.ask('/'), server.ask('/api/social/feed', { method: 'POST', body: '{}' })])
  ok('stopped seven migrations before the end: nobody is let in to a half of it, and the log names what is missing', shut.every((r) => r.status === 503) && server.log().includes(`7 of the migrations in the database, from ${all.at(-7)}`), () => server.log().slice(-800))
  { const db = open(databaseAt(state)); for (const m of all.slice(-7)) db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(m); db.close() }
  await rest(61_000)
  ok('brought in, it opens by itself within a minute', (await server.ask('/')).status === 200)
  const out = release('look', from)
  ok('and is found as it should be from outside', !out.status, out.stdout + out.stderr)
  await start(LOCAL)
  const open_ = release('look', from)
  ok('one that lets anybody in by a name is told of', open_.status === 1 && good(open_, 'FAIL nobody can sign in by a name alone'), open_.stdout + open_.stderr)
} catch (e) { ok(`broke off: ${e.stack}`, false, server?.log().slice(-2500)) } finally { await server?.end(); rmSync(dir, { recursive: true, force: true }); for (const f of [SHEET, MADE, SHEET.replace('.json', '.checked.json'), SHEET.replace('.json', '.page')]) rmSync(f, { recursive: true, force: true }) }
console.log(bad ? `\n${bad} not as it should be.` : '\nThat was all of it, and all is as it should be.')
process.exit(bad ? 1 : 0)
