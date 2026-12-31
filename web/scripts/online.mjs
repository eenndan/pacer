// `npm run online` (SRV-94): the walks of the app with a server behind it (online/*.mjs), each on a fresh server of its own, which is started and stopped here.
//
//   node online/build.mjs && npm run online       all of them, two at a time
//   npm run online -- first,two                   those by these names
//   npm run online -- --quick                     those of a minute and less
//   npm run online -- --quick --for diff          and of the longer ones those that look at what is changed (reads.mjs): `git diff --no-renames -U0 origin/web/main... > diff`
//   npm run online -- --shard 1/3 --jobs 1        a third of them, about as long as each other third · one at a time
//   npm run online -- --throttle 8 --jobs 1 told      on a processor that is an eighth as quick
//   npm run online -- --list                      their names, seconds and server, and nothing is run
//
// PACER_PYTHON and PACER_FFMPEG name the two programs; without them `python3` and what `pip install imageio-ffmpeg` brought. Pictures: all a walk takes
// go into $ONLINE_PICTURES/<name>, if that is given; into $ONLINE_RED/<name> goes what was open in the browser as it said FAIL, and nothing else (online-waits.mjs).
// A walk is a program that ends with 0 where all is well. A new file is found by itself, and is to have a line in WALKS or in NOT below.

import { spawn, spawnSync } from 'node:child_process'
import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import { freemem, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deal } from './edge-runner.mjs'
import { byFile, reads, within } from './reads.mjs'

/** Seconds each takes alone, on GitHub: by these the parts are dealt out, and with old ones one part had 1,300 s where another had 800, and ran out of its time (SRV-94). `quick`: on each pull request, though it
 *  takes longer than those. `empty`: on a server with nobody and nothing on it. `own`: it starts what it needs itself. `bare`: it takes no folder for pictures, but names of
 *  its own cases, and with a folder it asked nothing and said that all was well.
 *  `of`, `args`: the same file run another way: a few cases are for each pull request, and all of them for afterwards.
 *  `alone`: it holds films that a browser makes to a time, so nobody computes beside it: after the others, by itself. */
// One a line, by the alphabet: in one line together, every stream that brought one met all others in it.
const WALKS = {
  again: { s: 113, bare: true },
  another: { s: 75, quick: true },
  anylap: { s: 25 },
  answered: { s: 12 },
  badline: { s: 40, bare: true },
  badlines: { s: 438, bare: true, of: 'badline', args: ['--all'] },
  calls: { s: 30 },
  phone: { s: 40, own: true },
  better: { s: 30 },
  club: { s: 30 },
  spared: { s: 105, alone: true },
  stopped: { s: 100, quick: true, bare: true },
  'stopped-all': { s: 460, bare: true, of: 'stopped', args: ['--all'] },
  watchline: { s: 45 },
  went: { s: 35 },
  beside: { s: 30 },
  day: { s: 53 },
  dayfound: { s: 86, quick: true },
  devices: { s: 30 },
  drivers: { s: 45 },
  righted: { s: 46 },
  typed: { s: 95 },
  due: { s: 15 },
  duel: { s: 11 },
  eyes: { s: 37 },
  felt: { s: 75, empty: true },
  filed: { s: 25 },
  'film-gone': { s: 56, empty: true },
  filmless: { s: 35 },
  first: { s: 194, empty: true },
  halfway: { s: 95, bare: true },
  heard: { s: 19 },
  halfways: { s: 280, bare: true, of: 'halfway', args: ['--all'] },
  homescreen: { s: 30, bare: true },
  keep: { s: 69, alone: true },
  keys: { s: 31 },
  laid: { s: 71, quick: true },
  large: { s: 78 },
  late: { s: 55, bare: true },
  linked: { s: 12 },
  learn: { s: 47, empty: true },
  left: { s: 124, empty: true },
  leaving: { s: 40 },
  lineback: { s: 5, bare: true },
  looks: { s: 40 },
  midway: { s: 15 },
  moved: { s: 10 },
  newcomer: { s: 118 },
  'newcomer-wide': { s: 123, of: 'newcomer', args: ['--wide'] },
  nextdrive: { s: 44 },
  cameof: { s: 57, alone: true },
  coach: { s: 45 },
  notices: { s: 44 },
  organiser: { s: 17 }, weekend: { s: 35 }, keeper: { s: 30 }, advised: { s: 25 },
  outlasts: { s: 108 },
  begins: { s: 30 }, once: { s: 110 }, outside: { s: 31 }, firstvisit: { s: 30 }, race: { s: 50 }, clubdays: { s: 40 }, contests: { s: 15 }, 'laid-out': { s: 20 }, person: { s: 45, own: true },
  pictures: { s: 93 },
  placeback: { s: 33, bare: true },
  pressed: { s: 12, bare: true },
  resent: { s: 7 },
  halfword: { s: 14 },
  said: { s: 17 },
  season: { s: 22 },
  seen: { s: 36 },
  sight: { s: 53, bare: true },
  'sight-large': { s: 55, bare: true, of: 'sight', args: ['--large'] },
  sooner: { s: 25 },
  signin: { s: 31 },
  signout: { s: 13 },
  tabs: { s: 39 },
  together: { s: 178, empty: true },
  taken: { s: 30 },
  told: { s: 45 },
  'told-late': { s: 55, of: 'told', args: ['--late'] },
  two: { s: 61, quick: true },
  weeks: { s: 30 },
  zones: { s: 40 },
}
/** What is no walk to be run by itself, and why. */
const NOT = {
  drifted: 'made-up laps, for others', line: 'a slow line, for others', front: 'HTTP/2 before a local server, for others',
  quick: 'measures; it holds nothing', sent: 'measures what is sent, of a store of 20,000', oldphone: 'measures one whole way through the app', press: 'measures; its --check wants a server that quick.mjs has filled', scroll: 'the same', waits: 'measures from the press to what one came for', spent: 'measures what an evening reads of a store of 20,000 drivers, and checks nothing', visit: 'counts; it holds nothing', real: 'by hand, on a recording of one’s own', updates: 'by hand, with the commit an older server is at', 'updates-lap': 'the same', oldserver: 'that server, for the two',
}
const QUICK_S = 60, isQuick = (w) => w.s <= QUICK_S || !!w.quick, PATIENCE = 4   // a walk that takes so many times its own time hangs
/** Seconds of longer walks a pull request takes with it: on three machines, two at a time, under two minutes more. With 500 `together` would not have been among those of #1702.
 *  Of `badlines` and `halfways` a few cases are with each pull request anyway: all of them only where their own file is changed. */
