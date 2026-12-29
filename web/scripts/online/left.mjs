// What was left open after two drivers walked the whole app (SRV-64), on a server with nothing on it yet: node ../server/scripts/dev.mjs --no-seed --port 8871 --state <folder>, then
// PACER_SERVER=http://localhost:8871 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/left.mjs [folder for pictures]
// Ann posts with the times of the film on, and says the day she drove; Ben, on a phone, posts, compares and is challenged; then she takes the lap away, and blocks him. Some 3 minutes.
import { webm } from '../../../server/scripts/files.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8871', shots = process.argv[2], web = fileURLToPath(new URL('../..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-left-'))
const MAKE = `import sys, datetime as dt; sys.path[:0] = [sys.argv[1], sys.argv[1] + '/web/scripts']
import make_line_film as ml
from studio.dev import synth_gopro as sg
H = sg.Habit
for name, seed, drift, habit in (('ann', 11, 4.0, None), ('ben', 12, 5.0, (H(1, grip=.90, brake=.80), H(4, grip=.95, brake=.95)))):
    sg.START_UTC = dt.datetime.fromisoformat(sys.argv[4]).replace(hour=10 if name == 'ann' else 14, tzinfo=dt.UTC)
    sg.generate(f'{sys.argv[2]}/{name}', seed=seed, laps=8, chapters=1, ffmpeg=sys.argv[3] or None, video=ml.picture_of(False), gps_drift=(drift, 30.0), line_wander_m=0.7, habit=habit)`
