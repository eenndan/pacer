// What came of the last advice, first on the page after a recording and on Home (SRV-97.31), on a phone: one figure of the corner, the one the list has once the lap is posted; a day in the rain; what is advised next.
// PACER_SERVER=http://localhost:8840 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/cameof.mjs [folder for pictures]. Made-up recordings of one driver, too slow in corner 4, then half as much, then in the rain.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8840', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), root = fileURLToPath(new URL('../../..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-cameof-')), DAY = 864e5
const PY = `import sys, datetime as dt
sys.path.insert(0, sys.argv[1])
from studio.dev import synth_gopro as sg
now = dt.datetime.now(dt.UTC).replace(microsecond=0)
for name, seed, days, h in (('first', 41, -15, sg.Habit(cid=4, grip=.80, brake=.62)), ('second', 77, -8, sg.Habit(cid=4, grip=.96, brake=.92)), ('rain', 78, -1, tuple(sg.Habit(cid=c, grip=.8, brake=.8) for c in range(1, 8)))):
    sg.START_UTC = now + dt.timedelta(days=days)
    sg.RECORDING_NUMBER = 300 + seed
    print(sg.generate(sys.argv[2] + '/' + name, seed=seed, laps=8, chapters=1, ffmpeg=sys.argv[3] or None, habit=h).paths[0])`