const MORE_S = 650

const web = fileURLToPath(new URL('..', import.meta.url)), server = join(web, '../server'), args = process.argv.slice(2)
const after = (k, none) => { const i = args.indexOf(k); return i < 0 ? none : args.splice(i, 2)[1] }, has = (k) => { const i = args.indexOf(k); return i >= 0 && !!args.splice(i, 1) }
const [part, parts] = after('--shard', '1/1').split('/').map(Number), jobs = Number(after('--jobs', 2)), throttle = Number(after('--throttle', 1)), list = has('--list'), quick = has('--quick'), diff = after('--for'), only = args.flatMap((a) => a.split(','))
const wrong = (why) => { console.error(why); process.exit(2) }
if (!(part >= 1 && part <= parts) || !(jobs >= 1) || !(throttle >= 1)) wrong('--shard takes I/N, 1 ≤ I ≤ N, and --jobs and --throttle a number from 1')
const files = readdirSync(join(web, 'scripts/online')).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4))
for (const f of files) if (!WALKS[f] === !NOT[f]) wrong(`scripts/online/${f}.mjs is to stand in WALKS or in NOT of scripts/online.mjs`)
for (const n of [...Object.entries(WALKS).map(([n, w]) => w.of ?? n), ...Object.keys(NOT)]) if (!files.includes(n)) wrong(`there is no scripts/online/${n}.mjs`)
for (const n of only) if (!WALKS[n]) wrong(`no online walk is called ${n}: ${Object.keys(WALKS).join(', ')}`)
const found = diff ? reads(byFile(readFileSync(diff, 'utf8')), Object.fromEntries(Object.entries(WALKS).filter(([, w]) => !isQuick(w)).map(([n, w]) => [n, `web/scripts/online/${w.of ?? n}.mjs`]))) : [], more = within(found.filter((f) => f.own || !WALKS[f.name].args?.includes('--all')), MORE_S, (n) => WALKS[n].s)
for (const f of found) console.log(`${more.includes(f) ? 'with ' : 'after a merge alone, though it looks at this too:'} ${f.name}, ${WALKS[f.name].s} s: ${f.why.slice(0, 3).join('; ')}${f.why.length > 3 ? `; ${f.why.length - 3} more` : ''}`)
const names = deal(Object.keys(WALKS).filter((n) => (!only.length || only.includes(n)) && (!quick || isQuick(WALKS[n]) || more.some((f) => f.name === n))), parts, (n) => WALKS[n].s)[part - 1]
if (!names.length && parts === 1) wrong('none of these is quick')
if (list) { for (const n of names) console.log(`${n}  ${WALKS[n].s} s${WALKS[n].empty ? '  empty' : ''}${WALKS[n].own ? '  own' : ''}`); process.exit(0) }
if (!existsSync(join(web, 'dist-online/index.html'))) wrong('first: node online/build.mjs')
if (names.includes('keep') && !existsSync(join(web, 'dist/index.html'))) wrong('`keep` opens the app that stays on the machine too: npm run build')

