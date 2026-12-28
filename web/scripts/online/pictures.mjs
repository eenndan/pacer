// A lap without its line gets no picture and breaks the page that asks for one (SRV-12): the pages that show laps, opened by somebody new and by a driver with laps,
// with nothing thrown. Best on a new store (`npm run dev -- --fresh`), where the newest laps are the sample's: only those have a picture drawn. PACER_SERVER=http://localhost:8787 node scripts/online/pictures.mjs
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', salt = Math.random().toString(36).slice(2, 8)
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), errors = []
page.on('pageerror', (e) => errors.push(`${new URL(page.url()).hash} ${e.stack}`.split('\n').slice(0, 5).join(' ')))
const ask = (path, ...args) => page.evaluate(async ([p, a]) => (await (await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json()).value, [path, args])
await page.goto(`${BASE}/#/`)
const who = 'lift_n_coast', lap = (await ask('social/userLaps', who)).items[0], month = new Date().toISOString().slice(0, 7)
for (const [name, handle] of [['somebody new', `pic_${salt}`], ['a driver with laps', who]]) {
  await ask('more/account/local', handle)
  const pages = ['#/', '#/me', '#/me?videos', '#/me?progress', '#/me?goals', '#/me?saved', '#/explore', '#/tracks', '#/records', `#/track/${lap.track.id}`, `#/user/${who}`, `#/lap/${lap.id}`, '#/watch', '#/compare', '#/activity', '#/clubs', '#/challenges', '#/duels', '#/reviews', '#/collections', '#/puzzle', '#/messages', `#/search?q=${encodeURIComponent(lap.track.name)}`, `#/recap/${month}`], was = errors.length
  for (const h of pages) { await page.goto(`${BASE}/${h}`); await page.reload(); await page.waitForTimeout(h === '#/me' ? 5000 : 2200) }
  if (errors.length > was) console.log([...new Set(errors.slice(was))].map((e) => `     ${e}`).join('\n'))
  ok(`${name}: ${pages.length} pages, nothing thrown`, errors.length === was)
}
await page.goto(`${BASE}/#/`)
await ask('more/account/local', `pic_${salt}`)
// What draws it is a worker, and says in the console alone that it cannot (world/poster.ts): red twice on the 28th of December, and nobody knew why (SRV-94).
const said = [], from = Date.now()
page.on('console', (m) => { if (/warning|error/.test(m.type()) && !/Permissions-Policy/.test(m.text())) said.push(`${((Date.now() - from) / 1000).toFixed(1)} s ${m.text().slice(0, 160)}`) })
page.on('requestfailed', (r) => r.failure()?.errorText === 'net::ERR_ABORTED' || said.push(`${((Date.now() - from) / 1000).toFixed(1)} s ${r.failure()?.errorText} ${r.url().split('/').pop().slice(0, 60)}`))
await page.goto(`${BASE}/#/me`); await page.reload()
const drawn = await page.locator('.fst-dusk.on').waitFor({ timeout: 15000 }).then(() => true, () => false)
ok('and somebody new has a picture at the head of their page', drawn)
if (!drawn) {
  console.log(`     its place is ${await page.locator('.fst-dusk').count() ? 'there, and empty' : 'not there'}; said: ${said.slice(0, 8).join(' · ') || 'nothing'}`)
  console.log(`     ${await page.locator('.fst-dusk.on').waitFor({ timeout: 20000 }).then(() => `it came after ${((Date.now() - from) / 1000).toFixed(1)} s`, () => 'nor did it come in 20 s more')}; ${said.slice(8, 14).join(' · ')}`)
}
await browser.close()
process.exit(bad ? 1 : 0)
