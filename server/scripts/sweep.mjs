// `node scripts/sweep.mjs`: a small server whose database and files are not of one another (SRV-52): nothing is deleted, no lap loses its film, and staff are told. More than twenty of
// either: recover.mjs. And a film played out of the browser's own store counts as looked at. With a server and a store of its own.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mp4 } from './files.mjs'
import { own } from './own.mjs'
import { databaseAt, open, tables } from './state.mjs'

const DAY = 864e5, dir = mkdtempSync(join(tmpdir(), 'pacer-sweep-')), state = join(dir, 'state'), made = spawnSync(process.execPath, [fileURLToPath(new URL('many.mjs', import.meta.url)), '--state', state, '--people', '100', '--laps', '300', '--tracks', '5'], { encoding: 'utf8' })
if (made.status) throw new Error(made.stderr)
const server = await own(state), rest = (ms) => new Promise((r) => setTimeout(r, ms)), on = (file, t, a) => { const db = open(file); try { return /^\s*SELECT/i.test(t) ? db.prepare(t).all(...a) : db.prepare(t).run(...a) } finally { db.close() } }
const sql = (t, ...a) => on(databaseAt(state), t, a), r2 = join(state, 'v3/r2'), bucket = (t, ...a) => { const at = join(r2, 'miniflare-R2BucketObject'); return on(readdirSync(at).filter((x) => x.endsWith('.sqlite')).map((x) => join(at, x)).find((x) => tables(x).includes('_mf_objects')), t, a) }
const up = () => server.start({ STAGE: 'local', mail: false }, ['--test-scheduled'])
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
/** One whole look, from the beginning. */
const look = async () => { sql("DELETE FROM upkeep WHERE k IN ('sweep', 'cron')"); await up(); await server.ask('/__scheduled?cron=*'); for (let i = 0; i < 100 && !sql("SELECT 1 FROM upkeep WHERE k = 'cron'").length; i++) await rest(200); const v = JSON.parse(sql("SELECT v FROM upkeep WHERE k = 'sweep'")[0].v); await server.stop(); return v }
try {
  await up()
  process.env.PACER_SERVER = `http://127.0.0.1:${server.port}`
  const { as } = await import('./client.mjs'), [amy, bob] = await Promise.all([as('sweep_amy'), as('sweep_bob')]), given = (await amy.ask('social/feed')).items.find((p) => !p.trace.logger), S = given.lapTimeS, laps = []
  delete given.trace.openMs
  for (let i = 0; i < 4; i++) {
    const l = await amy.ask('social/share', { track: { name: 'Sweep' }, lapTimeS: S, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: `${i}`, visibility: 'public', video: true }), b = mp4({ s: S + 0.5 })
    laps.push(await amy.ask('social/setMedia', l.id, { state: 'ready', video: await amy.put(b), bytes: b.length, width: 640, height: 360, durationS: S + 0.5, fps: 30, t: given.trace.t }))
  }
  const [{ id, media: { video: { url } } }] = laps, first = await bob.go(url)
  await first.arrayBuffer(); await rest(500)
  sql('UPDATE films SET seen_at = ?', Date.now() - 50 * DAY)
  const again = await bob.go(url, { headers: { 'If-None-Match': first.headers.get('etag') } })
  await rest(500)
  ok('watched out of the browser’s own store: looked at', again.status === 304 && sql('SELECT seen_at FROM films WHERE lap_id = ?', id)[0].seen_at > Date.now() - DAY)
  await server.stop()

  const films = () => sql('SELECT COUNT(*) AS n FROM laps WHERE clip_key IS NOT NULL')[0].n, there = () => bucket('SELECT COUNT(*) AS n FROM _mf_objects')[0].n, all = there()
  sql('UPDATE blobs SET at = at - 4000000'); bucket('UPDATE _mf_objects SET uploaded = uploaded - ?', 31 * DAY)
  sql('CREATE TABLE aside AS SELECT * FROM blobs'); sql('DELETE FROM blobs')
  const none = await look()
  ok('a database that knows none of the few files: all of them stay', there() === all && none.held === all && !none.stray)
  sql('INSERT INTO blobs SELECT * FROM aside'); cpSync(r2, join(dir, 'r2'), { recursive: true }); rmSync(r2, { recursive: true })
  const empty = await look()
  ok('a bucket with none of them: every lap keeps its film', films() === 4 && empty.held === 4 && !empty.lost)
  rmSync(r2, { recursive: true, force: true }); cpSync(join(dir, 'r2'), r2, { recursive: true })
  bucket('DELETE FROM _mf_objects WHERE key = ?', url.slice(7)); sql("DELETE FROM blobs WHERE key = ?", laps[1].media.video.url.slice(7))
  const one = await look()
  ok('one of each lost among others: put right as ever', one.lost === 1 && one.stray === 1 && !one.held && sql('SELECT media_state AS s FROM laps WHERE id = ?', id)[0].s === 'failed')
} catch (e) { ok(`broke off: ${e.stack}`, false); console.log(server.log().slice(-1500)) } finally { await server.end(); rmSync(dir, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
