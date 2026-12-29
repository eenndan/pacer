// The first ten minutes of somebody who has never seen Pacer (SRV-79), by real clicks on a phone and in a wide window: node ../server/scripts/dev.mjs --port 8879 --state <folder>, then
// PACER_SERVER=http://localhost:8879 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/newcomer.mjs [folder for pictures]
// Arrives, joins, adds a first video, sees what costs the most and who is quicker there, posts that lap with its film, follows them, asks, and is answered. It counts the presses of each
// step, and holds what was taken away: a second "Add video", a passkey at the door, a sheet of three steps for a lap already named, figures that GPS cannot tell apart. And (SRV-82) that Compare opens on the gain that
// was promised, that the lap is posted from there, and that what few need of a recording's page is behind "More tools", by keyboard too.
// On a phone; `--wide`: in a wide window, a walk of its own (`newcomer-wide`): one after another they were up to six minutes on GitHub, where each posts a film that is made there (SRV-94).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { stands } from '../wait-guard.mjs'

process.env.PACER_SERVER ??= 'http://localhost:8879'
const { as } = await import('../../../server/scripts/client.mjs')
const BASE = process.env.PACER_SERVER, wide = process.argv.includes('--wide'), shots = process.argv.slice(2).find((a) => a !== '--wide'), web = fileURLToPath(new URL('../..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-newcomer-')), salt = Math.random().toString(36).slice(2, 7)
const MAKE = `import sys, datetime as dt; sys.path[:0] = [sys.argv[1], sys.argv[1] + '/web/scripts']
import make_line_film as ml
from studio.dev import synth_gopro as sg
H = sg.Habit
for name, seed, ago, habit in (('quick', 21, 9, None), ('new', 22, 3, (H(1, grip=.90, brake=.80), H(4, grip=.93, brake=.9)))):
    sg.START_UTC = dt.datetime.now(dt.UTC).replace(microsecond=0) - dt.timedelta(days=ago)
    sg.generate(f'{sys.argv[2]}/{name}', seed=seed, laps=7, chapters=1, ffmpeg=sys.argv[3] or None, video=ml.picture_of(False), line_wander_m=0.7, habit=habit)`
