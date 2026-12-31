// What is pressed, in which order and by whom (SRV-94): PACER_SERVER=http://127.0.0.1:8787 node scripts/online/pressed.mjs
// online/wire.ts itself in a page with nothing else, a real server behind it, and the line cut just where it would hurt. Real clicks and what the pages say: badline.mjs.
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { sampleDrive } from '../../../server/scripts/client.mjs'
import { webm } from '../../../server/scripts/files.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', salt = Math.random().toString(36).slice(2, 7), web = fileURLToPath(new URL('../..', import.meta.url))
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${JSON.stringify(more)}`}`) }
/** What Vite gives as an address (`…?url`, `…?worker&url`): none of it is used here. */
const addresses = { name: 'addresses', setup(b) { b.onResolve({ filter: /\?/ }, (a) => ({ path: a.path, namespace: 'address' })); b.onLoad({ filter: /./, namespace: 'address' }, () => ({ contents: "export default ''" })) } }
const js = (await build({ stdin: { contents: `import { ask } from './online/wire'\nimport { left } from './online/seen'\nimport { line, listen, onTold } from './online/live'\nwindow.T = { ask, left, line, listen, words: [] }; onTold((m) => window.T.words.push(m))`, resolveDir: web, loader: 'ts' },
  bundle: true, write: false, logLevel: 'error', format: 'iife', target: 'chrome120', jsx: 'automatic', jsxImportSource: 'preact', define: { 'import.meta.env.VITE_ONLINE': '"1"', 'import.meta.env': '{}', 'import.meta.url': '"http://x/"' }, loader: { '.css': 'empty' }, plugins: [addresses] })).outputFiles[0].text
