// `node scripts/recover.mjs`: proves that what was saved comes back (docs/DEPLOY.md, section 7), with a store and a server of its own in a temporary folder: many people and
// films, saved, lost, restored and held against what it was; the same with the server struck down in the middle of an upload, a deletion and a migration;
// and with a database and files from two different moments, which is what a restore on Cloudflare gives.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { jpeg, mp4 } from './files.mjs'
import { own } from './own.mjs'
import { databaseAt, open, tables } from './state.mjs'

const here = fileURLToPath(new URL('.', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-recover-')), state = join(dir, 'state'), node = (script, ...a) => spawnSync(process.execPath, [join(here, script), ...a], { encoding: 'utf8', env: { ...process.env, NODE_NO_WARNINGS: '1' } })
const rest = (ms) => new Promise((r) => setTimeout(r, ms)), from = (s) => performance.now() - s
let server = null, bad = 0
let last = 'nothing yet'
const ok = (what, is) => { last = what; if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const must = (r) => { if (r.status) throw new Error(r.stderr || r.stdout); return r.stdout }
/** Every row of every table, as one figure a table. `but`: what this script or a restore itself writes. */
function rowsOf(at, but = ['upkeep', 'limits', 'health']) {
  const file = databaseAt(at), db = open(file)
  try {
    return Object.fromEntries(tables(file).filter((t) => !/^(_cf_|sqlite_)/.test(t) && !but.includes(t)).map((t) => { const h = createHash('sha256'), rows = db.prepare(`SELECT * FROM "${t}"`).all().map((r) => JSON.stringify(r)).sort(); for (const r of rows) h.update(r); return [t, `${rows.length} ${h.digest('hex')}`] }))
  } finally { db.close() }
}
const differs = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k])
const sql = (text, ...args) => { const db = open(databaseAt(state)); try { return /^\s*(SELECT|PRAGMA)/i.test(text) ? db.prepare(text).all(...args) : db.prepare(text).run(...args) } finally { db.close() } }
/** The files' own index, of the simulator: when each came. */
const bucket = (text, ...args) => { const at = join(state, 'v3/r2/miniflare-R2BucketObject'), f = readdirSync(at).filter((x) => x.endsWith('.sqlite')).map((x) => join(at, x)).find((x) => tables(x).includes('_mf_objects')), db = open(f); try { return /^\s*SELECT/i.test(text) ? db.prepare(text).all(...args) : db.prepare(text).run(...args) } finally { db.close() } }
const lose = () => rmSync(state, { recursive: true, force: true })
/** Saved, all of it lost, and put back. How long each took, s. */
function round(name) {
  const to = join(dir, name), a = performance.now()
  must(node('keep.mjs', 'save', to, '--state', state))
  const saved = from(a), b = performance.now()
  lose()
  must(node('keep.mjs', 'restore', to, '--state', state))
  return { to, saved: saved / 1000, back: from(b) / 1000 }
}
const up = () => server.start({ STAGE: 'local', mail: false }, ['--test-scheduled'])
/** The clean-up and its end, which it says last of all: on a busy machine that is later than it was asked for by more than a second (SRV-99). */
const clean = async () => { const from = Date.now(); await server.ask('/__scheduled?cron=*'); for (let i = 0; i < 150 && !sql("SELECT 1 FROM upkeep WHERE k = 'cron' AND at >= ?", from).length; i++) await rest(200) }

try {
  must(node('many.mjs', '--state', state, '--people', '400', '--laps', '4000', '--tracks', '40'))
  server = await own(state)
  process.env.PACER_SERVER = `http://127.0.0.1:${server.port}`
  const { as } = await import('./client.mjs')
  await up()
  const [ann, ben, cat, staff] = await Promise.all(['rc_ann', 'rc_ben', 'rc_cat', 'rc_staff'].map((h) => as(h))), given = (await ann.ask('social/feed')).items.find((p) => !p.trace.logger)
  sql("UPDATE users SET staff = 1 WHERE handle = 'rc_staff'")
  const health = () => staff.ask('more/staff/health')
  const share = (who, caption, more = {}) => who.ask('social/share', { track: { name: 'Recover' }, lapTimeS: given.lapTimeS, trace: given.trace, telemetry: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public', video: true, ...more })
  const film = async (who, lap) => { const b = mp4({ s: given.lapTimeS + 0.5 }), video = await who.put(b); await who.ask('social/setMedia', lap.id, { state: 'preparing', poster: await who.put(jpeg()) }); return who.ask('social/setMedia', lap.id, { state: 'ready', video, bytes: b.length, width: 640, height: 360, durationS: given.lapTimeS + 0.5, fps: 30, t: given.trace.t }) }
  const post = (who, id) => who.ask('social/post', id), there = async (who, url) => { const r = await who.go(url), b = new Uint8Array(await r.arrayBuffer()); return `${r.status} ${b.length} ${createHash('sha256').update(b).digest('hex')}` }

  // ---- many people
  const laps = []
  for (const who of [ann, ben, cat]) for (let i = 0; i < 6; i++) { const l = await share(who, `Lap ${i}`); laps.push(await film(who, l)) }
  await ben.ask('social/follow', 'rc_ann'); await ben.ask('social/like', laps[0].id); await cat.ask('social/comment', laps[0].id, 'Well driven', 10); await ben.ask('social/save', laps[0].id)
  const thread = await ben.ask('community/messages/startThread', ['rc_ann']); await ben.ask('community/messages/send', thread.id, { text: 'Friday?' })
  const track = laps[0].track.id, asked = [['social/feed'], ['social/feed', null, { scope: 'following' }], ['social/recordBook'], ['social/trackPages'], ['social/leaderboard', track], ['social/leaderboard', 'many-1'], ['social/track', track], ['social/user', 'rc_ann'], ['social/userLaps', 'many_7'], ['social/comments', laps[0].id], ['social/activity'], ['social/saved'], ['community/messages/threads'], ['community/messages/messages', thread.id], ['social/clubs'], ['social/post', laps[0].id], ['social/telemetry', laps[0].id]]
  const answers = async () => { const out = {}; for (const [k, who] of Object.entries({ ann, ben, cat })) { for (const [p, ...a] of asked) out[`${k} ${p} ${JSON.stringify(a)}`] = JSON.stringify(await who.raw(p, ...a)) } for (const l of laps) for (const url of [l.media.video.url, l.media.posterUrl]) out[url] = await there(ben, url); return out }
  // Under how much two laps are level is worked out sixty pairs an answer (src/between.ts): a long book says the last of it only when it was asked for a few times.
  for (const who of [ann, ben, cat]) for (let last = -1, n = 0; n !== last;) { last = n; await who.raw('social/recordBook'); n = sql('SELECT COUNT(*) AS n FROM laps_between')[0].n }
  const said = await answers()
  await server.stop()
  const was = rowsOf(state), one = round('many'), now = rowsOf(state), n = Object.values(was).reduce((s, x) => s + parseInt(x), 0)
  ok(`${was.users.split(' ')[0]} people, ${was.laps.split(' ')[0]} laps, ${n} rows in ${Object.keys(was).length} tables: saved in ${one.saved.toFixed(1)} s, lost, back in ${one.back.toFixed(1)} s, every row as it was`, n > 50000 && !differs(was, now).length)
  await up()
  const again = await answers(), other = differs(said, again)
  ok(`${Object.keys(said).length} answers and files to three people, still signed in, as before`, !other.length)
  if (other.length) console.log(`     ${other.join('\n     ')}`)
  const h = await health()
  ok('staff see when it was saved and that it was put back', h.backup > Date.now() - 6e5 && h.restored?.of > Date.now() - 6e5)

  // ---- half way through making the laps short (src/domains/laps/shorten.ts), as a week after the deploy
  const long = () => sql('SELECT COUNT(*) AS n FROM lap_data WHERE short = 0')[0].n, before0 = long(), left0 = []
  sql(`INSERT INTO upkeep (k, v, at) VALUES ('short', json_object('from', 0, 'seen', unixepoch() * 1000), 0) ON CONFLICT (k) DO UPDATE SET v = excluded.v`)
  for (const ms of [150, 700, 1500]) { const strike = server.aim(); void server.ask('/__scheduled?cron=*').catch(() => {}); await rest(ms); await strike(); left0.push(long()); await up() }
  const half0 = differs(said, await answers())
  await server.stop(); round('short'); await up()
  const back = differs(said, await answers())
  for (let i = 0; i < 20 && long(); i++) { await clean(); await rest(3000) }
  const all0 = differs(said, await answers())
  ok(`struck down three times while laps are made short (${before0} long, then ${left0.join(', ')}, then ${long()}): every answer and file as before, half way, saved so and restored, and at the end`, left0.some((n) => n && n < before0) && !long() && !half0.length && !back.length && !all0.length)
  if (half0.length + back.length + all0.length) console.log(`     ${[...half0, ...back, ...all0].slice(0, 5).join('\n     ')}`)

  // ---- half way through an upload
  const l1 = await share(ann, 'Struck down on the way'), l2 = await share(ann, 'There, and not named yet')
  const whole = await ann.put(mp4({ s: given.lapTimeS + 0.5 }))
  const half = new Promise((yes) => { const r = request(`${process.env.PACER_SERVER}/api/blob`, { method: 'PUT', headers: { Origin: process.env.PACER_SERVER, Cookie: ann.cookie(), 'Content-Length': 30e6 } }); r.on('error', yes); r.on('response', yes); for (let i = 0; i < 10; i++) r.write(new Uint8Array(1e6)) })
  await rest(1500)
  await server.aim()()
  await half
  const open1 = sql('SELECT key, type FROM blobs WHERE used_by IS NULL')
  ok('struck down in the middle of an upload: its room is taken, and nothing names it', open1.some((b) => b.type === '') && open1.some((b) => b.key === whole.$blob))
  round('upload')
  sql('UPDATE blobs SET at = at - 10000000 WHERE used_by IS NULL')   // nearly three hours later: one on its way has longer than one that came (src/cron.ts)
  await up(); await clean()
  const looked = (await health()).sweep
  ok('restored: the clean-up takes both, and no file is left without a row', !sql('SELECT key FROM blobs WHERE used_by IS NULL').length && bucket('SELECT COUNT(*) AS n FROM _mf_objects WHERE key NOT LIKE \'left/%\'')[0].n === sql('SELECT COUNT(*) AS n FROM blobs')[0].n && looked.at && !looked.stray && !looked.young && !looked.lost)
  ok('and both laps take their video at the next try', (await post(ann, l1.id)).media.state === 'preparing' && (await film(ann, l1)).media.state === 'ready' && (await film(ann, l2)).media.state === 'ready')

  // ---- half way through a deletion
  const del = (await post(ann, l1.id)).media
  await ann.ask('social/remove', l1.id)
  await server.aim()()
  round('deletion')
  await up()
  const left = await there(ben, del.video.url)
  ok('struck down after a deletion, before its files went: restored, the lap is gone and its film is nobody else’s to see', left.startsWith('404') && await ann.fails('not-found', 'social/post', l1.id))
  await clean()
  ok('then the clean-up takes the files', (await there(ann, del.video.url)).startsWith('404') && !sql('SELECT 1 FROM blobs WHERE key = ?', del.video.url.slice(7)).length)
  const parts = []
  for (const [i, ms] of [0, 20, 60, 150, 400, 1000].entries()) {
    const h2 = `rc_all_${i}`, who = await as(h2)
    for (let k = 0; k < 4; k++) await share(who, `${k}`, { video: false })
    const id = (await who.ask('social/me')).id, count = () => ['laps WHERE author_id', 'news WHERE who_id', 'users WHERE id', 'sessions WHERE user_id'].map((w) => sql(`SELECT COUNT(*) AS n FROM ${w} = ?`, id)[0].n), full = count(), strike = server.aim()
    void who.go('/api/more/account/close', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h2, 1: true }) }).catch(() => {})
    await rest(ms)
    await strike()
    const c = count(), data = sql('SELECT COUNT(*) AS n FROM lap_data WHERE lap_id NOT IN (SELECT id FROM laps)')[0].n
    parts.push(data || !(c.join() === full.join() || c.every((x) => !x)) ? `torn after ${ms} ms: ${c}` : c[0] ? 'whole' : 'gone')
    await up()
  }
  ok(`an account struck down at six moments of its closing is whole or gone, never half (${parts.join(', ')})`, parts.every((p) => p === 'whole' || p === 'gone'))

  // ---- a database of one moment, files of another
  const kept = (await post(ben, laps[6].id)).media, lone = (await post(cat, laps[12].id)).media
  await server.stop()
  must(node('keep.mjs', 'save', join(dir, 'then'), '--state', state))
  await up()
  const late = await film(cat, await share(cat, 'After the backup'))
  await ben.ask('social/remove', laps[6].id); await clean()
  await server.stop()
  rmSync(join(state, 'v3/d1'), { recursive: true }); cpSync(join(dir, 'then/v3/d1'), join(state, 'v3/d1'), { recursive: true })
  sql('DELETE FROM upkeep')
  sql('UPDATE blobs SET at = at - 4000000')
  await up(); await clean()
  const torn = await health(), its = (await post(ben, laps[6].id)).media, lateIs = () => bucket('SELECT COUNT(*) AS n FROM _mf_objects WHERE key = ?', late.media.video.url.slice(7))[0].n
  ok('the database taken back a day, the files not: a lap whose film is gone says so and can be given it again', its.state === 'failed' && /make it again/.test(its.line) && its.posterUrl === null && torn.sweep.lost === 3 && torn.says.some((s) => /gone missing/.test(s.line)) && kept.state === 'ready')
  ok('its telemetry is the line that is left', (await ben.ask('social/telemetry', laps[6].id)).t.length === given.trace.t.length)
  ok('it is given it', (await film(ben, laps[6])).media.state === 'ready')
  ok('every other film is as it was', (await there(ben, lone.video.url)) === said[lone.video.url])
  ok('files nobody has a row for are kept while the database could still be taken forward again', torn.sweep.young === 3 && !torn.sweep.stray && lateIs() === 1)
  await server.stop()
  bucket('UPDATE _mf_objects SET uploaded = uploaded - ?', 31 * 864e5); sql("DELETE FROM upkeep WHERE k = 'sweep'")
  await up(); await clean()
  ok('and go after a month', (await health()).sweep.stray === 3 && lateIs() === 0)
  await server.stop()
  const before = rowsOf(state); cpSync(state, join(dir, 'aside'), { recursive: true })
  rmSync(join(state, 'v3/r2'), { recursive: true }); sql("DELETE FROM upkeep WHERE k = 'sweep'")
  await up(); await clean()
  const wrong = await health()
  ok('the wrong bucket: nothing is changed, and staff are told', wrong.sweep.held > 20 && wrong.sweep.lost === 0 && wrong.says[0].bad && wrong.says.some((s) => /right bucket/.test(s.line)) && !differs(before, rowsOf(state)).filter((t) => !['sessions', 'lately_from'].includes(t)).length)
  await server.stop()
  lose(); cpSync(join(dir, 'aside'), state, { recursive: true })

  // ---- half way through a migration
  const names = join(dir, 'migrations'), config = join(dir, 'wrangler.json'), next = join(names, '9999_next.sql'), wrangler = join(here, '../node_modules/.bin/wrangler'), apply = [wrangler, ['d1', 'migrations', 'apply', 'pacer', '--local', '--config', config, '--persist-to', state], { cwd: join(here, '..'), encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } }]
  cpSync(join(here, '../migrations'), names, { recursive: true })
  writeFileSync(config, JSON.stringify({ name: 'pacer', compatibility_date: '2025-11-01', d1_databases: [{ binding: 'DB', database_name: 'pacer', database_id: '00000000-0000-0000-0000-000000000000', migrations_dir: names }] }))
  const work = "ALTER TABLE laps ADD COLUMN next_a TEXT;\nUPDATE laps SET next_a = 'x' || id, caption = caption || '!';\nCREATE TABLE next_b AS WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < 3000000) SELECT n FROM r;\n", first = rowsOf(state)
  writeFileSync(next, `${work}INSERT INTO nowhere VALUES (1);\n`)
  const failed = spawnSync(...apply)
  ok('a migration that fails at its last line has changed nothing', failed.status !== 0 && !differs(first, rowsOf(state)).length)
  writeFileSync(next, `${work}UPDATE next_b SET n = -n;\n`)
  const saw = []
  for (const ms of [2500, 4000, 7000, 12000, 25000]) {
    const p = spawn(apply[0], apply[1], { ...apply[2], stdio: 'ignore', detached: true }), end = new Promise((r) => p.once('exit', r))
    await Promise.race([rest(ms), end])
    try { process.kill(-p.pid, 'SIGKILL') } catch { /* it had ended */ }
    await end; await rest(300)
    // With a lap the mark of its driver's own laps moves (0086), which is in `users`.
    const d = differs(first, rowsOf(state)), done = sql("SELECT COUNT(*) AS n FROM d1_migrations WHERE name = '9999_next.sql'")[0].n
    saw.push(!d.length && !done ? 'nothing' : done && d.sort().join() === 'd1_migrations,laps,next_b,users' ? 'all' : `torn: ${d} ${done}`)
    if (done) break
  }
  ok(`struck down in the middle of it: all of it or nothing (${saw.join(', ')})`, saw.every((s) => s === 'nothing' || s === 'all'))
  round('migration')
  must(spawnSync(...apply))
  ok('saved so, lost, restored: it is then carried out once and whole', sql("SELECT COUNT(*) AS n FROM laps WHERE next_a = 'x' || id")[0].n === sql('SELECT COUNT(*) AS n FROM laps')[0].n && sql('SELECT COUNT(*) AS n FROM next_b WHERE n < 0')[0].n === 3e6 && sql("SELECT COUNT(*) AS n FROM laps WHERE caption LIKE '%!!'")[0].n === 0)
  lose(); must(node('keep.mjs', 'restore', join(dir, 'many'), '--state', state)); must(spawnSync(...apply)); await up()
  ok('a copy from before the migration comes back under the newer server', (await post(ben, laps[0].id)).caption === 'Lap 0!' && (await there(ben, laps[0].media.video.url)) === said[laps[0].media.video.url])
} catch (e) {
  // Once it broke off with "fetch failed" and nobody knew why (SRV-98): what it had come to, the cause, and all that the server said, in a file that stays.
  const log = join(tmpdir(), `pacer-recover-${Date.now()}.log`), said = server?.log() ?? 'no server was started', was = last
  writeFileSync(log, `after: ${was}\n${e.stack}\ncause: ${e.cause?.stack ?? e.cause ?? 'none'}\n\n${said}`)
  ok(`broke off after "${was}": ${e.stack}\n     cause: ${e.cause?.code ?? e.cause ?? 'none'}\n     the server's log is in ${log}`, false); console.log(said.slice(-1500))
} finally { await server?.end(); if (existsSync(dir)) rmSync(dir, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
