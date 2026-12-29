// `npm run update` after `git pull`, `npm run update -- back`: a folder in use brought to the version of this checkout, and the way back (docs/DEPLOY.md, section 7; SRV-102).
//   --state <folder>   where it is not server/.state      --copies <folder>   where the copy goes, else ~/pacer-copies      --was <commit>   the version that was running, where it is not found
//   --even-so   goes on although the look at the copy found something: once that is known not to come from the update
// A copy is made first. The update is done to a second copy, which is opened by the new server and looked at: every row and every value held against what it was, and those who use it most asked for their laps,
// films, messages, clubs and race days. Only then is the folder itself touched. Until everything is installed nothing is loaded here but what Node has.
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, statfsSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { came, told } from './new.mjs'
import { BESIDE, databaseAt, lastOn, open, servedBy, STATE } from './state.mjs'

const here = fileURLToPath(new URL('..', import.meta.url)), root = join(here, '..'), args = process.argv.slice(2), USE = 'npm run update [-- [back] [--state <folder>] [--copies <folder>] [--was <commit>] [--even-so]]'
const say = (s = '') => console.log(s), stop = (...why) => { for (const w of why) console.error(w); process.exit(1) }
const named = {}; let back = false
for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === 'back') back = true; else if (a === '--even-so') named[a] = true; else if (['--state', '--copies', '--was'].includes(a) && args[i + 1]) named[a] = args[++i]; else stop(USE) }
/** The real place of a path, links followed as far as it exists, and written as the disk has it: a Mac takes `Data` for `data`. */
const real = (p) => { p = resolve(p); return existsSync(p) ? realpathSync.native(p) : join(real(dirname(p)), basename(p)) }
const state = real(named['--state'] ?? STATE), copies = real(named['--copies'] ?? join(homedir(), 'pacer-copies')), sh = (p) => (/^[\w./~+:@-]+$/.test(p) ? p : `'${p.replaceAll("'", `'\\''`)}'`), more = named['--state'] ? ` --state ${sh(state)}` : '', undo = `npm run update -- back${more}`, start = `npm run dev${more ? ` --${more}` : ''}`
const git = (...a) => { const r = spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null }
const keep = (...a) => { const r = spawnSync(process.execPath, [join(here, 'scripts/keep.mjs'), ...a], { encoding: 'utf8', env: { ...process.env, NODE_NO_WARNINGS: '1' } }); if (r.status !== 0) throw new Error(r.stderr.trim() || 'It broke off.'); return r.stdout.trim() }
const mine = readdirSync(join(here, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
const applied = (at) => { const db = open(databaseAt(at), true); try { return db.prepare('SELECT name FROM d1_migrations ORDER BY name').all().map((r) => r.name) } finally { db.close() } }
const alike = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]), bytes = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).reduce((n, f) => n + statSync(join(f.parentPath, f.name)).size, 0)
const many = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`, short = (c) => git('log', '-1', '--format=%h of %cs', c) ?? c, from = Date.now(), took = (t) => `${((Date.now() - t) / 1000).toFixed(0)} s`
/** Whether what the lock file asks for is there: then nothing is fetched. */
const there = (p) => { try { const want = JSON.parse(readFileSync(join(root, p, 'package-lock.json'), 'utf8')).packages, has = JSON.parse(readFileSync(join(root, p, 'node_modules/.package-lock.json'), 'utf8')).packages; return Object.entries(want).every(([k, v]) => !k || v.optional || v.devOptional || v.peer || has[k]?.version === v.version) } catch { return false } }
function install() {
  for (const p of ['web', 'server']) if (!there(p)) { const lock = `${p}/package-lock.json`, clean = git('status', '--porcelain', '--', lock) === ''; say(`   Installing what ${p}/ needs…`); if (spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: join(root, p), stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0) throw new Error(`npm install in ${p}/ failed.`); if (clean) git('checkout', '--', lock) }   // npm may write it in an order of its own, and the next git pull would refuse
}
const LIST = 'update.json', POINTS = join(state, 'updated.json'), json = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return null } }
/** Whole or not at all, also where the current goes in the middle of it. */
const put = (f, v) => { writeFileSync(`${f}.new`, JSON.stringify(v, null, 1), { mode: 0o600, flush: true }); renameSync(`${f}.new`, f) }
/** What was done to this folder, and in the folder itself where that stands: whatever else lies among the copies is not looked at. `before`: the one before it, whose way back is open again once this one is taken back. */
const write = (r) => { put(join(r.at, LIST), r); if (existsSync(state)) put(POINTS, { at: r.at }) }
const lastDone = () => {
  const p = json(POINTS)
  if (p) { const r = json(join(p.at, LIST)); if (!r) stop(`What was done to this folder last is written in ${p.at}, and that is not there or cannot be read. Is it on a disk that is not connected?`, 'Without that copy there is no way back. Where it is gone for good, take this away, and an update can be made again:', `   ${POINTS}`); return r }
  // A folder that lost even that (a copy put back by hand, a restore broken off): the newest among the copies.
  return (existsSync(copies) ? readdirSync(copies) : []).map((d) => json(join(copies, d, LIST))).filter((r) => r?.state === state).sort((a, b) => b.when - a.when)[0] ?? null
}
const when = (r) => new Date(r.when).toLocaleString('en-GB')
/** The bytes free on the disk where `p` is or will be, and which disk that is. */
const free = (p) => { while (!existsSync(p)) p = dirname(p); const f = statfsSync(p); return { bytes: f.bavail * f.bsize, disk: statSync(p).dev } }, GB = (n) => `${(n / 1e9).toFixed(1)} GB`
/** Room for `beside` next to the folder and for `there` among the copies: the same disk or two. */
function room(there, beside) {
  const a = free(copies), b = free(state), one = a.disk === b.disk || a.bytes === b.bytes   // two volumes of a Mac's one disk share what is free
  if (a.bytes < there + (one ? beside : 0) + 5e8) stop(`${GB(a.bytes)} are free where the copies go (${copies}), and it takes ${GB(there + (one ? beside : 0) + 5e8)}.${one ? ' Another disk for the copies: --copies <folder>.' : ''} Nothing was touched.`)
  if (!one && b.bytes < beside + 5e8) stop(`${GB(b.bytes)} are free on the disk of ${state}, and it takes ${GB(beside + 5e8)}, for the way back too. Nothing was touched.`)
}
const served = () => { const s = servedBy(state); if (s) stop(`A server is running on ${state} (port ${s.port}, process ${s.pid}). Stop it first: Ctrl+C where it runs.`) }

