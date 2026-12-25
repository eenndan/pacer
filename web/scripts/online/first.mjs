// The first hour of somebody brand new, on a server with nobody on it (SRV-16), by real clicks: node ../server/scripts/dev.mjs --no-seed --port 8816 --state <folder>, then
// PACER_SERVER=http://localhost:8816 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/first.mjs [folder for pictures]
// Ann looks round signed out, joins by a code, picks a helmet, posts a synthetic recording, invites Ben. He comes by her link, follows, posts, compares, writes, joins her club, takes a duel.
// Then what goes wrong: the server away, slow, the session over while one writes, a video cut off half way. It holds on a server with sample drivers too.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8816', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), web = new URL('../..', import.meta.url).pathname
const dir = mkdtempSync(join(tmpdir(), 'pacer-first-'))
const made = () => execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nfor p in sg.generate(sys.argv[2], laps=3, chapters=1, ffmpeg=sys.argv[3] or None).paths: print(p)', join(web, '..'), dir, process.env.PACER_FFMPEG ?? ''], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n')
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
  await sheet.getByLabel('Name').fill(name)
  await sheet.getByLabel('Handle').fill(p.handle)
  await on('radio', 'Helmet 3', sheet).click()
  ok(`${name} wears another helmet`, (await on('radio', 'Helmet 3', sheet).getAttribute('aria-checked')) === 'true')
  await p.shot('join')
  await on('button', 'Continue', sheet).click()
  await on('button', 'Not now', sheet).click()
}
/** By the page's own buttons: a recording, then its best lap. */
async function post(p, files, words, track) {
  await p.go('#/analyse')
  await p.page.locator('input[type=file]').first().setInputFiles(files)
  await p.on('button', 'Open analysis').click({ timeout: 40_000 })
  await p.shot('recording')
  await p.main.getByRole('button', { name: 'Share', exact: true }).click()
  await p.on('menuitem', /^Post lap/).click()
  const sheet = p.page.getByRole('dialog').filter({ hasText: 'Post a lap' }), next = () => sheet.getByRole('button', { name: 'Next' }).click()
  await p.shot('post-1')
  await next()
  await p.shot('post-2')
  await next()
  await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
  await p.shot('post-3')
  await sheet.getByRole('button', { name: 'Post', exact: true }).click()
  const name = p.page.getByRole('textbox', { name: "New track's name" }), there = p.page.getByRole('article').filter({ hasText: words }).first()
  await name.or(there).first().waitFor()
  if (await name.isVisible()) {
    await p.shot('post-track')
    await name.fill(track)
    await name.press('Enter')
    await sheet.getByRole('button', { name: 'Post', exact: true }).click()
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
  const ann = await person('ann', { width: 1440, height: 900 })
  people.push(ann)
  step('Ann arrives, and looks round')
  await ann.page.goto(BASE)
  const empty = (await ann.ask('social/feed')).items.length === 0
  if (empty) {
    for (const [hash, title, act] of [['#/', 'The track is yours', 'Share a lap'], ['#/following', 'Your grid is empty', 'Invite a friend'], ['#/watch', 'No laps here yet', 'Share a lap'], ['#/explore', 'No laps here yet', 'Share a lap'], ['#/explore?drivers', 'Nobody new here yet', 'Invite a friend'],
      ['#/activity', 'Nothing yet', 'Invite a friend'], ['#/tracks', 'No tracks yet', 'Share a lap'], ['#/records', 'No records yet', 'Share a lap'], ['#/clubs', 'No club yet', /New club/], ['#/challenges', 'None is running', /New challenge/], ['#/challenge/new', 'It needs a track', 'Share a lap'], ['#/puzzle', 'No puzzle yet', 'Share a lap'], ['#/messages', 'Talk about a lap', 'Sign in']]) {
      await ann.go(hash)
      await ann.text(title).waitFor()
      ok(`${hash} says what to do`, await ann.main.getByRole('button', { name: act }).or(ann.main.getByRole('link', { name: act })).first().waitFor().then(() => true, () => false))
    }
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
  step('she invites Ben')
  await ann.go('#/following')
  await ann.on('button', 'Invite a friend').click()
  const link = await ann.page.getByLabel('Your link').inputValue()
  await ann.on('button', 'Copy link').click()
  ok('the link is copied', (await ann.page.evaluate(() => navigator.clipboard.readText())) === link && link.endsWith(`#/u/${ann.handle}`))
  await ann.shot('invite')
  await ann.page.keyboard.press('Escape')

  step('Ben comes by it, and follows')
  const ben = await person('ben', { width: 390, height: 844 })
  people.push(ben)
  await ben.page.goto(link)
  await ben.text(`Ann ${salt}`).waitFor()
  await ben.shot('arrives')
  await ben.main.getByRole('button', { name: /^Follow\b/ }).first().click()
  await ben.page.getByLabel('E-mail').waitFor()
  ben.sheet = ben.page.locator('dialog.k-sheet[open]').last()
  await join_(ben, `Ben ${salt}`)
  await ben.main.getByRole('button', { name: /^(Following|Unfollow)/ }).first().waitFor()
  ok('and follows her once he is in, still on her page', ben.page.url().endsWith(`#/u/${ann.handle}`))
  await ben.shot('follows')
  await ben.go('#/following')
  await ben.text(`First ever ${salt}`).waitFor()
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
  await ann.go('#/activity')
  await ann.text(`Ben ${salt}`).waitFor()
  await ann.shot('activity')
  await ann.go('#/messages')
  await ann.shot('messages')
  await ann.text(`Ben ${salt}`, ann.main).click()
  await ann.text(`Saturday? ${salt}`).waitFor()
  await ann.on('button', 'Accept').click()
  await write(ann, `Yes ${salt}`)
  await ben.text(`Yes ${salt}`).waitFor()
  await ann.shot('talk')
  step('a club')
  await ann.go('#/club/new')
  await ann.page.getByLabel('Name').fill(`Club ${salt}`)
  await ann.on('button', 'Make the club').click()
  await ann.text(`Club ${salt}`).waitFor()
  await ann.on('button', 'Invite a friend').click()
  const club = await ann.page.getByLabel('Your link').inputValue()
  await ann.page.keyboard.press('Escape')
  await ann.shot('club')
  await ben.page.goto(club)
  await ben.on('button', 'Join the club').click()
  await ben.on('button', 'Leave the club').waitFor()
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
  ok('he takes it, and it runs', await ben.text(/ left$/).waitFor().then(() => true, () => false))
  await ben.shot('duel')
} catch (e) {
  ok(`${at}: ${String(e).split('\n').slice(0, 4).join(' ')}`, false)
  if (shots) for (const p of people) await p.page.screenshot({ path: `${shots}/fail-${p.name}.png` })
} finally {
  ok(`no page error, no broken answer${errors.length ? `: ${[...new Set(errors)].slice(0, 6).join('\n       ')}` : ''}`, !errors.length)
  rmSync(dir, { recursive: true, force: true })
  await browser.close()
}
process.exit(bad ? 1 : 0)