let bad = 0, n = 0, two
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !saw ? '' : `: ${saw}`}`) }, errors = []
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }
const [first, second, rain] = execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', PY, root, dir, process.env.PACER_FFMPEG ?? ''], { encoding: 'utf8' }).trim().split('\n')
const { as } = await import('../../../server/scripts/client.mjs'), h = (x) => `${x}_${salt}`, [kim, rob] = await Promise.all(['kim', 'rob'].map((x) => as(h(x)))), at_ = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at_)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at_}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
await db(`UPDATE users SET created_at = ${Date.now() - 40 * DAY} WHERE handle IN ('${h('rob')}', '${h('kim')}')`)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), page = await ctx.newPage(), on = (role, name) => page.getByRole(role, typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }).first()
  const shot = async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png`, fullPage: true }) } }, home = async () => { await page.goto('about:blank'); await page.goto(BASE) }
  page.setDefaultTimeout(20_000); page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { for (const k of ['showOpenFilePicker', 'showDirectoryPicker']) delete window[k] })
  await page.goto(BASE); await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h('kim')); await page.reload()
  const add = async (file) => { await page.evaluate(() => { location.hash = '#/analyse' }); await page.locator('input[type=file]').first().setInputFiles(file); await on('button', 'Post this lap').waitFor({ timeout: 60_000 }) }
  const post = async (ago) => {
    const had = (await kim.ask('social/userLaps', h('kim'))).items.map((x) => x.id); await on('button', 'Post this lap').click(); const sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' }), name = page.getByRole('textbox', { name: "Track's name" }); await sheet.getByRole('button', { name: /^(Next|Post)$/ }).click()
    for (let i = 0; i < 80; i++) { if (await name.isVisible()) { await name.fill(`Ring ${salt}`); await name.press('Enter') } const x = (await kim.ask('social/userLaps', h('kim'))).items.find((y) => !had.includes(y.id)); if (x) { await sheet.waitFor({ state: 'detached' }); await db(`UPDATE laps SET created_at = ${Date.now() - ago * DAY}, open_at = ${Date.now() - ago * DAY} WHERE id = '${x.id}'`); return x } await page.waitForTimeout(250) }
    throw new Error('it was not posted')
  }
  await add(first); const one = await post(15), came = page.getByRole('region', { name: 'Did it work?' })
  await line('with nothing advised, nothing is said to have come of it', async () => !(await came.count()))
  const tele = await kim.ask('social/telemetry', one.id), atM = Math.round(tele.lengthM * 0.5)
  // Where corner 4 is on it, as the page counts: asked of the page itself.
  const c4 = await page.evaluate(() => document.querySelector('.db-find')?.textContent ?? '')
  const say = async (first_, text, ago, key) => { const v = await rob.ask('community/reviews/reviewLap', one.id, { key: `cameof-${key}-${salt}`, notes: [{ atM, kind: 'try', text }], first: first_, summary: text }); await db(`UPDATE reviews SET at = ${Date.now() - ago * DAY} WHERE by_id = (SELECT id FROM users WHERE handle = '${h('rob')}') AND at > ${Date.now() - DAY}`); return v }
  await say(4, `@${h('kim')} In C4 brake 5 m later at a fixed mark, then let it roll to the apex and only then go. Leave the others for now, one thing at a time is enough for a Tuesday.`, 14, 'a')
  // Straight to the recording, and Home has not seen what was advised: its room is there with the page all the same, and nothing that is read moves when it comes (SRV-96). What shows it is held back a while, as a slow line does.
  await page.goto('about:blank'); await page.goto(`${BASE}#/analyse`)
  // Until its room has been measured, and not for 2.5 s: where the recording took longer than that to be read, the room was filled before it was looked at (red on two branches).
  let come = () => {}; const measured = new Promise((go) => (come = go)); await page.route(/\/CameNow-[\w-]+\.js/, async (r) => { await measured; await r.continue() })
  await add(second); const room = page.locator('.debrief .db-room'), under = () => page.locator('.debrief').evaluate((d) => { const e = d.querySelector('.db-room, .cmn'); return e ? Math.round(e.getBoundingClientRect().top + d.scrollTop) : null })
  await line('what is to be said of it has its room before it is there', async () => { try { await room.waitFor({ timeout: 2000 }); await page.locator('.debrief .db-since:not(.wait)').waitFor(); if (!await room.count()) return 'its room is gone before it is there'; if (await page.locator('.debrief .db-told').count()) return 'what was advised is said in the line above first, and goes from there'; const y = await under(), h = (await room.boundingBox()).height; come(); await came.locator('.cmn-is').waitFor(); const y2 = await under(), h2 = (await came.boundingBox()).height; return (y === y2 && h2 >= h) || `at ${y}, ${h} high; then at ${y2}, ${h2} high` } finally { come() } })
  await came.locator('.cmn-is').waitFor(); await page.unroute(/\/CameNow-[\w-]+\.js/)
  const says = await came.locator('.cmn-is').innerText(), all = await came.innerText()
  await shot('second')
  ok(`the page after the next recording says what came of it (${c4.slice(0, 20)})`, /^C4 0\.\d\d\ss quicker there since$/.test(says), says)
  ok('against which lap, and whose advice', /On (\d+ \w+|\w+ \d+)(,? \d{4})? against your lap of (\d+ \w+|\w+ \d+)(,? \d{4})?, which rob\S* began with\./.test(all), all)
  await line('nothing else on the page has a figure for that corner', async () => { const t = await page.locator('.db-lead').innerText(), f = t.split('\n').filter((x) => /(C|corner )4\b/i.test(x) && /\d\.\d+\ss/.test(x)); return f.length === 1 || f.join(' | ') })
  await line('it stands before the presses, in the first two screens', async () => { const y = await came.evaluate((e) => e.getBoundingClientRect().top + e.closest('dialog').scrollTop); return y < 844 || `${y}` })
  ok('and whether it was done', /You now brake ~\d+ m later/.test(all), all)
  await line('what is against another lap is a press away', async () => { await came.getByText('More on C4').click(); await came.locator('q').getByText(/one thing at a time is enough for a Tuesday\./).waitFor(); if (/@/.test(await came.innerText())) return 'to whom it was said stands before it'; await shot('more')
    for (const [w, big] of [[320, ''], [390, '200%'], [1440, '']]) { await page.setViewportSize({ width: w, height: 900 }); await page.evaluate((x) => { document.documentElement.style.fontSize = x }, big); await shot(`at-${w}`); const wide = await came.evaluate((e) => [...e.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline' && x.clientWidth).map((x) => x.className || x.tagName).join()); if (wide) return `at ${w} something is cut: ${wide}` }
    await page.evaluate(() => { document.documentElement.style.fontSize = '' }); await page.setViewportSize({ width: 390, height: 844 }) })
  await line('Home says the same', async () => { await home(); const l = page.getByRole('link', { name: /What rob\S* said for C4/ }); await l.waitFor(); await shot('home'); const t = await l.innerText(); return (t.includes(says.slice(3)) && /On (\d+ \w+|\w+ \d+)(,? \d{4})? against your lap of/.test(t)) || t })
  await line('and leads on to the list, which has the same figure once the lap is posted', async () => {
    await page.evaluate(() => { location.hash = '#/analyse' }); await page.locator('input[type=file]').first().setInputFiles(second); await page.locator('.debrief-btn').click({ timeout: 60_000 }); await came.locator('.cmn-is').waitFor(); two = await post(8); await page.evaluate(() => { location.hash = '#/me?progress' }); const s = page.locator('.soc-progress .cm-said'); await s.getByText('Helped', { exact: true }).waitFor(); await shot('list'); const t = await s.locator('.cm-what').first().innerText(); return t.includes(says.slice(3)) || `${t} | ${says}`
  })
  await line('a day in the rain is asked about first, and then says nothing of it', async () => {
    await home(); await add(rain); await page.getByText('Was the track wet?').waitFor(); await page.waitForTimeout(1500);   // nothing is to come: what came of it, before it is said whether it rained
    if (await came.locator('.cmn-is').count()) return 'it says what came of it before it knows'
    await page.getByRole('button', { name: 'Wet', exact: true }).click(); await came.getByText(/Nothing new: it was wet on /).waitFor(); await shot('rain'); const t = await came.innerText(); return (/C4 Nothing new: it was wet on /.test(t) && t.includes(`: ${says.slice(3)}.`)) || t
  })
  await line('an older recording that is opened again is judged by its own day', async () => {
    await home(); await page.evaluate(() => { location.hash = '#/analyse' }); await page.locator('input[type=file]').first().setInputFiles(second); await page.locator('.debrief-btn').click({ timeout: 60_000 }); await came.locator('.cmn-is').waitFor(); await page.waitForTimeout(800);   // nothing is to come: another answer after the first
    const t = await came.innerText(); return (t.includes(says) && !/wet/i.test(t)) || t
  })
  await line('a quicker run of that day is what counts for it, and it is said', async () => {
    const l = await kim.ask('social/telemetry', two.id), { g: _, openMs: __, drift: ___, ...trace } = l, f = 0.99, t = trace.t.map((v) => Math.round(v * f * 1000) / 1000), speed = trace.speed.map((v) => v / f), x = await kim.ask('social/share', { key: `cameof-run-${salt}`, track: { id: two.track.id }, lapTimeS: t.at(-1), trace: { ...trace, t, speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: two.vehicleClass, conditions: 'Dry', caption: '', visibility: 'public', droveOn: new Date(Date.now() - 8 * DAY).toISOString().slice(0, 10) })
    await home(); await page.evaluate(() => { location.hash = '#/analyse' }); await page.locator('input[type=file]').first().setInputFiles(second); await page.locator('.debrief-btn').click({ timeout: 60_000 }); await came.getByText(/^By your quickest lap on .*, which is of another run\.$/).waitFor().catch(async () => { throw new Error(await came.innerText()) }); await shot('two-runs'); await kim.ask('social/remove', x.id)
  })
  await line('what is advised since takes its place on Home, at once', async () => { await say(2, 'C4 is done. In C2 brake 3 m later.', -0.0001, 'b'); await home(); await page.getByRole('link', { name: /C2\s*next time at/ }).waitFor(); await shot('next'); return !(await page.getByRole('link', { name: /said for C4/ }).count()) || 'both are there' })
  await line('of a review that is taken back Home says no more', async () => { await db(`DELETE FROM reviews WHERE first = 2 AND by_id = (SELECT id FROM users WHERE handle = '${h('rob')}')`); await home(); await page.getByRole('link', { name: /said for C4/ }).waitFor(); return !(await page.getByRole('link', { name: /C2\s*next time at/ }).count()) })
  await line('nor what came of it, once all that was said of it is gone', async () => { await db(`DELETE FROM reviews WHERE by_id = (SELECT id FROM users WHERE handle = '${h('rob')}')`); await home(); await page.waitForTimeout(3000);   // nothing is to come: a line on Home of what is gone
    return !(await page.getByRole('link', { name: /said for C4/ }).count()) })
  await line('the coach sees nothing of it', async () => { const c = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } }), p = await c.newPage(); await p.goto(BASE); await p.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h('rob')); await p.reload(); await p.locator('.fd-feed').waitFor(); await p.waitForTimeout(1500);   // nothing is to come: anything of it for the coach
    return !(await p.getByText(/said for C4/).count()) })
  ok('no error on any page', !errors.length, errors.join(' | '))
} finally { await browser.close(); rmSync(dir, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
