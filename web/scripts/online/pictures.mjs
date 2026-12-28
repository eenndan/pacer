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
// What draws it is a worker, without a graphics chip a second and more for each: here two seconds in all, and 15.9 on GitHub's machine beside another walk, where 15 were allowed (SRV-94). How fast is the
// machine's affair; that it goes on is not. So no 15 s without a sign from it: the page asks for a picture, or one is done. It says in the console alone that it cannot draw (world/poster.ts).
const said = []
page.on('console', (m) => { if (/warning|error/.test(m.type()) && !/Permissions-Policy/.test(m.text())) said.push(m.text().slice(0, 160)) })
page.on('requestfailed', (r) => r.failure()?.errorText === 'net::ERR_ABORTED' || said.push(`${r.failure()?.errorText} ${r.url().split('/').pop().slice(0, 60)}`))
await page.addInitScript(() => {
  const post = Worker.prototype.postMessage, sign = (what) => window.SIGNS.push([Math.round(performance.now()), what]), heard = new WeakSet()
  window.SIGNS = []
  Worker.prototype.postMessage = function (d, ...x) {
    if (d?.key && d.cam) {
      sign(`asked for ${d.w} x ${d.h}`)
      if (!heard.has(this)) { heard.add(this); this.addEventListener('message', (e) => sign(e.data?.blob ? 'one is done' : `none: ${e.data?.line}`)) }
    }
    return post.call(this, d, ...x)
  }
})
await page.goto(`${BASE}/#/me`); await page.reload()
let there = false, still = 0
for (; !there && still < 15_000; await page.waitForTimeout(200)) [there, still] = await page.evaluate(() => [!!document.querySelector('.fst-dusk.on'), performance.now() - (window.SIGNS.at(-1)?.[0] ?? 0)])
const signs = (await page.evaluate(() => window.SIGNS)).map(([ms, what]) => `${(ms / 1000).toFixed(1)} s ${what}`).join(', ')
ok('and somebody new has a picture at the head of their page', there)
console.log(`     ${there ? '' : `its place is ${await page.locator('.fst-dusk').count() ? 'there, and empty' : 'not there'}; the page said: ${said.slice(0, 8).join(' · ') || 'nothing'}; `}the painter: ${signs || 'was asked for nothing'}`)
await browser.close()
process.exit(bad ? 1 : 0)
