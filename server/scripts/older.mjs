// `node scripts/older.mjs <commit> [--keep]`: a data folder as an older version of the server left it, taken through every migration since, and nothing lost (docs/DEPLOY.md, section 7; SRV-98). The older version is
// taken out of git beside this one, fills a store of its own with its own trials, and is stopped; its folder is saved and restored as the owner's would be, and opened by the server of this tree. Then every row of every
// table is held against what it was, and the same people, still signed in, are answered as before, every film and voice byte for byte. In a temporary folder; no other state is touched.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { own } from './own.mjs'
import { databaseAt, open, tables } from './state.mjs'

const commit = process.argv[2], here = fileURLToPath(new URL('..', import.meta.url)), root = join(here, '..'), dir = mkdtempSync(join(tmpdir(), 'pacer-older-')), old = join(dir, 'old'), state = join(dir, 'state'), copy = join(dir, 'copy'), moved = join(dir, 'moved')
if (!commit || commit.startsWith('--')) { console.error('node scripts/older.mjs <commit> [--keep]'); process.exit(1) }
let bad = 0
const ok = (what, is, why = []) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`); if (!is) for (const w of why.slice(0, 12)) console.log(`     ${w}`) }
const must = (r) => { if (r.status) throw new Error(r.stderr || r.stdout || String(r.error)); return r.stdout }, node = (at, script, ...a) => spawnSync(process.execPath, [join(at, 'scripts', script), ...a], { encoding: 'utf8', cwd: at }), git = (...a) => must(spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' })).trim()
/** Every table: its columns, and its rows by them. What only this server's upkeep writes is not anybody's. */
const APART = /^(_cf_|sqlite_|d1_migrations|limits$|health$|upkeep$)/
function all(at) { const file = databaseAt(at), db = open(file, true); try { return Object.fromEntries(tables(file).filter((t) => !APART.test(t)).map((t) => [t, { columns: db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name), key: db.prepare(`PRAGMA table_info("${t}")`).all().filter((c) => c.pk).map((c) => c.name), rows: db.prepare(`SELECT * FROM "${t}"`).all() }])) } finally { db.close() } }
/** What a table lost of what it held: rows by their key, and in a row that is there a column that says something else. */
function lost(was, now) {
  const out = []
  for (const [t, a] of Object.entries(was)) {
    const b = now[t]
    if (!b) { out.push([t, 'the table is gone', a.rows.length]); continue }
    const key = a.key.length ? a.key : a.columns, id = (r) => JSON.stringify(key.map((k) => r[k])), by = new Map(b.rows.map((r) => [id(r), r])), missing = a.rows.filter((r) => !by.has(id(r))).length
    if (missing) out.push([t, 'rows', missing])
    for (const c of a.columns) { if (!b.columns.includes(c)) { out.push([t, `column ${c} is gone`, a.rows.length]); continue } const n = a.rows.filter((r) => by.has(id(r)) && String(by.get(id(r))[c]) !== String(r[c])).length; if (n) out.push([t, c, n]) }
  }
  return out
}
let server = null, before = null
try {
  // ---- as it was
  git('worktree', 'add', '-q', '--detach', old, commit)
  for (const p of ['web', 'server']) symlinkSync(join(root, p, 'node_modules'), join(old, p, 'node_modules'))
  mkdirSync(join(old, 'web/dist-online'), { recursive: true }); writeFileSync(join(old, 'web/dist-online/index.html'), '<!doctype html>')
  const then = join(old, 'server'), last = (at) => readdirSync(join(at, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
  // The people and laps of its own first start: what its trials below know their way about in.
  const port = await new Promise((yes) => { const x = createServer().listen(0, '127.0.0.1', () => { const { port: p } = x.address(); x.close(() => yes(p)) }) })
  let said_ = ''
  const p = spawn(process.execPath, [join(then, 'scripts/dev.mjs'), '--no-build', '--port', String(port), '--state', state], { cwd: then, stdio: ['ignore', 'pipe', 'pipe'] }); for (const x of [p.stdout, p.stderr]) x.on('data', (b) => (said_ += b))
  before = { port, stop: () => new Promise((yes) => { if (p.exitCode !== null) return yes(); p.once('exit', yes); p.kill('SIGTERM') }), end: () => before.stop() }
  for (let i = 0; i < 240 && !(await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)); i++) { if (p.exitCode !== null) throw new Error(said_); await new Promise((r) => setTimeout(r, 250)) }
  process.env.PACER_SERVER = `http://127.0.0.1:${before.port}`; process.env.PACER_STATE = state
  const { as, sampleDrive } = await import(join(then, 'scripts/client.mjs')), { mp4, jpeg } = await import(join(then, 'scripts/files.mjs')), given = await sampleDrive()
  await as('ties_staff'); must(node(then, 'staff.mjs', 'ties_staff', '--state', state))
  // Three who share films of their own, as people do.
  await Promise.all(['older_ann', 'older_ben', 'older_cat'].map(async (h) => { const who = await as(h); for (let i = 0; i < 4; i++) {
    const b = mp4({ s: given.lapTimeS + 0.5 + i }), l = await who.ask('social/share', { track: { name: 'Older' }, lapTimeS: given.lapTimeS, trace: given.trace, telemetry: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: `Lap ${i}`, visibility: ['public', 'followers', 'private', 'public'][i], video: true })
    await who.ask('social/setMedia', l.id, { state: 'preparing', poster: await who.put(jpeg()) }); await who.ask('social/setMedia', l.id, { state: 'ready', video: await who.put(b), bytes: b.length, width: 640, height: 360, durationS: given.lapTimeS + 0.5 + i, t: given.trace.t })
  } }))
  // Its own trials fill it with everything people do. What they say of themselves is not asked here.
  const short = [], parts = ['talk', 'study', 'day', 'groups', 'people_words', 'people_ties', 'voices', 'films', 'laid', 'given', 'gone', 'places'].filter((f) => existsSync(join(then, `scripts/try/${f}.mjs`)))
  for (let i = 0; i < parts.length; i += 6) await Promise.all(parts.slice(i, i + 6).map((f) => new Promise((yes) => spawn(process.execPath, [join(then, `scripts/try/${f}.mjs`)], { stdio: 'ignore', cwd: then }).once('exit', (code) => { if (code) short.push(f); yes() }))))
  console.log(`     ${parts.length - short.length} of ${parts.length} of its trials filled it${short.length ? `; not to their end: ${short.join(', ')}` : ''}`)
  // Who is asked later: those who did the most, and somebody who is in the middle of things. Signed in now, and never again.
  const db = open(databaseAt(state)), busy = db.prepare(`SELECT u.handle FROM users u WHERE u.banned_at IS NULL ORDER BY (SELECT COUNT(*) FROM blobs WHERE user_id = u.id AND used_by IS NOT NULL) * 50 + (SELECT COUNT(*) FROM messages WHERE by_id = u.id) * 3 + (SELECT COUNT(*) FROM analyses WHERE author_id = u.id) * 5 + (SELECT COUNT(*) FROM day_words WHERE by_id = u.id) * 5 + (SELECT COUNT(*) FROM comments WHERE author_id = u.id) + (SELECT COUNT(*) FROM reviews WHERE by_id = u.id) * 5 DESC LIMIT 24`).all().map((r) => r.handle); db.close()
  const people = await Promise.all(busy.map((h) => as(h)))
  const tell = (v) => JSON.stringify(v), had = [], C = 'community/', from = open(databaseAt(state), true), ids = (q, id) => from.prepare(`${q} LIMIT 25`).all(id).map((r) => r.id)
  for (const who of people) {
    const { id } = from.prepare('SELECT id FROM users WHERE handle = ?').get(busy[had.length]), mine = [], put = (path, ...a) => mine.push([path, a]), each = (path, q, ...a) => { for (const x of ids(q, id)) put(path, x, ...a) }, file = (at, q) => { for (const x of ids(q, id)) mine.push([`file /media/${at}${x}`]) }
    put('social/me'); put('social/privacy'); put('social/reports'); put('social/activity', null); put(`${C}messages/threads`); put(`${C}duels/duels`); put(`${C}collections/collections`); put('social/user', busy[(had.length + 1) % busy.length])
    each('social/post', 'SELECT id FROM laps WHERE author_id = ? AND gone_at IS NULL ORDER BY id'); each('social/comments', 'SELECT id FROM laps WHERE author_id = ? AND gone_at IS NULL AND comments > 0 ORDER BY id')
    each(`${C}messages/messages`, 'SELECT thread_id AS id FROM thread_people WHERE user_id = ? AND left_at IS NULL'); each(`${C}analyses/analysis`, 'SELECT id FROM analyses WHERE author_id = ?'); each(`${C}analyses/analysisComments`, 'SELECT id FROM analyses WHERE author_id = ?')
    each(`${C}reviews/reviewRequest`, 'SELECT id FROM review_asks WHERE by_id = ?'); each(`${C}duels/duelTalk`, 'SELECT id FROM duels WHERE ?1 IN (from_id, to_id)'); each(`${C}days/dayTalk`, 'SELECT day_id AS id FROM day_people WHERE user_id = ? AND in_at IS NOT NULL'); each(`${C}collections/collectionOf`, 'SELECT id FROM collections WHERE owner_id = ?')
    file('', 'SELECT clip_key AS id FROM laps WHERE author_id = ? AND clip_key IS NOT NULL AND gone_at IS NULL'); file('', 'SELECT poster_key AS id FROM laps WHERE author_id = ? AND poster_key IS NOT NULL AND gone_at IS NULL')
    file('talk/analysis/', 'SELECT id FROM analyses WHERE author_id = ? AND sound_key IS NOT NULL'); file('talk/message/', 'SELECT id FROM messages WHERE by_id = ? AND sound_key IS NOT NULL'); file('talk/review/', 'SELECT id FROM reviews WHERE by_id = ? AND sound_key IS NOT NULL')
    had.push({ who, mine })
  }
  from.close()
  /** `at`: the server that is asked now, with the cookie they had. */
  const answers = async (port) => { const out = []; await Promise.all(had.map(async ({ who, mine }, k) => { out[k] = []; for (const [path, a] of mine) {
    const base = `http://127.0.0.1:${port}`, headers = { Cookie: who.cookie(), Origin: base }
    const r = path.startsWith('file ') ? await fetch(base + path.slice(5), { headers }) : await fetch(`${base}/api/${path}`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })
    out[k].push(path.startsWith('file ') ? [path, `${r.status} ${createHash('sha256').update(new Uint8Array(await r.arrayBuffer())).digest('hex')}`] : [`${path} ${tell(a)}`, (await r.json())]) } })); return out.flat() }
  const said = await answers(before.port)
  await before.stop()
  const was = all(state), n = Object.values(was).reduce((s, x) => s + x.rows.length, 0)
  ok(`as of ${git('log', '-1', '--format=%h, %cs', commit)}, up to ${last(then).at(-1)}: ${was.users.rows.length} people, ${was.laps.rows.length} laps, ${n} rows in ${Object.keys(was).length} tables, ${had.length} people who ask ${said.length} things, ${said.filter(([p]) => p.startsWith('file ')).length} of them files`, n > 3000 && said.length > 300 && said.filter(([p, x]) => p.startsWith('file ') && x.startsWith('200')).length > 10 && said.filter(([, x]) => x.error).length < said.length / 20, said.filter(([, x]) => x.error).map(([p, x]) => `${p}: ${x.error.code}`))

  // ---- saved by the older version, put back by this one, as with the owner's
  console.log(`     ${must(node(then, 'keep.mjs', 'save', copy, '--state', state)).trim().split('\n').at(-1)}`)
  must(node(here, 'keep.mjs', 'restore', copy, '--state', moved))
  ok('saved by the older, put back by this one: every row as it was', !lost(was, all(moved)).length)
  const t = performance.now()
  server = await own(moved)
  const took = (performance.now() - t) / 1000, since = last(here).filter((f) => !last(then).includes(f)), now = all(moved), gone = lost(was, now)
  ok(`${since.length} migrations since (${since.map((f) => f.slice(0, 4)).join(', ')}) in ${took.toFixed(1)} s: every row and every value is there`, !gone.length, gone.map((x) => x.join(': ')))

  // ---- and opened
  await server.start({ STAGE: 'local', mail: false }, ['--test-scheduled'])
  /** What the older version said and this one does not say so: a new field is none. */
  const other = (a, b, at = '') => (a === null || typeof a !== 'object' ? (a === b ? [] : [`${at}: ${tell(a)?.slice(0, 80)} is ${tell(b)?.slice(0, 80)}`]) : b === null || typeof b !== 'object' ? [`${at} is ${tell(b)?.slice(0, 60)}`] : Object.keys(a).flatMap((k) => other(a[k], b[k], `${at}.${k}`)))
  const held = async (when) => { const again = await answers(server.port), not = said.flatMap(([p, x], i) => other(x, again[i][1]).map((w) => `${p.slice(0, 110)} ${w}`)); ok(`${when}: the same people, still signed in, are answered as before`, !not.length, not); return not }
  await held('opened by this server')
  for (let i = 0; i < 3; i++) { await server.ask('/__scheduled?cron=*'); await new Promise((r) => setTimeout(r, 1500)) }
  await held('and after three rounds of the clean-up')
  ok('no error in its log', !/"error"|✘/.test(server.log()), server.log().split('\n').filter((l) => /"error"|✘/.test(l)).map((l) => l.slice(0, 240)))
  await server.stop()
  const end = lost(was, all(moved)).filter(([, , x]) => x)
  console.log(`     what the clean-up changed of it: ${end.map((x) => x.join(' ')).join('; ') || 'nothing'}`)
} catch (e) { bad++; console.log(`FAIL ${e.stack}`) } finally {
  await before?.end().catch(() => {}); await server?.end().catch(() => {})
  spawnSync('git', ['-C', root, 'worktree', 'remove', '--force', old])
  if (process.argv.includes('--keep')) console.log(`     kept: ${dir}`); else rmSync(dir, { recursive: true, force: true })
}
process.exit(bad ? 1 : 0)
