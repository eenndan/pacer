// Two drivers together, and what goes wrong between them (SRV-59), on a server with nothing on it yet: node ../server/scripts/dev.mjs --no-seed --port 8871 --state <folder>, then
// PACER_SERVER=http://localhost:8871 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/together.mjs [folder for pictures]
// Two made-up recordings with films, their GPS wandering by 4 and 5 m, both timed at a guessed line. Ann posts; Ben posts, is told the same difference everywhere, posts a comparison;
// she answers it by voice. Then: the network goes as he posts, he goes back after fifty pages, a finger holds the lap as the films are matched, she takes her lap away. Some 3 minutes.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8871', shots = process.argv[2], web = fileURLToPath(new URL('../..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-together-'))
const MAKE = `import sys, datetime as dt; sys.path[:0] = [sys.argv[1], sys.argv[1] + '/web/scripts']
import make_line_film as ml
from studio.dev import synth_gopro as sg
H = sg.Habit
for name, seed, drift, habit in (('ann', 11, 4.0, None), ('ben', 12, 5.0, (H(1, grip=.90, brake=.80), H(4, grip=.95, brake=.95)))):
    sg.START_UTC = dt.datetime(2026, 6, 1, 10 if name == 'ann' else 14, tzinfo=dt.UTC)
    sg.generate(f'{sys.argv[2]}/{name}', seed=seed, laps=8, chapters=1, ffmpeg=sys.argv[3] or None, video=ml.picture_of(False), gps_drift=(drift, 30.0), line_wander_m=0.7, habit=habit)`
