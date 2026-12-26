// By hand (SRV-90): two laps of a recording whose GPS wandered, compared on the page: the sensor is read from the recording once its films are, and used beside them; the second time nothing is worked out anew.
//   <pixi python> scripts/make_line_film.py <dir> --laps 12 --chapters 1 --drift 4 --bumps
//   node scripts/road.mjs <address of the page> <dir> [lap,lap]
import { readdirSync } from 'node:fs'
import { chromium } from 'playwright'

const [BASE, dir, pair = '3,7'] = process.argv.slice(2), [a, b] = pair.split(',')
if (!dir) { console.error('usage: node scripts/road.mjs <address> <recording> [lap,lap]'); process.exit(2) }
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? {} : { channel: 'chrome' }), args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] }), page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), errors = [], begun = []
page.setDefaultTimeout(60_000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error' || /^\[(compare|films|road)\]/.test(m.text())) errors.push(m.text().slice(0, 200)) })
page.on('worker', (w) => begun.push(w.url().split('/').pop()))
await page.goto(`${BASE}/#/analyse`)
await page.locator('input[type=file]').first().setInputFiles(readdirSync(dir).filter((f) => f.endsWith('.MP4')).map((f) => `${dir}/${f}`))
await page.getByRole('button', { name: 'Open analysis' }).click()
const rows = () => page.evaluate(() => new Promise((yes, no) => { const r = indexedDB.open('pacer'); r.onerror = no; r.onsuccess = () => { const q = r.result.transaction('social').objectStore('social').getAll(IDBKeyRange.bound('~', '~~')); q.onsuccess = () => { r.result.close(); yes(q.result.filter((x) => /^~(road|place):/.test(x.id)).map((x) => ({ road: x.id.startsWith('~road'), of: String(x.of), points: x.cm.length, told: x.told ? [...x.told].filter((v) => v >= 20).length : 0 }))) } } }))
const main = page.getByRole('main')
const open = async () => { begun.length = 0; await page.evaluate((h) => { location.hash = h }, `#/compare/open-${a}/open-${b}`); await main.getByText('Corner by corner').first().waitFor() }
const t = performance.now()
await open()
let had = []
while (performance.now() - t < 240_000) { had = await rows(); const films = process.env.NO_FILMS || had.some((x) => !x.road); if (films && had.some((x) => x.road) && !(await page.getByText(/films are being (matched|read)/).count())) break; await page.waitForTimeout(500) }
const road = had.filter((x) => x.road)
console.log(`     ${((performance.now() - t) / 1000).toFixed(1)} s: ${road.length} laps on the road, ${road.filter((x) => x.told).length} with enough to go by; ${had.length - road.length} pairs by films`)
ok('every lap was laid on one road', road.length > 2 && new Set(road.map((x) => x.of)).size === 1 && road.every((x) => x.points > 100))
ok('and felt it', road.filter((x) => x.told).length > road.length / 2)
ok('the films were read too', !!process.env.NO_FILMS || had.length > road.length)
const says = async () => (await main.innerText()).replace(/\s+/g, ' ').replace(/^.*?Corner by corner/, ''), first = await says()
console.log(`     ${first.slice(0, 300)}`)
await page.evaluate(() => { location.hash = '#/' })
await page.waitForTimeout(1500)
await open()
await page.waitForTimeout(3000)
ok('the second time nothing is worked out', (await rows()).filter((x) => x.road).every((x) => x.of === road[0]?.of))
ok('and the page says the same', (await says()) === first)
ok(`no errors${errors.length ? `: ${errors.slice(0, 3).join(' · ')}` : ''}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
