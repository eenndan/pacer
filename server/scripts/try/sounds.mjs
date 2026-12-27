// A voice loses what a file could carry of its maker or its place, on the server, as films do (SRV-98): whatever is sent past the page, of each kind a browser records, in a message, beside a comparison and in a review.
import { as, done, ok, sampleDrive } from '../client.mjs'
import { VOICE, holds, m4a, mp4, ogg, oggSums, slow, webm } from '../files.mjs'

const run = Date.now().toString(36), h = ['ann', 'bob'].map((x) => `so_${x}_${run}`), [ann, bob] = await Promise.all(h.map((x) => as(x))), M = 'community/messages/'
// Laps of their own: those of the sample are hidden and closed by other trials meanwhile.
const given = await sampleDrive(), share = (who, id) => who.ask('social/share', { track: id ? { id } : { name: `Sounds ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }), a = await share(ann), b = await share(bob, a.track.id), whose = ann
const look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }, talk = (sound) => ({ v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound })
const t = await ann.ask(`${M}startThread`, [h[1]]), over = { title: 'Two', text: '', a: a.id, b: b.id, notes: [], visibility: 'public' }
const say = async (type, bytes) => ann.raw(`${M}send`, t.id, { text: 'Listen', attach: { kind: 'compare', a: a.id, b: b.id }, talk: talk(type), sound: await ann.put(bytes) }), heard = async (who, what) => { const r = await who.go(`/media/talk/${what}`); return { type: r.headers.get('content-type'), bytes: new Uint8Array(await r.arrayBuffer()) } }
const times = (x, s) => Buffer.from(x).toString('latin1').split(s).length - 1
const first = await say('audio/webm', webm())
await bob.ask(`${M}answerRequest`, t.id, true)
for (const [name, type, make] of [['WebM', 'audio/webm', webm], ['WebM that says how long it is', 'audio/webm', (o) => webm({ ...o, open: false })], ['Ogg', 'audio/ogg', ogg], ['MP4', 'audio/mp4', m4a]]) {
  const file = make({ where: true }), r = await say(type, file), got = r.value ? await heard(bob, `message/${r.value.id}`) : null
  ok(`${name}: the voice is there, the place in none of ${times(file, '+55.7558')} corners`, times(file, '+55.7558') > 4 && !!got && times(got.bytes, VOICE) === times(file, VOICE) && !holds(got.bytes) && !holds(got.bytes, '55.7'))
  ok(`${name}: nor in what its own maker is given`, !!r.value && !holds((await heard(ann, `message/${r.value.id}`)).bytes))
  const plain = make({}), p = await say(type, plain), its = p.value ? (await heard(bob, `message/${p.value.id}`)).bytes : []
  ok(`${name}: as long as it was, but for what browser it was`, its.length === plain.length && times(its, VOICE) === times(plain, VOICE) && !holds(its, 'Chrome') && !holds(its, 'Lavf'))
  if (type === 'audio/ogg') ok('Ogg: each page has the sum of what it holds now', oggSums(file) === 4 && oggSums(got.bytes) === 3)
}
ok('one that was clean stays byte for byte', Buffer.from((await heard(bob, `message/${first.value.id}`)).bytes).equals(Buffer.from((await heard(bob, `message/${(await say('audio/webm', (await heard(bob, `message/${first.value.id}`)).bytes)).value.id}`)).bytes)))
const x = await ann.ask('community/analyses/postAnalysis', { ...over, talk: talk('audio/webm'), sound: await ann.put(webm({ where: true })) }), beside = (await heard(bob, `analysis/${x.id}`)).bytes
ok('beside a comparison too', times(beside, VOICE) === 2 && !holds(beside))
const q = await whose.ask('community/reviews/askReview', { postId: a.id, vs: b.id, ask: `Where? ${run}`, to: { anyone: true } }), v = await bob.ask('community/reviews/sendReview', q.id, { notes: [], first: 1, summary: 'So', spoken: { a: a.id, b: b.id, talk: talk('audio/ogg') }, sound: await bob.put(ogg({ where: true })) }), its = (await heard(whose, `review/${v.id}`)).bytes
ok('and in a review', times(its, VOICE) === 1 && !holds(its))
const none = [['audio/webm', Object.assign(new Uint8Array(5000), { 0: 0x1a, 1: 0x45, 2: 0xdf, 3: 0xa3 })], ['audio/webm', webm({ kind: 1 })], ['audio/webm', webm({ codec: 'V_VP8' })], ['audio/webm', webm({ also: 1 })], ['audio/webm', webm({ also: 17 })], ['audio/webm', webm().slice(0, 150)],
  ['audio/ogg', ogg().slice(0, 100)], ['audio/ogg', new Uint8Array([...ogg().slice(0, 26), 1, 0, ...ogg().slice(47)])], ['audio/ogg', new Uint8Array([...ogg().slice(0, 47), ...Array(300).fill(65)])], ['audio/mp4', mp4({ s: 4 })], ['audio/mp4', mp4({ s: 4, also: 'soun' })], ['audio/mp4', m4a({ also: 'meta' })], ['audio/mp4', m4a().slice(0, 300)]]
const said = []; for (const [type, bytes] of none) said.push((await say(type, bytes)).error?.code)
ok(`what is no voice, or more than one, is refused (${said.join()})`, said.every((c) => c === 'invalid'))
const hidden = [...['kind', 'codec', 'twice', 'map'].map((hide) => [`WebM ${hide}`, 'audio/webm', webm({ hide })]), ['Ogg again', 'audio/ogg', ogg({ hide: 'again' })], ...['path', 'setup', 'entry', 'table', 'brand', 'ghost', 'lines', 'groups', 'family', 'long', 'maker', 'second', 'edits'].map((hide) => [`MP4 ${hide}`, 'audio/mp4', m4a({ hide })])], left = []
for (const [name, type, bytes] of hidden) { const r = await say(type, bytes); if (!holds(bytes, '55.75') || (r.value && holds((await heard(bob, `message/${r.value.id}`)).bytes, '55.75')) || (r.error && r.error.code !== 'invalid')) left.push(name) }
ok(`nor where only a program would look: ${hidden.length} such places${left.length ? `, left in ${left.join(', ')}` : ''}`, !left.length)
const hard = slow(), before = performance.now(); await say('audio/mp4', hard); const took = performance.now() - before
ok(`a file of 2 MB made to be slow is read in ${(took / 1000).toFixed(1)} s`, took < 8000)
// Broken in every way there is: refused or cleaned, never a fault of the server's.
let odd = 0; const seen = new Set()
for (const [type, make] of [['audio/webm', webm], ['audio/ogg', ogg], ['audio/mp4', m4a]]) { const f = make({ where: true })
  await Promise.all(Array.from({ length: 5 }, async (_, k) => { const x = f.slice(); for (let i = 0; i < 6; i++) x[20 + Math.floor(Math.random() * (x.length - 20))] = [0, 255, 1, 128, 64][(k + i) % 5]; const r = await say(type, x).catch((e) => ({ error: { code: String(e) } })); seen.add(r.error?.code ?? 'ok'); if (r.error && r.error.code !== 'invalid') odd++ })) }
ok(`fifteen files with bytes knocked over: ${[...seen].join()}`, !odd)
done()
