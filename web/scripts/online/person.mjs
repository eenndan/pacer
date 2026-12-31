// "Are you a person?" before a code (SRV-98), walked in the online build against a stand-in for Cloudflare's Turnstile: node scripts/online/person.mjs [folder for pictures]. A server and a state of its own.
import { chromium } from 'playwright'
import { own } from '../../../server/scripts/own.mjs'
import { TURNSTILE, standin } from '../../../server/scripts/standin.mjs'

const shots = process.argv[2], it = await standin(), { port, start, end, log } = await own(), BASE = `http://localhost:${port}`
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome' })
try {
  await start({ STAGE: 'local', mail: false, ...TURNSTILE(it) })
  for (const [width, height, theme] of [[390, 844, 'dark'], [390, 844, 'light'], [1440, 900, 'dark'], [1440, 900, 'light']]) {
    const name = `${width}-${theme}`, to = `person_${name}@example.test`, says = [], context = await browser.newContext({ viewport: { width, height }, extraHTTPHeaders: { 'CF-Connecting-IP': `203.0.${width % 250}.${theme.length}` } }), shot = async (p, n) => { if (shots) { await p.waitForTimeout(450); await p.screenshot({ path: `${shots}/${n}-${name}.png` }) } }
    context.on('console', (m) => { if (/Content Security|Embedder|blocked/i.test(m.text())) says.push(m.text()) })
    await context.addInitScript((t) => localStorage.setItem('pacer.theme', t), theme)
    const page = await context.newPage(), sheet = page.locator('dialog.k-sheet')
    page.setDefaultTimeout(15_000)
    await page.goto(`${BASE}/#/me`)
    await page.getByLabel('E-mail').fill(to)
    await page.keyboard.press('Enter')
    await sheet.getByText('Are you a person?').waitFor()
    await shot(page, 'person')
    await sheet.getByRole('button', { name: 'Close' }).click()
    await page.getByText('No code was sent.').waitFor()
    await page.getByRole('button', { name: 'Send me a code' }).click()
    const [small] = await Promise.all([context.waitForEvent('page'), sheet.getByRole('button', { name: 'Continue' }).click()])
    const press = small.frameLocator('iframe').getByRole('button')
    await press.waitFor()
    // Pressed before it is drawn, a frame of another host does not get the click: Chrome gives it to the page round it (a tenth of the runs on GitHub, and nobody sees the button by then).
    for (const f of [small.frames()[1], small]) await f.evaluate(() => new Promise((yes) => requestAnimationFrame(() => requestAnimationFrame(yes))))
    await shot(small, 'small')
    // Another site's script in it could ask nothing of us, nor send anything away.
    // (The theme is this walk's: it is laid into every window.)
    ok(`${name}: it is at a host of its own, where nothing of the page's is kept`, new URL(small.url()).hostname === 'check.localhost' && await small.evaluate(async () => !Object.keys(localStorage).filter((k) => k !== 'pacer.theme').length && !(await caches.keys()).length && !(await indexedDB.databases()).length && !window.opener))
    const asks = await small.evaluate(async (away) => Promise.all(['/', away].map((u) => fetch(u, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } }).then(() => 'went', () => 'kept'))), `${it.url}/frame`).then((r) => r.join(), String)
    const gone = small.waitForEvent('close', { timeout: 5000 }).then(() => true, () => false)
    await press.click()
    await page.getByLabel('The six digits').waitFor()
    ok(`${name}: closed, no code; shown, the code is there, and the small window goes by itself`, await gone)
    ok(`${name}: what runs in the small window reaches nothing`, asks === 'kept,kept')
    ok(`${name}: the page is as shut off as before`, await page.evaluate(() => crossOriginIsolated) && !says.filter((s) => !/connect-src|Fetch API/.test(s)).length)
    await page.getByRole('button', { name: 'Fill in' }).click()
    await page.getByLabel('Name', { exact: true }).waitFor()
    await context.close()
  }
  // Where it does not come, that is said.
  const c = await browser.newContext(), p = await c.newPage()
  await p.route('**/turnstile/**', (r) => r.abort())
  await p.goto(`http://check.localhost:${port}/#x`)
  await p.getByText("It didn't work.").waitFor({ timeout: 3000 })
  ok('a script that does not come is said', true)
  ok('and asked of Cloudflare once each', it.asked.length === 4)
} catch (e) { bad++; console.log(e.stack, log().slice(-500)) } finally { await browser.close(); it.close(); await end() }
process.exit(bad ? 1 : 0)
