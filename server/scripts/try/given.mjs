// A file that was sent ahead, and what may happen to it before it is something's (SRV-84): it comes slowly, the clean-up runs meanwhile, or something else takes it between the question being
// read and being kept. That last moment is held open here by a trigger in this machine's own store: it goes off as the question is counted (`limits`), which is just between the two.
import { request } from 'node:http'
import { BASE, as, cron, done, ok, sampleDrive } from '../client.mjs'
import { jpeg, mp4 } from '../files.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result.at(-1).results.rows }
const [amy, bob] = await Promise.all([as(`given_a${run}`), as(`given_b${run}`)]), me = (await amy.ask('social/me')).id, given = await sampleDrive()
delete given.trace.openMs
const share = (more = {}) => amy.ask('social/share', { track: { name: `Given ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const status = async (url) => (await bob.go(url)).status, rowOf = async (key) => (await db(`SELECT used_by, at FROM blobs WHERE key = '${key}'`))[0]
/** Does `what` (SQL) once the next question that counts as `kind` has been read, and before it is kept. */
const meanwhile = async (kind, what, ask) => {
  const name = `given_${run}`, body = `WHEN NEW.key LIKE '${kind}|${me}|%' BEGIN ${what}; END`
  await db(`CREATE TRIGGER ${name}_i AFTER INSERT ON limits ${body}`); await db(`CREATE TRIGGER ${name}_u AFTER UPDATE ON limits ${body}`)
  try { return await ask() } finally { await db(`DROP TRIGGER ${name}_i`); await db(`DROP TRIGGER ${name}_u`) }
}
const one = await share(), two = await share({ track: { id: one.track.id } })

// ---- it comes slowly: so much of it, then `then`, then the rest
const slowly = async (bytes, then) => {
  let end
  const answer = new Promise((yes, no) => { const r = request(`${BASE}/api/blob`, { method: 'PUT', headers: { Origin: BASE, Cookie: amy.cookie(), 'Content-Length': bytes.length } }, (a) => { let o = ''; a.on('data', (b) => (o += b)); a.on('end', () => yes(JSON.parse(o))) }); r.on('error', no); r.write(bytes.slice(0, 100)); end = () => r.end(bytes.slice(100)) })
  let key
  for (let i = 0; i < 100 && !key; i++) { key = (await db(`SELECT key FROM blobs WHERE user_id = '${me}' AND type = '' AND used_by IS NULL`))[0]?.[0]; if (!key) await new Promise((r) => setTimeout(r, 50)) }
  await then(key); end()
  return { key, ...(await answer) }
}
const ago = (min) => (key) => db(`UPDATE blobs SET at = at - ${min * 6e4} WHERE key = '${key}'`)
const late = await slowly(jpeg(), async (key) => { await ago(120)(key); await cron() }), shown = await amy.raw('social/setMedia', one.id, { state: 'still', poster: { $blob: late.key } })
ok('two hours on its way, the clean-up in between: it is there, and can be used', !!late.value && shown.value?.media.state === 'still' && await status(shown.value.media.posterUrl) === 200)
const never = await slowly(jpeg(), async (key) => { await ago(200)(key); await cron() })
ok('one given up is said not to have come, and leaves nothing', never.error?.code === 'unavailable' && !(await rowOf(never.key)) && (await amy.go(`/media/${never.key}`)).status === 404)

// ---- something else takes it, or the clean-up, between the question and its keeping
const picture = await amy.put(jpeg()), key = picture.$blob
const taken = await meanwhile('media', `UPDATE blobs SET used_by = 'lap:${two.id}' WHERE key = '${key}'; UPDATE laps SET media_state = 'still', poster_key = '${key}' WHERE id = '${two.id}'`, () => amy.raw('social/setMedia', one.id, { state: 'still', poster: picture }))
ok('a picture another lap has just taken: refused', taken.error?.code === 'invalid')
const still = (await bob.ask('social/post', one.id)).media
ok('the picture that was there stays, and is not on its way out', still.posterUrl === shown.value?.media.posterUrl && await status(still.posterUrl) === 200)
await amy.ask('social/remove', one.id); await cron()
ok('one lap deleted, the other has its picture', await status(`/media/${key}`) === 200)
const film = mp4({ s: given.lapTimeS + 0.5 }), ready = (b) => ({ state: 'ready', video: b, bytes: film.length, width: 640, height: 360, durationS: given.lapTimeS + 0.5, fps: 30, t: given.trace.t })
const was = (await amy.ask('social/setMedia', two.id, ready(await amy.put(film)))).media.video.url, next = await amy.put(film)
const cleaned = await meanwhile('media', `DELETE FROM blobs WHERE key = '${next.$blob}'`, () => amy.raw('social/setMedia', two.id, ready(next)))
ok('a film that was cleaned away meanwhile: refused, and the one before is still shown', cleaned.error?.code === 'invalid' && (await bob.ask('social/post', two.id)).media.video.url === was && await status(was) === 200)
ok('the very same film in the end', await amy.ask('social/setMedia', two.id, ready(await amy.put(film))).then(async (p) => p.media.video.url !== was && await status(p.media.video.url) === 200 && await status(was) === 404))
const out = await amy.ask('social/exportPost', two.id), clip = await bob.put(film), him = (await bob.ask('social/me')).id
ok('out of a file', (await bob.ask('social/importPost', out.lap, { clip })).added && (await rowOf(clip.$blob))[0].startsWith('lap:f-') && him !== me)

// ---- a voice
const b = await share({ track: { id: two.track.id } }), look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }, sound = new Uint8Array(5000)
sound.set([0x1a, 0x45, 0xdf, 0xa3])
const talk = { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound: 'audio/webm' }, A = 'community/analyses/'
const post = (more) => amy.raw(`${A}postAnalysis`, { a: two.id, b: b.id, title: 'Two', text: '', notes: [], visibility: 'public', talk, ...more })
const voice = await amy.put(sound), first = await post({ sound: voice }), heard = async (kind, id) => status(`/media/talk/${kind}/${id}`)
ok('a comparison with its voice', await heard('analysis', first.value?.id) === 200)
const other = await amy.put(sound), robbed = await meanwhile('analysis', `UPDATE blobs SET used_by = 'talk:analysis:${first.value?.id}' WHERE key = '${other.$blob}'`, () => post({ sound: other }))
ok('a voice another has just taken: no comparison without it', robbed.error?.code === 'invalid' && (await db(`SELECT COUNT(*) FROM analyses WHERE sound_key = '${other.$blob}'`))[0][0] === 0)
const twice = `given-${run}-twice`, same = await amy.put(sound), both = await Promise.all([0, 1].map(() => post({ key: twice, sound: same })))
ok('one question twice at once: one comparison, with its voice', both.some((x) => x.value) && new Set(both.flatMap((x) => x.value?.id ?? [])).size === 1 && await heard('analysis', both.find((x) => x.value).value.id) === 200)
const thread = await amy.ask('community/messages/startThread', [`given_b${run}`]), M = (more) => amy.raw('community/messages/send', thread.id, { key: crypto.randomUUID(), text: 'Listen', attach: { kind: 'compare', a: two.id, b: b.id }, talk, ...more })
const said = await amy.put(sound), lost = await meanwhile('message', `UPDATE blobs SET used_by = 'talk:analysis:${first.value?.id}' WHERE key = '${said.$blob}'`, () => M({ sound: said }))
ok('nor a message', lost.error?.code === 'invalid' && !!(await M({ sound: await amy.put(sound) })).value)
await cron()
ok('after the clean-up all of it is still there', await heard('analysis', first.value?.id) === 200 && await status((await bob.ask('social/post', two.id)).media.video.url) === 200)
await amy.ask('social/removeAll')
done()