if (!git('rev-parse', 'HEAD')) stop('This is no git checkout: the version that was running could not be found again, and there would be no way back.')
const readable = (() => { try { return !!databaseAt(state) } catch { return false } })()
if (!back && !readable) stop(`There is nothing in ${state} to bring up to date.${named['--state'] ? '' : ' Is it in another folder? Then: npm run update -- --state <folder>'}`)
served()
await (back ? goBack() : update())

/** The version that ran, taken out of git into a temporary folder (a disk for copies may know no links, as exFAT), its server on `at`, asked what `look` asks. */
async function older(was, at, busy, on) {
  const { look } = await import('./updated.mjs'), dir = join(mkdtempSync(join(tmpdir(), 'pacer-was-')), 'pacer'), port = await new Promise((yes) => { const x = createServer().listen(0, '127.0.0.1', () => { const { port: p } = x.address(); x.close(() => yes(p)) }) })
  const off = () => { spawnSync('git', ['-C', root, 'worktree', 'remove', '--force', dir]); rmSync(dirname(dir), { recursive: true, force: true }); git('worktree', 'prune') }
  let p = null, log = ''
  on({ end: async () => { if (p && p.exitCode === null && !p.signalCode) await new Promise((yes) => { p.once('exit', yes); p.kill('SIGTERM') }); off() } })
  if (git('worktree', 'add', '-q', '--detach', dir, was) === null) throw new Error('git could not take it out')
  for (const x of ['web', 'server']) symlinkSync(join(root, x, 'node_modules'), join(dir, x, 'node_modules'))
  mkdirSync(join(dir, 'web/dist-online'), { recursive: true }); writeFileSync(join(dir, 'web/dist-online/index.html'), '<!doctype html>')   // its page is not asked for
  p = spawn(process.execPath, [join(dir, 'server/scripts/dev.mjs'), '--no-build', '--no-seed', '--port', `${port}`, '--state', at], { cwd: join(dir, 'server'), env: { ...process.env, NODE_NO_WARNINGS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const x of [p.stdout, p.stderr]) x.on('data', (b) => (log += b))
  const get = (path) => fetch(`http://127.0.0.1:${port}${path}`)
  for (let i = 0; !(/Ready on/.test(log) && await get('/').then((r) => r.ok, () => false)); i++) { if (i > 480 || p.exitCode !== null) throw new Error(`its server did not start. ${log.trim().split('\n').at(-1) ?? ''}`); await new Promise((r) => setTimeout(r, 250)) }
  return look({ port, ask: get }, databaseAt(at), busy)
}

/** What was changed in the checkout. npm may have written its own order into the two lock files; anything else was changed by hand, and is not ours to throw away. */
function changedHere() {
  const touched = (git('status', '--porcelain', '--untracked-files=no') ?? '').split('\n').filter(Boolean).map((l) => l.trim().split(/\s+/).slice(1).join(' ')), locks = touched.filter((f) => /^(web|server)\/package-lock\.json$/.test(f))
  return { locks, others: touched.filter((f) => !locks.includes(f)) }
}

// ---- the way back
function goBack() {
  for (const x of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(x, () => {})   // what runs below ends by it, and that is told
  // A way back that broke off: a copy half laid out, and the folder that was to be replaced.
  const next = `${state}.next`, last = `${state}.last`, aside = `${state}.aside-${Date.now().toString(36)}`
  if (existsSync(last)) { if (existsSync(state)) { renameSync(last, aside); say(`From a way back that broke off there is still what was here before it. It is kept in ${aside}: look at it, and delete it.`) } else renameSync(last, state) }
  rmSync(next, { recursive: true, force: true })
  const r = lastDone(), head = git('rev-parse', 'HEAD')
  if (!r) stop(`No update of ${state} is written down, here or in ${copies}. Where the copy went to another folder: --copies <folder>.`)
  if (r.step === 'back') stop(`This was taken back already: the copy of ${when(r)} is there, and the version is ${short(r.was)}.`)
  if (head !== r.now && head !== r.was && !named['--even-so']) stop(`The last update, of ${when(r)}, was to ${short(r.now)}, and this checkout is at ${short(head)}.`, `Back means: to ${short(r.was)}, with the folder as it was on that day. If that is meant: ${undo} --even-so`)
  const { locks, others } = changedHere()
  if (others.length) stop(`Files of the checkout were changed by hand: ${others.slice(0, 5).join(', ')}. Put them back (git stash), then again. Nothing was done.`)
  if (!git('cat-file', '-t', r.was)) stop(`The version ${r.was} is not in this checkout any more. Nothing was done.`)
  const copy = join(r.at, 'copy'), before = r.before && json(join(r.before, LIST)), same = r.step === 'copied' && (() => { try { return alike(applied(state), r.had) } catch { return false } })()   // refused by the look at the copy, and never opened by the newer one since: as it was
  say(`Back to ${short(r.was)}${same ? '' : `, with the folder as it was on ${when(r)}`}.\n`)
  if (!same) {
    if (!existsSync(join(copy, 'kept.json'))) stop(`The copy is not in ${r.at} any more. Nothing was done.`)
    const size = bytes(copy), has = existsSync(join(state, 'v3')) ? bytes(join(state, 'v3')) : 0, since = join(r.at, `since-${Date.now().toString(36)}`)
    room(has, size)
    if (has) {
      say('1  What is there now is saved too, for what was done since the update is not in the copy.')
      try { keep('save', since, '--state', state); say(`   ${since}`) } catch (e) {
        if (!/damaged|malformed|not a database|no database|no such table|corrupt/i.test(e.message)) { rmSync(since, { recursive: true, force: true }); stop(`   ${e.message}`, '', `Nothing was changed. Again: ${undo}`) }
        rmSync(since, { recursive: true, force: true }); renameSync(state, aside); say(`   It cannot be read (${e.message.split('\n')[0].slice(0, 120)}). It is kept as it is: ${aside}`)
      }
    } else if (existsSync(state)) renameSync(state, aside)
    say('2  The copy from before goes back.')
    // Whoever only looked into the copy with some program left these two beside its database, with nothing in them.
    for (const f of readdirSync(copy, { recursive: true }).filter((f) => /\.sqlite-wal$/.test(f) && !statSync(join(copy, f)).size)) for (const x of [f, f.replace(/wal$/, 'shm')]) rmSync(join(copy, x), { force: true })
    try { say(`   ${keep('restore', copy, '--over', '--state', state).replace(/^Restored to .*?, as/, 'As')}`) } catch (e) { rmSync(next, { recursive: true, force: true }); stop(`   ${e.message}`, '', `It is not back yet. Again: ${undo}`) }
    write(r)   // a folder laid out anew has no word of it
  }
  if (locks.length) git('checkout', '--', ...locks)
  if (git('checkout', '-q', '--detach', r.was) === null) stop(`The folder is as it was, but the version could not be changed. By hand: git checkout ${r.was}`)
  write({ ...r, step: 'back' })
  if (before?.step === 'done') put(POINTS, { at: before.at, over: r.at })
  let not = ''
  try { install() } catch (e) { not = `${e.message} By hand, in web/ and in server/: npm install. Then: ` }
  say(`\nBack at ${short(r.was)}. ${not}Start it as you always do: ${start}\nWhere the page was another, it is built anew first, which takes up to two minutes.${same ? '' : '\nThen load the page anew, wait a minute, load it anew once more, in every browser and on every phone that had the new one open.'}`)
  // Until 2026-12-25 a browser had one store for everybody; since then each has their own, which that version does not know.
  if (!same && git('cat-file', '-e', `${r.was}:web/online/home.ts`) === null) say('Recordings you opened in a browser do not show in the library of that version. They are still in that browser, and are there again with the newer one: do not clear its data.')
  say(`Before the next git pull: git switch ${r.branch || '<the branch it was on>'}. Then npm run update does it all again.`)
}

// ---- to this version
async function update() {
  const had = applied(state), now = git('rev-parse', 'HEAD'), before = lastDone(), newer = had.filter((x) => !mine.includes(x)), wait = mine.filter((x) => !had.includes(x))
  if (newer.length) stop(`This folder was opened by a newer version than this one (${newer.join(', ')}). Is git pull still to be done? Nothing was touched.`)
  if (before?.step === 'touched') stop(`The update of ${when(before)} broke off in the middle of this folder. First back, then again: ${undo}`)
  if (before?.step === 'done' && before.now === now) stop(`It is up to date: brought to ${short(now)} on ${when(before)}. The way back is still there: ${undo}`)
  // Before anything: a checkout from which there would be no way back.
  const branch = git('branch', '--show-current') || null, { others } = changedHere()
  if (others.length && !named['--even-so']) stop(`Files of this checkout were changed by hand: ${others.slice(0, 5).join(', ')}${others.length > 5 ? ` and ${others.length - 5} more` : ''}.`, 'The way back would have to throw that away, so nothing was begun and nothing was touched.', 'Put it aside with git stash (git stash pop brings it back), then again.')
  if (!branch && !named['--even-so']) stop('This checkout is on no branch, as after a way back: git pull brings nothing new here. Nothing was begun, nothing was touched.', `Then: git switch ${before?.branch || 'main'}, git pull, and again.`)
  // The version that ran: as its server wrote it down (since SRV-102), or as an update that was refused or taken back knew it. Before that, the one this checkout was at with just the changes to the store that are in
  // this folder: by what git remembers of this checkout, then by its history. One that was only pulled and never ran may be taken for it, so it is said.
  const listAt = (c) => (git('ls-tree', '--name-only', c, 'server/migrations/') ?? '').split('\n').filter((f) => f.endsWith('.sql')).map((f) => basename(f)).sort(), fits = (c) => alike(listAt(c), had)
  const reflog = (git('reflog', '--format=%H', '-n', '500') ?? '').split('\n').filter((c) => c && c !== now)
  const over = json(json(POINTS)?.over ? join(json(POINTS).over, LIST) : ''), sure = [lastOn(state), ...[over, before].map((r) => r && (r.step === 'done' ? r.now : r.was))].find((c) => c && c !== now && git('cat-file', '-t', c) && fits(c))
  const was = named['--was'] ? git('rev-parse', '--verify', `${named['--was']}^{commit}`) : sure ?? [...new Set(reflog)].find(fits) ?? (wait.length ? (git('log', '--first-parent', '--format=%H', '-n', '20000', '--', 'server/migrations') ?? '').split('\n').filter(Boolean).map((c) => git('rev-parse', `${c}^1`)).find((c) => c && fits(c)) : null)
  if (!was && !named['--was'] && !wait.length) stop(`It is up to date: ${short(now)} has nothing to change in this folder, and git knows of no other version here before. Start it: ${start}`)
  if (!was || !fits(was)) stop(was ? `${named['--was']} is not the version that ran here: it has other changes to the store than this folder.` : 'Which version ran here could not be found, and without it there is no way back. Name it: npm run update -- --was <commit>')
  mkdirSync(copies, { recursive: true, mode: 0o700 })
  // What a try that was cut short left: it holds everybody's messages.
  if (before?.step === 'copied') for (const x of ['trial', 'trial.next', ...(existsSync(join(before.at, 'copy/kept.json')) ? [] : ['copy'])]) rmSync(join(before.at, x), { recursive: true, force: true })
  git('worktree', 'prune')
  const size = bytes(join(state, 'v3'))
  room(size * 2.2, size * 1.2)
  const at = join(copies, `update-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}`), copy = join(at, 'copy'), trial = join(at, 'trial'), r = { state, at, was, now, branch, had, when: Date.now(), step: 'copied', before: (before?.step === 'done' ? before.at : before?.before) ?? null }
  let server = null, touching = false, whole = false
  const away = () => { for (const x of [trial, `${trial}.next`, ...(whole ? [] : [copy])]) rmSync(x, { recursive: true, force: true }) }
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, async () => { await server?.end().catch(() => {}); away(); stop('\nBroken off.', touching ? `The folder may be half way. Back: ${undo}` : `${state} was not touched.`) })
  const no = async (...why) => {
    await server?.end().catch(() => {}); away()
    say(); for (const w of why) say(`   ${w.replace(/\x1b\[[0-9;]*m/g, '')}`)
    say(`\n${touching ? `THE UPDATE BROKE OFF. Everything from before is in the copy: ${undo}` : `NOT UPDATED. ${state} was not touched: everything is there as it was.\nBack to the version that ran: ${undo}`}`)
    process.exit(1)
  }
  say(`From ${short(was)} to ${short(now)}${branch ? ` (branch ${branch})` : ''}: ${wait.length ? `${many(wait.length, 'change')} to the database` : 'nothing to change in the database'}.${named['--was'] || sure ? '' : '\n(Which version ran here is taken from the history of this folder. That is right, unless you once put in another one by hand: then npm run update -- --was <its commit>.)'}`)
  try {
    say('\n1  A copy first.')
    mkdirSync(at, { mode: 0o700 }); chmodSync(at, 0o700); write(r)
    say(`   ${keep('save', copy, '--state', state)}`); whole = true
    const stands = () => JSON.stringify(readdirSync(join(state, 'v3'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !BESIDE.test(f.name)).map((f) => { const s = statSync(join(f.parentPath, f.name)); return [f.parentPath, f.name, s.size, s.mtimeMs] }).sort()), stood = stands()

    say('\n2  What the new version needs.')
    install()
    const { page } = await import('./page.mjs'), t = Date.now()
    say(page(false, process.env, true) ? `   The page is built (${took(t)}).` : '   The page is there already.')

    say('\n3  The update, on a second copy.')
    keep('restore', copy, '--state', trial)
    const { own, last } = await import('./own.mjs'), { busiest, lost, look, worse } = await import('./updated.mjs'), t2 = Date.now()
    server = await own(trial)
    say(`   ${wait.length ? `${many(wait.length, 'change')} made in ${took(t2)}.` : 'Nothing to change.'}`)
    const meant = wait.map((f) => readFileSync(join(here, 'migrations', f), 'utf8')), one = lost(databaseAt(copy), databaseAt(trial), meant)
    say(`   ${many(one.rows, 'row')} in ${many(one.tables, 'table')} held against the copy: ${one.gone.length ? `${many(one.gone.length, 'thing')} not as before` : 'every one is there'}.${one.meant.length ? ` Changed on purpose: ${one.meant.join(', ')}.` : ''}`)
    await server.start({ STAGE: 'local', mail: false }, ['--test-scheduled'])
    const busy = busiest(databaseAt(trial)), seen = await look(server, databaseAt(trial), busy), log = server.log()
    await server.end(); server = null; away()
    // The version that ran is asked the same, on a copy of its own: what did not open there either is nothing the update did.
    keep('restore', copy, '--state', trial)
    const then = await older(was, trial, busy, (x) => (server = x)).catch((e) => { say(`   (${short(was)} could not be asked the same: ${e.message.split('\n')[0].slice(0, 200)})`); return null })
    await server?.end(); server = null; away()
    const not = worse(then, seen)
    say(`   A sample opened by the new server, as those ${many(seen.people, 'driver')} with the most there: ${[many(seen.laps, 'lap'), many(seen.films, 'film'), many(seen.talks, 'conversation'), many(seen.clubs, 'club'), many(seen.races, 'race day')].filter((x) => !/^0 /.test(x)).join(', ')}.${not.length ? '' : then ? ' All as in the version that ran.' : ''}`)
    const errors = log.split('\n').filter((l) => /"error"|✘/.test(l)), wrong = [...one.gone, ...not, ...(errors.length ? [`The server wrote ${many(errors.length, 'error')}:`, last(errors.join('\n'), 5).trim()] : [])]
    if (wrong.length && !named['--even-so']) return await no(...wrong.slice(0, 20), ...(wrong.length > 20 ? [`and ${wrong.length - 20} more`] : []))
    if (wrong.length) { say('   Told to go on although:'); for (const w of wrong.slice(0, 20)) say(`   ${w}`) }

    say(`\n4  The same to ${state}.`)
    if (servedBy(state) || stands() !== stood) return await no('Something was written there since the copy was made. Is a server running on it? Stop it, then again.')
    touching = true; write({ ...r, step: 'touched' })
    server = await own(state); await server.end(); server = null
    const two = lost(databaseAt(copy), databaseAt(state), meant), left = mine.filter((x) => !applied(state).includes(x))
    if (two.gone.length && !named['--even-so'] || left.length) return await no(...two.gone, ...(left.length ? [`Not made: ${left.join(', ')}`] : []))
    write({ ...r, step: 'done' })
    say(`   ${many(two.rows, 'row')} held against the copy again: ${two.gone.length ? 'as told above' : 'every one is there'}.`)
    // A word about it is no reason to break off.
    const news = (() => { try { return told(came(was, now), { most: 10 }) } catch { return [] } })()
    if (news.length) say(`\nNew since ${short(was)}:\n${news.map((l) => `   ${l}`).join('\n')}\n   All of it: npm run new -- --since ${was.slice(0, 9)} --all`)
    say(`\nUP TO DATE, in ${took(from)}. Now start it as you always do: ${start}\nThen load the page anew, wait a minute, load it anew once more, in every browser and on every phone.\nSomething is wrong after all? Stop the server, then: ${undo}\nThe copy is in ${at}. It holds everybody's messages. Delete that folder, and older ones beside it, once the new version has run for some days: after that there is no way back.`)
  } catch (e) { await no(...e.message.split('\n').slice(-20)) }
}
