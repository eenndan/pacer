// What is asked, and when, on the ways people go most (SRV-96): PACER_SERVER=http://127.0.0.1:8787 node scripts/online/sooner.mjs
// No clock: the answers are held back, and it is looked at what has been asked without them, and what stands there already. How long it takes is waits.mjs's.
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { as, sampleDrive } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', salt = Math.random().toString(36).slice(2, 7), wait = (ms) => new Promise((go) => setTimeout(go, ms))
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : `: ${more}`}`) }
const given = await sampleDrive(), h = (x) => `${x}_${salt}`, [mia, rob] = await Promise.all([as(h('mia')), as(h('rob'))])
delete given.trace.openMs
const lap = (who, f, id) => who.ask('social/share', { track: id ? { id } : { name: `Sooner ${salt}` }, lapTimeS: given.lapTimeS * f, trace: { ...given.trace, t: given.trace.t.map((s) => s * f), speed: given.trace.speed.map((v) => v / f), minSpeed: given.trace.minSpeed / f, maxSpeed: given.trace.maxSpeed / f }, vehicleClass: 'Senior', conditions: 'Dry', caption: `Lap of ${salt}`, visibility: 'public' })
const his = await lap(rob, 1), hers = await lap(mia, 1.02, his.track.id)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-GB' }), [name, value] = mia.cookie().split('=')
  await ctx.addCookies([{ name, value, url: BASE }])
  const page = await ctx.newPage()
  page.setDefaultTimeout(15_000)
  page.on('pageerror', (e) => ok('nothing is thrown in the page', false, e.message))
  // Each time the page hears that something is another way now: what it asked ahead before that is thrown away, and rightly asked again (src/social/kept.ts).
  await page.addInitScript(() => { window.__changed = 0; addEventListener('pacer:changed', () => window.__changed++) })
  const changes = () => page.evaluate(() => window.__changed)
  let asked = [], held = null
  const hold = () => { asked = []; let free; const p = new Promise((go) => (free = go)); held = p; return () => { held = null; free() } }
  await page.route('**/api/**', async (r) => { asked.push(`${r.request().url().split('/api/')[1]} ${r.request().postData() ?? ''}`); await held; await r.continue().catch(() => {}) })
  const has = async (what, ...all) => { const lacks = () => all.filter((a) => !asked.some((x) => x.startsWith(a[0]) && x.includes(a[1] ?? ''))); for (let i = 0; i < 40 && lacks().length; i++) await wait(100); ok(what, !lacks().length, `not asked: ${lacks().map((x) => x.join(' ')).join(', ')}; asked: ${asked.map((x) => x.slice(0, 40)).join(' | ')}`) }

  let free = hold()
  await page.goto(`${BASE}/#/`)
  await has('Home asks for its laps beside who reads, not after it', ['social/me'], ['social/feed'])
  const n = asked.filter((x) => x.startsWith('social/feed')).length
  free()
  const card = page.locator(`article[data-lap="${his.id}"]`)
  await card.waitFor(); await wait(1500)   // nothing is to come: a second question for the laps
  ok('and once', n === 1 && asked.filter((x) => x.startsWith('social/feed {"0":null')).length === 1, asked.filter((x) => x.startsWith('social/feed')).join(' | '))

  const before = await changes()
  free = hold()
  await card.locator('.k-media-hit').tap()
  await page.locator('.ls-foot').waitFor().then(() => ok('a lap from Home stands there without an answer: as Home had it', true), () => ok('a lap from Home stands there without an answer: as Home had it', false, 'after 15 s it does not'))
  await has('what goes by its track is asked beside the lap', ['social/post', his.id], ['social/track'], ['social/recordBook'])
  free()
  await page.locator('main .lp-acts button[aria-pressed]').first().waitFor(); await wait(1500)   // nothing is to come: a second question for the lap
  const posts = asked.filter((x) => x.startsWith('social/post') && x.includes(his.id)).length, heard = await changes() - before
  ok(`the lap itself is asked for once${posts === 2 && heard ? ' (and once more, for the page heard meanwhile that something had changed)' : ''}`, posts === 1 || (posts === 2 && heard > 0), asked.filter((x) => x.startsWith('social/post')).join(' | '))

  free = hold()
  await page.locator('#nav a[href="#/me"]').tap()
  await has('one’s own page asks for all of its parts at once', ['social/user ', h('mia')], ['social/userFront', h('mia')], ['social/progress', h('mia')], ['social/goals'])
  free()
  await page.locator('section:has(#myt-h) a').first().waitFor(); await wait(1000)   // nothing is to come: a second question for any of them
  for (const what of ['social/userFront', 'social/progress', 'social/goals']) ok(`${what} is asked once`, asked.filter((x) => x.startsWith(what)).length === 1, asked.join(' | '))

  await page.evaluate((x) => { location.hash = x }, `#/lap/${his.id}`)
  const way = page.locator('main a[href^="#/compare/"]').first()
  await way.waitFor()
  // The lap's page at rest: whom it leads to is known once all is answered. What a page's parts ask alike is one question for three seconds (wire.ts AGAIN_MS, SRV-99): the track is asked for again only after that.
  for (let n = -1; n !== asked.length; await wait(700)) n = asked.length
  const href = await way.getAttribute('href')
  await wait(3100)
  free = hold()
  await way.tap()
  await has('Compare asks for both laps, and for the track of the one that is known', ...href.split('?')[0].split('/').slice(2).map((id) => ['social/post', decodeURIComponent(id)]), ['social/track', his.track.id])
  free()
  await page.locator('.cmp .now').first().waitFor(); ok('and is there', true)

  // Pressed and not opened (a finger that slid off, a click that was taken back), liked on its card, and opened then: asked at the press, it is not shown as it was before that.
  await page.evaluate(() => { location.hash = '#/' }); await card.waitFor()
  const mark = card.getByRole('button', { name: /^(Like|Unlike)/ }).first()
  asked = []
  await card.locator('.k-media-hit').dispatchEvent('pointerup')
  await has('a press on its picture asks for it', ['social/post', his.id])
  await mark.tap()
  await has('and it is liked on its card', ['social/like', his.id])
  await page.evaluate((x) => { location.hash = x }, `#/lap/${his.id}`)
  const liked = page.locator('main .lp-acts button[aria-pressed]').first()
  await liked.waitFor()
  await wait(1500)   // nothing is to come: the lap as it was before
  ok('the lap that is opened then is liked', (await liked.getAttribute('aria-pressed')) === 'true', await liked.evaluate((e) => e.outerHTML.slice(0, 200)))

  // On a slow phone the app writes down its own settings between the press and the page (more/kept/put), and the server says so to all of that person's pages: of a lap that says nothing, and it is not asked for again.
  const settled = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-GB' })
  const [n2, v2] = (await as(h('zoe'))).cookie().split('=')   // new here: nothing of hers is written down yet
  await settled.addCookies([{ name: n2, value: v2, url: BASE }])
  const slow = await settled.newPage(), times = []
  let puts = 0, let_, echoed
  const until = new Promise((go) => (let_ = go)), echo = new Promise((go) => (echoed = go))
  slow.on('websocket', (w) => w.on('framereceived', (f) => { if (String(f.payload).includes('"kept"')) echoed() }))
  await slow.route('**/api/more/kept/put', async (r) => { puts++; await until; await r.continue() })
  await slow.route('**/api/social/post', async (r) => { if (r.request().postData()?.includes(his.id)) times.push(1); await r.continue() })
  await slow.goto(`${BASE}/#/`)
  const pressed = slow.locator(`article[data-lap="${his.id}"] .k-media-hit`)
  await pressed.waitFor()
  for (let i = 0; i < 100 && !puts; i++) await wait(100)
  await pressed.dispatchEvent('pointerup')
  for (let i = 0; i < 40 && !times.length; i++) await wait(100)
  let_()
  ok('its settings are written after the press, and the page hears of it', puts > 0 && times.length === 1 && await Promise.race([echo.then(() => true), wait(8000).then(() => false)]), `${puts} written, ${times.length} asked`)
  await wait(300)
  await slow.evaluate((x) => { location.hash = x }, `#/lap/${his.id}`)
  await slow.locator('main .lp-acts button[aria-pressed]').first().waitFor(); await wait(1500)   // nothing is to come: a second question for the lap
  ok('and the lap that is opened then is still asked for once', times.length === 1, `${times.length} times`)
  await settled.close()

  // A lap that is no more: what Home knew of it does not stay.
  await page.evaluate(() => { location.hash = '#/' }); await card.waitFor(); await rob.ask('social/remove', his.id)
  // The server may have told Home already, and the card is off it: by its address then.
  await card.locator('.k-media-hit').tap({ timeout: 2000 }).catch(() => page.evaluate((x) => { location.hash = x }, `#/lap/${his.id}`))
  await page.locator('main .soc-failed, main [role=alert], main .k-empty').first().waitFor().then(() => {}, () => {})
  ok('a lap that is gone meanwhile does not stand there as if it were', !(await page.locator('.ls-foot').count()), await page.locator('main').innerText().then((t) => t.slice(0, 200)))

  // A recording: its best lap stands before the first page of it is here, and is the one that page has.
  const dir = mkdtempSync(join(tmpdir(), 'pacer-sooner-')), more = mkdtempSync(join(tmpdir(), 'pacer-beside-'))
  try {
    execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nsg.generate(sys.argv[2], laps=6, chapters=2, ffmpeg=sys.argv[3] or None)', fileURLToPath(new URL('../../..', import.meta.url)), dir, process.env.PACER_FFMPEG ?? ''], { stdio: ['ignore', 'ignore', 'inherit'] })
    const files = [], other = await ctx.newPage()
    let go
    const kept = new Promise((is) => (go = is))
    other.on('pageerror', (e) => ok('nothing is thrown as a recording opens', false, e.message))
    await other.route(/\/assets\/Debrief-[\w-]+\.js/, async (r) => { files.push(r.request().url()); await kept; await r.continue() })
    // What is there of the page it lies over as the first page opens: the waiting page still, and not the analysis with its panels, whose style sheets held it back.
    await other.addInitScript(() => new MutationObserver((l, o) => { if (document.querySelector('dialog.debrief')) { o.disconnect(); window.__under = document.getElementById('ack') ? 'waits' : 'built' } }).observe(document, { childList: true, subtree: true }))
    await other.goto(`${BASE}/#/analyse`)
    await other.locator('input[type=file]').first().setInputFiles(readdirSync(dir).filter((f) => /\.mp4$/i.test(f)).map((f) => join(dir, f)))
    const best = other.locator('#ack-best b')
    await best.waitFor({ timeout: 30_000 })
    const time = await best.innerText()
    ok(`the best lap stands before its page is there: ${time}`, /^\d:\d\d\.\d{3}$/.test(time) && files.length > 0 && !(await other.locator('.db-lead').count()), `${files.length} files held`)
    go()
    const lead = other.locator('dialog.debrief .db-lead')
    await lead.waitFor()
    ok('and that page has the same', (await lead.innerText()).replace(/\s/g, '').includes(time), await lead.innerText())

    ok('it is there before what it lies over is built', (await other.evaluate(() => window.__under)) === 'waits', await other.evaluate(() => window.__under))
    await other.waitForFunction(() => !document.getElementById('ack'))
    ok('and that is built then', true)

    // A second recording beside it is read by the same worker, and by another who listens (reference.tsx): the best lap that is said ahead is not the end of the reading.
    execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nsg.generate(sys.argv[2], laps=5, chapters=1, ffmpeg=sys.argv[3] or None)', fileURLToPath(new URL('../../..', import.meta.url)), more, process.env.PACER_FFMPEG ?? ''], { stdio: ['ignore', 'ignore', 'inherit'] })
    await other.keyboard.press('Escape'); await lead.waitFor({ state: 'hidden' })
    await other.locator('[data-cmd="Compare laps…"]').first().click()
    await other.getByRole('tab', { name: 'My recordings' }).click()
    const press = other.getByRole('button', { name: 'Choose a file…' })
    const [asks] = await Promise.all([other.waitForEvent('filechooser'), press.click()])
    await asks.setFiles(readdirSync(more).filter((f) => /\.mp4$/i.test(f)).map((f) => join(more, f)))
    const laid = other.locator('.ref-acts').getByRole('button', { name: 'Remove' })
    ok('a second recording is laid beside it', await laid.waitFor({ timeout: 20_000 }).then(() => true, () => false), await other.locator('.ref-said').innerText())
    await other.close()

    // Two recordings at once, as of a day: of the one that opens it stands at once too, and says whose it is.
    const day = await ctx.newPage(), [one] = readdirSync(more).filter((f) => /\.mp4$/i.test(f)), second = 'GX010999.MP4'
    renameSync(join(more, one), join(more, second))
    let on
    const wait2 = new Promise((is) => (on = is))
    day.on('pageerror', (e) => ok('nothing is thrown as two recordings open', false, e.message))
    await day.route(/\/assets\/Debrief-[\w-]+\.js/, async (r) => { await wait2; await r.continue() })
    await day.goto(`${BASE}/#/analyse`)
    await day.locator('input[type=file]').first().setInputFiles([...readdirSync(dir).filter((f) => /\.mp4$/i.test(f)).map((f) => join(dir, f)), join(more, second)])
    await day.locator('#ack-best b').waitFor({ timeout: 30_000 })
    const quick = await day.locator('#ack-best b').innerText(), says = await day.locator('#ack-best').innerText()
    ok('of two recordings the best lap stands at once too, and in which it is', / in GX\d+\.MP4/i.test(says), says)
    on()
    await day.locator('dialog.debrief .db-lead').waitFor()
    const all = (await day.locator('dialog.debrief').innerText()).replace(/\s/g, '')
    ok('and the first page of the day opens with the same', all.includes(quick), `${quick}: ${all.slice(0, 300)}`)
  } finally { for (const d of [dir, more]) rmSync(d, { recursive: true, force: true }) }
} catch (e) { ok('to its end', false, e.message.split('\n').slice(0, 3).join(' ')) } finally { await browser.close() }
process.exit(bad ? 1 : 0)