const DROVE = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10), SAID = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(DROVE))
let bad = 0, step = '', shot = 0
const people = [], errors = []
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : `: ${saw}`}`) }, now = (s) => { step = s; console.log(`     ${s}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
setTimeout(() => { console.log(`FAIL stopped after 8 minutes: ${step}`); void browser.close().finally(() => process.exit(2)) }, 480_000).unref()
async function person(name, viewport, touch) {
  const ctx = await browser.newContext({ locale: 'en-GB', timezoneId: 'Europe/London', viewport, hasTouch: touch, isMobile: touch, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage()
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.stack}`.split('\n').slice(0, 3).join(' ')))
  await page.goto(BASE)
  const tell = (path, ...args) => page.evaluate(async ([path, args]) => (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(), [path, args])
  const ask = async (...a) => (await tell(...a)).value
  await ask('more/account/local', name)
  await page.reload()
  const p = { page, ctx, ask, tell, main: page.getByRole('main'), wait: (ms) => page.waitForTimeout(ms),
    on: (n, role = 'button', of = page) => of.getByRole(role, typeof n === 'string' ? { name: n, exact: true } : { name: n }).filter({ visible: true }).first(),
    go: async (h, ms = 2500) => { await page.evaluate((x) => { location.hash = x }, h); await page.waitForTimeout(ms) },
    text: async () => (await page.locator('body').innerText()).replace(/\s+/g, ' '),
    shot: async (what) => { if (shots) await page.screenshot({ path: `${shots}/${String(++shot).padStart(2, '0')}-${what}-${name}.png` }) },
    open: async () => { await p.go('#/analyse', 500); await page.locator('input[type=file]').first().setInputFiles(join(dir, name, 'GX019001.MP4')); await p.main.getByRole('button', { name: 'Share', exact: true }).or(p.on('Open analysis')).first().waitFor({ timeout: 90_000 }); await p.on('Open analysis').click({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(1500) } }
  people.push(p)
  return p
}
/** From the open sheet on to the post; `track`: what it is called, where nobody has been. */
async function post(p, words, track) {
  await p.wait(1200)
  await p.page.getByRole('combobox', { name: 'Caption' }).fill(words)
  await p.on(track ? 'Next' : 'Post').click()
  if (track) { const f = p.page.locator('dialog[open]').last(); await f.getByLabel("Track's name").fill(track); await p.page.keyboard.press('Enter') }
}
const there = (await (await fetch(`${BASE}/api/social/tracks`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: '{}' })).json()).value
if (!Array.isArray(there) || there.length) { console.log(`FAIL ${BASE} is not an empty server: start one of its own`); await browser.close(); process.exit(2) }
try {
  execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', MAKE, join(web, '..'), dir, process.env.PACER_FFMPEG ?? '', DROVE], { stdio: ['ignore', 'ignore', 'inherit'] })
  const ann = await person('ann', { width: 1440, height: 900 }, false), ben = await person('ben', { width: 390, height: 844 }, true)
  const lapOf = async (p, who) => { for (let i = 0; i < 40; i++) { const l = (await p.ask('social/userLaps', who))?.items ?? []; if (l.length) return l[0]; await p.wait(500) } throw new Error(`${who} has no lap`) }
  const share = async (p) => { await p.main.getByRole('button', { name: 'Share', exact: true }).click(); const it = p.on(/^Post lap/, 'menuitem'), says = await it.innerText(); await it.click(); await p.page.getByRole('combobox', { name: 'Caption' }).waitFor(); return says }

  now('Ann times her laps from the film, and posts one')
  await ann.open()
  const times = async () => (await ann.main.locator('table').first().locator('tbody tr').allInnerTexts()).map((r) => r.match(/\d:\d\d\.\d+/)?.[0])
  const gps = await times()
  await ann.on('More tools').click()
  await ann.on('Start').click()
  const sw = ann.page.getByRole('switch', { name: /Times from the film/ })
  await sw.waitFor({ timeout: 180_000 })
  if (await sw.getAttribute('aria-checked') !== 'true') await sw.click()
  await ann.wait(1500)
  const film = await times()
  ok('the page has the times of the film', film.some((t, i) => t !== gps[i]), film.join())
  await ann.shot('film-on')
  await share(ann); await ann.wait(1200)
  const sheet = (await ann.page.locator('dialog[open]').last().innerText()).replace(/\s+/g, ' ')
  await ann.shot('share')
  ok('the sheet says which time is posted', /Times from the film stay on your page: a lap is posted with the time GPS measured/.test(sheet), sheet)
  await ann.on('More details').click()
  const day = ann.page.getByRole('switch', { name: /Count it on/ })
  ok('it offers the day it was driven, and has not chosen it', (await day.innerText()).includes(SAID) && await day.getAttribute('aria-checked') === 'false')
  await day.click(); await ann.shot('day')
  await ann.page.getByRole('combobox', { name: 'Caption' }).fill('Quick one')
  await ann.on('Next').click()
  { const f = ann.page.locator('dialog[open]').last(); await f.getByLabel("Track's name").fill('Mira Ring'); await ann.page.keyboard.press('Enter') }
  const a = await lapOf(ben, 'ann'), is = `0:${a.lapTimeS.toFixed(3).padStart(6, '0')}`
  ok('and the time GPS measured is what went up', gps.includes(is), `${is} of ${gps}`)
  ok('she reads the day of it, he does not', (await ann.ask('social/post', a.id)).droveOn === DROVE && !('droveOn' in await ben.ask('social/post', a.id)))

  now('Ben posts his, and says the day as well')
  await ben.open(); await share(ben); await ben.wait(800)
  if (await ben.on('More details').count()) await ben.on('More details').click()
  await ben.page.getByRole('switch', { name: /Count it on/ }).click(); await ben.shot('day')
  await ben.page.getByRole('combobox', { name: 'Caption' }).fill('Afternoon run'); await ben.on('Post').click()
  const b = await lapOf(ann, 'ben')
  await ann.ask('social/follow', 'ben', true); await ben.ask('social/follow', 'ann', true)
  await ben.go('#/days', 3500); await ben.shot('days')
  const days = await ben.text()
  ok('both are in the day they drove', days.includes(SAID) && /2 drivers|ann/i.test(days), days.slice(0, 400))

  now('a phone in a hurry')
  await ben.go(`#/compare/${a.id}/${b.id}`, 6000)
  // A finger's 44 px are around the word, not in it: what is under the finger 21 px to either side of the middle.
  const small = await ben.page.evaluate(() => [...document.querySelectorAll('.cs .k-tabs > *')].filter((e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return [[-21, 0], [21, 0], [0, -21], [0, 21]].some(([dx, dy]) => !e.contains(document.elementFromPoint(x + dx, y + dy))) }).map((e) => e.textContent))
  ok('each tab of Compare, Map as well, is as wide as a finger', !small.length, small.join())
  await ben.shot('compare')
  const over = () => ben.page.evaluate(() => { const t = document.querySelector('.k-toast')?.getBoundingClientRect(), n = document.querySelector('#nav.dock')?.getBoundingClientRect(); return !t ? 'no line' : !n ? 'no bar' : t.bottom > n.top && t.top < n.bottom ? `over the bar at ${Math.round(t.top)}` : '' })
  // A line goes with the page it came on, and what was told once is not told again (a follow taken back and done anew): so each page has a comment of its own.
  let lines = 0
  for (const [h, press] of [[`#/lap/${a.id}`, async () => { await ben.page.locator('main').getByRole('button', { name: /^(Save|Like|More)/ }).first().click(); await ben.wait(300) }], ['#/', null], ['#/tracks', null], [`#/track/${a.track.id}`, null], ['#/me', null], ['#/days', null], ['#/duels', null], ['#/settings', null]]) {
    await ben.go(h, 2500)
    if (press) await press().catch(() => {})
    let saw = await over()
    if (saw === 'no line') { await ann.ask('social/comment', b.id, `Seen from ${h.slice(2, 8)}`); for (let i = 0; i < 24 && saw === 'no line'; i++) { await ben.wait(250); saw = await over() } }
    if (saw === 'no line') console.log(`     (none came on ${h.slice(0, 8)})`)
    else { lines++; ok(`a line in passing leaves the bar free on ${h.slice(0, 8)}`, !saw, saw) }
  }
  ok('and that was seen on three pages or more', lines >= 3, lines)

  now('she answers him by voice')
  const look = { view: 'side', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }
  const key = await ann.page.evaluate(async (s) => (await (await fetch('/api/blob', { method: 'PUT', body: new Uint8Array(s) })).json()).value.key, [...webm()])
  const v = await ann.tell('community/analyses/postAnalysis', { a: b.id, b: a.id, title: 'Here', text: '', notes: [], visibility: 'public', talk: { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'Here.', sound: 'audio/webm' }, sound: { $blob: key } })
  await ben.go(`#/analysis/${v.value?.id}`, 6000)
  // Its sound is of nothing, so the button says "Play": with one that can be heard it is wider.
  const lies = await ben.page.evaluate(() => { const b = document.querySelector('.tk-cover > span'); if (b) b.lastChild.textContent = 'Play the talk'; const [p, d] = ['.tk-cover > span', '.tk .cmp-delta'].map((x) => document.querySelector(x)?.getBoundingClientRect()); return !p || !d ? 'not there' : p.top < d.bottom && p.bottom > d.top && p.left < d.right && p.right > d.left ? `the button from ${Math.round(p.top)}, the gap to ${Math.round(d.bottom)}` : '' })
  await ben.shot('talk')
  ok('the button to play it is not over the gap', !lies, `${lies} ${JSON.stringify(v).slice(0, 200)}`)

  now('a duel, and her lap goes')
  const d = await ben.ask('community/duels/askDuel', { handle: 'ann', trackId: a.track.id, vehicleClass: a.vehicleClass, format: 'best', days: 7 })
  await ann.ask('community/duels/answerDuel', d.id, true)
  await ben.go(`#/duel/${d.id}`, 3500)
  await ben.shot('duel')
  await ben.go('#/', 3500)
  const card = () => ben.page.locator('article', { hasText: 'Afternoon run' }).first().innerText().then((t) => t.replace(/\s+/g, ' '))
  const was = await card(), wasRecord = (await ben.ask('social/post', b.id)).toRecordS
  await ben.shot('home-before')
  await ann.ask('social/block', 'ben', true); await ben.wait(4000)
  const after = await card(), isRecord = (await ben.ask('social/post', b.id)).toRecordS, by = wasRecord?.toFixed(3)
  await ben.shot('home-after')
  ok('the server counts her record no more for whom she blocked', wasRecord > 0 && isRecord === 0, `${wasRecord} ${isRecord}`)
  ok('nor does the card on his open page', was !== after && !after.includes(by), `${was} | ${after}`)
  await ann.ask('social/block', 'ben', false); await ben.wait(500)
  await ann.ask('social/edit', a.id, { visibility: 'private' }); await ann.ask('social/setVisibility', a.id, 'private')
  ok('nobody else has the lap', !(await ben.ask('social/post', a.id)))
  await ben.go(`#/duel/${d.id}`, 3500)
  const duel = await ben.text()
  await ben.shot('duel-gone')
  ok('the duel says there is none in it, not that none came yet', /no lap in it/.test(duel) && !/no lap yet/i.test(duel), duel.slice(0, 500))
  ok('no page failed', !errors.length, errors.join('\n'))
} catch (e) { bad++; console.log(`FAIL ${step}: ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n')}`); for (const p of people) await p.shot('failed') }
await browser.close()
rmSync(dir, { recursive: true, force: true })
console.log(bad ? `${bad} failed` : 'left: all as it should be')
process.exit(bad ? 1 : 0)
