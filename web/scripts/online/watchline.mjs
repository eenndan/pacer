// The line goes for ten seconds as one watches (SRV-94): node scripts/online/watchline.mjs [folder for pictures]; PACER_SERVER as in the others.
// Watch was made anew as the line came back, and began with its first lap again; or, with a film running, it never asked again what the lap is held against, until one swiped away and
// back. And where two laps were to be shown it said that there was nobody to compare with.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), shots = process.argv[2]
let bad = 0
const ok = (what, is, else_ = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : `: ${else_}`}`) }
const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(200)) if (await f().catch(() => false)) return true; return false }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...(process.env.PACER_PLAIN ? ['--disable-gpu', '--disable-software-rasterizer'] : []), '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1', '--autoplay-policy=no-user-gesture-required'] })
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), page = await ctx.newPage()
  let dead = false, cut = 0
  await ctx.route('**/api/**', (r) => { if (!dead) return r.continue(); cut++; return r.abort() })
  await page.goto(`${BASE}/#/watch`)
  await page.locator('.w-item').first().waitFor()
  const at = page.locator('.w-item:not([inert])'), id = () => at.getAttribute('data-id'), says = async () => (await at.innerText()).replace(/\s+/g, ' ')
  const down = async () => { const was = await id(); await page.keyboard.press('ArrowDown'); if (!(await until(async () => await id() !== was, 8000))) throw new Error('the next lap does not come'); await wait(600) }
  /** What stands there on a good line, a lap further on; and what does when the line went as one came to it. */
  await until(async () => /class record|your best/.test(await says()), 15_000)
  // A record is held against nothing, and with no film anywhere every other lap may be one (src/social/forYou.ts): to where the next is none.
  const next = page.locator('.w-item:not([inert]) + .w-item')
  for (let i = 0; i < 4; i++) { await next.locator('.w-time').waitFor({ state: 'attached' }); if (!(await next.locator('.k-rank.record').count())) break; await down() }
  const first = await id()
  dead = true
  await down()
  const second = await id()
  await until(async () => cut > 0, 5000); await wait(10_000)
  if (shots) await page.screenshot({ path: `${shots}/gone.png` })
  ok('without a line the lap does not say what it is held against', !/class record|your best/.test(await says()), await says())
  dead = false
  ok('the lap says what it is held against, once the line is back', await until(async () => await id() === second && /class record|your best/.test(await says()), 25_000), `${await id()} (begun with ${first}, then ${second}): ${(await says()).slice(0, 200)}`)
  ok('and one is where one was', await id() === second, `at ${await id()}, not ${second}`)
  // Two laps side by side come after each fifth, and are asked for from the lap before on.
  if (!(await until(async () => await page.locator('.w-item').count() > 1 && await page.locator('.w-item[inert]').last().getAttribute('data-id') !== second, 15_000))) throw new Error('the list is not there again')
  await wait(1500)
  dead = true
  for (let i = 0; i < 6 && !(await id()).startsWith('two '); i++) await down()
  const two = await id()
  if (!two.startsWith('two ')) throw new Error(`no two laps after five: ${two}`)
  ok('two laps are not there without a line', !(await at.locator('a[href*="/compare"]').count()), await says())
  let lied = false
  for (let i = 0; i < 20; i++) { lied ||= /Nobody to compare/.test(await says()); await wait(500) }
  ok('without a line it does not say that there is nobody to compare with', !lied, await says())
  dead = false
  ok('and they are there once the line is back', await until(async () => await id() === two && !/Nobody to compare/.test(await says()) && await at.locator('.w-load').count() === 0, 25_000), (await says()).slice(0, 200))
  await ctx.close()
  // The one file that lays laps over each other does not come for eight seconds, and all else does: nothing says that the line was gone, and the page is not made anew.
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), p = await other.newPage()
  let lost = 0
  const back = Date.now() + 8000
  await other.route(/\/compare\.worker-/, (q) => (Date.now() < back ? (lost++, q.abort()) : q.continue()))
  await p.goto(`${BASE}/#/watch`)
  ok('a lap whose worker did not come says it all the same', await until(async () => /class record|your best/.test(await p.locator('.w-item:not([inert])').innerText()), 25_000) && lost > 0, `${lost} asked: ${(await p.locator('.w-item:not([inert])').innerText()).replace(/\s+/g, ' ').slice(0, 200)}`)
} catch (e) { ok('stopped', false, e.message.replace(/\s+/g, ' ').slice(0, 300)) } finally { await browser.close() }
process.exit(bad ? 1 : 0)
