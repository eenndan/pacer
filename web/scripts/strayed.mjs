// By hand (SRV-78): two level laps of a recording whose GPS wandered, with real clicks and films that are read: the line to a lap that was quicker in a corner, and what that lap says once it is there.
//   <pixi python> scripts/make_line_film.py <dir> --laps 24 --chapters 1 --drift 4 --habit 4   (every third lap, from the second, is without the habit)
//   node scripts/strayed.mjs <address of the page> <dir> <folder for pictures> [lap,lap ...]
import { readdirSync } from 'node:fs'
import { chromium } from 'playwright'

const [BASE, dir, shots, ...pairs] = process.argv.slice(2)
if (!shots) { console.error('usage: node scripts/strayed.mjs <address> <recording> <folder for pictures> [lap,lap ...]'); process.exit(2) }
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] }), errors = []
const phone = !!process.env.PHONE, page = await (await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 } })).newPage()
page.setDefaultTimeout(60_000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error' || /^\[(compare|films)\]/.test(m.text())) errors.push(m.text().slice(0, 200)) })
await page.goto(`${BASE}/#/analyse`)
await page.locator('input[type=file]').first().setInputFiles(readdirSync(dir).filter((f) => f.endsWith('.MP4')).map((f) => `${dir}/${f}`))
await page.getByRole('button', { name: 'Open analysis' }).click()
const line = page.getByRole('button', { name: /quicker in C\d+ than Lap/ }), main = page.getByRole('main')
let said = 0
for (const [a, b] of (pairs.length ? pairs : ['3,4', '6,7', '9,10', '12,13', '15,16', '18,19']).map((p) => p.split(','))) {
  const t = performance.now(), after = () => `${((performance.now() - t) / 1000).toFixed(0)} s`
  await page.evaluate((h) => { location.hash = h }, `#/compare/open-${a}/open-${b}`)
  // Until it is there, or no film has been read for a while.
  for (let calm = 0; calm < 12 && !(await line.count()) && performance.now() - t < 300_000; calm++) { await page.waitForTimeout(1000); if (await page.getByText(/films are being (matched|read)/).count()) calm = 0 }
  if (!(await line.count())) { console.log(`     laps ${a} and ${b}: no line after ${after()}; ${(await main.innerText()).replace(/\s+/g, ' ').slice(0, 260)}`); continue }
  const says = (await line.innerText()).replace(/\s+/g, ' '), [, lap, s, corner] = /Lap (\d+) was ([\d.]+) s quicker in C(\d+)/.exec(says)
  console.log(`     laps ${a} and ${b}: "${says}", ${after()}`)
  said++
  await line.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${shots}/${a}-${b}-line${phone ? '-390' : ''}.png` })
  await line.click()
  await page.waitForURL(new RegExp(`open-${lap}/open-${b}`))
  const tried = page.locator('.ti').filter({ hasText: `C${corner}` })
  await tried.first().waitFor()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${shots}/${a}-${b}-there${phone ? '-390' : ''}.png` })
  const there = Number(/\+(\d+\.\d+)/.exec(await tried.first().innerText())?.[1])
  ok(`the line says ${s} s in C${corner}, the page then +${there}`, Math.abs(there - Number(s)) <= 0.051)
}
ok(`a line beside ${said} pairs`, said > 0)
ok(`no errors${errors.length ? `: ${[...new Set(errors)].join(' | ')}` : ''}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
