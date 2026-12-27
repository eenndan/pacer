// A voice loses whatever its file carries of its maker or place (SRV-102; docs/SAFETY.md, 6): in all three ways a browser packs one, in a comparison, a message and a review; and what is no single voice is refused.
import { as, done, ok, samplePair } from '../client.mjs'
import { holds, m4a, mp4, ogg, oggSum, webm } from '../files.mjs'

const run = Date.now().toString(36), [ann, bob] = await Promise.all(['ann', 'bob'].map((x) => as(`vo_${x}_${run}`))), [a, b] = await samplePair(3)
const look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }, talk = (sound) => ({ v: 1, ms: 1000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound })
const post = async (kind, file) => ann.raw('community/analyses/postAnalysis', { a: a.id, b: b.id, title: 'A voice', text: '', notes: [], visibility: 'public', talk: talk(kind), sound: await ann.put(file) })
const heard = async (what, id, who = bob) => { const r = await who.go(`/media/talk/${what}/${id}`); return { status: r.status, type: r.headers.get('content-type'), length: +r.headers.get('content-length'), b: new Uint8Array(await r.arrayBuffer()) } }
const ALL = [['audio/webm', webm], ['audio/ogg', ogg], ['audio/mp4', m4a]], PLACES = ['+55.7558+037.6173/', '55.7', 'maker', 'LOCATION']
for (const [kind, make] of ALL) {
  const full = make({ where: true }), x = await post(kind, full), h = x.value && await heard('analysis', x.value.id)
  ok(`${kind}: whoever hears it finds no place, no maker and no word of what was in the file`, holds(full) && h?.status === 200 && h.type === kind && h.length === h.b.length && PLACES.every((p) => !holds(h.b, p)))
  const quiet = (y) => { let n = 0; for (let i = 0; i + 2 < y.length; i++) if (y[i] === 0xf8 && y[i + 1] === 0xff && y[i + 2] === 0xfe) n++; return n }
  ok('     and every piece of what was said', h && quiet(h.b) === 50)
  if (kind === 'audio/ogg') { let good = 0, at = 0; const y = h.b; while (at < y.length) { const n = y[at + 26], end = at + 27 + n + y.subarray(at + 27, at + 27 + n).reduce((s, v) => s + v, 0), p = [...y.subarray(at, end)], sum = p.splice(22, 4, 0, 0, 0, 0); if (oggSum(p) === (sum[0] | (sum[1] << 8) | (sum[2] << 16) | (sum[3] << 24)) >>> 0) good++; at = end } ok('     each page with its own sum', good === 3) }
  const bare = make(), again = await post(kind, bare), g = again.value && await heard('analysis', again.value.id)
  ok('     one that has nothing of it stays as it was, or is as long as what plays it takes', g && (kind === 'audio/mp4' ? quiet(g.b) === 50 && g.b.length < bare.length + 100 : g.b.length === bare.length))
}
const t = await ann.ask('community/messages/startThread', [`vo_bob_${run}`]), m = await ann.ask('community/messages/send', t.id, { text: 'Listen', attach: { kind: 'compare', a: a.id, b: b.id }, talk: talk('audio/webm'), sound: await ann.put(webm({ where: true })) })
await bob.ask('community/messages/answerRequest', t.id, true)
const inIt = await heard('message', m.id)
ok('in a message as well', inIt.status === 200 && inIt.type === 'audio/webm' && PLACES.every((p) => !holds(inIt.b, p)))
const mine = await bob.ask('social/share', { track: { id: a.track.id }, lapTimeS: a.lapTimeS, trace: a.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }), q = await bob.ask('community/reviews/askReview', { postId: mine.id, vs: b.id, ask: 'Where?', corners: [1], to: { anyone: true } })
const v = await ann.ask('community/reviews/sendReview', q.id, { notes: [], first: 1, summary: '', spoken: { a: mine.id, b: b.id, talk: talk('audio/mp4') }, sound: await ann.put(m4a({ where: true })) }), said = await heard('review', v.id)
ok('and in a review', said.status === 200 && said.type === 'audio/mp4' && PLACES.every((p) => !holds(said.b, p)))
ok('its own maker has no other file than that either', PLACES.every((p) => !holds(said.b, p)) && (await heard('message', m.id, ann)).b.length === inIt.b.length)

// ---- what is no voice
const junk = new Uint8Array(3000); junk.set([0x1a, 0x45, 0xdf, 0xa3])
const bad = { 'nothing behind its first bytes': ['audio/webm', junk], 'a second track': ['audio/webm', webm({ other: true })], 'a picture that says it is a voice': ['audio/webm', webm({ kind: 1 })], 'packed otherwise': ['audio/webm', webm({ code: 'A_PCM/INT/LIT' })], 'a head with more in it': ['audio/webm', webm({ head: [...'OpusHead'].map((c) => c.charCodeAt(0)).concat(Array(40).fill(65)) })],
  'cut off in the middle': ['audio/webm', webm().slice(0, 300)], 'two voices in one': ['audio/ogg', ogg({ other: true })], 'what is said of it twice': ['audio/ogg', ogg({ late: true })], 'two ways it is packed': ['audio/mp4', m4a({ twice: true })], 'half a page': ['audio/ogg', ogg().slice(0, 40)], 'a film': ['audio/mp4', mp4({ s: 1, also: 'soun' })], 'a camera’s track beside it': ['audio/mp4', m4a({ other: true })], 'of another kind than it says': ['audio/ogg', webm()] }
const let_in = []
for (const [k, [kind, file]] of Object.entries(bad)) if ((await post(kind, file)).error?.code !== 'invalid') let_in.push(k)
ok(`${Object.keys(bad).length} files that are none are refused${let_in.length ? `, but not: ${let_in.join(', ')}` : ''}`, !let_in.length)
done()