// The page is made here and comes from no address, so Chrome takes the server on this machine for a neighbour it may not open a line to.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1', '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets'] }), DUE = 'pacer.online.due.'
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  await ctx.route('**/pressed.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body><script src="/pressed.js"></script>' }))
  await ctx.route('**/pressed.js', (r) => r.fulfill({ contentType: 'text/javascript', body: js }))
  const open = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => ok('no error in the page', false, e.message)); await p.goto(`${BASE}/pressed.html`); return p }
  // Beside the pages, over a line of its own: what the server has.
  const ask = async (path, ...args) => { const a = await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(args.map((v, i) => [i, v])) })).json(); if (a.error) throw new Error(`${path}: ${a.error.message}`); return a.value }
  const until = async (f, ms = 9000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await new Promise((ok) => setTimeout(ok, 100)) } return false }
  const say = (p, path, ...args) => p.evaluate(([path, args]) => window.T.ask(path, args).then(() => 'done', (e) => e.code ?? e.message), [path, args])
  const dues = (p) => p.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)).length, DUE)
  const leaves = (p, id, who, path, body, at = Date.now()) => p.evaluate(([k, id, d]) => localStorage.setItem(k + id, JSON.stringify(d)), [DUE, id, { who, path, body: JSON.stringify(Object.fromEntries(body.map((v, i) => [i, v]))), at }])

  await ask('more/account/local', `other_${salt}`); const other = await ask('social/me')
  await ask('more/account/local', `press_${salt}`); const me = await ask('social/me'), author = (await ask('social/post', 's1')).author.handle
  let page = await open()
  await say(page, 'social/me')
  const follows = async () => (await ask('social/user', author)).following, thread = (await ask('community/messages/startThread', [other.handle])).id
  const texts = async () => (await ask('community/messages/messages', thread)).items.map((m) => m.text)
  { // What is on its way when something is written is asked anew, for the page is to show it; not so when only one's own settings go up, which they do by themselves beside whatever is opened (SRV-94).
    let n = 0, held = []
    await page.evaluate(() => window.T.listen()); await page.waitForFunction(() => window.T.line())
    await page.route('**/api/social/post', async (r) => { n++; await new Promise((go) => held.push(go)); await r.continue().catch(() => {}) })
    const twice = async (path, ...args) => {
      n = 0; held = []
      const one = say(page, 'social/post', 's1'); await until(async () => n === 1)
      await say(page, path, ...args)
      // By the server's word too, which this page has of what it sent itself.
      if (path === 'more/kept/put') await page.waitForFunction(() => window.T.words.some((m) => m.names?.includes('kept')))
      const two = say(page, 'social/post', 's1')
      if (path === 'social/like') await until(async () => n === 2)
      await page.waitForTimeout(400)   // nothing is to come: one more question
      const asked = n
      for (const go of held) go()
      await Promise.all([one, two])
      return asked
    }
    const kept = await twice('more/kept/put', [{ c: 'my-marks', id: 'hi', v: { id: 'hi', ver: 1, v: '1' }, at: Date.now() }], me.id)
    ok('one’s own settings go up, and what is on its way is not asked twice', kept === 1, kept)
    const liked = await twice('social/like', 's1', true)
    ok('something is liked, and what is on its way is asked anew', liked === 2, liked)
    await page.unroute('**/api/social/post')
    await ask('social/like', 's1', false)
  }

  { // The first is taken, and hangs; the second is pressed meanwhile.
    await page.route('**/api/social/follow', async (r) => { await r.fetch(); await new Promise((ok) => setTimeout(ok, 1500)); await r.abort() }, { times: 1 })
    const both = await page.evaluate((h) => Promise.all([window.T.ask('social/follow', [h, true]), window.T.ask('social/follow', [h, false])]).then(() => 'done', (e) => e.message), author)
    ok('what was pressed last is what stands, though the first is asked again', both === 'done' && !(await follows()), [both, await follows()])
  }
  { // Two words, and the first misses its answer.
    let n = 0
    await page.route('**/api/community/messages/send', async (r) => { await r.fetch(); return n++ ? r.continue() : r.abort() }, { times: 2 })
    await page.evaluate(([t, a, b]) => Promise.all([['One', a], ['Two', b]].map(([text, key]) => window.T.ask('community/messages/send', [t, { key, text }]))), [thread, crypto.randomUUID(), crypto.randomUUID()])
    const all = (await texts()).filter((x) => x === 'One' || x === 'Two')
    ok('two words come in the order they were said, each once', JSON.stringify([...all].sort()) === '["One","Two"]' && Math.abs(all.indexOf('One') - all.indexOf('Two')) === 1, all)
  }
  { // Closed on the way: two tabs open at once.
    await page.route('**/api/community/messages/send', () => {}, { times: 1 })
    void page.evaluate(([t, key]) => void window.T.ask('community/messages/send', [t, { key, text: 'Later' }]), [thread, crypto.randomUUID()])
    await until(async () => (await dues(page)) === 1)
    const two = await open()
    await two.waitForTimeout(1500)   // nothing is to come: the same, sent by this tab
    ok('another tab leaves alone what this one is still sending', !(await texts()).includes('Later') && (await dues(two)) === 1, await texts())
    await two.close(); await page.close()
    const [a, b] = await Promise.all([open(), open()])
    ok('of two that open after it was closed one sends it, once', await until(async () => (await texts()).includes('Later') && (await dues(a)) === 0) && (await texts()).filter((x) => x === 'Later').length === 1, await texts())
    await b.close(); page = a
  }
  { // The page that was closed still holds it as the next one looks: a slow machine takes its time to end a page.
    const old = await open()
    await leaves(old, 'x0', me.id, 'community/messages/send', [thread, { key: crypto.randomUUID(), text: 'Held' }])
    await old.evaluate(() => void navigator.locks.request('pacer-due:x0', () => new Promise(() => {})))
    const next = await open()
    await next.waitForTimeout(1200)
    const before = (await texts()).includes('Held')
    await old.close()
    ok('one that the closed page still held is sent all the same', !before && await until(async () => (await texts()).includes('Held'), 12_000), [before, await texts()])
    await next.close()
  }
  // A server that answers the page's own look and little else: what the page went on without is asked for again once it can be, whatever else fails meanwhile, or is being typed. That it is to be was crossed off
  // before it was done, and then nobody asked any more (SRV-94: `again` red twice, "0 questions in a minute", and the page not there).
  for (const [what, meanwhile, after, not] of [
    ['a question beside it fails in that very moment', (p) => p.evaluate(() => void window.T.ask('social/unread', []).catch(() => {})), () => {}],
    ['somebody types in that very moment, and is done', (p) => p.evaluate(() => { document.querySelector('textarea').value = 'Half a word' }), (p) => p.evaluate(() => { document.querySelector('textarea').value = '' })],
    ['the page is another one by then', (p) => p.evaluate(() => { location.hash = '#/other'; document.querySelector('textarea').value = 'Half a word' }), (p) => p.evaluate(() => { document.querySelector('textarea').value = '' }), true],
  ]) {
    const p = await open()
    await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<main class="soc"><textarea></textarea></main>'); window.again = window.back = 0; addEventListener('pacer:again', () => window.again++); addEventListener('pacer:back', () => window.back++) })
    let state = 'ok', held = null
    await p.route('**/api/**', async (r) => {
      if (!r.request().url().endsWith('/more/account/state')) return r.abort()
      if (state === 'hold') await new Promise((go) => (held = go))
      return r.continue().catch(() => {})
    })
    const gave = p.evaluate(() => window.T.ask('social/tracks', []).then(() => 'came', () => 'given up'))
    // It gives up after six seconds. Then the page looks whether the server is there, and once more before it is made anew: in that second look comes the other thing.
    await p.waitForTimeout(3500); state = 'hold'
    const back = () => p.evaluate(() => window.back)
    ok(`${what}: the page has gone on without it`, await gave === 'given up')
    const was = await back()
    for (let i = 0; i < 9 && await back() === was; i++) { await until(async () => held, 5000); const go = held; held = null; go?.(); await until(async () => await back() !== was, 1500) }
    ok(`${what}: it looks once more`, await until(async () => held))
    // Answered while the page looks for the line once more, and that look only after it.
    const go = held; held = null
    await meanwhile(p); await p.waitForTimeout(300); go?.(); await p.waitForTimeout(300)
    state = 'ok'; held?.()
    await p.waitForTimeout(300); await after(p)
    if (not) {
      await p.waitForTimeout(7000)   // nothing is to come: the page made anew
      ok(`${what}: it is left as it is`, await p.evaluate(() => window.again) === 0); await p.close(); continue
    }
    ok(`${what}: it is asked for again all the same`, await until(() => p.evaluate(() => window.again > 0), 30_000), await p.evaluate(() => window.again))
    await p.close()
  }
  { // How a thing is to be: right now, or not at all.
    // Written down, so that a page opened later can look whether it got there (SRV-101), and never sent by that one.
    const set = '**/api/social/setPrivacy', was = (await ask('social/privacy')).messages, now = was === 'only' ? 'everyone' : 'only', held = [], hold = (r) => { held.push(r) }
    await ctx.route(set, hold)
    void page.evaluate((v) => void window.T.ask('social/setPrivacy', [{ messages: v }]), now)
    // Dropped by hand once its page is gone: let go of with the page, the browser sent it after all.
    await until(() => held.length === 1); await page.goto('about:blank'); for (const r of held) await r.abort().catch(() => {}); await page.close(); page = await open()
    const told = page.locator('.off-unsent'); await told.getByText('Who sees what you post').waitFor()
    ok('a setting is not sent later, and it is said that it is not there', held.length === 1 && (await ask('social/privacy')).messages === was, held.length)
    await told.getByRole('button', { name: 'Done' }).click(); ok('and that is over once it is read', await until(async () => (await dues(page)) === 0), await dues(page))
    await ctx.unroute(set, hold)
  }
  { // Deleted once, and the answer lost.
    const c = await ask('community/places/commentAt', 's1', 'Gone', {}, crypto.randomUUID())
    await page.route('**/api/social/deleteComment', async (r) => { await r.fetch(); await r.abort() }, { times: 1 })
    const said = await say(page, 'social/deleteComment', c.id)
    ok('what was deleted, and is not there when it is asked again, is deleted', said === 'done', said)
  }
  { // A file is taken with the question it came with.
    const { trace, lapTimeS } = await sampleDrive()
    delete trace.openMs
    const lap = async (track) => ask('social/share', { track, lapTimeS, trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }), one = await lap({ name: `Pressed ${salt}` }), b = (await lap({ id: one.track.id })).id
    const look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }, talk = { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound: 'audio/webm' }
    await page.route('**/api/community/messages/send', async (r) => { await r.fetch(); await r.abort() }, { times: 1 })
    const said = await page.evaluate(([t, a, b, talk, key, voice]) => { const s = new Uint8Array(voice); return window.T.ask('community/messages/send', [t, { key, text: 'Hear', attach: { kind: 'compare', a, b }, talk, sound: new Blob([s], { type: 'audio/webm' }) }]).then(() => 'done', (e) => e.message) }, [thread, one.id, b, talk, crypto.randomUUID(), [...webm()]])
    ok('a voice whose answer is lost is there once', said === 'done' && (await texts()).filter((x) => x === 'Hear').length === 1, [said, one.id, b])
  }
  { // Not in another's name, nor after a day.
    await leaves(page, 'x1', other.id, 'community/messages/send', [thread, { key: crypto.randomUUID(), text: 'Not mine' }])
    await leaves(page, 'x2', me.id, 'community/messages/send', [thread, { key: crypto.randomUUID(), text: 'Yesterday' }], Date.now() - 864e5 - 1000)
    // The browser still believes that the other reads; by the server it is this one.
    await page.evaluate((id) => localStorage.setItem('pacer.online.who', id), other.id)
    await page.close(); page = await open()
    await page.locator('.off-unsent').getByText('Yesterday', { exact: true }).waitFor()
    await page.waitForTimeout(2500)   // nothing is to come: either of the two
    ok('nothing is sent in the name of whoever signed in since, nor after a day', !(await texts()).some((x) => x === 'Not mine' || x === 'Yesterday'), await texts())
    ok('another person’s waits for them, and is not shown', (await dues(page)) === 2 && !(await page.locator('.off-unsent').innerText()).includes('Not mine'), await dues(page))
    await page.getByRole('button', { name: 'Done' }).click(); ok('what is a day old is told of, and gone once it is read', await until(async () => (await dues(page)) === 1), await dues(page))
    await leaves(page, 'x3', me.id, 'social/like', ['s1', true])
    await page.evaluate(() => window.T.left())
    ok('who signs out leaves nothing of theirs', await page.evaluate((k) => localStorage.getItem(`${k}x3`) === null, DUE))
  }
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
