// A lap without its line gets no picture and breaks the page that asks for one (SRV-12): the pages that show laps, opened by somebody new and by a driver with laps,
// with nothing thrown. PACER_SERVER=http://localhost:8787 node scripts/online/pictures.mjs
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', salt = Math.random().toString(36).slice(2, 8)
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), errors = []
page.on('pageerror', (e) => errors.push(`${new URL(page.url()).hash} ${e.stack}`.split('\n').slice(0, 5).join(' ')))
const ask = (path, ...args) => page.evaluate(async ([p, a]) => (await (await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json()).value, [path, args])
await page.goto(`${BASE}/#/`)
const lap = (await ask('social/feed')).items.find((p) => /^s\d+$/.test(p.id)), who = lap.author.handle, month = new Date().toISOString().slice(0, 7)
for (const [name, handle] of [['somebody new', `pic_${salt}`], ['a driver with laps', who]]) {
  await ask('more/account/local', handle)
  const pages = ['#/', '#/me', '#/me?videos', '#/me?progress', '#/me?goals', '#/me?saved', '#/explore', '#/tracks', '#/records', `#/track/${lap.track.id}`, `#/user/${who}`, `#/lap/${lap.id}`, '#/watch', '#/compare', '#/activity', '#/clubs', '#/challenges', '#/duels', '#/reviews', '#/collections', '#/puzzle', '#/messages', `#/search?q=${encodeURIComponent(lap.track.name)}`, `#/recap/${month}`], was = errors.length
  for (const h of pages) { await page.goto(`${BASE}/${h}`); await page.reload(); await page.waitForTimeout(h === '#/me' ? 5000 : 2200) }
  if (errors.length > was) console.log([...new Set(errors.slice(was))].map((e) => `     ${e}`).join('\n'))
  ok(`${name}: ${pages.length} pages, nothing thrown`, errors.length === was)
}
await page.goto(`${BASE}/#/`)
await ask('more/account/local', `pic_${salt}`)
await page.goto(`${BASE}/#/me`); await page.reload()
ok('and somebody new has a picture at the head of their page', await page.locator('.fst-dusk.on').waitFor({ timeout: 15000 }).then(() => true, () => false))
await browser.close()
process.exit(bad ? 1 : 0)
