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
// Signed in with no page of the app open: one that hears of another account begins itself anew, and what this walk asked then went on beside that; it could end on the page of the driver before, who has laps and
// needs no such picture (SRV-105). Without a graphics chip the painter takes seconds: whether it comes is asked, how long it took is said.
await page.goto('about:blank')
await page.context().request.post(`${BASE}/api/more/account/local`, { headers: { Origin: BASE }, data: { 0: `pic_${salt}` } })
const from = Date.now(), painter = []
page.on('console', (m) => { if (m.text().includes('[world]')) painter.push(m.text().slice(0, 200)) })
await page.goto(`${BASE}/#/me`)
const there = await page.locator('.fst-dusk.on').waitFor({ timeout: 45_000 }).then(() => true, () => false)
ok(`and somebody new has a picture at the head of their page${there ? ` (after ${((Date.now() - from) / 1000).toFixed(1)} s)` : `; there stands: ${await page.evaluate(() => `${location.hash} ${document.querySelector('main')?.innerText.slice(0, 200).replace(/\s+/g, ' ')}; its picture: ${document.querySelector('.pf-cover')?.innerHTML.slice(0, 160)}`)}; the painter: ${painter.join(' | ') || 'says nothing'}`}`, there)
await browser.close()
process.exit(bad ? 1 : 0)
