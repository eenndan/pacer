import { chromium } from 'playwright'
const BASE = process.env.AT, out = process.argv[2]
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1', '--autoplay-policy=no-user-gesture-required'] })
for (const [n, w, h] of [['390', 390, 844], ['1440', 1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage(); p.setDefaultTimeout(60000)
  p.on('pageerror', (e) => console.log('ERR', n, String(e.stack).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error') console.log('console', n, m.text().slice(0, 200)) })
  const step = async (name, f, full = false) => { try { await f(); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${name}-${n}.png`, fullPage: full }) } catch (e) { console.log('FAIL', name, n, String(e).slice(0, 300)); await p.screenshot({ path: `${out}/${name}-${n}-fail.png` }) } }
  await step('days', async () => { await p.goto(`${BASE}/#/days`); await p.locator('.dy-card').first().waitFor() }, true)
  await step('sample', async () => { await p.locator('.dy-card a').first().click(); await p.locator('.dy-kings li').first().waitFor() }, true)
  await step('film', async () => { await p.locator('.dy-four').click(); await p.locator('.cs-stage').waitFor(); await p.waitForTimeout(5000); await p.locator('.cs-stage').scrollIntoViewIfNeeded() })
  await step('picture', async () => { await p.getByRole('button', { name: /picture/i }).first().click(); await p.locator('.du-pic canvas').waitFor() })
  await ctx.close()
}
await browser.close()