const python = process.env.PACER_PYTHON ?? 'python3', ffmpeg = process.env.PACER_FFMPEG ?? spawnSync(python, ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'], { encoding: 'utf8' }).stdout?.trim()
if (!ffmpeg) wrong('no ffmpeg: pip install numpy==2.* imageio-ffmpeg==0.6.0, or name it in PACER_FFMPEG')
const tmp = mkdtempSync(join(tmpdir(), 'pacer-online-')), pictures = process.env.ONLINE_PICTURES, red = process.env.ONLINE_RED, alive = new Set(), wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
/** In a group of its own, so that all it starts (wrangler's own server, a browser) goes with it. */
const start = (cmd, a, o) => { const p = spawn(cmd, a, { ...o, detached: true }); alive.add(p); p.on('exit', () => alive.delete(p)); return p }
const stop = async (p) => { for (const how of ['SIGTERM', 'SIGKILL']) { try { process.kill(-p.pid, how) } catch { return } for (let i = 0; i < 30; i++) { await wait(100); try { process.kill(-p.pid, 0) } catch { return } } } }
/** Free as it is asked; below those that the system gives to whatever goes out (32768 on Linux, 49152 on a Mac), which took one before the server had it. */
const freePort = async () => { for (;;) { const port = 11_000 + Math.floor(Math.random() * 20_000); if (await new Promise((ok) => { const s = createServer(); s.once('error', () => ok(false)); s.listen(port, '127.0.0.1', () => s.close(() => ok(true))) })) return port } }
const tail = (f, n) => (existsSync(f) ? readFileSync(f, 'utf8').trimEnd().split('\n').slice(-n).map((l) => `        ${l.slice(0, 400)}`).join('\n') : '')

/** What it said that failed, though much came after it. */
const fell = (f) => readFileSync(f, 'utf8').split('\n').filter((l) => /^\s*FAIL|^(woken|told): /.test(l)).map((l) => `      ! ${l.trim().slice(0, 1800)}\n`).join('')
/** What a server warned of, before all it was asked since: that its inner part broke and was started again, say. */
const warned = (f) => [...new Set(readFileSync(f, 'utf8').split('\n').filter((l) => /wrangler:(warn|error)|\[ERROR\]/.test(l)))].slice(0, 8).map((l) => `      ! ${l.trim().slice(0, 400)}\n`).join('')

let over = false
const gone = (p) => p.exitCode !== null || p.signalCode !== null
/** How it ended, and the memory free once it had: one that is killed for want of it says nothing itself. */
const ending = (p) => `${p.signalCode ? `signal ${p.signalCode}` : `exit code ${p.exitCode}`}, ${Math.round(freemem() / 2 ** 20)} MB of memory free`
/** A server on a state; answers once it does. Somebody else had its port first: another one, three times at most. Whatever else keeps a server from coming is a failure, and a walk that has begun is never begun again. */
async function serve(state, log, extra = []) {
  const fresh = !existsSync(state)
  for (let n = 1; ; n++) {
    const port = await freePort()
    if (over) throw new Error('stopped')
    const from = existsSync(log) ? statSync(log).size : 0, out = openSync(log, 'a'), p = start(process.execPath, ['scripts/dev.mjs', '--no-build', '--port', String(port), '--state', state, ...extra], { cwd: server, stdio: ['ignore', out, out] }), url = `http://localhost:${port}`
    closeSync(out)
    // Its own word first: whoever took the port meanwhile may answer too.
    const said = () => readFileSync(log).subarray(from).toString(), ready = new RegExp(`Ready on .*:${port}\\b`)
    for (let i = 0; i < 480; i++) {
      if (gone(p)) break
      if (ready.test(said()) && await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) return { url, p }
      await wait(250)
    }
    const how = gone(p) ? `it ended: ${ending(p)}` : 'it does not answer in two minutes'
    await stop(p)
    const taken = p.exitCode !== null && /address already in use|EADDRINUSE/i.test(said())
    if (!taken || n === 3 || over) throw new Error(`no server came: ${taken ? `${n} ports were taken` : how}\n${warned(log)}${tail(log, 40)}`)
    // A state that was being made may be half made.
    if (fresh) rmSync(state, { recursive: true, force: true })
    console.log(`      an address was taken before the server had it (port ${port}): once more with another (${state.slice(tmp.length + 1)})`)
  }
}
/** The two states a walk may begin with are made once, and copied: its people and laps take longer to lay in than most walks take. */
const begun = {}
const begin = (empty) => (begun[empty] ??= (async () => { const state = join(tmp, empty ? 'empty' : 'full'), { p } = await serve(state, `${state}.log`, empty ? ['--no-seed'] : []); await stop(p); return state })())

let bad = 0
const t0 = Date.now(), s = (ms) => `${(ms / 1000).toFixed(0)} s`
async function run(name) {
  const { empty = false, own = false, bare = false, of = name, args: more = [], s: secs } = WALKS[name], dir = join(tmp, name), log = join(dir, 'walk.log'), pics = pictures && join(pictures, name)
  let up, from = Date.now()
  try {
    for (const d of [dir, pics]) if (d) mkdirSync(d, { recursive: true })
    const state = join(dir, 'state')
    if (!own) { cpSync(await begin(empty), state, { recursive: true }); up = await serve(state, join(dir, 'server.log')) }
    if (over) return
    from = Date.now()
    const out = openSync(log, 'a'), p = start(join(web, 'node_modules/.bin/tsx'), ['--import', './scripts/online-waits.mjs', `scripts/online/${of}.mjs`, ...(bare || !pics ? more : [pics, ...more])], { cwd: web, stdio: ['ignore', out, out], env: { ...process.env, NODE_NO_WARNINGS: '1', PACER_THROTTLE: String(throttle), ...(red ? { ONLINE_RED: join(red, name) } : {}), ...(process.env.CI ? { PACER_PLAIN: '1' } : {}), PACER_PYTHON: python, PACER_FFMPEG: ffmpeg, ...(up ? { PACER_SERVER: up.url, PACER_STATE: state } : {}) } })
    closeSync(out)
    // A server that ends by itself is told of with how it did, and the walk is not left to find nobody there: that it was gone was all the log had said (SRV-94).
    let died = null
    const left = up && new Promise((ok) => { const end = () => { died = `its server ended by itself after ${s(Date.now() - from)}: ${ending(up.p)}`; ok('server') }; if (gone(up.p)) end(); else up.p.once('exit', end) })
    const code = await Promise.race([new Promise((ok) => p.on('exit', (c, sig) => ok(c ?? sig))), ...(left ? [left] : []), wait(Math.max(120, secs * PATIENCE) * 1000 * Math.min(throttle, 4)).then(() => 'time')])
    await stop(p)
    if (code !== 0) throw new Error(`${died ?? (code === 'time' ? `not at its end after ${s(Date.now() - from)}` : `it ended with ${code}`)}\n${fell(log)}${tail(log, 30)}`)
    console.log(`ok    ${name}  ${s(Date.now() - from)}`)
    for (const l of readFileSync(log, 'utf8').split('\n').filter((l) => /^(woken|told): /.test(l))) console.log(`      ${l}`)
  } catch (e) {
    if (over) return
    bad++
    console.log(`FAIL  ${name}  ${s(Date.now() - from)}  ${e.message}${up ? `\n        and its server said last:\n${warned(join(dir, 'server.log'))}${tail(join(dir, 'server.log'), 40)}` : ''}`)
  } finally { if (up) await stop(up.p); rmSync(join(dir, 'state'), { recursive: true, force: true }) }
}
const end = async (code) => { over = true; await Promise.all([...alive].map(stop)); rmSync(tmp, { recursive: true, force: true }); process.exit(code) }
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => void end(130))
const side = names.filter((n) => !WALKS[n].alone || jobs === 1), last = names.filter((n) => !side.includes(n))
await Promise.all(Array.from({ length: Math.min(jobs, side.length) }, async () => { for (let n; !over && (n = side.shift());) await run(n) }))
for (const n of last) if (!over) await run(n)
if (over) await new Promise(() => {})   // stopped from outside: `end` is at it
console.log(`${names.length} online walks, ${bad ? `${bad} failed` : 'all well'}; ${s(Date.now() - t0)}`)
await end(bad ? 1 : 0)
