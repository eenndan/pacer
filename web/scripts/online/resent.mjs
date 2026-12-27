// A film sent again for a lap of which only a small version is left (SRV-84), on a line that breaks as the server is told of it: PACER_SERVER=http://localhost:8787 node scripts/online/resent.mjs
// The lap says 'ready' all the while, by what is left. Taken for the new film's word, the page let go of its only file, and the film was never sent.
import { chromium } from 'playwright'
import { mp4 } from '../../../server/scripts/files.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', salt = Math.random().toString(36).slice(2, 7)
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${more}`}`) }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  // Without the worker that keeps the pages: a line it opens is not one that can be cut here.
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage()
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => { const a = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(); if (a.error) throw new Error(`${path}: ${a.error.message}`); return a.value }, [path, args])
  const put = (b) => page.evaluate(async (b) => ({ $blob: (await (await fetch('/api/blob', { method: 'PUT', body: new Uint8Array(b) })).json()).value.key }), [...b])
  // Laid out on a page of the same address without the app: where that took more than three seconds, the app sent the film itself before anybody looked (SRV-94).
  await page.goto(`${BASE}/manifest.webmanifest`)
  await ask('more/account/local', `resent_${salt}`)
  const { trace, lapTimeS } = await ask('social/post', 's1'), me = (await ask('social/me')).id, durationS = lapTimeS + 0.5
  delete trace.openMs
  const lap = await ask('social/share', { track: { name: `Resent ${salt}` }, lapTimeS, trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'private' })
  const film = (w, h) => { const b = mp4({ w, h, s: durationS }); return { b, figures: { bytes: b.length, width: w, height: h, durationS, fps: 30, t: trace.t } } }, left = film(320, 180), whole = film(640, 360)
  // Another length than what is left has: that is how the page knows its own.
  whole.b = new Uint8Array([...whole.b, 0, 0, 0, 16, ...[...'free'].map((c) => c.charCodeAt(0)), ...Array(8).fill(0)]); whole.figures.bytes = whole.b.length
  const was = (await ask('social/setMedia', lap.id, { state: 'ready', video: await put(left.b), ...left.figures })).media.video.url
  await db(`UPDATE films SET less = 'small' WHERE lap_id = '${lap.id}'`)
  // As the page writes it down (online/send.ts) once the film is made.
  await page.evaluate(async ([id, who, bytes, figures]) => {
    const to = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })).getFileHandle(`${id}.mp4`, { create: true })).createWritable()
    await to.write(new Uint8Array(bytes)); await to.close()
    const d = await new Promise((yes, no) => { const q = indexedDB.open('pacer-online', 1); q.onupgradeneeded = () => { for (const s of ['sends', 'answers']) q.result.createObjectStore(s, { keyPath: 'id' }) }; q.onsuccess = () => yes(q.result); q.onerror = () => no(q.error) })
    await new Promise((yes, no) => { const t = d.transaction('sends', 'readwrite'); t.objectStore('sends').put({ id, who, is: 'up', file: id, figures }); t.oncomplete = yes; t.onerror = () => no(t.error) })
    d.close()
  }, [lap.id, me, [...whole.b], whole.figures])
  let cut = 0
  await page.route('**/api/social/setMedia', (r) => (cut++ ? r.continue() : r.abort()))
  // What the page did, for when it fails.
  const did = [], t0 = Date.now(), note = (what) => did.push(`${Date.now() - t0} ${what}`), short = (r) => r.url().slice(BASE.length)
  page.on('request', (r) => { if (r.isNavigationRequest() || /setMedia|blob|manifest|\/post$/.test(r.url())) note(`${r.isNavigationRequest() ? 'loads' : 'asks'} ${short(r)}`) })
  page.on('response', (r) => { if (/setMedia|blob/.test(r.url()) || r.status() > 399) note(`${r.status()} ${short(r)}`) })
  page.on('requestfailed', (r) => note(`failed ${short(r)} ${r.failure()?.errorText}`)); page.on('console', (m) => { if (m.type() !== 'log') note(m.text().slice(0, 200)) }); page.on('pageerror', (e) => note(e.message))
  const heard = page.waitForResponse((r) => r.url().endsWith('/api/social/setMedia'), { timeout: 60_000 }).then((r) => r.finished())
  await page.goto(BASE)
  const now = async () => (await ask('social/post', lap.id)).media.video
  for (let i = 0; i < 40 && (await now()).url === was; i++) await page.waitForTimeout(500)
  const is = await now()
  ok(`the line broke, and the film was sent again (${cut} times)`, cut === 2 && is.url !== was && is.bytes === whole.figures.bytes)
  // From the moment the page has heard it: the server has the film before its answer is here, and on a slow machine half a second before (SRV-94).
  const answered = await heard.then(() => true, () => false)
  if (!answered) ok('the page hears that it is there', false, `\n        ${did.slice(-40).join('\n        ')}`)
  const kept = () => page.evaluate(async (id) => (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).getFileHandle(`${id}.mp4`).then(() => true, () => false), lap.id), from = Date.now()
  while (await kept() && Date.now() - from < 10_000) await page.waitForTimeout(50)
  ok('then the page lets go of its file', !(await kept()), `(still there ${Date.now() - from} ms after the answer)\n        ${did.slice(-40).join('\n        ')}`)
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
