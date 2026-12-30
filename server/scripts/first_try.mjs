// `node scripts/first_try.mjs <folder> [--trouble]`: the first run as docs/DEPLOY.md has it, in a folder as people have them: a space, an umlaut, another case typed than the disk has. Cloned, installed, started, asked, stopped
// by Ctrl+C, started again, copied and laid out elsewhere, the sheet as an exercise, an update and the way back. For a Mac above all (.github/workflows/mac.yml); of this checkout only what is committed. The folder is emptied first.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url)), to = process.argv[2]
if (!to || to.startsWith('--')) { console.error('node scripts/first_try.mjs <folder> [--trouble]'); process.exit(1) }
const base = join(to, 'My Drive', 'Rennen Übung'), at = join(base, 'Pacer-Release'), env = { ...process.env, NODE_NO_WARNINGS: '1' }
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`); if (!is && more) console.log(String(more).trimEnd().split('\n').slice(-40).join('\n').replace(/^/gm, '     ')); return is }
const run = (cwd, cmd, ...a) => { const t = Date.now(), r = spawnSync(cmd, a, { cwd, env, encoding: 'utf8', maxBuffer: 2 ** 28 }); return { code: r.status, said: `${r.stdout}${r.stderr}${r.error ?? ''}`, s: ((Date.now() - t) / 1000).toFixed(0) } }
const did = (what, r, says) => ok(`${what} (${r.s} s)`, r.code === 0 && (!says || says.test(r.said)), r.said)
rmSync(base, { recursive: true, force: true }); mkdirSync(base, { recursive: true })
writeFileSync(join(base, 'Case'), ''); const blind = existsSync(join(base, 'cASE')), kept = readdirSync(join(base, '..'))[0]
console.log(`     node ${process.version} at ${process.execPath}, npm ${run(base, 'npm', '--version').said.trim()}, ${run(base, 'git', '--version').said.trim()}; the disk ${blind ? 'does not tell' : 'tells'} upper from lower case, and ${kept === kept.normalize('NFC') ? 'keeps an umlaut as it was written' : 'takes an umlaut apart'}`)
/** As it is typed: on such a disk any case will do. */
const typed = blind ? join(base, 'pacer-release', 'SERVER') : join(at, 'server')
const port = await new Promise((yes) => { const x = createServer().listen(0, '127.0.0.1', () => { const { port: p } = x.address(); x.close(() => yes(`${p}`)) }) }), BASE = `http://127.0.0.1:${port}`
let server = null, log = ''
const start = async (what, most) => {
  const t = Date.now(), p = server = spawn('npm', ['run', 'dev', '--', '--port', port], { cwd: typed, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (log += b))
  let up = false
  while (p.exitCode === null && Date.now() - t < most * 1000 && !(up = /Ready on/.test(log) && await fetch(BASE).then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 250))
  return ok(`${what} (${((Date.now() - t) / 1000).toFixed(0)} s)`, up, log)
}
/** Ctrl+C: everything that runs in that window hears it. */
const stop = async (sig = 'SIGINT') => { const p = server; server = null; if (!p || p.exitCode !== null) return; const gone = new Promise((yes) => p.once('exit', yes)); process.kill(-p.pid, sig); await gone; for (let i = 0; i < 40 && await fetch(BASE).then(() => true, () => false); i++) await new Promise((r) => setTimeout(r, 250)) }
try {
  const branch = 'web/main'
  did('cloned', run(base, 'git', 'clone', '-q', root, 'Pacer-Release')); run(at, 'git', 'checkout', '-q', '-B', branch)
  { const r = run(typed, 'npm', 'run', '-s', 'dev', '--', '--port', port); ok('npm run dev before npm install says what comes first', r.code === 1 && /in web\/ and in server\/: npm install/.test(r.said) && r.said.trim().split('\n').length === 1, r.said) }
  for (const p of ['web', 'server']) did(`npm install in ${p}/`, run(join(at, p), 'npm', 'install'))
  ok('and the checkout is as it was: the next git pull goes', run(at, 'git', 'status', '--porcelain').said === '', run(at, 'git', 'status', '--porcelain').said)
  { // Nothing is said for a minute and a half, and somebody presses Ctrl+C.
    const p = server = spawn('npm', ['run', 'dev', '--', '--port', port], { cwd: typed, env, stdio: 'ignore', detached: true }), made = () => existsSync(join(at, 'server')) && readdirSync(join(at, 'server')).some((f) => f.startsWith('.state.making-') && existsSync(join(at, 'server', f, 'v3/d1')))
    for (let i = 0; i < 3600 && !made() && p.exitCode === null; i++) await new Promise((r) => setTimeout(r, 250))
    ok('broken off by Ctrl+C as its store is being made', made()); await stop(); ok('  and no half of one is taken for a whole', !existsSync(join(at, 'server/.state')))
  }
  if (await start('npm run dev, the first time to its end', 900)) {
    const ask = (path, ...a) => fetch(`${BASE}/api/${path}`, { method: 'POST', headers: { Origin: BASE, 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) }).then((r) => r.json())
    const page = await fetch(BASE).then((r) => r.text()), file = /assets\/index-[\w-]+\.js/.exec(page)?.[0]
    ok('the page comes with its files, and the server with its people', !!file && (await fetch(`${BASE}/${file}`)).ok && (await ask('social/feed')).value?.items?.length > 0)
    const part = (f) => spawnSync(process.execPath, [`scripts/try/${f}.mjs`], { cwd: join(at, 'server'), env: { ...env, PACER_SERVER: BASE }, encoding: 'utf8' })
    for (const f of ['laps', 'films', 'voices']) { const r = part(f); ok(`${f}: ${(r.stdout.match(/^ok /gm) ?? []).length} checks`, r.status === 0, r.stdout + r.stderr) }
    const keepOn = run(typed, 'node', 'scripts/keep.mjs', 'save', join(base, 'Zu früh'))
    ok('no copy is made while it runs, and that is said', keepOn.code !== 0 && /Stop it first/.test(keepOn.said), keepOn.said)
    await stop()
  }
  ok('Ctrl+C ended it', !await fetch(BASE).then(() => true, () => false))
  if (await start('and again: the page is not built once more', 40)) await stop()
  const copy = join(base, 'Meine Kopien', 'Eins')
  did('a copy of what is kept', run(typed, 'node', 'scripts/keep.mjs', 'save', copy), /Checked/)
  for (const f of [join(copy, '.DS_Store'), join(copy, 'v3/._r2'), join(copy, 'v3/d1/miniflare-D1DatabaseObject/._x.sqlite')]) writeFileSync(f, 'x')
  did('laid out in another place, after the Finder was in it', run(typed, 'node', 'scripts/keep.mjs', 'restore', blind ? copy.toLowerCase() : copy, '--state', join(base, 'Anderer Ort')), /Checked/)
  // Named with its umlaut put together, and with it taken apart.
  const inside = run(typed, 'node', 'scripts/keep.mjs', 'save', join(base.normalize('NFD'), 'Pacer-Release/server/.state/copy'), '--state', join(base.normalize('NFC'), 'Pacer-Release/server/.state'))
  ok('no copy goes into what it is a copy of, however it is spelled', inside.code !== 0 && /one inside the other/.test(inside.said) || (!blind && inside.code !== 0), inside.said)

  // ---- step 6, as an exercise
  did('release -- new exercise', run(typed, 'npm', 'run', '-s', 'release', '--', 'new', 'exercise'))
  const sheet = join(at, 'server/.release/exercise.json'), a = JSON.parse(readFileSync(sheet, 'utf8'))
  writeFileSync(sheet, JSON.stringify({ ...a, host: 'pacer.exercise.org', jurisdiction: 'eu', databaseId: crypto.randomUUID(), mailFrom: 'pacer@exercise.org', terms: 'https://exercise.org/terms', privacy: 'https://exercise.org/privacy', textsVersion: '2027-01', leastAge: 16, contact: 'hello@exercise.org' }))
  did('release -- check exercise', run(typed, 'npm', 'run', '-s', 'release', '--', 'check', 'exercise'), /This was the exercise/)
  if (process.argv.includes('--trouble')) did('npm run trouble', run(typed, 'npm', 'run', '-s', 'trouble'))

  // ---- section 7: a newer version, and the way back
  const git = (...x) => run(at, 'git', '-c', 'user.name=try', '-c', 'user.email=try@example.test', ...x), was = git('rev-parse', 'HEAD').said
  writeFileSync(join(at, 'server/migrations/9001_more.sql'), 'CREATE TABLE more (x TEXT);\n'); git('add', '-A', 'server/migrations'); git('commit', '-q', '-m', 'one more')
  did('npm run update', run(typed, 'npm', 'run', '-s', 'update', '--', '--copies', join(base, 'Meine Kopien', 'Update')), /UP TO DATE/)
  if (await start('its server runs', 300)) await stop()
  did('npm run update -- back', run(typed, 'npm', 'run', '-s', 'update', '--', 'back'), /Start it as you always do/)
  ok('the version is the one before', git('rev-parse', 'HEAD').said === was)
  if (await start('and its server runs too', 300)) await stop('SIGTERM')
} catch (e) { bad++; console.log(`FAIL ${e.stack}`) } finally { await stop('SIGTERM'); rmSync(base, { recursive: true, force: true }) }
console.log(bad ? `\n${bad} not as it should be` : '\nall as it should be')
process.exit(bad ? 1 : 0)
