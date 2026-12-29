// `node scripts/conditions.mjs`: the server as it would start outside of a developer's machine (src/ready.ts), on this one, with each condition of a release
// missing in turn, then with all there. A state and settings of its own in a temporary folder; its secret is made up for the run; no mail leaves (wrangler
// keeps it in a file). What is missing may be read in the log and nowhere else.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { done, ok } from './client.mjs'
import { RELEASE as ALL, own } from './own.mjs'
import { TURNSTILE, standin } from './standin.mjs'
import { databaseAt, open } from './state.mjs'

const { state, start, ask, log, end } = await own()
const post = (path, ...args) => ask(`/api/${path}`, { method: 'POST', body: JSON.stringify({ ...args }) })
const PATHS = ['/', '/index.html', '/sw.js', '/core.wasm', '/media/x', '/api/live']
/** Everything is shut with one line that names nothing, and the log says why. */
async function refused(what, settings, why) {
  await start(settings)
  const all = [...await Promise.all(PATHS.map((p) => ask(p))), await post('social/feed'), await post('more/account/local', 'somebody'), await post('more/account/outbox', 'a@example.test'), await post('more/account/sendCode', 'a@example.test')]
  await new Promise((r) => setTimeout(r, 200))
  const said = log().split('\n').filter((l) => l.includes('"at":"ready"')), is = all.every((r) => r.status === 503 && r.text === 'Pacer is not open yet.\n') && said.length > 0 && said.every((l) => l.includes(why))
  ok(`shut: ${what}`, is)
  if (!is) console.log(all.map((r) => `${r.status} ${r.text.slice(0, 80)}`).join('\n'), '\n', log().slice(-1500))
  return said
}
try {
  const bare = await refused('nothing is set, as wrangler.jsonc has it', { mail: false }, 'TERMS_URL')
  ok('all that is missing is named at once', ['EMAIL', 'CODE_KEY', 'TERMS_URL', 'PRIVACY_URL', 'TEXTS_VERSION', 'LEAST_AGE'].every((x) => bare[0]?.includes(x)))
  await refused('no mail sender', { ...ALL, mail: false }, 'EMAIL')
  await refused('a secret that is too short', { ...ALL, CODE_KEY: 'short' }, 'CODE_KEY')
  await refused('no terms', { ...ALL, TERMS_URL: undefined }, 'TERMS_URL')
  await refused('a privacy text at no https address', { ...ALL, PRIVACY_URL: 'http://example.test/' }, 'PRIVACY_URL')
  await refused('texts of no version', { ...ALL, TEXTS_VERSION: '' }, 'TEXTS_VERSION')
  await refused('half of Turnstile', { ...ALL, TURNSTILE_SITE_KEY: 'x' }, 'TURNSTILE_SECRET')
  await refused('something in place of Turnstile', { ...ALL, TURNSTILE_SITE_KEY: 'x', TURNSTILE_SECRET: 'y', TURNSTILE_AT: 'http://127.0.0.1:1' }, 'TURNSTILE_AT')
  await refused('no least age', { ...ALL, LEAST_AGE: '0' }, 'LEAST_AGE')
  const db = open(databaseAt(state))
  db.prepare("INSERT INTO users (id, handle, name, avatar_seed, created_at, sample) VALUES ('s-1', 'invented', 'Invented', 1, 0, 1)").run()
  await refused('a sample driver', ALL, 'sample rows')
  db.prepare("DELETE FROM users WHERE id = 's-1'").run()

  await start(ALL)
  const page = await ask('/'), code = await post('more/account/sendCode', 'a@example.test'), feed = await post('social/feed')
  ok('all there: the page, a question, a mail', page.status === 200 && page.text.includes('<html') && feed.status === 200 && code.status === 200)
  if (code.status !== 200) console.log(code.text, log().slice(-1500))
  ok('nothing of it kept to be read', db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n === 0 && db.prepare('SELECT COUNT(*) AS n FROM codes').get().n === 1)
  ok('and the local shortcut is not there', (await post('more/account/local', 'somebody')).status === 404 && (await post('more/account/outbox', 'a@example.test')).status === 404 && db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0)
  const [plainPage, noCheck, noHost] = await Promise.all([ask('/'), ask('/checked'), ask('/', { Host: 'check.pacer.example', Origin: 'https://check.pacer.example' })])
  ok('without Turnstile there is no such page, and the log says what is missing for strangers', !/turnstile|pacer-check/i.test(noCheck.text + noHost.text) && /notForStrangersWithout.*Turnstile.*RATE/.test(log()))
  db.close()

  // ---- the line it is asked over (SRV-91): at an address of the world only https is answered; plain http is sent there, and no session is ever begun or read over it.
  const world = { Host: 'pacer.example', Origin: 'http://pacer.example' }, [plain, file, asked, live] = await Promise.all([ask('/?x=1', world), ask('/media/x', world), ask('/api/social/feed', { ...world, method: 'POST', body: '{}' }), ask('/api/live', world)])
  // Where to is asked of the function itself: `wrangler dev` writes the scheme of its own line over it.
  const to = spawnSync(fileURLToPath(new URL('../../web/node_modules/.bin/tsx', import.meta.url)), ['-e', "import('./src/ready.ts').then(({ inTheClear: f }) => console.log(...['http://pacer.example/?x=1', 'https://pacer.example/', 'http://127.0.0.1:1/'].map((u) => f(new Request(u))?.headers.get('location') ?? null)))"], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' }).stdout
  ok('plain http at an address of the world: the page is sent to https, nothing else is answered', plain.status === 308 && to.trim() === 'https://pacer.example/?x=1 null null' && [file, asked, live].every((r) => r.status === 403 && !r.headers['set-cookie']))
  ok('a browser that was there once asks for https by itself, and lends the page nothing it does not use', /^max-age=\d{8}$/.test(page.headers['strict-transport-security'] ?? '') && /geolocation=\(\)/.test(page.headers['permissions-policy'] ?? '') && /microphone=\(self\)/.test(page.headers['permissions-policy'] ?? ''))
  await start({ STAGE: 'local', mail: false }, ['--upstream-protocol', 'https'])
  const over = { method: 'POST' }, first = (await ask('/api/more/account/local', { ...over, body: '{"0":"over_tls"}' })).headers['set-cookie']?.[0] ?? '', [name, token] = first.split(';')[0].split('='), me = async (Cookie) => JSON.parse((await ask('/api/social/me', { ...over, body: '{}', Cookie })).text).value?.handle
  // The browser takes a cookie of such a name from this very host alone, over https: a neighbour under the same domain cannot lay one of its own.
  ok('over https the session cookie is one no neighbouring address can set', name === '__Host-pacer_session' && /; Secure/.test(first) && /; Path=\/;/.test(first) && !/domain/i.test(first) && await me(`${name}=${token}`) === 'over_tls')
  ok('and one that such an address could have set is not read', !!token && await me(`pacer_session=${token}`) === undefined && await me(`pacer_session=${'x'.repeat(43)}; ${name}=${token}`) === 'over_tls')

  {
  // ---- Turnstile and the rate limiting binding, each with a stand-in (SRV-98). The first runs by a developer's setting: a server of the world names Cloudflare and nobody else.
  const it = await standin(), from = (ip) => (path, ...args) => ask(`/api/${path}`, { method: 'POST', body: JSON.stringify({ ...args }), 'CF-Connecting-IP': ip }), value = (r) => JSON.parse(r.text).value, error = (r) => JSON.parse(r.text).error?.code, host = 'check.127.0.0.1'
  await start({ STAGE: 'local', mail: false, ...TURNSTILE(it) })
  const eve = from('203.0.113.5'), A = 'more/account/', to = 'person@example.test', bare_ = await eve(`${A}sendCode`, to, 'sign-in'), good = () => it.token({ hostname: host, action: 'code' })
  ok('Turnstile: a stranger is asked first, and no mail goes', value(bare_)?.check === true && value(await eve(`${A}outbox`, to)).length === 0)
  const no = []
  for (const [what, t] of [['made up', 'x'], ['empty', ''], ['no text', { a: 1 }], ['too long', 'x'.repeat(3000)], ['of another host', it.token({ hostname: 'evil.example', action: 'code' })], ['for something else', it.token({ hostname: host, action: 'login' })]]) if (value(await eve(`${A}sendCode`, to, 'sign-in', t))?.check !== true) no.push(what)
  // What the server says comes to the log a moment after its answer.
  const says = async (what) => { for (let i = 0; i < 40 && !what.test(log()); i++) await new Promise((r) => setTimeout(r, 100)); return what.test(log()) }
  ok('keys that are another host’s do not keep everybody out in silence', await says(/a proof for another host/))
  ok(`nor for what Cloudflare did not give out for this${no.length ? `: ${no.join(', ')}` : ''}`, !no.length && value(await eve(`${A}outbox`, to)).length === 0)
  const t = good(), sent = value(await eve(`${A}sendCode`, to, 'sign-in', t)), twice = value(await eve(`${A}sendCode`, to, 'sign-in', t))
  ok('with it a code goes, and one proof is good for one', typeof sent === 'string' && twice?.check === true && value(await eve(`${A}outbox`, to)).length === 1)
  ok('it is told the proof and nothing of the visitor', it.asked.every((q) => Object.keys(q).sort().join() === 'response,secret'))
  for (let i = 0; i < 30; i++) await eve(`${A}sendCode`, to, 'sign-in')
  ok('whoever shows nothing uses up nothing of the address’s codes', typeof value(await from('203.0.113.6')(`${A}sendCode`, to, 'sign-in', good())) === 'string')
  const in_ = await ask(`/api/${A}enterCode`, { method: 'POST', body: JSON.stringify({ 0: to, 1: value(await eve(`${A}outbox`, to)).at(-1).subject.slice(0, 6), 2: 'sign-in', 3: sent }), 'CF-Connecting-IP': '203.0.113.5' }), Cookie = in_.headers['set-cookie'].map((c) => c.split(';')[0]).filter((c) => c.includes('known')).join()
  const session = in_.headers['set-cookie'].map((c) => c.split(';')[0]).find((c) => c.includes('session')), as_ = async (Cookie, m) => value(await ask(`/api/${A}sendCode`, { method: 'POST', body: JSON.stringify({ 0: m }), Cookie }))
  ok('who is signed in to it is not asked', typeof await as_(session, to) === 'string' && (await as_(session, 'b@example.test')).check === true)
  ok('a browser that only was there once is: to be spared would tell which address has an account', JSON.stringify(await as_(Cookie, to)) === JSON.stringify(await as_(Cookie, 'nobody@example.test')) && (await as_(Cookie, to)).check === true)
  it.down = true
  ok('where it does not answer, nobody is let through', error(await eve(`${A}sendCode`, 'other@example.test', 'sign-in', good())) === 'unavailable')
  await start({ STAGE: 'local', mail: false, ...TURNSTILE(it), TURNSTILE_SECRET: 'another' })
  it.down = false
  ok('a secret that is not right is no "you are none": it is said, in the log too', error(await eve(`${A}sendCode`, 'other@example.test', 'sign-in', good())) === 'unavailable' && await says(/Turnstile: invalid-input-secret/))
  const at = { Host: `check.localhost`, Origin: 'http://check.localhost' }, [app, small, back, ...others] = await Promise.all([ask('/'), ask('/', at), ask('/checked'), ask('/index.html', at), ask('/api/social/me', { ...at, method: 'POST', body: '{}', Cookie: session }), ask('/media/x', at), ask('/', { ...at, method: 'POST', body: '{}' })]), policy = small.headers['content-security-policy']
  ok('the host of the check answers nothing but the check', others.every((r) => r.status === 404 && r.text === 'Nothing here.\n'))
  ok('what hands the proof back is ours alone', back.status === 200 && !/http/.test(back.headers['content-security-policy']) && !back.text.includes(it.url) && /default-src 'none'/.test(back.headers['content-security-policy']))
  ok('the page is cut off from other hosts as before; the small one lets that one in and can ask nothing of us', app.headers['content-security-policy'] === plainPage.headers['content-security-policy'] && !/challenges|http/.test(app.headers['content-security-policy']) && /default-src 'none'/.test(policy) && !/connect-src|unsafe/.test(policy) && /frame-ancestors 'none'/.test(policy) && policy.includes(it.url))
  await start({ ...ALL, TURNSTILE_SITE_KEY: 'k</script>', TURNSTILE_SECRET: 'y' }, ['--upstream-protocol', 'https'])
  const real = await ask('/', { Host: 'check.pacer.example', Origin: 'https://check.pacer.example' })
  ok('at an address of the world it is Cloudflare’s own', real.status === 200 && real.headers['content-security-policy'].includes('https://challenges.cloudflare.com') && !real.text.includes('k</script>') && real.text.includes('"https://pacer.example/checked"') && !/TURNSTILE/.test(log().split('notForStrangers')[1] ?? ''))
  it.close()

  await start({ STAGE: 'local', mail: false, rate: { RATE: 40, RATE_MEDIA: 20 } })
  // The stand-in counts by the minute of the clock and begins anew at each: 60 questions across a full minute may all pass (red on GitHub at 15:50:00).
  if (Date.now() % 60_000 > 50_000) await new Promise((ok) => setTimeout(ok, 60_100 - Date.now() % 60_000))
  const many = async (n, f) => (await Promise.all(Array.from({ length: n }, f))).filter((r) => r.status === 429), slow = await many(60, () => from('203.0.113.9')('social/me')), films = await many(30, () => ask('/media/x', { 'CF-Connecting-IP': '203.0.113.9' }))
  ok('Cloudflare’s rate limit: past it questions and files are held off with a line, before the database is asked', slow.length === 20 && films.length === 10 && error(slow[0]) === 'unavailable' && slow[0].headers['retry-after'] === '60' && !slow[0].headers['x-cost'])
  ok('another address is not, nor the page', (await from('203.0.113.10')('social/me')).status === 200 && (await ask('/', { 'CF-Connecting-IP': '203.0.113.9' })).status === 200)
  }

  await start({ ...ALL, STAGE: 'local' })
  const forged = await ask('/', { Host: 'pacer.example', Origin: 'http://pacer.example' })
  ok('STAGE "local" at any other address: shut', forged.status === 503 && (await ask('/')).status === 200)
  if (forged.status !== 503) console.log(forged.status, forged.text.slice(0, 80))
} finally {
  await end()
}
done()
