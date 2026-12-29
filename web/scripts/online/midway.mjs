// A film on its way up, and what comes in between (SRV-87): PACER_SERVER=http://localhost:8787 node scripts/online/midway.mjs
// online/send.ts itself in a page with nothing else, a real server behind it, and the line held or cut just where it would hurt. Each time the lap has to have its film in the end, and the newer of two.
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { mp4 } from '../../../server/scripts/files.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', salt = Math.random().toString(36).slice(2, 7), web = fileURLToPath(new URL('../..', import.meta.url))
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${JSON.stringify(more)}`}`) }
/** What Vite gives as an address (`…?url`, `…?worker&url`): none of it is used here. */
const addresses = { name: 'addresses', setup(b) { b.onResolve({ filter: /\?/ }, (a) => ({ path: a.path, namespace: 'address' })); b.onLoad({ filter: /./, namespace: 'address' }, () => ({ contents: "export default ''" })) } }
const js = (await build({ stdin: { contents: `import * as send from './online/send'\nimport { ask } from './online/wire'\nimport { clipFile } from './src/social/clipStore'\nimport { shelf } from './online/db'\nwindow.T = { send, ask, clipFile, shelf }`, resolveDir: web, loader: 'ts' },
  bundle: true, write: false, format: 'iife', target: 'chrome120', jsx: 'automatic', jsxImportSource: 'preact', define: { 'import.meta.env.VITE_ONLINE': '"1"', 'import.meta.env': '{}', 'import.meta.url': '"http://x/"' }, loader: { '.css': 'empty' }, plugins: [addresses], logLevel: 'error' })).outputFiles[0].text
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  await ctx.route('**/midway.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><script src="/midway.js"></script>' }))
  await ctx.route('**/midway.js', (r) => r.fulfill({ contentType: 'text/javascript', body: js }))
  const open = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => ok('no error in the page', false, e.message)); await p.goto(`${BASE}/midway.html`); return p }
  const page = await open(), ask = (path, ...args) => page.evaluate(([path, args]) => window.T.ask(path, args), [path, args])
  const signIn = async () => { await ask('more/account/local', `midway_${salt}`); return (await ask('social/me')).id }
  const me = await signIn(), { trace, lapTimeS } = await ask('social/post', 's1'), durationS = lapTimeS + 0.5
  delete trace.openMs
  const lapOf = (visibility = 'private') => ask('social/share', { track: { name: `Midway ${salt} ${Math.random().toString(36).slice(2, 6)}` }, lapTimeS, trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility }).then((p) => p.id)
  /** Films apart by their length alone, as the page tells them apart. */
  const film = (more) => { const b = new Uint8Array([...mp4({ w: 640, h: 360, s: durationS }), 0, 0, 0, 8 + more, ...[...'free'].map((c) => c.charCodeAt(0)), ...Array(more).fill(0)]); return { b: [...b], figures: { bytes: b.length, width: 640, height: 360, durationS, fps: 30, t: trace.t } } }
  const old = film(8), fresh = film(40)
  const kept = (p, id) => p.evaluate(async (id) => ({ row: (await window.T.shelf('sends', (s) => s.get(id)))?.is ?? null, file: await window.T.clipFile(id, 'mp4').then((h) => h.getFile()).then((f) => f.size, () => null) }), id)
  const write = (p, id, f) => p.evaluate(async ([id, b]) => { const w = await (await window.T.clipFile(id, 'mp4', true)).createWritable(); await w.write(new Uint8Array(b)); await w.close() }, [id, f.b])
  /** As clips.ts does it: the file is written in its place, then handed over. */
  const made = async (p, id, f) => { await write(p, id, f); await p.evaluate(async ([id, figures]) => { await window.T.send.setMedia(id, { state: 'ready', video: await (await window.T.clipFile(id, 'mp4')).getFile(), ...figures }) }, [id, f.figures]) }
  const say = (p, id, u) => p.evaluate(([id, u]) => window.T.send.setMedia(id, u).then(() => null, (e) => e.code ?? e.message), [id, u])
  const row = (p, id, f, is = 'up') => p.evaluate(([id, who, is, figures]) => window.T.shelf('sends', (s) => s.put({ id, who, is, file: id, figures }), true), [id, me, is, f.figures])
  const media = async (id) => { const m = (await ask('social/post', id)).media; if (m?.video) delete m.video.t; return m }
  const until = async (f, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await page.waitForTimeout(150) } return false }
  const there = (id, f) => until(async () => { const m = await media(id); return m?.state === 'ready' && m.video?.bytes === f.figures.bytes })
  const clean = (p, id) => until(async () => { const k = await kept(p, id); return k.row === null && k.file === null }, 8000)
  /** Bytes on their way wait here until they are let go. */
  const hold = async (p) => { let go, began; const free = new Promise((r) => (go = r)), on = new Promise((r) => (began = r)); await p.route('**/api/blob', async (r) => { began(); await free; await r.continue().catch(() => {}) }, { times: 1 }); return { go, on } }

  { // The server has it, the file went, and the page was closed before its row did.
    const id = await lapOf(); await made(page, id, old); await there(id, old); await clean(page, id)
    const url = (await media(id)).video.url
    await row(page, id, old)
    await page.evaluate(() => window.T.send.resume())
    await until(async () => (await kept(page, id)).row !== 'up')
    await page.waitForTimeout(500)
    const m = await media(id)
    ok('its row is left over and its file gone: the film on the server stays', m.state === 'ready' && m.video?.url === url, m)
    ok('and the row goes', await clean(page, id), await kept(page, id))
  }
  { // A new film while the old one goes up.
    const id = await lapOf(), h = await hold(page)
    await made(page, id, old); await h.on
    const p = Promise.all([say(page, id, { state: 'preparing' })])
    await page.waitForTimeout(300); h.go(); await p
    await made(page, id, fresh)
    ok('a new film while the old one goes up: the new one is there in the end', await there(id, fresh), [await media(id), await kept(page, id)])
    ok('and nothing is left here', await clean(page, id), await kept(page, id))
  }
  { // The same, and nobody hears that a new one is being made.
    const id = await lapOf(), h = await hold(page)
    await made(page, id, old); await h.on
    await page.route('**/api/social/*', (r) => r.abort())
    const said = say(page, id, { state: 'preparing' })
    await page.waitForTimeout(300); h.go(); ok('without a line no new film is begun', (await said) === 'unavailable')
    await page.unroute('**/api/social/*')
    ok('and the old one gets there', await there(id, old), [await media(id), await kept(page, id)])
  }
  { // The new one can't be made after all, and the old one had got there.
    const id = await lapOf(); await made(page, id, old); await there(id, old); await clean(page, id)
    await row(page, id, old, 'held')
    await say(page, id, { state: 'preparing' }); await say(page, id, { state: 'failed', line: 'The recording is another one.' })
    const m = await media(id)
    ok('a new film that comes to nothing takes none away', m.state === 'ready' && m.video?.bytes === old.figures.bytes, m)
  }
  { // Two tabs.
    const id = await lapOf(), two = await open(), h = await hold(page)
    await made(page, id, old); await h.on
    await say(two, id, { state: 'preparing' }); await made(two, id, fresh)
    await page.waitForTimeout(300); h.go()
    ok('a new film in another tab while this one sends the old', await there(id, fresh), [await media(id), await kept(page, id)])
    ok('and nothing of it is left', await clean(page, id), await kept(page, id))
    await two.close()
  }
  { // Tried again without a line.
    const id = await lapOf(); await write(page, id, old); await row(page, id, old, 'held')
    await page.route('**/api/social/*', (r) => r.abort())
    await page.evaluate((id) => window.T.send.again(id).catch(() => {}), id)
    await page.unroute('**/api/social/*')
    ok('tried again without a line: it goes as soon as there is one', await there(id, old), [await media(id), await kept(page, id)])
  }
  { // The session ran out: to nobody a private lap is not there.
    const id = await lapOf(); await write(page, id, old); await row(page, id, old)
    await ctx.clearCookies()
    await page.evaluate(() => window.T.send.resume())
    await page.waitForTimeout(1500)   // nothing is to come: its end
    ok('signed out meanwhile: the film of a private lap is kept', (await kept(page, id)).file === old.b.length, await kept(page, id))
    await signIn()
    if (!(await until(async () => (await kept(page, id)).row === null, 3000))) await page.evaluate(() => window.T.send.resume())
    ok('and goes up once its driver is back', await there(id, old), [await media(id), await kept(page, id)])
  }
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
