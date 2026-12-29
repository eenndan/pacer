// What no page would send (SRV-12): every question with arguments of the wrong kind, and requests that are none. Never an answer of 500: a refusal is a line.
import { request } from 'node:http'
import { BASE, as, done, ok, sampleLap, sampleDrive, unbroken } from '../client.mjs'

const run = Date.now().toString(36), at = new URL(BASE), me = await as(`hostile_${run}`), nobody = await as()
const src = (await import('node:fs')).readFileSync(new URL('../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const NOT = new Set(['social/signOut', 'more/account/close', 'more/account/unmake', 'more/account/local', 'more/account/takeOut']), paths = [...Object.keys(out.SOCIAL).map((m) => `social/${m}`), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.keys(t).map((m) => `${k}/${a}/${m}`)))].filter((p) => !NOT.has(p))
const lap = await sampleLap(47), odd = [null, true, -1, 0.5, 1e308, '', ' ', '%', '_%\\', "' OR 1=1 --", '\ud800', 'a\u0000b', '\u202eabc\u2066', 'x'.repeat(5000), 'é'.repeat(70), [], {}, [[]], [null], [1e9], { a: 1 }, { constructor: 1, toString: 2 }, { length: 5 }, Array(3000).fill('x'), Array(300).fill({}), lap.id, lap.track.id, lap.author.id, lap.author.handle, 'WyJhIiwiYiJd', 'WzEsMl0', 'W251bGwsbnVsbF0']
const fails = [], ask = async (who, path, ...args) => { const r = await who.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) }), t = await r.text(); if (r.status === 500) fails.push(`${path} ${JSON.stringify(args).slice(0, 90)}`); return t }
// The same value in every place, then in one after a good first one; and as the fields of a draft.
const FIELDS = ['id', 'key', 'title', 'text', 'name', 'handle', 'trackId', 'vehicleClass', 'conditions', 'limit', 'since', 'postId', 'attach', 'items', 'storyIds', 'setup', 'caption', 'visibility', 'endsAt', 'startsAt', 'state', 'video', 'poster', 'track', 'corner', 'day', 'notes', 'a', 'b', 'clip']
// Every ninth of them, others each day; with ALL=1 every one (some minutes).
const day = Math.floor(Date.now() / 864e5), all = paths.flatMap((p) => [...odd.flatMap((v) => [[p, v], [p, lap.id, v], [p, lap.id, v, v, v], [p, v, v, v, v]]), ...odd.slice(0, 20).map((v) => [p, Object.fromEntries(FIELDS.map((k) => [k, v]))]), ...FIELDS.flatMap((k) => [[p, { [k]: [{}] }], [p, lap.id, { [k]: 1 }]])]).filter((_, i) => process.env.ALL || i % 9 === day % 9)
let n = 0
for (let i = 0; i < all.length; i += 16) { const who = i % 640 ? null : await as(`hst_${(i / 640).toString(36)}_${run}`); globalThis.now = who ?? globalThis.now; await Promise.all(all.slice(i, i + 16).map(([p, ...a]) => ask(globalThis.now, p, ...a))); n += 16 }
if (fails.length) console.log([...new Set(fails)].slice(0, 80).join('\n'))
ok(`${n} questions of nonsense: none breaks`, !fails.length)
// A thing that can be made no word of, asked every day: to look a name up by it breaks (SRV-85, `more/challenges/page`).
const wordless = await Promise.all(paths.flatMap((p) => [[{ constructor: 1, toString: 2 }], [lap.id, { constructor: 1, toString: 2 }]].map(async (a) => [p, (await me.go(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.entries())) })).status])))
const broke = wordless.filter(([, s]) => s === 500).map(([p]) => p)
if (broke.length) console.log(`     ${broke.join(' ')}`)
ok('nor does what no word can be made of, in any question', !broke.length)

