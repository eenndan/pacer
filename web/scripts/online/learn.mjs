// From one's own recording to being quicker, and back (SRV-43): PACER_SERVER=http://localhost:8787 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/learn.mjs [folder for pictures]
// On a server with nothing on it yet: the made-up track is always the same one, and an earlier walk's Ann would be the one to learn from.
// Ann posts a clean lap. Ben, who brakes too early for the first corner, opens a recording: to her lap at that corner, what to try there, and onto the card.
// A week later he opens another, on which he brakes later, and is told whether it worked; he thanks her. By a phone and by a computer; taps are counted.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), web = new URL('../..', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'pacer-learn-'))
const MAKE = `import sys, datetime as dt; sys.path.insert(0, sys.argv[1])
from studio.dev import synth_gopro as sg
H = sg.Habit
for name, seed, day, habit in (('ann', 11, 0, None), ('then', 12, 1, (H(1, grip=.90, brake=.80), H(4, grip=.95, brake=.95))), ('now', 13, 8, (H(1, grip=.98, brake=.95), H(4, grip=.95, brake=.95)))):
    sg.START_UTC = dt.datetime(2026, 6, 1, 10, tzinfo=dt.UTC) + dt.timedelta(days=day)
    sg.generate(f'{sys.argv[2]}/{name}', seed=seed, laps=6 if name == 'ann' else 7, chapters=1, ffmpeg=sys.argv[3] or None, habit=habit)`
const film = (name) => [join(dir, name, 'GX019001.MP4')]
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }, errors = []
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
// Whatever hangs, the browser does not stay.
setTimeout(() => { console.log('FAIL stopped after 10 minutes'); void browser.close().finally(() => process.exit(2)) }, 600_000).unref()
async function person(name, viewport) {
  const ctx = await browser.newContext({ locale: 'en-GB', viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(40_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.stack}`.split('\n').slice(0, 3).join(' ')))
  await page.goto(BASE)
  await page.evaluate(async (h) => { await fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }) }, handle)
  await page.reload()
  const on = (role, n) => page.getByRole(role, typeof n === 'string' ? { name: n, exact: true } : { name: n }), p = { page, on, handle, taps: 0, go: (h) => page.evaluate((x) => { location.hash = x }, h),
    tap: async (l) => { p.taps++; await l.first().click() }, shot: async (n) => { if (shots) { await page.waitForTimeout(1200); await page.screenshot({ path: `${shots}/learn-${n}-${name}.png` }) } },
    open: async (files) => { await p.go('#/analyse'); await page.locator('input[type=file]').first().setInputFiles(files); await on('button', 'Open analysis').waitFor({ timeout: 180_000 }) } }
  return p
}
try {
  execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', MAKE, join(web, '..'), dir, process.env.PACER_FFMPEG ?? ''], { stdio: ['ignore', 'ignore', 'inherit'] })
  const ann = await person('ann', { width: 1440, height: 900 }), words = `Clean ${salt}`
  await ann.open(film('ann'))
  await ann.on('button', 'Open analysis').click()
  await ann.page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
  await ann.on('menuitem', /^Post lap/).click()
  const sheet = ann.page.getByRole('dialog').filter({ hasText: 'Post a lap' }), name = ann.page.getByRole('textbox', { name: "Track's name" }), there = ann.page.getByRole('article').filter({ hasText: words }).first()
  await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
  await sheet.getByRole('button', { name: 'Post', exact: true }).click()
  await name.or(there).first().waitFor()
  // An answer within a moment of the press on Post is taken for its second tap (ShareSheet.tsx).
  if (await name.isVisible()) { await ann.page.waitForTimeout(400); await name.fill(`Learn ${salt}`); await name.press('Enter'); await there.waitFor() }
  for (const [who, viewport] of [['ben', { width: 390, height: 844 }], ['bea', { width: 1440, height: 900 }]]) {
    const ben = await person(who, viewport), { page } = ben
    await ben.open(film('then'))
    const go = page.locator('.db-acts .go:not(.wait)')
    await go.waitFor()
    ok(`${who}: the debrief names who is quicker at C1: "${(await go.innerText()).replace(/\n/g, ', ')}"`, (await go.innerText()).startsWith(`See ${ann.handle} in C1\n0.`))
    await ben.shot('1-debrief')
    await ben.tap(go)
    const box = page.getByRole('region', { name: 'To try in C1' })
    await box.waitFor()
    const says = (await box.locator('p').innerText()).replace(/\u00a0/g, ' ')
    ok(`${who}: one thing to try, with its place: "${says}"`, /^Brake ~\d+ m later: ~\d+ m before the apex, at \d+ km\/h\.$/.test(says))
    // Once all is there that comes in over it, and not under the bar at the foot (SRV-95): measured sooner, it was in sight for a moment on a quick machine, and here and there not.
    await page.locator('.us-all').waitFor({ state: 'attached' })
    await page.waitForTimeout(500)
    const seen = await box.getByRole('button', { name: 'Keep for next session' }).evaluate((b) => { const r = b.getBoundingClientRect(), x = r.x + r.width / 2; return { foot: Math.round(r.bottom), in: [r.top + 2, r.bottom - 2].every((y) => b.contains(document.elementFromPoint(x, y))) } })
    ok(`${who}: its button is in sight at once: its foot at ${seen.foot} of ${viewport.height}`, seen.in)
    await ben.shot('2-corner')
    await ben.tap(box.getByRole('button', { name: 'Keep for next session' }))
    await box.getByRole('link', { name: 'Kept for next session' }).waitFor()
    ok(`${who}: on the card after ${ben.taps} taps`, ben.taps === 2)
    await box.getByRole('link', { name: 'Kept for next session' }).click()
    await page.getByText(says).waitFor()
    await ben.shot('3-card')
    // A week later.
    await page.reload()
    await ben.on('heading', 'C1').waitFor()
    await ben.open(film('now'))
    ben.taps = 0
    const did = page.getByRole('region', { name: 'Did it work?' })
    await did.waitFor()
    const told = (await did.innerText()).replace(/\n+/g, ' | ')
    ok(`${who}: told by itself: "${told}"`, /C1 \| Yes: 0\.\d\d s quicker/.test(told) && /You now brake ~\d+ m later/.test(told))
    await did.scrollIntoViewIfNeeded()
    await ben.shot('4-worked')
    await ben.tap(did.getByRole('button', { name: /^Thank ann_/ }))
    await did.getByText(/has your thanks/).waitFor()
    ok(`${who}: thanked after ${ben.taps} tap`, ben.taps === 1)
  }
  await ann.go('#/messages')
  await ann.page.getByText(/^(bea_\w+: )?Thanks for your lap/).first().waitFor()
  ok('Ann reads it', true)
  await ann.shot('5-messages')
} catch (e) { bad++; console.log(`FAIL ${e.message.slice(0, 500)}`); if (shots) for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${shots}/learn-fail-${i}.png` }).catch(() => {}) } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }) }
for (const e of errors) { bad++; console.log(`FAIL ${e}`) }
process.exit(bad ? 1 : 0)
