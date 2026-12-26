// Two people in two browsers on one server, with real clicks (SRV-15): PACER_SERVER=http://localhost:8787 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/two.mjs [folder for pictures]
// The server has the demo's laps (no --no-seed). Ann shares a recording's lap with its video; Ben finds it, follows her, likes, comments, shares one of his own, compares, writes to her; she is told as it happens.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), web = new URL('../..', import.meta.url).pathname
const dir = mkdtempSync(join(tmpdir(), 'pacer-two-'))
/** A recording nobody filmed, with a picture that can be read. */
const made = () => execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nfor p in sg.generate(sys.argv[2], laps=3, chapters=1, ffmpeg=sys.argv[3] or None).paths: print(p)', join(web, '..'), dir, process.env.PACER_FFMPEG ?? ''], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n')
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
const errors = []
async function person(name, viewport) {
  const ctx = await browser.newContext({ viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(25_000)
  page.on('pageerror', (e) => errors.push(`${name} ${new URL(page.url()).hash} ${e.stack}`.split('\n').slice(0, 4).join(' ')))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  await page.goto(BASE)
  await page.evaluate(async (h) => { await fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }) }, handle)
  await page.reload()
  const on = (role, n) => page.getByRole(role, typeof n === 'string' ? { name: n, exact: true } : { name: n })
  return { page, on, handle, main: page.getByRole('main'), go: async (h) => { await page.evaluate((x) => { location.hash = x }, h) }, shot: async (n) => { if (shots) { await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/${n}-${name}.png` }) } },
    ask: (path, ...args) => page.evaluate(async ([path, args]) => (await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json()).value, [path, args]) }
}
/** Opens a file, and posts its best lap with these words; answers with the lap's id. */
async function post(p, files, words) {
  await p.go('#/analyse')
  await p.page.locator('input[type=file]').first().setInputFiles(files)
  await p.on('button', 'Open analysis').click({ timeout: 40_000 })
  await p.main.getByRole('button', { name: 'Share', exact: true }).click()
  await p.on('menuitem', /^Post lap/).click()
  const sheet = p.page.getByRole('dialog').filter({ hasText: 'Post a lap' })
  await sheet.getByRole('combobox', { name: 'Caption' }).waitFor()
  await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
  await p.shot('share')
  await sheet.getByRole('button', { name: 'Post', exact: true }).click()
  // A track that nobody knows asks its name first.
  const name = p.page.getByRole('textbox', { name: "New track's name" }), there = p.page.getByRole('article').filter({ hasText: words }).first()
  await name.or(there).first().waitFor()
  if (await name.isVisible()) {
    // Ben's file is of a track of the demo's: without them it is new too, and has nobody's lap to be beside.
    if (files.endsWith?.('.vbo')) throw new Error('this server has not the demo\'s laps: start it without --no-seed')
    ok('a new track is asked its name', (await name.inputValue()) === '')
    await name.fill(`Two Ring ${salt}`)
    await name.press('Enter')
    await sheet.getByRole('button', { name: 'Post', exact: true }).click()
  }
  await p.page.getByRole('article').filter({ hasText: words }).first().waitFor()
  return (await p.ask('social/userLaps', p.handle)).items.find((x) => x.caption === words).id
}
let at = ''
const step = (s) => { at = s; console.log(`     ${s}`) }
try {
  const [ann, ben] = await Promise.all([person('ann', { width: 1440, height: 900 }), person('ben', { width: 390, height: 844 })])
  step('Ann posts a recorded lap with its video')
  const one = await post(ann, made(), `Ann's ${salt}`)
  ok("it is hers", !!one)
  step('Ben finds her and follows')
  await ben.go(`#/u/${ann.handle}`)
  await ben.main.getByRole('button', { name: /^Follow\b/ }).first().click()
  await ben.main.getByRole('button', { name: /^(Following|Unfollow)/ }).first().waitFor()
  await ben.shot('profile')
  step('her lap, with its film')
  await ben.go(`#/lap/${one}`)
  await ben.page.getByText(`Ann's ${salt}`).first().waitFor()
  let media
  for (let i = 0; i < 40; i++) { media = (await ben.ask('social/post', one)).media; if (media?.state === 'ready' || media?.state === 'failed') break; await ben.page.waitForTimeout(1000) }
  ok(`the film came up to the server (${media?.state ?? 'none'})`, media?.state === 'ready')
  await ben.page.reload()
  const film = ben.page.locator('video').first()
  await film.waitFor({ state: 'attached' }).catch(() => {})
  ok('and plays for Ben', await ben.page.waitForFunction(() => [...document.querySelectorAll('video')].some((v) => v.currentTime > 0.2 && v.videoWidth), null, { timeout: 20_000 }).then(() => true, () => false))
  await ben.shot('lap')
  await ben.main.getByRole('button', { name: /^Like/ }).first().click()
  step('he comments')
  await ben.ask('social/comment', one, `Late on the brakes ${salt}`)
  step('Ann is told, without asking')
  await ann.go('#/activity')
  await ann.page.getByText(`Late on the brakes ${salt}`).first().waitFor()
  await ann.shot('activity')
  ok('a like, a follow and a comment', (await ann.ask('social/activity')).items.map((i) => i.kind).sort().join() === 'comment,follow,like')
  step('Ben posts one of his own, from another logger')
  const file = join(dir, 'friday.vbo')
  execFileSync(join(web, 'node_modules/.bin/tsx'), [join(web, 'src/demux/logger_synth.ts'), file, 'sample', 's2'], { stdio: 'pipe' })
  const two = await post(ben, file, `Ben's ${salt}`), his = await ben.ask('social/post', two)
  step('beside a quicker lap there')
  const other = (await ben.ask('social/leaderboard', his.track.id)).find((e) => e.post.id !== two).post
  await ben.go(`#/compare/${two}/${other.id}`)
  await ben.page.getByText(other.author.name).first().waitFor()
  await ben.page.getByText(/ is quicker in C\d/).first().waitFor()
  ok('no figure that is none', !/NaN|undefined/.test(await ben.main.innerText()))
  await ben.shot('compare')
  step('a message, and an answer while both look')
  const thread = await ben.ask('community/messages/startThread', [ann.handle])
  await ann.go(`#/messages/${thread.id}`)
  await ben.go(`#/messages/${thread.id}`)
  const write = async (p, s) => { const box = p.main.getByRole('textbox').first(); await box.fill(s); await box.press('Enter') }
  await write(ben, `Same day on Friday? ${salt}`)
  await ann.main.getByText(`Same day on Friday? ${salt}`).filter({ visible: true }).first().waitFor()
  ok('Ann sees it as it comes', true)
  await ann.shot('message')
  const accept = ann.on('button', /^Accept/)
  if (await accept.count()) await accept.first().click()
  await write(ann, `Yes. ${salt}`)
  await ben.main.getByText(`Yes. ${salt}`).filter({ visible: true }).first().waitFor()
  ok('and Ben the answer', true)
  await ben.shot('message')
  step('she makes it private')
  await ann.ask('social/setVisibility', one, 'private')
  await ben.go('#/')
  await ben.go(`#/lap/${one}`)
  await ben.page.getByText(/isn.t here/).first().waitFor()
  ok('and it is gone for him', true)
  await ben.go('#/')
  await ben.page.getByRole('article').first().waitFor()
  await Promise.all([ben.shot('home'), ann.go('#/').then(() => ann.page.getByRole('article').first().waitFor()).then(() => ann.shot('home'))])
} catch (e) {
  ok(`${at}: ${String(e).split('\n').slice(0, 3).join(' ')}`, false)
  if (shots) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shots}/fail-${i}.png` })
} finally {
  ok(`no page error, no broken answer${errors.length ? `: ${[...new Set(errors)].slice(0, 6).join('\n       ')}` : ''}`, !errors.length)
  rmSync(dir, { recursive: true, force: true })
  await browser.close()
}
process.exit(bad ? 1 : 0)