// ---- requests, as somebody writes them who has no browser
const raw = (path, { method = 'POST', body = '{}', ...headers } = {}) => new Promise((yes, no) => { const r = request({ host: at.hostname, port: at.port, path, method, headers: { Host: at.host, 'CF-Connecting-IP': '10.8.8.8', Origin: BASE, 'Content-Type': 'application/json', ...headers } }, (x) => { let s = ''; x.on('data', (b) => (s += b)); x.on('end', () => yes({ status: x.statusCode, text: s, headers: x.headers })) }); r.on('upgrade', (x, line) => { line.destroy(); yes({ status: x.statusCode, text: '', headers: x.headers }) }); r.on('error', no); if (Array.isArray(body)) { for (const b of body) r.write(b); r.end() } else r.end(body) })
const took = async (p) => { const t = performance.now(), r = await p; return [r, performance.now() - t] }
const [many, ms] = await took(raw('/api/social/search', { body: JSON.stringify({ 0: Array(4000).fill(0).map((_, i) => ({ $blob: `x${i}` })) }) }))
ok('thousands of files in one question are looked up never', many.status === 400 && ms < 2000)
ok('nothing long of somebody signed out, told or not', (await raw('/api/social/search', { body: 'x'.repeat(2e5) })).status === 400 && (await raw('/api/social/search', { 'Transfer-Encoding': 'chunked', body: ['{"0":"', ...Array(30).fill('x'.repeat(1e4)), '"}'] })).status === 400)
ok('nested without end', (await raw('/api/social/search', { body: `{"0":${'['.repeat(3000)}${']'.repeat(3000)}}` })).status === 400)
ok('a name that is a prototype', (await raw('/api/social/feed', { body: '{"1":{"__proto__":{"scope":"following"}}}' })).status === 400 && (await raw('/api/__proto__/constructor')).status === 404 && (await raw('/api/social/constructor')).status === 404 && (await raw('/api/community/__proto__/toString')).status === 404)
const elsewhere = [{ Origin: 'http://evil.example' }, { Origin: 'null' }, { Origin: '' }, { Origin: `http://${at.hostname}:1` }, { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' }], up = { method: 'GET', body: '', Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13', Cookie: me.cookie() }
ok('another site is refused: a question, a file, the live line', (await Promise.all(elsewhere.flatMap((h) => [raw('/api/social/me', { ...h, Cookie: me.cookie() }), raw('/api/blob', { ...h, method: 'PUT', body: 'x', Cookie: me.cookie() })]))).every((r) => r.status === 403) && (await Promise.all(elsewhere.map((h) => raw('/api/live', { ...up, ...h })))).every((r) => r.status === 426))
ok('and the page itself is not', (await raw('/api/live', up)).status === 101 && (await raw('/api/live', { ...up, Cookie: '' })).status === 401)
ok('only a question in JSON', (await Promise.all([{ method: 'GET', body: '' }, { method: 'PUT' }, { 'Content-Type': 'text/plain' }, { 'Content-Type': 'application/x-www-form-urlencoded' }].map((h) => raw('/api/social/feed', h)))).every((r) => r.status === 400))
ok('a Host that is forged opens nothing of a developer’s', (await Promise.all(['evil.example', 'localhost.evil.example', '127.0.0.1.evil.example'].flatMap((h) => [['local', 'hostile_x'], ['outbox', 'a@example.test']].map(([m, v]) => raw(`/api/more/account/${m}`, { Host: h, Origin: `http://${h}`, body: JSON.stringify({ 0: v }) }))))).every((r) => r.status !== 200))
ok('a file by a name that is none', (await Promise.all(['%E0%A4%A', '..%2f..%2fx', '', 'laps/x/telemetry.json'].map((p) => raw(`/media/${p}`, { method: 'GET', body: '' })))).every((r) => r.status === 404))
const page = await raw('/', { method: 'GET', body: '' })
ok('the page is in no frame and takes nothing from elsewhere', /frame-ancestors 'none'/.test(page.headers['content-security-policy']) && /default-src 'self'/.test(page.headers['content-security-policy']) && page.headers['x-content-type-options'] === 'nosniff')
const set = (await raw('/api/more/account/local', { body: `{"0":"hostile_${run}"}` })).headers['set-cookie'][0]
ok('the cookie is out of the page’s reach', /HttpOnly/.test(set) && /SameSite=Lax/.test(set) && /Path=\//.test(set) && !/Domain/i.test(set))

// ---- two at once
const jpeg = new Uint8Array(900); jpeg.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 1, 104, 2, 128, 3])
const f = await me.put(jpeg)
ok('a file is its sender’s alone', (await nobody.go(`/media/${f.$blob}`)).status === 404 && (await (await as(`hostile_b${run}`)).fails('invalid', 'social/search', f)))
ok('a file that is none leaves nothing', await me.put(new Uint8Array(50)).then(() => false, () => true))
// ---- two at once: what there is room for once is there once
const many8 = (f) => Promise.all(Array.from({ length: 8 }, (_, i) => f(i))), good = (all) => all.filter((r) => !r.error).length, uuid = () => crypto.randomUUID(), pair = await Promise.all([0, 1].map((i) => as(`hst${i}_${run}`)))
const whole = await sampleDrive(), key = uuid(), draft = { key, track: { id: whole.track.id }, lapTimeS: whole.lapTimeS, trace: whole.trace, vehicleClass: whole.vehicleClass, conditions: 'Dry', caption: '', visibility: 'private' }
const shared = await many8(() => me.raw('social/share', draft))
ok('one key, eight at once: one lap', new Set(shared.flatMap((r) => r.value?.id ?? [])).size === 1 && (await me.ask('social/userLaps', `hostile_${run}`, null, 100)).items.length === 1)
const named = await Promise.all([...pair, me].map((p) => p.raw('social/updateMe', { handle: `one_${run}`, name: 'One' })))
ok('one name, three at once: one has it', good(named) === 1)
const thread = await many8((i) => pair[i % 2].raw('community/messages/startThread', [`hst${1 - (i % 2)}_${run}`].map((h, k) => (named[1 - (i % 2)].error ? h : `one_${run}`))))
ok('one conversation, begun by both at once', new Set(thread.flatMap((r) => r.value?.id ?? [])).size === 1)
const club = await many8(() => me.raw('social/makeClub', { name: `Hostile ${run}`, homeTrackId: null }))
ok('one club of a name', good(club) === 1)
const code = await many8(() => nobody.raw('more/account/enterCode', `hostile_${run}@example.test`, '123456'))
ok('a code that was never sent lets nobody in', good(code) === 0)
const mail = `hostile_${run}@example.test`
const of1 = await nobody.ask('more/account/sendCode', mail)
const right = /^\d{6}/m.exec((await nobody.ask('more/account/outbox', mail))[0].text)[0], tries = await many8(async () => (await as()).raw('more/account/enterCode', mail, right, 'sign-in', of1))
ok('a code is good once, also for eight at once', good(tries) === 1)
const of2 = await nobody.ask('more/account/sendCode', mail)
const next = /^\d{6}/m.exec((await nobody.ask('more/account/outbox', mail))[0].text)[0], wrong = next === '000000' ? '111111' : '000000'
await many8(async () => (await as()).raw('more/account/enterCode', mail, wrong, 'sign-in', of2))
ok('after five that are wrong the right one is wrong too', (await (await as()).raw('more/account/enterCode', mail, next, 'sign-in', of2)).error?.code === 'invalid')
const of3 = await me.ask('more/account/sendCode', `new_${mail}`, 'email')
const change = /^\d{6}/m.exec((await me.ask('more/account/outbox', `new_${mail}`))[0].text)[0]
ok('a code to change an address signs nobody in, nor is it another person’s', (await (await as()).raw('more/account/enterCode', `new_${mail}`, change, 'sign-in', of3)).error?.code === 'invalid' && (await pair[0].raw('more/account/enterCode', `new_${mail}`, change, 'email', of3)).error?.code === 'invalid' && !(await me.raw('more/account/enterCode', `new_${mail}`, change, 'email', of3)).error)

