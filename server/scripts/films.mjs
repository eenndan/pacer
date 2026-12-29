// `node scripts/films.mjs`: what becomes of films nobody looks at (SRV-44, src/domains/laps/films.ts), with a server of its own on which it is set, for it is off everywhere else. Time is not
// waited for: the day a film was last seen is moved back in the table.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { done, ok } from './client.mjs'
import { jpeg, mp4 } from './files.mjs'
import { own } from './own.mjs'
import { databaseAt, open } from './state.mjs'

const DAY = 864e5, dir = mkdtempSync(join(tmpdir(), 'pacer-films-')), state = join(dir, 'state'), made = spawnSync(process.execPath, [fileURLToPath(new URL('many.mjs', import.meta.url)), '--state', state, '--people', '100', '--laps', '300', '--tracks', '5'], { encoding: 'utf8' })
if (made.status) throw new Error(made.stderr)
const server = await own(state)
const sql = (text, ...a) => { const db = open(databaseAt(server.state)); try { return /^\s*SELECT/i.test(text) ? db.prepare(text).all(...a) : db.prepare(text).run(...a) } finally { db.close() } }
const up = (more = {}) => server.start({ STAGE: 'local', mail: false, ...more }, ['--test-scheduled']), clean = async () => { await server.ask('/__scheduled?cron=*'); await new Promise((r) => setTimeout(r, 1200)) }
try {
  await up()
  process.env.PACER_SERVER = `http://127.0.0.1:${server.port}`
  const { as } = await import(`./client.mjs?own`), [amy, bob] = await Promise.all([as('amy_f'), as('bob_f')])
  const sample = (await amy.ask('social/feed')).items.find((p) => !p.trace.logger).trace, S = sample.t.at(-1), t = sample.t.map((v) => v + 0.1), durationS = S + 0.5
  delete sample.openMs
  let at = 0
  /** A lap with its film: a class of its own unless said, so that each would hold a record; `beaten`: it holds none. */
  const make = async (who, name, { small = true, poster = true, beaten = true } = {}) => {
    const l = await who.ask('social/share', { track: { name: `Films ${name}` }, lapTimeS: S, trace: sample, vehicleClass: 'Senior', conditions: 'Dry', caption: name, visibility: 'public', video: true }), b = mp4({ w: 1280, h: 720, s: durationS, also: 'soun' }), c = mp4({ s: durationS })
    if (poster) await who.ask('social/setMedia', l.id, { state: 'preparing', poster: await who.put(jpeg()) })
    await who.ask('social/setMedia', l.id, { state: 'ready', video: await who.put(b), bytes: b.length, width: 1280, height: 720, durationS, fps: 29.97, t, ...(small ? { small: { video: await who.put(c), bytes: c.length, width: 640, height: 360 } } : {}) })
    // Somebody was quicker: in the table, for a quicker lap would need a trace of its own.
    if (beaten) { const q = await bob.ask('social/share', { track: { id: l.track.id }, lapTimeS: S, trace: sample, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', key: `q-${at++}-${name}` }); sql('UPDATE laps SET lap_time_s = lap_time_s - 1 WHERE id = ?', q.id) }
    return l.id
  }
  const post = (id, who = amy) => who.ask('social/post', id), ago = (days, ...ids) => { for (const id of ids) sql('UPDATE films SET seen_at = ? WHERE lap_id = ?', Date.now() - days * DAY, id) }, later = (...ids) => { for (const id of ids) sql('UPDATE films SET told_at = told_at - ? WHERE lap_id = ?', 15 * DAY, id) }
  const told = async () => (await amy.ask('social/activity')).items.filter((x) => /^Nobody has watched/.test(x.text)), get = async (who, url) => (await who.go(url)).status, files = () => sql("SELECT COUNT(*) AS n FROM blobs WHERE type = 'video/mp4'")[0].n
  const lap = await make(amy, 'plain'), record = await make(amy, 'record', { beaten: false }), kept = await make(amy, 'kept'), alone = await make(amy, 'alone', { small: false }), seen = await make(amy, 'seen'), late = await make(amy, 'late'), all = [lap, record, kept, alone, seen, late]
  const story = await make(amy, 'highlight'), said = await amy.ask('community/stories/addStory', { attach: { kind: 'lap', postId: story } })
  sql("INSERT INTO highlights (id, by_id, title, stories, at) SELECT 'films-h', author_id, 'Best', ?, 1 FROM laps WHERE id = ?", JSON.stringify([said.id]), story)
  all.push(story)

  ago(4000, ...all); await clean()
  ok('not set: nothing is told and nothing is touched, however long ago', !(await told()).length && (await Promise.all(all.map((id) => post(id)))).every((p) => p.media.state === 'ready' && !p.media.leaves && !p.media.less))
  await up({ FILMS_SMALL_AFTER: '7', FILMS_COVER_AFTER: 'x' }); await clean()
  ok('less than a month, or words, is not set either', !(await told()).length)

  await up({ FILMS_SMALL_AFTER: '90' })
  await amy.ask('more/films/keep', kept); ago(80, ...all); await clean(); await clean()
  const first = await told()
  ok('two weeks before, its driver is told, once', first.length === 3 && [lap, seen, late].every((id) => first.some((x) => x.lap?.id === id || x.open?.postId === id)))
  ok('a record, a lap in a highlight, one that is kept and one without a small film are left alone', [record, story, kept, alone].every((id) => !first.some((x) => x.open?.postId === id)))
  const was = (await post(lap)).media
  ok('its driver sees when; nobody else does', was.leaves?.to === 'small' && Math.abs(was.leaves.at - Date.now() - 14 * DAY) < DAY && !(await post(lap, bob)).media.leaves)
  ago(400, ...all); await clean()
  ok('not before the two weeks are over', (await post(lap)).media.video.small)
  later(lap, seen, late)
  await get(bob, (await post(seen)).media.video.small.url); await new Promise((r) => setTimeout(r, 500))
  ok('one look and it stays, and the word is taken back', !(await post(seen)).media.leaves && !(await told()).some((x) => x.open?.postId === seen))
  sql("UPDATE films SET told_at = ? WHERE lap_id = ?", Date.now(), late)
  const before = files(); await clean(); await clean()
  const now = (await post(lap)).media, others = (await post(lap, bob)).media
  ok('then the small one is all there is, and plays', now.less === 'small' && !now.video.small && now.video.width === 640 && now.video.url === was.video.small.url && now.video.t.length === t.length && now.video.fps === was.video.fps && await get(bob, now.video.url) === 200)
  ok('the large one is gone, from the store too', await get(bob, was.video.url) === 404 && files() === before - 1)
  ok('why is its driver’s to know', !others.less && others.state === 'ready')
  ok('the others are as they were', (await Promise.all([record, story, kept, alone, seen, late].map((id) => post(id)))).every((p) => p.media.state === 'ready' && p.media.video.width === 1280 && !p.media.less))
  ok('and the lap’s figures', (await post(lap)).lapTimeS === S && (await bob.ask('social/telemetry', lap)).t.length === sample.t.length)

  // ---- the way back
  await amy.ask('social/setMedia', lap, { state: 'preparing' }); await amy.ask('social/setMedia', lap, { state: 'failed', line: 'The recording is another one.' })
  ok('while it is made again, and if that fails, the small one stays', (await post(lap)).media.state === 'ready' && await get(bob, now.video.url) === 200)
  const b = mp4({ w: 1280, h: 720, s: durationS, also: 'soun' }), c = mp4({ s: durationS })
  const back = (await amy.ask('social/setMedia', lap, { state: 'ready', video: await amy.put(b), bytes: b.length, width: 1280, height: 720, durationS, fps: 29.97, t, small: { video: await amy.put(c), bytes: c.length, width: 640, height: 360 } })).media
  ok('made again: both are there, and nothing is said', back.video.width === 1280 && back.video.small && !back.less && !back.leaves && await get(bob, now.video.url) === 404)

  // ---- the cover alone
  await up({ FILMS_COVER_AFTER: '90' }); ago(400, lap, alone, record); await clean()
  const two = await told()
  ok('the rule that was taken back is forgotten; the other is told', two.some((x) => x.open?.postId === alone && /only its cover/.test(x.text)) && !two.some((x) => /small version/.test(x.text)) && !(await post(late)).media.leaves)
  later(lap, alone); const urls = [(await post(lap)).media.video.url, (await post(lap)).media.video.small.url]; await clean()
  const still = (await post(lap)).media
  ok('only its cover is left', still.state === 'still' && still.less === 'cover' && still.posterUrl && !still.video && await get(bob, still.posterUrl) === 200 && (await Promise.all(urls.map((x) => get(bob, x)))).every((s) => s === 404))
  ok('not of a record', (await post(record)).media.state === 'ready')
  ok('nothing of it in the log', !/amy_f|bob_f|"level":"error"|"at":"cron","err/.test(server.log()))
} catch (e) { ok(`broke off: ${e.stack}`, false); console.log(server.log().slice(-1500)) } finally { await server.end(); rmSync(dir, { recursive: true, force: true }) }
done()
