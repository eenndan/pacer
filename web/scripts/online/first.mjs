// The first hour of somebody brand new, on a server with nobody on it (SRV-16), by real clicks: node ../server/scripts/dev.mjs --no-seed --port 8816 --state <folder>, then
// PACER_SERVER=http://localhost:8816 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/first.mjs [folder for pictures]
// Ann looks round signed out, joins by a code, picks a helmet, posts a synthetic recording, invites Ben. He comes by her link, follows, posts, compares, writes, joins her club, takes a duel.
// Then what goes wrong: the server away, slow, the session over while one writes, a video cut off half way. It holds on a server with sample drivers too.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8816', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), web = fileURLToPath(new URL('../..', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'pacer-first-'))
const made = () => execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nfor p in sg.generate(sys.argv[2], laps=3, chapters=1, ffmpeg=sys.argv[3] or None).paths: print(p)', join(web, '..'), dir, process.env.PACER_FFMPEG ?? ''], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n')
/** PACER_SWAP=1: she has the phone, and he the wide window. */
const [wide, phone] = ((all) => (process.env.PACER_SWAP ? all.reverse() : all))([{ width: 1440, height: 900 }, { width: 390, height: 844 }])
let bad = 0, n = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
const errors = []
async function person(name, viewport) {
  const ctx = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'], extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage()
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => errors.push(`${name} ${new URL(page.url()).hash} ${e.stack}`.split('\n').slice(0, 4).join(' ')))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  const seen = (l) => l.filter({ visible: true }).first(), named = (x) => (typeof x === 'string' ? { name: x, exact: true } : { name: x })
  const p = {
    name, page, ctx, handle: `${name}_${salt}`, main: page.getByRole('main'), sheet: page.locator('dialog.k-sheet[open]').last(),
    on: (role, x, of = page) => seen(of.getByRole(role, named(x))), text: (t, of = page) => seen(of.getByText(t)),
    go: (h) => page.evaluate((x) => { location.hash = x }, h),
    shot: async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${String(++n).padStart(2, '0')}-${what}-${name}.png` }) } },
    ask: (path, ...args) => page.evaluate(async ([path, args]) => (await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json()).value, [path, args]),
  }
  return p
}
/** From the open sheet to a named account with another helmet. */
async function join_(p, name) {
  const { sheet, on } = p
  await sheet.getByLabel('E-mail').fill(`${p.handle}@example.test`)
  await p.page.keyboard.press('Enter')
  await on('button', 'Fill in', sheet).click()
  await sheet.getByLabel('Name', { exact: true }).fill(name)
  await sheet.getByLabel('Username').fill(p.handle)
  await on('radio', 'Helmet 3', sheet).click()
  ok(`${name} wears another helmet`, (await on('radio', 'Helmet 3', sheet).getAttribute('aria-checked')) === 'true')
  await p.shot('join')
  await on('button', 'Continue', sheet).click()
}
/** By the page's own buttons: a recording, then its best lap. */
async function post(p, files, words, track) {
  await p.go('#/analyse')
  await p.page.locator('input[type=file]').first().setInputFiles(files)
  await p.on('button', 'Open analysis').click({ timeout: 40_000 })
  await p.shot('recording')
  await p.main.getByRole('button', { name: 'Share', exact: true }).click()
  await p.on('menuitem', /^Post lap/).click()
  const sheet = p.page.getByRole('dialog').filter({ hasText: 'Post a lap' })
  await p.shot('post')
  await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
  await p.shot('post-words')
  await sheet.getByRole('button', { name: /^(Next|Post)$/ }).click()
  const name = p.page.getByRole('textbox', { name: "Track's name" }), there = p.page.getByRole('article').filter({ hasText: words }).first()
  await name.or(there).first().waitFor()
  if (await name.isVisible()) {
    await p.shot('post-track')
    await name.fill(track)
    await name.press('Enter')
  }
  await there.waitFor()
  await p.shot('posted')
  return (await p.ask('social/userLaps', p.handle)).items.find((x) => x.caption === words)
}
let at = ''
const step = (s) => { at = s; console.log(`     ${s}`) }
const people = []
try {
  const film = made()
  const ann = await person('ann', wide)
  people.push(ann)
  step('Ann arrives, and looks round')
  await ann.page.goto(BASE)
  const empty = (await ann.ask('social/feed')).items.length === 0
  if (empty) {
    for (const [hash, title, act] of [['#/', 'The track is yours', 'Post a lap'], ['#/following', 'Your grid is empty', 'Invite a friend'], ['#/watch', 'No laps here yet', 'Post a lap'], ['#/explore', 'No laps here yet', 'Post a lap'], ['#/explore?drivers', 'Nobody new here yet', 'Invite a friend'],
      ['#/activity', 'Nothing yet', 'Invite a friend'], ['#/tracks', 'No tracks yet', 'Post a lap'], ['#/records', 'No records yet', 'Post a lap'], ['#/clubs', 'No club yet', /New club/], ['#/challenges', 'None is running', /New challenge/], ['#/challenge/new', 'It needs a track', 'Post a lap'], ['#/puzzle', 'No puzzle yet', 'Post a lap'], ['#/messages', 'Talk about a lap', 'Sign in']]) {
      await ann.go(hash)
      await ann.text(title).waitFor()
      ok(`${hash} says what to do`, await ann.main.getByRole('button', { name: act }).or(ann.main.getByRole('link', { name: act })).first().waitFor().then(() => true, () => false))
    }
    // Explore leads to the day's two laps only when there are two (SRV-36).
    await ann.go('#/explore')
    ok('no way to a puzzle that is not there', await ann.page.locator('a.ex-puzzle').waitFor({ state: 'detached' }).then(() => true, () => false))
  }
  step('she joins')
  await ann.go('#/me')
  await ann.page.getByLabel('E-mail').waitFor()
  await ann.shot('me')
  ann.sheet = ann.main
  await join_(ann, `Ann ${salt}`)
  await ann.text(`@${ann.handle}`).waitFor()
  await ann.shot('new')
  step('her first lap')
  const one = await post(ann, film, `First ever ${salt}`, `First Ring ${salt}`)
  ok('it is hers', !!one)
  step('her library knows what she shared')
  await ann.go('#/library')
  const marked = (p, on) => p.waitForFunction((on) => { const t = document.querySelector('.lib-under')?.textContent; return !!t && / shared\b/.test(t) === on }, on).then(() => true, () => false)
  ok('the recording is marked as shared from', await marked(ann.page, true))
  await ann.shot('library')
  step('she invites Ben')
  await ann.go('#/following')
  await ann.on('button', 'Invite a friend').click()
  const link = await ann.page.getByLabel('Your link').inputValue()
  await ann.on('button', 'Copy link').click()
  ok('the link is copied', (await ann.page.evaluate(() => navigator.clipboard.readText())) === link && link.endsWith(`#/u/${ann.handle}`))
  await ann.shot('invite')
  await ann.page.keyboard.press('Escape')

  step('Ben comes by it, and follows')
  const ben = await person('ben', phone)
  people.push(ben)
  await ben.page.goto(link)
  await ben.text(`Ann ${salt}`).waitFor()
  await ben.shot('arrives')
  const wayIn = ben.page.locator('#topbar').getByRole('button', { name: 'Sign in', exact: true })
  await ben.go('#/')
  await ben.main.getByRole('article').first().waitFor()
  ok('signed out, the top of Home on a phone has the way in', (await wayIn.isVisible()) === (ben.page.viewportSize().width < 768))
  await ben.shot('signed-out-home')
  if (await wayIn.isVisible()) { await wayIn.click(); await ben.page.getByLabel('E-mail').waitFor(); await ben.shot('sign-in'); await ben.page.keyboard.press('Escape') }
  await ben.go(link.slice(link.indexOf('#')))
  await ben.text(`Ann ${salt}`, ben.main).waitFor()
  await ben.main.getByRole('button', { name: /^Follow\b/ }).first().click()
  await ben.page.getByLabel('E-mail').waitFor()
  ok('the sign-in says what it is for', await ben.page.getByRole('dialog').getByText('To follow a driver: then their new laps are on your Home.').isVisible())
  ben.sheet = ben.page.locator('dialog.k-sheet[open]').last()
  await join_(ben, `Ben ${salt}`)
  await ben.main.getByRole('button', { name: /^(Following|Unfollow)/ }).first().waitFor()
  ok('and follows her once he is in, still on her page', ben.page.url().endsWith(`#/u/${ann.handle}`))
  await ben.shot('follows')
  await ben.go('#/following')
  await ben.text(`First ever ${salt}`).waitFor()
  ok('and is not there any more once he is in', !(await wayIn.isVisible()))
  await ben.shot('home')
  step('his lap, against hers')
  const two = await post(ben, film, `Me too ${salt}`, `First Ring ${salt}`)
  ok('at the same track', two.track.id === one.track.id)
  await ben.go(`#/compare/${one.id}/${two.id}`)
  await ben.text(`Ann ${salt}`).waitFor()
  await ben.shot('compare')
  ok('no figure that is none', !/NaN|undefined/.test(await ben.main.innerText()))
  step('he writes to her')
  await ben.go(`#/u/${ann.handle}`)
  await ben.on('button', 'Message').click()
  const write = async (p, s) => { const box = seen(p.main.getByRole('textbox')); await box.fill(s); await box.press('Enter') }, seen = (l) => l.filter({ visible: true }).first()
  await ben.page.waitForURL(/#\/messages\/./)
  await write(ben, `Saturday? ${salt}`)
  await ben.shot('message')
  await ann.go('#/')
  const dot = ann.page.locator('.messages.asked').filter({ visible: true })
  ok('a request to write is a dot without a number', await dot.first().waitFor().then(() => true, () => false) && !(await ann.page.locator('.messages.new').count()))
  await ann.shot('asked')
  await ann.go('#/activity')
  await ann.text(`Ben ${salt}`).waitFor()
  await ann.shot('activity')
  await ann.go('#/messages')
  await ann.shot('messages')
  ok('which goes with a look at them', await ann.page.locator('.messages.asked').first().waitFor({ state: 'detached' }).then(() => true, () => false))
  await ann.text(`Ben ${salt}`, ann.main).click()
  await ann.text(`Saturday? ${salt}`).waitFor()
  await ann.on('button', 'Accept').click()
  await write(ann, `Yes ${salt}`)
  await ben.text(`Yes ${salt}`).waitFor()
  await ann.shot('talk')
  step('a club')
  await ann.go('#/club/new')
  await ann.page.getByLabel('Name', { exact: true }).fill(`Club ${salt}`)
  await ann.on('button', 'Make the club').click()
  await ann.text(`Club ${salt}`).waitFor()
  await ann.on('button', 'Invite a friend').click()
  const club = await ann.page.getByLabel('Your link').inputValue()
  await ann.page.keyboard.press('Escape')
  await ann.shot('club')
  const far = await (await browser.newContext()).newPage()
  await far.goto(club)
  await far.getByRole('button', { name: 'Join the club' }).click()
  await far.getByLabel('E-mail').waitFor()
  ok('and what joining a club gives, before an address is asked for', await far.getByRole('dialog').getByText(/^To join the club: then its next dates/).isVisible())
  await far.context().close()
  await ben.page.goto(club)
  await ben.on('button', 'Join the club').click()
  await ben.on('button', /^More about/).waitFor()
  await ben.shot('club')
  ok('two in the club', (await ben.ask('social/club', club.split('/').at(-1))).members === 2)
  step('a duel')
  await ann.go('#/duels')
  await ann.on('button', 'New duel').click()
  await ann.on('button', new RegExp(`Ben ${salt}`)).click()
  await ann.shot('duel-new')
  await ann.on('button', /^Challenge Ben/).click()
  await ann.page.waitForURL(/#\/duel\/./)
  await ann.shot('duel')
  await ben.go('#/duels')
  await ben.on('button', /^Accept|^Take/).waitFor()
  await ben.shot('duels')
  await ben.on('button', /^Accept|^Take/).click()
  ok('he takes it, and it runs', await ben.text(/ left( ·|$)/).waitFor().then(() => true, () => false))
  await ben.shot('duel')

  // ---- what goes wrong: told plainly, and nothing typed is lost
  const line = /\/(api|media)\//, away = (p) => p.ctx.route(line, (r) => r.abort()), back = (p) => p.ctx.unroute(line), bar = (p) => p.page.locator('.off-line'), talk = (p) => p.main.getByRole('textbox').filter({ visible: true }).first()
  step('the server is away')
  await ben.go(`#/messages/${(await ben.ask('community/messages/threads')).items[0].id}`)
  await ben.text(`Yes ${salt}`).waitFor()
  await away(ben)
  await talk(ben).fill(`Kept ${salt}`)
  await talk(ben).press('Enter')
  await bar(ben).waitFor()
  await ben.shot('away-message')
  // It is tried again by itself for 45 s (online/due.ts), and that is said; then he has it back.
  ok('that a message is not sent yet is said', await bar(ben).filter({ hasText: 'Not sent yet' }).waitFor().then(() => true, () => false))
  ok('a message that did not go is back in its field', await (async () => { for (let i = 0; i < 140; i++) { if ((await talk(ben).inputValue()) === `Kept ${salt}`) return true; await ben.page.waitForTimeout(500) } return false })())
  const field = await ben.main.locator('.ms-say').boundingBox(), over = async (l) => { const b = await l.boundingBox().catch(() => null); return !!b && b.y + b.height > field.y && b.y < field.y + field.height }
  ok('and what says so is not over it', !(await over(bar(ben))) && !(await over(ben.page.locator('.k-toasts > *').last())))
  await ben.go('#/activity')
  await ben.on('button', 'Try again').waitFor()
  await ben.shot('away-activity')
  await ben.go('#/')
  await ben.page.locator('.st-row[aria-busy=false]').waitFor()
  ok('Hot laps are there as they were last seen', await ben.page.locator('.st-wait').count() === 0)
  // ...and where they never were seen here, still circles say that nothing is on its way.
  await ben.page.evaluate(() => new Promise((done, not) => { const q = indexedDB.open('pacer-online'); q.onerror = not; q.onsuccess = () => { const t = q.result.transaction('answers', 'readwrite'), s = t.objectStore('answers'), all = s.getAllKeys(); all.onsuccess = () => { for (const k of all.result) if (String(k).startsWith('community/stories/rings ')) s.delete(k) }; t.oncomplete = () => { q.result.close(); done() } } }))
  await ben.go('#/activity')
  await ben.go('#/')
  await ben.page.locator('.st-wait .off-still').first().waitFor()
  await ben.page.locator('.st-wait').first().scrollIntoViewIfNeeded()
  await ben.shot('away-home')
  // Back for one question only: what asks again then, and fails again, asks once more when the line is there (SRV-42).
  const probe = '**/api/more/account/state', once = ben.page.waitForResponse(probe, { timeout: 90_000 })
  await ben.ctx.route(probe, (r) => r.continue())
  await once
  await ben.page.waitForTimeout(1500)
  await ben.ctx.unroute(probe)
  await back(ben)
  await bar(ben).waitFor({ state: 'detached', timeout: 90_000 })
  ok('back, the page fills by itself', await ben.page.locator('.st-wait').first().waitFor({ state: 'detached' }).then(() => true, () => false) && !(await ben.on('button', 'Try again').count()))
  await ben.shot('back-home')
  step('it is slow')
  await ben.ctx.route(line, async (r) => { await new Promise((f) => setTimeout(f, 9000)); await r.continue().catch(() => {}) })
  await ben.go('#/clubs')
  await bar(ben).filter({ hasText: 'slow' }).waitFor()
  await ben.shot('slow')
  await ben.text(`Club ${salt}`).waitFor()
  ok('slow is said, and it comes', true)
  await ben.ctx.unroute(line)
  step('the session ends while he writes')
  await ben.go('#/club/new')
  await ben.page.getByLabel('Name', { exact: true }).fill(`Late ${salt}`)
  await ben.ctx.clearCookies()
  await ben.on('button', 'Make the club').click()
  await ben.text('You were signed out').waitFor()
  await ben.shot('signed-out')
  await ben.on('button', 'Close', ben.sheet).click()
  ok('closed, what he wrote is there', (await ben.page.getByLabel('Name', { exact: true }).inputValue()) === `Late ${salt}`)
  await ben.on('button', 'Make the club').click()
  await ben.page.getByLabel('E-mail').fill(`${ben.handle}@example.test`)
  await ben.page.keyboard.press('Enter')
  await ben.on('button', 'Fill in').click()
  await ben.page.waitForURL(/#\/club\/(?!new)/)
  ok('signed in again, it is done', true)
  step('a video breaks off half way')
  await ben.go('#/analyse')
  await ben.main.getByRole('button', { name: 'Share', exact: true }).click()
  await ben.on('menuitem', /^Post lap/).click()
  const sheet = ben.page.getByRole('dialog').filter({ hasText: 'Post a lap' })
  await sheet.getByRole('button', { name: 'Lap', exact: true }).click()
  await sheet.getByText('Lap 2', { exact: true }).first().click()
  await sheet.getByRole('button', { name: 'Words', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Caption' }).fill(`Broken ${salt}`)
  await away(ben)
  await sheet.getByRole('button', { name: 'Post', exact: true }).click()
  await sheet.getByRole('alert').first().waitFor({ timeout: 80_000 })
  await ben.shot('away-post')
  ok('a post that did not go keeps its words', (await sheet.getByRole('combobox', { name: 'Caption' }).inputValue()) === `Broken ${salt}`)
  await back(ben)
  const net = await ben.ctx.newCDPSession(ben.page), speed = (offline, uploadThroughput) => net.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput })
  await net.send('Network.enable')
  await speed(false, 12_000)
  await sheet.getByRole('button', { name: 'Post', exact: true }).click()
  await ben.text(`Broken ${salt}`).waitFor({ timeout: 60_000 })
  await ben.text(/Sending video [1-9]\d?%/).waitFor({ timeout: 60_000 })
  await ben.shot('sending')
  // Home, with no recording open, and the video still on its way: a new version waits for its end.
  await ben.go('#/')
  await ben.page.reload()
  await ben.text(/Sending video [1-9]\d?%/).first().waitFor({ timeout: 60_000 })
  await ben.page.waitForFunction(() => document.querySelector('link[rel=manifest]'), null, { timeout: 60_000 })
  const same = await ben.page.evaluate(async () => {
    window.__same = true
    for (let i = 0; i < 2; i++) navigator.serviceWorker.dispatchEvent(new Event('controllerchange'))
    const now = Date.now, hide = (on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')) }
    hide(true); Date.now = () => now() + 40 * 60_000; hide(false); Date.now = now
    await new Promise((f) => setTimeout(f, 1500))
    return window.__same
  }).catch(() => false)
  ok('a new version does not break off a video on its way', same)
  await speed(true, 0)
  await ben.text(/waits for the connection/).waitFor({ timeout: 60_000 })
  await ben.shot('broken-off')
  ok('that it waits is said', true)
  await speed(false, -1)
  await ben.page.reload()
  const three = (await ben.ask('social/userLaps', ben.handle)).items.find((x) => x.caption === `Broken ${salt}`)
  let state
  for (let i = 0; i < 40 && state !== 'ready'; i++) { state = (await ben.ask('social/post', three.id)).media?.state; await ben.page.waitForTimeout(1000) }
  ok(`after a reload it goes on by itself (${state})`, state === 'ready')
  await ben.go(`#/lap/${three.id}`)
  await ben.shot('sent')
  // As it is when the page was closed while the video was being made: what is there is the lap, its recording and "Try again" (SRV-31).
  step('a video is made again')
  await ben.ask('social/setMedia', three.id, { state: 'failed', line: 'It broke off.' })
  await ben.go('#/analyse')
  await ben.page.locator('input[type=file]').first().setInputFiles(film)
  await ben.main.getByRole('button', { name: 'Share', exact: true }).waitFor({ timeout: 40_000 })
  await ben.go(`#/lap/${three.id}`)
  await ben.on('button', 'Try again').click()
  state = ''
  for (let i = 0; i < 40 && state !== 'ready'; i++) { state = (await ben.ask('social/post', three.id)).media?.state; await ben.page.waitForTimeout(1000) }
  ok(`off the recording it came from (${state})`, state === 'ready')
  step('the film plays in a story too')   // SRV-101: the list said that there is one, and nobody asked where
  await ben.ask('community/stories/addStory', { key: `first-story-${salt}`, attach: { kind: 'lap', postId: three.id } })
  await ben.go(`#/stories/${ben.handle}`)
  ok('and moves', await ben.page.waitForFunction(() => [...document.querySelectorAll('video.st-still')].some((v) => v.currentTime > 0.3), null, { timeout: 15_000 }).then(() => true, () => false))
  step('a shared lap deleted on another device')
  const his = (await ben.ask('social/userLaps', ben.handle)).items
  await ben.go('#/library')
  ok('his recording is marked', await marked(ben.page, true))
  for (const x of his) await ben.ask('social/remove', x.id)
  await ben.page.reload()
  ok('and is not once the laps are gone', await marked(ben.page, false))
} catch (e) {
  ok(`${at}: ${String(e).split('\n').slice(0, 4).join(' ')}`, false)
  if (shots) for (const p of people) await p.page.screenshot({ path: `${shots}/fail-${p.name}.png` })
  for (const p of people) console.log(`     ${p.name} has ${new URL(p.page.url()).hash}: ${(await p.page.locator('body').innerText().catch(() => 'no page')).replace(/\s+/g, ' ').slice(0, 700)}`)
} finally {
  ok(`no page error, no broken answer${errors.length ? `: ${[...new Set(errors)].slice(0, 6).join('\n       ')}` : ''}`, !errors.length)
  rmSync(dir, { recursive: true, force: true })
  await browser.close()
}
process.exit(bad ? 1 : 0)