let bad = 0, at = '', n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !saw ? '' : `: ${saw}`}`) }, errors = []
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
setTimeout(() => { console.log(`FAIL stopped after 280 s: ${at}`); void browser.close().finally(() => process.exit(2)) }, 280_000).unref()   // before online.mjs ends it after four times its own 75, and nobody knows where it was
async function person(name, phone) {
  const ctx = await browser.newContext({ locale: 'en-GB', viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: phone, isMobile: phone, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage()
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.stack}`.split('\n').slice(0, 3).join(' ')))
  await page.addInitScript(() => { delete window.showOpenFilePicker })
  await page.goto(BASE)
  const p = { page, ctx, name, clicks: 0, main: page.getByRole('main'), sheet: page.locator('dialog[open]').last(),
    on: (x, role = 'button', of = page) => of.getByRole(role, typeof x === 'string' ? { name: x, exact: true } : { name: x }).filter({ visible: true }).first(),
    press: async (l) => { await l.click(); p.clicks++ },
    says: async (of = page.locator('body')) => (await of.innerText()).replace(/\s+/g, ' '),
    shot: async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${String(++n).padStart(2, '0')}-${what}-${phone ? 390 : 1440}.png` }) } } }
  return p
}
/** The best lap, with words: from the page of its recording, or from Compare. */
async function post(p, words, track) {
  if (track) { await p.press(p.main.getByRole('button', { name: 'Share', exact: true })); await p.press(p.on(/^Post lap/, 'menuitem')) } else await p.press(p.on(/^Post lap/))
  await p.page.getByRole('combobox', { name: 'Caption' }).fill(words)
  await p.shot('post')
  const said = await p.says(p.sheet)
  await p.press(p.on(/^(Next|Post)$/, 'button', p.sheet))
  const there = p.page.getByRole('article').filter({ hasText: words }).first(), name = p.page.getByRole('textbox', { name: "Track's name" })
  await name.or(there).first().waitFor()
  if (track && await name.isVisible()) { await name.fill(track); await name.press('Enter') }
  await there.waitFor()
  return said
}
try {
  at = 'a quicker driver, who was here before'
  execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', MAKE, join(web, '..'), dir, process.env.PACER_FFMPEG ?? ''], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } })
  const film = (who) => join(dir, who, 'GX019001.MP4'), quick = await person('quick', false), handle = `quick_${salt}`
  await quick.page.evaluate(async (h) => { await fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }) }, handle)
  await quick.page.goto(`${BASE}/#/analyse`); await quick.page.reload()
  await quick.page.locator('input[type=file]').first().setInputFiles(film('quick'))
  await quick.on('Open analysis').click({ timeout: 60_000 })
  await post(quick, `Late into the hairpin ${salt}`, `Mira ${salt}`)
  const him = await as(handle)
  let lap
  for (let i = 0; i < 60 && !lap?.media?.video; i++) { const l = (await him.ask('social/userLaps', handle)).items[0]; lap = l && await him.ask('social/post', l.id); await quick.page.waitForTimeout(500) }
  await quick.ctx.close()

  for (const phone of [!wide]) {   // one of the two, all the same
    const p = await person(phone ? 'nina' : 'noah', phone), { page, on, press } = p, me = `${p.name}_${salt}`, took = []
    let from = Date.now(), had = 0
    const step = (s) => { if (at.startsWith(p.name)) took.push([at.slice(p.name.length + 1), p.clicks - had, (Date.now() - from) / 1000]); at = `${p.name} ${s}`; from = Date.now(); had = p.clicks }
    step('looks around')
    await page.getByRole('article').first().waitFor()
    await page.locator('.st-row[aria-busy=false]').waitFor({ state: 'attached' })   // with nobody's story in it the row is not shown
    ok('no story of theirs is spoken of to somebody signed out', !(await page.getByText('Your story').count()))
    await press(page.getByRole('navigation').getByRole('link', { name: 'Compare', exact: true }))
    await on(/^Open a file/).waitFor()
    ok('Compare offers nothing that needs a lap one has not', !(await page.getByRole('button', { name: /^(My best before|Send my lap)/ }).count()))
    await p.shot('compare')
    step('joins')
    await press(page.getByRole('navigation').getByRole('link', { name: 'Me', exact: true }))
    await page.getByLabel('E-mail').fill(`${me}@example.test`)
    await press(on('Send me a code')); await press(on('Fill in'))
    await page.getByLabel('Name', { exact: true }).fill(`${p.name[0].toUpperCase()}${p.name.slice(1)} ${salt}`)
    await press(on('Continue'))
    await on('Add your video').waitFor()
    ok('a name, and one is in', !(await page.getByText('passkey').count()))
    await p.shot('in')
    step('adds a first video')
    if (phone) await press(page.getByRole('navigation').getByRole('link', { name: 'Home', exact: true }))
    if (phone) await press(page.locator('#topbar').getByRole('button', { name: 'Add video' }))
    const [ask] = await Promise.all([page.waitForEvent('filechooser'), press(on(phone ? 'I have such a file' : 'Add your video'))])
    ok('"Add video" asks for the video', true)
    await ask.setFiles(film('new'))
    const db = page.locator('dialog.debrief'), rival = db.getByRole('button', { name: /^(See|Compare with) quick/ })
    await rival.waitFor({ timeout: 60_000 })
    step('learns one thing')
    const said = await p.says(db)
    await p.shot('first-page')
    ok('it is said in words: which corner, how much, and who is quicker there', /Corner \d+ costs you 0\.\d\d s|No corner is weak beside your own best lap\. (Once|The most)/.test(said) && /in C\d+\s+0\.\d\d s quicker there/.test(said), said)   // or that none does, for one lucky lap makes as much (SRV-100)
    ok('and without a workshop', !/third by third|middle half|level with each other|New recordings open here/.test(said), said)
    step('compares with a quicker driver')
    await press(rival)
    await page.getByText(/^quick\S* was \S+\s+s quicker$/i).first().waitFor()
    const promised = /See quick\S* in (C\d+) (0\.\d\d) s quicker/.exec(said), told = page.locator('.cmp-delta[data-part]'), films = () => page.evaluate(() => { const [, part] = /[?&]p=(c\d+)/.exec(location.hash) ?? []; return { part, films: [...document.querySelectorAll('.cmp-stage video')].map((v) => (v.paused ? v.seeking || v.readyState < 2 ? 'on its way' : 'still' : 'runs')).join() } })
    const pair = new URL(page.url()).hash.split('?')[0]
    await told.waitFor()
    // Both, and at rest: they have their picture, and are sent to their place once more a moment later, so one look found them on their way, or just before it (SRV-94). For a whole second they stand.
    let now = await films()
    for (let i = 0, rests = 0; i < 100 && rests < 5; i++) { await page.waitForTimeout(200); now = await films(); rests = /^still(,still)*$/.test(now.films) ? rests + 1 : 0; if (i === 99) now.films += ', and never for a second' }
    const seen = (await Promise.all(['b', 'small'].map((x) => told.locator(x).innerText()))).join(' ')
    ok(`Compare stands before the corner with the gain that was promised (${seen})`, !!promised && /^still(,still)*$/.test(now.films) && now.part === promised[1].toLowerCase() && seen.endsWith(`in ${promised[1]}`) && Math.abs(Number(/^(\d\.\d+) s quick\S* quicker in /.exec(seen)?.[1]) - Number(promised[2])) < 0.006, `${promised?.[0]} | ${JSON.stringify(now)}`)
    await p.shot('compared')
    // Each waited for, and which one is missing is said: at one look it was red once on GitHub, and nobody knew of what (SRV-99).
    const back = page.getByRole('link', { name: 'Back to the recording' }), missing = []
    for (const [what, it] of [['the way back', back], ['"Keep for next session"', on('Keep for next session')]]) await it.waitFor({ timeout: 20_000 }).catch(() => missing.push(what))
    if (!phone && !missing.length && !/Recording/.test(await back.innerText())) missing.push('the word on the way back')
    if (/\bcard\b/i.test(await p.says(p.main))) missing.push('another word for "card"')
    ok('and says what the way back and the way on are', !missing.length, missing.join(', '))
    step('posts the lap with its film')
    const words = `First one ${me}`, sheet = await post(p, words)
    ok('the sheet begins with the words, for the lap was named', !/Lap 1 0:/.test(sheet) && /Who can see it Public/.test(sheet), sheet)
    ok('says what is sent, and leaves the rest folded', /the video of this lap/.test(sheet) && /More details/.test(sheet) && !/Conditions|Kart and weight|Count it on/.test(sheet), sheet)
    const mine = await as(me)
    let up
    // As long as it is being made: without a graphics chip that takes minutes. 30 s without a word of it, or its failure, is the end.
    for (let i = 0, idle = 0; i < 600 && idle < 60 && !up?.media?.video && up?.media?.state !== 'failed'; i++, idle = up?.media?.state === 'preparing' ? 0 : idle + 1) { const l = (await mine.ask('social/userLaps', me)).items[0]; up = l && await mine.ask('social/post', l.id); await page.waitForTimeout(500) }
    ok('its film is there', !!up?.media?.video, JSON.stringify(up?.media))
    await page.evaluate(() => scrollTo(0, 0))
    const last = await p.says(page.locator('.own-last'))
    ok('Home knows that a lap of it is shared', /1 lap shared/.test(last) && !/Only you/.test(last), last)
    await p.shot('posted')
    step('follows, and asks')
    const his = page.getByRole('article').filter({ hasText: salt }).filter({ hasText: 'Late into the hairpin' }).first()
    await page.mouse.move(phone ? 190 : 650, 500)
    for (let i = 0; i < 40 && !(await his.count()); i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(150) }   // the list holds only what is near
    await his.scrollIntoViewIfNeeded()
    await press(his.getByRole('button', { name: /^Follow/ }))
    ok('that one follows is said, with the way back', await page.getByRole('status').filter({ hasText: 'You follow quick' }).getByRole('button', { name: 'Undo' }).waitFor({ timeout: 5000 }).then(() => true, () => false))
    await press(his.getByRole('button', { name: /comments?$/ }).or(his.getByRole('link', { name: /comments?$/ })).first())
    await page.getByLabel('Add a comment').fill(`How late into C1? ${me}`)
    await press(p.sheet.getByRole('button', { name: 'Send', exact: true }))
    await p.sheet.getByText(`How late into C1? ${me}`).waitFor()
    step('is answered')
    // It stands there from the press on, and with the server a moment later.
    let asked
    for (let i = 0; i < 60 && !asked; i++) { asked = (await him.ask('social/comments', lap.id)).find((c) => c.text.endsWith(me)); if (!asked) await page.waitForTimeout(250) }
    if (!asked) throw new Error('what she asked is not with the server 15 s after it was said')
    await him.ask('social/comment', lap.id, `Thirty metres, ${me}`, undefined, undefined, asked.id)
    await p.sheet.getByText(`Thirty metres, ${me}`).waitFor()
    await press(on('Close', 'button', p.sheet))
    await page.evaluate(() => scrollTo(0, 0))
    await press(page.getByRole('link', { name: /^Activity/ }).filter({ visible: true }).first())
    await page.getByText(/replied to you/).first().waitFor()
    ok('in Activity too, beside his lap and not "Your" lap', await page.getByRole('link', { name: new RegExp(`^${lap.author.name}'s 0:`) }).first().waitFor({ timeout: 10_000 }).then(() => true, () => false))
    await p.shot('answered')
    step('')
    console.log(`     ${phone ? 390 : 1440}: ${p.clicks} presses in all; ${took.map(([s, c, t]) => `${s} ${c} (${t.toFixed(1)} s)`).join(', ')}`)
    ok(`no more presses than it takes (${p.clicks})`, p.clicks <= (phone ? 17 : 16))
    at = `${p.name} at another corner`
    await page.evaluate((h) => { location.hash = h }, `${pair}?p=c5`)
    await told.filter({ hasText: 'C5' }).waitFor()
    ok('another corner opens just before it, with its own figure', await page.waitForFunction(() => { const [a] = document.querySelectorAll('.cmp-stage .now'); return /^0:(1[5-9]|2\d)\./.test(a?.textContent ?? '') }, null, { timeout: 10_000 }).then(() => true, () => false), await p.says(page.locator('.cmp-stage')))
    at = `${p.name} looks for the rest of the tools`
    await page.evaluate(() => { location.hash = '#/analyse' })
    if (phone) await on('Laps', 'tab').click()
    const more = on('More tools'), official = on('Check against official times'), rare = phone ? [official, on('Start')] : [official, on('Start'), on('One frame on'), on('Measure'), on('Grip', 'radio'), on('Add a mark here'), on(/^Find a command/)]
    await more.waitFor()
    await stands(page, () => document.querySelectorAll('main.session :is(a, button, input, select, [role=separator])').length, undefined, { ms: 1500 })   // the last of the page's parts are there
    const shown = () => page.evaluate(() => [...document.querySelectorAll('main.session :is(a, button, input, select, [role=separator])')].filter((e) => e.getClientRects().length).length), few = await shown()
    ok(`what few need is not in the way (${few} controls)`, !(await Promise.all(rare.map((x) => x.isVisible()))).includes(true) && (phone || few <= 45))
    await p.shot('recording')
    await more.focus(); await page.keyboard.press('Enter')
    ok(`and all of it is there at one press of a key (${await shown()})`, await Promise.all(rare.map((x) => x.waitFor({ timeout: 5000 }))).then(() => true, () => false))
    await p.shot('recording-tools')
    await official.focus(); await page.keyboard.press('Enter')
    ok('the check against official times too', await page.getByRole('textbox', { name: /Paste the lap times/ }).waitFor({ timeout: 10_000 }).then(() => true, () => false))
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'detached' })
    await on('Fewer tools').click()
    await official.waitFor({ state: 'hidden' })
    await on('Coaching', 'tab').click()
    const coach = await p.says(page.locator('.where-body'))
    ok('what GPS cannot tell is said once', (coach.match(/GPS (cannot|to) tell/g) ?? []).length === 1, coach)
    await p.ctx.close()
  }
  if (!wide) {
    at = 'nina comes back on another device'
    const back = await person('nina', true)
    await back.page.goto(`${BASE}/#/me`)
    await back.page.getByLabel('E-mail').fill(`nina_${salt}@example.test`)
    await back.on('Send me a code').click(); await back.on('Fill in').click()
    ok('who comes back by a code is offered a passkey', await back.on('Add a passkey').waitFor().then(() => true, () => false))
    await back.on('Not now').click()
    await back.page.getByText(`@nina_${salt}`).first().waitFor()
  }
  ok('no page failed', !errors.length, errors.join('\n'))
} catch (e) {
  bad++; console.log(`FAIL ${at}: ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n')}`)
  if (shots) for (const c of browser.contexts()) for (const g of c.pages()) await g.screenshot({ path: `${shots}/failed.png` }).catch(() => {})
}
await browser.close()
rmSync(dir, { recursive: true, force: true })
console.log(bad ? `${bad} failed` : 'newcomer: all as it should be')
process.exit(bad ? 1 : 0)
