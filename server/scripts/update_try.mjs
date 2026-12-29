// `node scripts/update_try.mjs <the commit that ran before> [--keep]`: `npm run update` and its way back (update.mjs), where it goes well and where it does not. A checkout at that commit runs its own server and is filled
// by its own trials: laps, films, clubs, messages, a race day where it had them; then the newer version is taken. In a temporary folder, nothing else is touched; of this checkout only what is committed. With a browser: web/scripts/online/updates.mjs.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { databaseAt, open, tables } from './state.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url)), commit = process.argv[2], dir = mkdtempSync(join(tmpdir(), 'pacer-update-')), theirs = join(dir, 'pacer'), at = join(theirs, 'server'), state = join(at, '.state'), copies = join(dir, 'copies')
if (!commit) { console.error('node scripts/update_try.mjs <commit> [--keep]'); process.exit(1) }
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`); if (!is && more) console.log(String(more).trimEnd().replace(/^/gm, '     ')) }
const git = (...a) => execFileSync('git', ['-C', theirs, '-c', 'user.name=try', '-c', 'user.email=try@example.test', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const env = { ...process.env, NODE_NO_WARNINGS: '1' }, run = (...a) => { const r = spawnSync('npm', ['run', '-s', 'update', '--', ...a, ...(a[0] === 'back' ? [] : ['--copies', copies])], { cwd: at, env, encoding: 'utf8' }); return { code: r.status, said: r.stdout + r.stderr } }
/** Every row of every table, and every file: what a folder holds. Not what only the upkeep of the server writes. */
const held = () => { const file = databaseAt(state), db = open(file, true), h = createHash('sha256'); try { for (const t of tables(file)) if (!/^(_cf_|sqlite_|upkeep$|limits$|health$)/.test(t)) h.update(JSON.stringify([t, db.prepare(`SELECT * FROM "${t}"`).all().map((r) => JSON.stringify(r)).sort()])) } finally { db.close() } const r2 = join(state, 'v3/r2'); for (const f of existsSync(r2) ? readdirSync(r2, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/sqlite/.test(f.name)).map((f) => join(f.parentPath, f.name)).sort() : []) h.update(f).update(readFileSync(f)); return h.digest('hex') }
const left = () => (existsSync(copies) ? readdirSync(copies, { recursive: true }) : []).filter((f) => /trial/.test(f)).length
const port = await new Promise((yes) => { const x = createServer().listen(0, '127.0.0.1', () => { const { port: p } = x.address(); x.close(() => yes(p)) }) }), BASE = `http://127.0.0.1:${port}`
let server = null, log = ''
const start = async (...more) => { const p = server = spawn(process.execPath, ['scripts/dev.mjs', '--port', `${port}`, ...more], { cwd: at, env, stdio: ['ignore', 'pipe', 'pipe'] }); log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (log += b)); for (let i = 0; i < 1200; i++) { if (p.exitCode !== null) break; if (/Ready on/.test(log) && await fetch(BASE).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 250)) } throw new Error(log.slice(-1500)) }
const stop = () => new Promise((yes) => { if (!server || server.exitCode !== null) return yes(); server.once('exit', yes); server.kill('SIGTERM') })
const node = (...a) => spawnSync(process.execPath, a, { cwd: at, env: { ...env, PACER_SERVER: BASE, PACER_STATE: state }, encoding: 'utf8' })
try {
  execFileSync('git', ['clone', '-q', '--no-hardlinks', root, theirs], { stdio: 'ignore' })
  const now = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  git('checkout', '-q', '-B', 'mine', commit)
  for (const p of ['web', 'server']) cpSync(join(root, p, 'node_modules'), join(theirs, p, 'node_modules'), { recursive: true, verbatimSymlinks: true })
  await start()
  node('-e', `import('${root}server/scripts/client.mjs').then(({ as }) => as('ties_staff'))`); node('scripts/staff.mjs', 'ties_staff')
  const short = [], parts = ['laps', 'films', 'talk', 'groups', 'clubbed', 'day', 'study', 'voices', 'race', 'left'].filter((f) => existsSync(join(at, `scripts/try/${f}.mjs`)))
  for (const f of parts) if (node(`scripts/try/${f}.mjs`).status) short.push(f)
  // Films as people have them: the parts above take theirs away again.
  const filmed = node('--input-type=module', '-e', `const { as, sampleDrive } = await import('${root}server/scripts/client.mjs'), { mp4, jpeg } = await import('${root}server/scripts/files.mjs'), g = await sampleDrive()
    for (const h of ['update_ann', 'update_ben']) { const w = await as(h); for (let i = 0; i < 3; i++) { const s = g.lapTimeS + 0.5 + i, b = mp4({ s }), l = await w.ask('social/share', { track: { name: 'Update' }, lapTimeS: g.lapTimeS, trace: g.trace, telemetry: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'Lap ' + i, visibility: 'public', video: true })
      await w.ask('social/setMedia', l.id, { state: 'preparing', poster: await w.put(jpeg()) }); if (i < 2) await w.ask('social/setMedia', l.id, { state: 'ready', video: await w.put(b), bytes: b.length, width: 640, height: 360, durationS: s, t: g.trace.t }) } }
    const ann = await as('update_ann'), club = await ann.ask('social/makeClub', { name: 'Update club', about: '', homeTrackId: null }), on = new Date().toISOString().slice(0, 10)
    if (${existsSync(join(at, 'migrations/0110_race.sql'))}) await ann.ask('more/races/put', club.club?.id ?? club.id, 'rc-update-try-0001', [{ k: 'day', title: 'A race', on, heats: 2 }, { k: 'driver', id: 'd1', kart: '7', name: 'Ann' }, { k: 'time', driver: 'd1', heat: 1, ms: 45123 }], 'update-try-1')`)
  if (filmed.status) throw new Error(filmed.stderr)
  // Somebody named by others, and somebody whom staff shut out without a word, as they could until 2026-12-29 (SRV-102.36, .39).
  const words = node('--input-type=module', '-e', `const { as } = await import('${root}server/scripts/client.mjs'), [ann, ben, cy, dan, staff] = await Promise.all(['update_ann', 'update_ben', 'update_cy', 'update_dan', 'ties_staff'].map((x) => as(x)))
    const lap = await ben.ask('social/userLaps', 'update_ben').then((r) => (r.items ?? r)[0].id)
    await ann.ask('social/comment', lap, 'Ask @update_cy or @update_ben'); await ben.ask('social/editPost', lap, { caption: 'With @update_cy' }); await staff.ask('more/staff/ban', 'update_dan', true)
    console.log(lap)`)
  if (words.status) throw new Error(words.stderr)
  const named = words.stdout.trim()
  const refused = run()
  await stop()
  { const db = open(databaseAt(state)); db.exec("UPDATE users SET email = 'dan@example.test' WHERE handle = 'update_dan'"); db.close() }
  const was = held(), db = open(databaseAt(state), true), count = (t) => (tables(databaseAt(state)).includes(t) ? db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n : 0)
  console.log(`     ${git('log', '-1', '--format=%h of %cs')}, filled by ${parts.length} of its own trials${short.length ? ` (not to their end: ${short.join(', ')})` : ''}: ${count('laps')} laps, ${db.prepare('SELECT COUNT(*) AS n FROM laps WHERE clip_key IS NOT NULL').get().n} films, ${count('messages')} messages, ${count('clubs')} clubs, ${count('races')} race days`); const raced = count('races'); db.close()
  ok('the older version has no such command yet, or it refuses while its server runs', refused.code !== 0, refused.said)
  git('reset', '-q', '--hard', now)   // as git pull leaves it; a batch in main is not always in the line of this checkout

  writeFileSync(join(theirs, 'web/index.html'), `${readFileSync(join(theirs, 'web/index.html'), 'utf8')}\n`)
  ok('with a file changed by hand it stops in words, before anything', (() => { const x = run(); return x.code === 1 && /changed by hand: web\/index\.html/.test(x.said) && /nothing was touched/.test(x.said) && !existsSync(copies) && held() === was })())
  git('checkout', '-q', '--', 'web/index.html'); git('checkout', '-q', '--detach')
  ok('on no branch as well', (() => { const x = run(); return x.code === 1 && /on no branch/.test(x.said) && !existsSync(copies) && held() === was })()); git('switch', '-q', 'mine')

  // ---- a newer version that is no good
  const wrong = (name, sql) => { writeFileSync(join(at, 'migrations', name), sql); git('add', '-A', 'server/migrations'); git('commit', '-q', '-m', name) }, good = git('rev-parse', 'HEAD')
  const refuse = (what, says, code) => { const r = run(); ok(`${what}: it stops and says so`, r.code === 1 && says.test(r.said) && /NOT UPDATED/.test(r.said), r.said); ok('  the folder was not touched, and no second copy lies about', held() === was && !left()); if (code) console.log(r.said.trimEnd().split('\n').filter((l) => says.test(l)).slice(0, 3).map((l) => `     | ${l.trim()}`).join('\n')) }
  wrong('9001_loses.sql', 'DELETE FROM comments WHERE rowid % 2 = 0;\n'); refuse('a change to the store that loses comments', /comments: \d+ of \d+ rows are gone/, true)
  git('reset', '-q', '--hard', good); wrong('9001_other.sql', "CREATE TRIGGER x AFTER INSERT ON sessions BEGIN SELECT 1; END;\nUPDATE laps SET caption = caption || '!' WHERE rowid % 3 = 0;\nDROP TRIGGER x;\n"); { const r = run(); ok('one that changes a column on purpose: it is said, and the look at the copy goes on', /Changed on purpose: .*"caption" in \d+ of laps/.test(r.said) && r.code === 0, r.said); const b = run('back'); ok('  and back from there: everything as it was', b.code === 0 && held() === was && git('rev-parse', 'HEAD') === git('rev-parse', commit), b.said) }
  git('switch', '-q', 'mine'); git('reset', '-q', '--hard', good); wrong('9001_breaks.sql', 'ALTER TABLE laps ADD COLUMN fine TEXT;\nINSERT INTO nowhere VALUES (1);\n'); refuse('a change to the store that breaks off', /nowhere/, true)
  git('reset', '-q', '--hard', good)
  { const text = readFileSync(join(at, 'src/index.ts'), 'utf8'); writeFileSync(join(at, 'src/index.ts'), text.replace("const path = url.pathname.slice(5)", "const path = url.pathname.slice(5)\n  if (path === 'social/post') throw new Error('made to fail')")); git('commit', '-qam', 'fails'); refuse('a server that cannot open a lap', /lap \S+ does not open/, true); git('reset', '-q', '--hard', good) }
  { // Ctrl+C in the middle of it.
    const p = spawn(process.execPath, ['scripts/update.mjs', '--copies', copies], { cwd: at, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }); let said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (said += b))
    while (!/3  The update/.test(said) && p.exitCode === null) await new Promise((r) => setTimeout(r, 50))
    await new Promise((r) => setTimeout(r, 5000)); process.kill(-p.pid, 'SIGINT'); await new Promise((yes) => (p.exitCode !== null ? yes() : p.once('exit', yes)))
    ok('Ctrl+C while it is at the second copy: nothing was touched, nothing lies about', held() === was && !left(), said)
  }

  // ---- and one that is
  const t = Date.now(), r = run()
  ok(`the good one, in ${((Date.now() - t) / 1000).toFixed(0)} s`, r.code === 0 && /UP TO DATE/.test(r.said), r.said)
  ok('  laps, films, conversations and clubs are among what it opened', /: [1-9]\d* laps, [1-9]\d* films?, [1-9]\d* conversations?, [1-9]\d* clubs?/.test(r.said) && (!raced || /, [1-9]\d* race days?\./.test(r.said)))
  console.log(r.said.trimEnd().replace(/^/gm, '     | '))
  ok('a second time there is nothing to do', (() => { const x = run(); return x.code === 1 && /up to date/i.test(x.said) })())
  await start('--no-build'); ok('its server runs on it', await fetch(`${BASE}/api/social/post`, { method: 'POST', headers: { Origin: BASE, 'Content-Type': 'application/json' }, body: '{"0":"s1"}' }).then((x) => x.ok))
  const since = node('--input-type=module', '-e', `const { as } = await import('${root}server/scripts/client.mjs'), [ann, cy, dan] = [await as('update_ann'), await as('update_cy'), await as()], A = 'more/account/', lap = '${named}'
    const see = async () => { const c = (await ann.ask('social/comments', lap)); return [(c.items ?? c).find((x) => x.text === 'Ask @update_cy or @update_ben')?.mentions?.map((m) => m.handle) ?? [], ((await ann.ask('social/post', lap)).mentions ?? []).map((m) => m.handle)] }
    const before = await see(); await cy.ask(A + 'close', 'update_cy', true)
    const of = await dan.ask(A + 'sendCode', 'dan@example.test'), code = (await dan.ask(A + 'outbox', 'dan@example.test')).map((m) => /^\\d{6}/.exec(m.subject)?.[0]).find(Boolean)
    await dan.ask(A + 'enterCode', 'dan@example.test', code, 'sign-in', of); const st = await dan.ask(A + 'state')
    console.log(JSON.stringify([before, await see(), st.shut?.handle, st.why ?? null]))`)
  ok('who was named in the older one is still named, and after they leave their words stay without them', since.stdout.trim().startsWith(JSON.stringify([[['update_cy', 'update_ben'], ['update_cy']], [['update_ben'], []]]).slice(0, -1)), since.stdout + since.stderr)
  ok('whom the older one shut out without a word gets in to take everything out, and reads no reason', /,"update_dan",null\]$/.test(since.stdout.trim()), since.stdout + since.stderr)
  ok('while it runs neither goes', (() => { const x = run('back'); return x.code === 1 && /Stop it first/.test(x.said) })())
  await stop()
  writeFileSync(join(theirs, 'web/index.html'), `${readFileSync(join(theirs, 'web/index.html'), 'utf8')}\n`)
  ok('with a file changed by hand the way back asks first, and does nothing', (() => { const x = run('back'); return x.code === 1 && /changed by hand/.test(x.said) && git('rev-parse', 'HEAD') === good })())
  git('checkout', '-q', '--', 'web/index.html'); writeFileSync(join(at, 'package-lock.json'), `${readFileSync(join(at, 'package-lock.json'), 'utf8')}\n`)
  // Somebody looked at the copy with a Mac's Finder.
  for (const d of readdirSync(copies)) for (const f of ['copy/.DS_Store', 'copy/v3/._r2']) if (existsSync(join(copies, d, 'copy/v3'))) writeFileSync(join(copies, d, f), 'x')
  const b = run('back')
  ok('back: every row and file as it was, and the version that ran before', b.code === 0 && held() === was && git('rev-parse', 'HEAD') === git('rev-parse', commit), b.said)
  console.log(b.said.trimEnd().replace(/^/gm, '     | '))
  await start('--no-build'); ok('and its server runs on it', await fetch(`${BASE}/api/social/post`, { method: 'POST', headers: { Origin: BASE, 'Content-Type': 'application/json' }, body: '{"0":"s1"}' }).then((x) => x.ok)); await stop()

  // ---- cut short, and broken
  git('switch', '-q', 'mine')
  { // Struck down as it has begun with the folder itself: what is there is half of either.
    const p = spawn(process.execPath, ['scripts/update.mjs', '--copies', copies], { cwd: at, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }); let said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (said += b))
    // By its own word, and not by the clock: where there is nothing to change it was done before it was struck.
    const touched = () => readdirSync(copies).some((d) => { try { return JSON.parse(readFileSync(join(copies, d, 'update.json'), 'utf8')).step === 'touched' } catch { return false } })
    while (!touched() && p.exitCode === null) await new Promise((r) => setTimeout(r, 20))
    await new Promise((r) => setTimeout(r, 700)); process.kill(-p.pid, 'SIGKILL'); await new Promise((yes) => (p.exitCode !== null || p.signalCode ? yes() : p.once('exit', yes)))
    const again = run(), back = run('back')
    ok('struck down at the folder itself: another update sends to the way back first', again.code === 1 && /First back/.test(again.said), said + again.said)
    ok('  and that puts all of it back', back.code === 0 && held() === was, back.said)
  }
  git('switch', '-q', 'mine')
  { const u = run(), file = databaseAt(state), half = readFileSync(file).subarray(0, 40_960); for (const x of ['-wal', '-shm']) rmSync(file + x, { force: true }); writeFileSync(file, half.fill(7, 100))
    const b = run('back'), aside = readdirSync(at).filter((f) => f.startsWith('.state.aside-'))
    ok('the database is broken after an update: the way back puts the copy there, and keeps the broken one', u.code === 0 && b.code === 0 && held() === was && aside.length === 1, u.said + b.said) }
  { // Two updates, one after the other, and both back.
    git('switch', '-q', 'mine'); const one = run(); wrong('9001_more.sql', 'CREATE TABLE more (x TEXT);\n'); const two = run(), next = git('rev-parse', 'HEAD'), b1 = run('back'), mid = git('rev-parse', 'HEAD'), b2 = run('back')
    ok('two updates one after the other, and back twice: to the first, then to what was before it', [one, two, b1, b2].every((x) => x.code === 0) && next !== good && mid === good && held() === was && git('rev-parse', 'HEAD') === git('rev-parse', commit), [one, two, b1, b2].map((x) => x.said).join('\n---\n')) }
} catch (e) { bad++; console.log(`FAIL ${e.stack}`) } finally {
  await stop()
  if (process.argv.includes('--keep')) console.log(`     kept: ${dir}`); else rmSync(dir, { recursive: true, force: true })
}
console.log(bad ? `\n${bad} not as it should be` : '\nall as it should be')
process.exit(bad ? 1 : 0)
