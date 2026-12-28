// A first recording and the next one, five days later, on a phone (SRV-100): node ../server/scripts/dev.mjs --port 8840 --state <folder>, then
// PACER_SERVER=http://localhost:8840 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/nextdrive.mjs [folder for pictures]
// What to do is said and kept with one press, Home shows it, the recording opens again without its file, and the next one says what became of it. Two made-up recordings of one
// driver, who is too slow in corner 4 on all laps but one, and then on none. Half a minute.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8840', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), root = new URL('../../..', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'pacer-nextdrive-'))
const PY = `import sys, datetime as dt
sys.path.insert(0, sys.argv[1])
from studio.dev import synth_gopro as sg
now = dt.datetime.now(dt.UTC).replace(microsecond=0)
for name, seed, days, slow in (('first', 41, -1, 1), ('second', 77, 4, 0)):
    sg.START_UTC = now + dt.timedelta(days=days)
    sg.RECORDING_NUMBER = 300 + seed
    h = sg.Habit(cid=4, grip=.80, brake=.62, clean_laps=(5,)) if slow else None
    print(sg.generate(sys.argv[2] + '/' + name, seed=seed, laps=8, chapters=1, ffmpeg=sys.argv[3] or None, habit=h).paths[0])`
let bad = 0, n = 0, asked = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !saw ? '' : `: ${saw}`}`) }, errors = []
const [first, second] = execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', PY, root, dir, process.env.PACER_FFMPEG ?? ''], { encoding: 'utf8' }).trim().split('\n')
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), page = await ctx.newPage(), on = (role, name) => page.getByRole(role, typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }).first()
  const shot = async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } }, home = async () => { await page.goto('about:blank'); await page.goto(BASE) }
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('filechooser', () => asked++)
  await page.addInitScript(() => { for (const k of ['showOpenFilePicker', 'showDirectoryPicker']) delete window[k] })
  await page.goto(BASE)
  await page.evaluate((h) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }), `kim_${salt}`)
  await page.reload()
  const add = async (file) => { await page.evaluate(() => { location.hash = '#/analyse' }); await page.locator('input[type=file]').first().setInputFiles(file); await on('button', 'Post this lap').waitFor({ timeout: 60_000 }) }
  await add(first)
  const find = page.getByRole('region', { name: 'Where to start' })
  await find.getByText(/^On lap 5 you /).waitFor()
  const said = await find.innerText()
  ok('one figure of the corner and its way out, and what the best lap did there', /^Corner 4 and the way out of it cost you 0\.[3-7]\d s a lap/.test(said) && /braked ~\d+ m later and were \d+ km\/h faster at the slowest point/.test(said), said)
  await shot('first')
  await on('button', 'Keep this for next time').click()
  await find.getByText('Kept for next time.').waitFor()
  ok('the focus goes on to where it is kept', await page.evaluate(() => document.activeElement?.textContent === 'See it'))
  await page.waitForTimeout(1500)
  await home()
  const kept = page.getByRole('link', { name: /for your next session at/ })
  await kept.waitFor()
  ok('Home says what to do', /Brake ~\d+ m later and carry \d+ km\/h more/.test(await kept.innerText()), await kept.innerText())
  await shot('home')
  await kept.click()
  await page.getByRole('img', { name: 'C4 on the track' }).waitFor().then(() => ok('and where on the track', true), () => ok('and where on the track', false))
  await shot('card')
  await home()
  await page.locator('.own-time').waitFor()
  const { x, y, height } = await page.locator('.own-time').boundingBox()
  await page.touchscreen.tap(x + 25, y + height / 2)   // on its time, as four of four did, and not on its heading
  await on('tab', 'Laps').click()
  ok('the recording opens with its laps, and no file is asked for', (await page.getByRole('grid', { name: 'Laps' }).locator('tbody tr').count()) === 8 && !asked, `${asked} times asked`)
  await page.getByRole('row', { name: /0:51\./ }).or(page.getByRole('grid', { name: 'Laps' }).locator('tbody tr').nth(5)).first().click()
  await page.getByText(/s slower than your usual lap\. Most of it in corner 5/).first().waitFor().then(() => ok('a slow lap in plain words', true), () => ok('a slow lap in plain words', false))
  await shot('again')
  await home()
  await add(second)
  const since = page.getByRole('region', { name: 'Beside your last time here' })
  await since.waitFor()
  const now = await since.innerText()
  ok('the next recording says what became of it, in the words it was kept in', /last time here \(\d+ \w+\)/.test(now) && /You wanted to try in corner 4: brake ~\d+ m later/.test(now) && /This time you braked ~\d+ m later and were \d+ km\/h faster at the slowest point, and gained about 0\.\d s there/.test(now), now)
  await shot('second')
  ok('no error on any page', !errors.length, errors.join(' | '))
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
process.exit(bad ? 1 : 0)