let bad = 0, step = '', shot = 0
const people = []
const said = [], ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : `: ${saw}${said.length ? `; the browser said: ${said.slice(-6).join(' | ')}` : ''}`}`) }, now = (s) => { step = s; console.log(`     ${s}`) }, errors = []
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
setTimeout(() => { console.log(`FAIL stopped after 8 minutes: ${step}`); void browser.close().finally(() => process.exit(2)) }, 480_000).unref()
async function person(name, viewport, touch) {
  const ctx = await browser.newContext({ locale: 'en-GB', viewport, hasTouch: touch, isMobile: touch, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage()
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.stack}`.split('\n').slice(0, 3).join(' ')))
  // What the matching of the films gives up over is said there and nowhere else (compare/filmed.ts).
  page.on('console', (m) => { if (/^\[/.test(m.text())) said.push(`${name} ${m.text()}`.slice(0, 200)) })
  page.on('requestfailed', (r) => { if (/\/media\//.test(r.url())) said.push(`${name} ${r.failure()?.errorText} ${r.url().split('/media/')[1].slice(0, 30)}`) })
  await page.goto(BASE)
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => (await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json()).value, [path, args])
  await ask('more/account/local', name)
  await page.reload()
  const p = { page, ctx, ask, main: page.getByRole('main'), sheet: page.locator('dialog[open]').last(), wait: (ms) => page.waitForTimeout(ms),
    on: (n, role = 'button', of = page) => of.getByRole(role, typeof n === 'string' ? { name: n, exact: true } : { name: n }).filter({ visible: true }).first(),
    go: async (h, ms = 2500) => { await page.evaluate((x) => { location.hash = x }, h); await page.waitForTimeout(ms) },
    text: async () => (await page.locator('body').innerText()).replace(/\s+/g, ' '),
    look: async (h, ms) => { await p.go(h, ms); return p.text() },
    shot: async (what) => { if (shots) await page.screenshot({ path: `${shots}/${String(++shot).padStart(2, '0')}-${what}-${name}.png` }) },
    open: async (of) => { await p.go('#/analyse', 500); await page.locator('input[type=file]').first().setInputFiles(join(dir, of, 'GX019001.MP4')); await p.main.getByRole('button', { name: 'Share', exact: true }).or(p.on('Open analysis')).first().waitFor({ timeout: 90_000 }); await p.on('Open analysis').click({ timeout: 4000 }).catch(() => {}) },
    /** From the open recording. `lap`: its time, else the best; `last`: what is done instead of the last press. */
    post: async (words, { lap, track, last } = {}) => {
      await p.main.getByRole('button', { name: 'Share', exact: true }).click()
      await p.on(/^Post lap/, 'menuitem').click()
      await page.getByRole('combobox', { name: 'Caption' }).waitFor()
      if (lap) { await p.on('Lap').click(); await p.wait(1500); await p.sheet.locator('button, label', { hasText: lap }).last().click(); await p.on('Words').click() }
      await p.wait(1200)
      await page.getByRole('combobox', { name: 'Caption' }).fill(words)
      await last?.()
      await p.on(track ? 'Next' : 'Post').click()
      // Nobody has been here: it asks what the track is called.
      if (track) { await p.sheet.getByLabel("Track's name").fill(track); await page.keyboard.press('Enter') }
    } }
  people.push(p)
  return p
}
// Names and figures are held to those of the two alone, so on a server that has anything already (somebody else's, on a port that was taken) nothing is done.
const there = (await (await fetch(`${BASE}/api/social/tracks`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: '{}' })).json()).value
if (!Array.isArray(there) || there.length) { console.log(`FAIL ${BASE} is not an empty server: start one of its own`); await browser.close(); process.exit(2) }
try {
  execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', MAKE, join(web, '..'), dir, process.env.PACER_FFMPEG ?? ''], { stdio: ['ignore', 'ignore', 'inherit'] })
  const ann = await person('ann', { width: 1440, height: 900 }, false), ben = await person('ben', { width: 390, height: 844 }, true)
  const lapOf = async (p, who, n = 1) => { for (let i = 0; i < 40; i++) { const l = (await p.ask('social/userLaps', who))?.items ?? []; if (l.length >= n) return l[0]; await p.wait(500) } throw new Error(`${who} has no lap ${n}`) }

  now('Ann posts a lap with its film, Ben one of his own')
  await ben.go('#/', 2500)   // empty as he looks
  await ann.open('ann'); await ann.post('Quick one', { track: 'Mira Ring' })
  const a = await lapOf(ben, 'ann')
  await ben.go('#/tracks', 800)
  ok('Home, seen empty, has the lap posted since', (await ben.look('#/')).includes('Quick one'))
  await ben.open('ben')
  await ben.post('Afternoon run')
  const b = await lapOf(ann, 'ben'), tracks = await ben.ask('social/tracks')
  ok('one track, though each line was guessed', tracks.length === 1 && b.track.id === a.track.id, JSON.stringify(tracks.map((t) => t.name)))

  // The films are made after the laps are there. On a machine with others at work his was not (4 %) as all that follows was done, and there was nothing to match: red on five pull requests.
  const filmed = async (p, id) => { for (let i = 0; i < 300; i++) { if ((await p.ask('social/post', id))?.media?.video) return true; await p.wait(1000) } return false }
  ok('both laps have their film', await filmed(ann, a.id) && await filmed(ben, b.id), 'not in 5 minutes')

  now('the same difference everywhere')
  // Compare says it in words, with who was quicker (SRV-104).
  const s = (b.lapTimeS - a.lapTimeS).toFixed(3), by = `+${s}`
  for (const [where, h, words = by] of [['the lap', `#/lap/${b.id}`], ['the board', `#/track/${a.track.id}`], ['Compare', `#/compare/${a.id}/${b.id}?by=lap`, `was ${s} s quicker`]]) { const t = await ben.look(h, 4500); ok(`${words} on ${where}`, t.includes(words), t.slice(60, 400)) }
  await ben.shot('compare')

  now('a finger on the lap while the films are matched')
  // A comparison opened before both films are there matches nothing, then or later: on a busy machine the second was still made as the finger came down, and the walk waited for what had not begun (SRV-102).
  const ready = async () => (await Promise.all([a, b].map((l) => ben.ask('social/post', l.id)))).every((p) => p?.media?.state === 'ready')
  for (let i = 0; i < 240 && !(await ready()); i++) await ben.wait(500)
  ok('both films are there', await ready())
  const says = async () => /Placed by the two films/.test(await ben.text())
  await ben.on(/^Pause/).click({ timeout: 1500 }).catch(() => {})
  await ben.page.evaluate(async () => { const d = (await indexedDB.databases()).map((x) => x.name).find((x) => x.startsWith('pacer@')), db = await new Promise((r) => { const q = indexedDB.open(d); q.onsuccess = () => r(q.result) }); await new Promise((r) => { const t = db.transaction('social', 'readwrite'), s = t.objectStore('social'), q = s.getAllKeys(); q.onsuccess = () => { for (const k of q.result) if (String(k).startsWith('~place:')) s.delete(k) }; t.oncomplete = r }); db.close() })
  await ben.page.reload()
  await ben.on(/^Pause/).click({ timeout: 8000 }).catch(() => {})
  const box = await ben.page.locator('.cs input[type=range]').first().boundingBox()
  await ben.page.mouse.move(box.x + 80, box.y + box.height / 2); await ben.page.mouse.down()
  if (await says()) console.log('     (matched before the finger was down: not tried)')
  else { await ben.wait(15_000); ok('nothing changes under it', !(await says())) }
  await ben.page.mouse.up()
  const from = Date.now()
  // As long as the page says that it is at it: how long that takes is the machine's (65 s alone on four processors, more than 90 on GitHub's). One that has stopped gets 15 s.
  const at_it = async () => /films are being matched/i.test(await ben.text())
  for (let idle = 0; idle < 10 && Date.now() - from < 400_000 && !(await says()); idle = (await at_it()) ? 0 : idle + 1) await ben.wait(1500)
  // Given up over, never begun, or kept as "the films told nothing" (`cm` with none in it): three things that look alike on the page.
  const placed = async () => JSON.stringify(await ben.page.evaluate(async () => { const d = (await indexedDB.databases()).map((x) => x.name).find((x) => x.startsWith('pacer@')), db = await new Promise((r) => { const q = indexedDB.open(d); q.onsuccess = () => r(q.result) }), all = await new Promise((r) => { const q = db.transaction('social').objectStore('social').getAll(); q.onsuccess = () => r(q.result) }); db.close(); return { kept: all.filter((x) => String(x.id).startsWith('~place:')).map((x) => ({ cm: x.cm.length, ago: Date.now() - x.at })), decoder: typeof VideoDecoder, drawn: document.visibilityState } }))
  const is = await says(), why = is ? '' : await placed()
  ok('let go of, the laps are placed by their films', is, `${why}; not in ${((Date.now() - from) / 1000).toFixed(0)} s; the page: ${(await ben.text()).slice(0, 400)}`)
  console.log(`     (${((Date.now() - from) / 1000).toFixed(0)} s after it was let go of; ${await at_it() ? 'still at it' : 'not at it'}, ${await ben.on(/^Pause/).count() ? 'plays' : 'stands'})`)

  now('he posts a comparison, she answers with that very lap, by voice')
  await ben.go(`#/analysis/new?a=${b.id}&b=${a.id}`, 5000)
  await ben.page.getByLabel('Title').fill('Where is it?'); await ben.on('Post').click()
  await ben.page.waitForURL(/#\/analysis\/an-/)
  const asked = ben.page.url().split('#')[1]
  await ann.page.evaluate(() => { const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); navigator.mediaDevices.getUserMedia = async () => d.stream.clone() })
  await ann.go(`#${asked}`, 4000)
  await ann.on('Answer with my lap').click()
  await ann.on('Record your voice', 'link').click({ timeout: 10_000 }).catch(() => {})
  const may = /compare/.test(ann.page.url())
  ok('she may answer', may, await ann.page.locator('.k-toast').allInnerTexts().then(String))
  if (may) {
    await ann.on('Record').click(); await ann.wait(6500); await ann.on('Stop').click(); await ann.on(/^Post it/).click()
    await ann.page.waitForURL(/talk=/); await ann.on('Post', 'button', ann.main).click(); await ann.page.waitForURL(/#\/analysis\/an-/)
    await ann.shot('answer')
    ok('his page shows her answer', (await ben.look(`#${asked}`, 4000)).includes('1 answer'))
  }

  now('the network goes as he posts another')
  await ben.open('ben')
  let cut = false
  await ben.post('On a bad line', { lap: '0:45.548', last: () => ben.ctx.route('**/*', async (r) => { if (cut || r.request().method() !== 'PUT') return r.continue(); cut = true; await ben.ctx.setOffline(true); return r.abort() }) })
  for (let i = 0; i < 20 && !cut; i++) await ben.wait(500)
  await ben.go('#/', 3000); await ben.ctx.setOffline(false); await ben.wait(6000); await ben.ctx.unroute('**/*')
  const c = await lapOf(ann, 'ben', 2)
  await ben.go('#/tracks')
  ok('it is on Home once the line is back', cut && (await ben.look('#/', 3500)).includes('On a bad line'))
  ok('and its film went up by itself', await filmed(ann, c.id))
  await ben.page.reload()
  const lib = await ben.look('#/library', 3500)
  ok('the recording has the track\'s name', lib.includes('Mira Ring') && !lib.includes('My track'), lib.slice(0, 300))

  now('back, after fifty pages')
  for (let i = 0; i < 52; i++) await ben.go(i % 2 ? '#/tracks' : '#/library', 40)
  await ben.go(`#/lap/${b.id}`, 3500); await ben.page.evaluate(() => scrollTo(0, 260)); await ben.wait(500)
  await ben.go('#/tracks'); await ben.page.goBack(); await ben.wait(3000)
  const y = await ben.page.evaluate(() => Math.round(scrollY))
  ok('to where he was on the page', Math.abs(y - 260) < 5, y)

  now('she takes her lap back while he compares it')
  await ben.go(`#/compare/${a.id}/${b.id}`, 4000)
  await ann.ask('social/edit', a.id, { visibility: 'private' }).catch(() => {})
  if ((await ben.ask('social/post', a.id))) { await ann.go(`#/lap/${a.id}`, 3000); await ann.main.getByRole('button', { name: /More/ }).first().click(); await ann.sheet.getByRole('button', { name: /^Who can see it/ }).click(); await ann.page.locator('dialog.k-sheet').last().getByRole('button', { name: /^Only me/ }).click(); await ann.wait(1500); await ann.page.keyboard.press('Escape') }
  ok('nobody else has it', !(await ben.ask('social/post', a.id)))
  await ben.page.reload(); await ben.wait(1500)
  let told = false
  for (let i = 0; i < 12 && !told; i++) { told = /not shared with you/.test(await ben.text()); await ben.wait(400) }
  ok('he is told so, and Compare still stands', told)
  for (const [h, words] of [[`#/lap/${a.id}`, "isn't here any more"], [`#${asked}`, "isn't here any more"]]) ok(`${h.slice(2, 10)} says it is gone`, (await ben.look(h, 3000)).includes(words))
  ok('no page failed', !errors.length, errors.join('\n'))
} catch (e) { bad++; console.log(`FAIL ${step}: ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n')}`); for (const p of people) await p.shot('failed') }
await browser.close()
rmSync(dir, { recursive: true, force: true })
console.log(bad ? `${bad} failed` : 'together: all as it should be')
process.exit(bad ? 1 : 0)
