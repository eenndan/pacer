// Signing out (SRV-98), walked in the online build: where people look for it, and said when it is done: PACER_SERVER=... node scripts/online/signout.mjs [folder for pictures]
import { chromium } from 'playwright'
import { as } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', shots = process.argv[2], run = Date.now().toString(36).slice(-5), browser = await chromium.launch({ channel: 'chrome' })
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
for (const [width, height, theme] of [[390, 844, 'dark'], [390, 844, 'light'], [1440, 900, 'dark'], [1440, 900, 'light']]) {
  const who = await as(`so_${theme}${width}_${run}`), c = await browser.newContext({ viewport: { width, height } }), [name, value] = who.cookie().split('=')
  await c.addCookies([{ name, value, url: BASE }])
  const p = await c.newPage(), n = `${width}-${theme}`, shot = async (x) => { if (shots) { await p.evaluate((t) => { document.documentElement.dataset.theme = t }, theme); await p.waitForTimeout(400); await p.screenshot({ path: `${shots}/${x}-${n}.png` }) } }
  await p.goto(`${BASE}/#/me?privacy`)
  const out = p.getByRole('button', { name: /^Sign out Your laps/ })
  await out.waitFor()
  await p.evaluate(() => scrollTo(0, 0))
  ok(`${n}: Settings has it in sight as they open`, await out.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight - 60 }))
  await shot('out')
  await p.getByRole('button', { name: /^Who can message me/ }).click()
  ok(`${n}: who can message says that others ask`, await p.getByText('A new conversation with anybody else waits as a request').isVisible())
  await shot('write')
  await p.keyboard.press('Escape'); await p.waitForTimeout(400)
  await out.click()
  await p.getByText('You are signed out').waitFor({ timeout: 8000 })
  ok(`${n}: and says so when it is done`, (await p.evaluate(async () => (await (await fetch('/api/social/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).value)) === null)
  await shot('done')
  await c.close()
}
await browser.close()
process.exit(bad ? 1 : 0)