// ---- as much as somebody can have others told in a day (SRV-91): an hour's limit alone, reached every hour, is a flood by the evening. The day is filled here in this machine's own store.
await unbroken(864e5, 30)
const store = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, base = (await (await fetch(store)).json()).result[0].uuid, today = Math.floor(Date.now() / 864e5)
const put = async (sql) => { const a = await (await fetch(`${store}/${base}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
const host = await as(`hostile_h${run}`), theirs = await host.ask('social/share', { track: { name: `Flood ${run}` }, lapTimeS: (await sampleDrive()).lapTimeS, trace: (await sampleDrive()).trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
await host.ask('social/setPrivacy', { messages: 'everyone' })
const flood = await as(`hostile_f${run}`), me_ = (await flood.ask('social/me')).id, talk = await flood.ask('community/messages/startThread', [`hostile_h${run}`]), acts = { message: ['community/messages/send', talk.id, { text: 'x' }], comment: ['social/comment', theirs.id, 'x', 10], tie: ['social/follow', `hostile_h${run}`], thread: ['community/messages/startThread', [`hostile_${run}`]] }
const held = []
for (const [what, [path, ...a]] of Object.entries(acts)) {
  await put(`INSERT INTO limits (key, n, ends_at) VALUES ('${what}-day|${me_}|${today}', 100000, ${(today + 1) * 864e5}) ON CONFLICT (key) DO UPDATE SET n = 100000`)
  const r = await flood.once(path, ...a)
  if (r.error?.code !== 'unavailable') held.push(`${what}: ${JSON.stringify(r).slice(0, 80)}`)
}
if (held.length) console.log(`     ${held.join('\n     ')}`)
ok('messages, comments, conversations and follows have an end for the day too', !held.length)
await put(`INSERT INTO limits (key, n, ends_at) VALUES ('live|${me_}|${Math.floor(Date.now() / 6e4)}', 100000, ${Date.now() + 864e5}), ('live|${me_}|${Math.floor(Date.now() / 6e4) + 1}', 100000, ${Date.now() + 864e5})`)
ok('and the live line is not opened without end', (await raw('/api/live', { ...up, Cookie: flood.cookie() })).status === 503)
done()
