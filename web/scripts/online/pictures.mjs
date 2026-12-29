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
/** With no page of the app open: one that hears of another account begins itself anew, and what this walk asked in it was cut off; or it ended on the page of the driver before, who has laps and
 *  needs no such picture (SRV-105). */
const signIn = async (handle) => {
  const was = await page.evaluate(() => localStorage.getItem('pacer.online.who'))
  await page.goto('about:blank')
  const a = await page.context().request.post(`${BASE}/api/more/account/local`, { headers: { Origin: BASE }, data: { 0: handle } })
  if (!a.ok()) throw new Error(`${handle} is not signed in: ${a.status()} ${(await a.text()).slice(0, 200)}`)
  // The first page that opens takes itself for the last person's, hears who it is, and begins anew at the next change of page (seen.ts `begins`): beside this walk's own reload that was two at once, and red three
  // times on GitHub (SRV-94). So it is heard on a page of its own, and the next one knows from the start.
  await page.goto(`${BASE}/#/`)
  await page.waitForFunction((was) => { const is = localStorage.getItem('pacer.online.who'); return is && is !== was }, was, { timeout: 20_000 })
  await page.goto('about:blank')
}
await page.goto(`${BASE}/#/`)
const who = 'lift_n_coast', lap = (await ask('social/userLaps', who)).items[0], month = new Date().toISOString().slice(0, 7)
for (const [name, handle] of [['somebody new', `pic_${salt}`], ['a driver with laps', who]]) {
  await signIn(handle)
  const pages = ['#/', '#/me', '#/me?videos', '#/me?progress', '#/me?goals', '#/me?saved', '#/explore', '#/tracks', '#/records', `#/track/${lap.track.id}`, `#/user/${who}`, `#/lap/${lap.id}`, '#/watch', '#/compare', '#/activity', '#/clubs', '#/challenges', '#/duels', '#/reviews', '#/collections', '#/puzzle', '#/messages', `#/search?q=${encodeURIComponent(lap.track.name)}`, `#/recap/${month}`], was = errors.length
  // Until all has come that the page asks for, and nothing on it says that it still waits; then a key, at which it brings what it had put off (kit/soon.ts), and that too. By the clock, 2.2 s each, it was
  // 105 of this walk's 128 s, and on a slow machine a page was left before it had thrown (SRV-94).
  const never = []
  for (const h of pages) {
    await page.goto(`${BASE}/${h}`)
    await page.reload()
    const quiet = () => Promise.all([page.waitForLoadState('networkidle', { timeout: 20_000 }), page.waitForFunction(() => document.querySelector('main') && ![...document.querySelectorAll('main :is([aria-busy=true], .k-skel)')].some((e) => e.checkVisibility()), null, { timeout: 20_000 })])
    try { await quiet(); await page.keyboard.press('Shift'); await page.waitForTimeout(100); await quiet() } catch { never.push(h) }
    if (h === '#/me' && await page.locator('.fst-dusk').count()) await page.locator('.fst-dusk.on').waitFor({ timeout: 20_000 }).catch(() => never.push(`${h}, its picture`))
    await page.waitForTimeout(200)
  }
  ok(`${name}: each page comes to rest`, !never.length)
  if (never.length) console.log(`     not in 20 s: ${never.join(' ')}`)
  if (errors.length > was) console.log([...new Set(errors.slice(was))].map((e) => `     ${e}`).join('\n'))
  ok(`${name}: ${pages.length} pages, nothing thrown`, errors.length === was)
}
// Without a graphics chip the painter takes seconds: whether it comes is asked, how long it took is said. What draws it is a worker, and says in the console alone that it cannot (world/poster.ts): red twice on the
// 28th of December, and nobody knew why (SRV-94).
await signIn(`pic_${salt}`)
const said = [], from = Date.now(), after = () => `${((Date.now() - from) / 1000).toFixed(1)} s`
page.on('console', (m) => { if (/warning|error/.test(m.type()) && !/Permissions-Policy/.test(m.text())) said.push(`${after()} ${m.text().slice(0, 160)}`) })
page.on('requestfailed', (r) => r.failure()?.errorText === 'net::ERR_ABORTED' || said.push(`${after()} ${r.failure()?.errorText} ${r.url().split('/').pop().slice(0, 60)}`))
await page.goto(`${BASE}/#/me`)
const drawn = await page.locator('.fst-dusk.on').waitFor({ timeout: 45_000 }).then(() => true, () => false)
ok(`and somebody new has a picture at the head of their page${drawn ? ` (after ${after()})` : ''}`, drawn)
ok('and nothing was thrown by then', !errors.length)
if (!drawn) {
  console.log(`     its place is ${await page.locator('.fst-dusk').count() ? 'there, and empty' : 'not there'}; said: ${said.slice(0, 14).join(' · ') || 'nothing'}`)
  console.log(`     there stands: ${await page.evaluate(() => `${location.hash} ${document.querySelector('main')?.innerText.slice(0, 200).replace(/\s+/g, ' ')}`)}`)
}
await browser.close()
process.exit(bad ? 1 : 0)
