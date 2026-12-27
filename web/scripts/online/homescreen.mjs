// Pacer put on a phone's home screen (SRV-105): a window of its own (display-mode: standalone) on a profile that stays, behind a line that can be cut. PACER_SERVER=http://localhost:8787 node scripts/online/homescreen.mjs
// The phone closes it and opens it again without a line; a link from a chat, a recording and a new version come to it. What only a phone can show is in web/docs/HOME-SCREEN.md.
import { chromium } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', salt = Math.random().toString(36).slice(2, 8), dir = mkdtempSync(join(tmpdir(), 'pacer-home-')), wait = (ms) => new Promise((f) => setTimeout(f, ms))
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
/** The line: a door before the server, at one address for the whole walk. */
const open = new Set(), door = createServer((a) => { const b = connect(new URL(BASE).port || 80, '127.0.0.1'); for (const [x, y] of [[a, b], [b, a]]) { open.add(x); x.on('error', () => y.destroy()); x.on('close', () => { open.delete(x); y.destroy() }); x.pipe(y) } })
const up = (port = 0) => new Promise((f) => door.listen(port, '127.0.0.1', f)), cut = () => new Promise((f) => { door.close(f); for (const x of open) x.destroy() })
await up()
const HERE = `http://localhost:${door.address().port}`, port = door.address().port
/** Tapped on the home screen. What the system hands over goes to `window.launchQueue`, which only a system fills: here this walk does. */
async function tap(at = '/') {
  const ctx = await chromium.launchPersistentContext(dir, { channel: 'chrome', headless: true, viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'en-GB', args: [`--app=${HERE}${at}`, ...(process.env.PACER_PLAIN ? ['--disable-gpu', '--disable-software-rasterizer'] : []), '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
  await ctx.addInitScript(() => Object.defineProperty(window, 'launchQueue', { value: { setConsumer: (f) => { window.__launch = f } } }))
  const page = ctx.pages()[0] ?? await ctx.waitForEvent('page')
  page.setDefaultTimeout(30_000)
  return { ctx, page, at: () => page.url().split('#')[1] ?? '' }
}
const ask = (page, path, ...args) => page.evaluate(async ([p, a]) => (await (await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json()).value, [path, args])
/** Until `fn` says yes in the page; what is awaited there too, which `waitForFunction` takes for a yes at once. */
const until = async (page, fn, arg, ms = 60_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await page.evaluate(fn, arg).catch(() => false)) return true; return false }
const there = (page) => until(page, () => { const m = document.querySelector('main'); return !!m?.checkVisibility() && m.innerText.trim().length > 60 && !m.querySelector('[aria-busy=true]') })
const launch = async (page, o) => { await until(page, () => !!window.__launch); await page.evaluate((x) => window.__launch(x), o) }
/** Put away, and taken up again after `min` minutes. */
const hide = (page, on, min = 0) => page.evaluate(([h, m]) => { const now = window.__now ??= Date.now; Date.now = () => now() + m * 60_000; Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')) }, [on, min])
const newVersion = (page) => page.evaluate(() => { window.__same = true; for (let i = 0; i < 2; i++) navigator.serviceWorker.dispatchEvent(new Event('controllerchange')) })
try {
  let app = await tap('/#/')
  ok('it is a window of its own', await app.page.evaluate(() => matchMedia('(display-mode: standalone)').matches))
  await ask(app.page, 'more/account/local', `home_${salt}`)
  await app.page.reload(); await there(app.page)
  ok('all of it is kept on the device', await until(app.page, async () => { const r = await navigator.serviceWorker.getRegistration(); return r?.active?.state === 'activated' && !!navigator.serviceWorker.controller && !r.installing }, null, 120_000))
  const [a, b] = (await ask(app.page, 'social/feed')).items.map((p) => p.id)
  await app.page.goto(`${HERE}/#/lap/${a}`); await app.page.reload(); await there(app.page); await wait(1500)
  await app.page.evaluate(() => scrollTo(0, 500)); await wait(300)
  await hide(app.page, true)
  await app.ctx.close()
  await cut()

  // The phone closed it, and there is no line. Twice: closed again before it was there, it still knows the place.
  app = await tap()
  await app.page.goto('about:blank'); await app.page.goto(`${HERE}/`, { waitUntil: 'commit' })
  const came = await there(app.page), ms = Math.round(await app.page.evaluate(() => performance.now()))
  // Two seconds on a phone (1.2 here, 1.6 with a processor four times slower); GitHub's machine has more. It was 7 for a question of no weight.
  ok(`without a line it is there in ${ms} ms`, came && ms < 4500)
  ok(`on the page one left (${app.at()})`, app.at() === `/lap/${a}`)
  ok('at the place where one was', await until(app.page, () => Math.abs(scrollY - 500) < 9, null, 6000))
  ok('and it says that it may be old', await until(app.page, () => /may be old/.test(document.querySelector('.off-line')?.textContent ?? ''), null, 5000))
  await app.page.goBack(); await wait(800)
  ok('Back is Home, not the end of it', app.at() === '/')
  await up(port)
  // Written from an address that is no page of the app: one that is left notes itself.
  for (const [h, is, what] of [[11, true, 'the same evening it still does'], [13, false, 'the next day it opens at Home']]) {
    await app.page.goto(`${HERE}/manifest.webmanifest`)
    await app.page.evaluate((h) => localStorage.setItem('pacer.left', JSON.stringify({ h: '#/clubs', y: 0, at: Date.now() - h * 36e5 })), h)
    await app.page.goto(`${HERE}/`); await there(app.page)
    ok(what, (app.at() === '/clubs') === is)
  }
  await app.page.goto(`${HERE}/#/compare/open-3/open-5`); await wait(500); await hide(app.page, true)
  ok('two laps of a recording that was open are not gone back to', !(await app.page.evaluate(() => localStorage.getItem('pacer.left'))).includes('open-3'))

  // A link in a chat, with the window open.
  await app.page.goto(`${HERE}/#/clubs`); await app.page.reload(); await there(app.page)
  await launch(app.page, { targetURL: `${HERE}/#/lap/${b}` }); await wait(600)
  ok('a link from a chat opens in it', app.at() === `/lap/${b}`)
  await app.page.goBack(); await wait(600)
  ok('and Back leads to where one was', app.at() === '/clubs')
  await app.page.goto(`${HERE}/#/club/new`)
  const name = app.page.locator('main input:visible').first()
  await name.fill('Half a club')
  await launch(app.page, { targetURL: `${HERE}/#/lap/${b}` })
  const go = app.page.getByRole('button', { name: 'Go to it' })
  await go.waitFor({ timeout: 5000 }).catch(() => {})
  ok('what is being written is not left for a link: it waits', app.at() === '/club/new' && await name.inputValue().catch(() => '') === 'Half a club' && await go.isVisible())
  await go.click().catch(() => {}); await wait(500)
  ok('and is gone to when one says so', app.at() === `/lap/${b}`)

  // A new version, on coming back after a while.
  await app.page.goto(`${HERE}/#/lap/${a}`); await app.page.reload(); await there(app.page); await wait(1500)
  await app.page.evaluate(() => scrollTo(0, 500)); await wait(300)
  await newVersion(app.page); await hide(app.page, true); await hide(app.page, false, 6).catch(() => {})
  ok('a new version comes', await until(app.page, () => !window.__same, null, 10_000))
  await there(app.page)
  ok('and one reads on where one was', app.at() === `/lap/${a}` && await until(app.page, () => Math.abs(scrollY - 500) < 9, null, 6000))
  await app.page.goto(`${HERE}/#/club/new`); await name.fill('Half a club')
  await newVersion(app.page); await hide(app.page, true); await hide(app.page, false, 6).catch(() => {}); await wait(1500)
  ok('never over what is being written', await app.page.evaluate(() => !!window.__same) && await name.inputValue() === 'Half a club')

  // A recording opened with it (a computer's "Open with"). No phone's browser hands one over, and the share menu is not asked for one (DECISIONS WEB-127.10).
  await app.page.goto(`${HERE}/#/clubs`); await app.page.reload(); await until(app.page, () => !!window.__launch)
  await app.page.evaluate(async () => { const h = await (await navigator.storage.getDirectory()).getFileHandle('GX010042.MP4', { create: true }), w = await h.createWritable(); await w.write(new Uint8Array(4096)); await w.close(); window.__launch({ files: [h] }) })
  ok('a recording handed to it begins to be read, by its name', await until(app.page, () => location.hash === '#/analyse' && document.body.innerText.includes('GX010042'), null, 20_000))
  ok('nothing is promised in the share menu', !(await app.page.evaluate(async () => (await fetch('manifest.webmanifest')).text())).includes('share_target'))
  await app.ctx.close()
} catch (e) { bad++; console.log(`FAIL ${e.message.split('\n').slice(0, 6).join(' | ')}`) }
await cut().catch(() => {})
rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
console.log(bad ? `${bad} failed` : 'all is well')
process.exit(bad ? 1 : 0)
