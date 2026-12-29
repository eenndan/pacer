// A lap is taken away while somebody has it open in Compare (SRV-104): the films are read there in the background, to lay two laps on each other where GPS wandered, and what was asked for next is a 404.
// No error goes unheeded, and the page says that the film is gone: PACER_SERVER=http://localhost:8873 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/film-gone.mjs [folder for pictures]
// On a server with nothing on it yet. Some 1.5 minutes.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8873', shots = process.argv[2], web = fileURLToPath(new URL('../..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-gone-'))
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

  now('both post a lap with its film')
  await ann.open(); await share(ann); await post(ann, 'Quick one', 'Mira Ring')
  const a = await lapOf(ben, 'ann')
  await ben.open(); await share(ben); await post(ben, 'Afternoon run')
  const b = await lapOf(ann, 'ben'), filmed = async (id) => { for (let i = 0; i < 120; i++) { const m = (await ann.ask('social/post', id))?.media; if (m?.video) return m.video; await ann.wait(1000) } throw new Error('no film came up') }
  const film = new URL((await filmed(a.id)).url, BASE).pathname
  await filmed(b.id)

  now('he compares, and she takes hers away as the films are read')
  // From the second piece on the film is not there any more, as the server has it the moment the lap is gone: the pieces of a film this small would else be here before she could press.
  let asked = 0, gone = false
  await ben.ctx.route((u) => u.pathname === film, async (r) => { if (++asked > 2 && !gone) { gone = true; await ann.ask('social/setVisibility', a.id, 'private') } await r.continue() })
  await ben.go(`#/compare/${a.id}/${b.id}`, 0)
  await ben.page.locator('.cs-first').waitFor()
  for (let i = 0; i < 40 && !gone; i++) await ben.wait(500)
  ok('the film was asked for again after it was gone', gone, `${asked} times`)
  ok('the page says whose film is gone', await ben.page.getByText("ann's film is gone: it isn't shared any more.").waitFor({ timeout: 15_000 }).then(() => true, () => false), (await ben.text()).slice(0, 700))
  await ben.shot('film-gone')
  await ben.wait(3000)
  const much = asked
  await ben.wait(3000)
  ok('and does not ask for it over and over', asked === much, `${asked - much} times in 3 s`)
  // The picture had enough to play on. Where it has not, it says so in its place.
  await ben.page.evaluate((film) => { for (const v of document.querySelectorAll('.cmp-stage video')) if (v.src.includes(film)) v.load() }, film)
  await ben.page.locator('.cmp-bad').getByText("ann's film is gone").waitFor({ timeout: 10_000 }).catch(() => {})
  await ben.shot('no-picture')
  const there = await ben.page.locator('.cmp-bad').innerText().catch(() => 'nothing'), text = await ben.text()
  ok('in the place of the picture as well, with no second try of what is not there', /ann's film is gone/.test(there) && !/Try again/.test(there), there)
  ok('the comparison of the two laps stands', / s quicker|the same time/.test(text), text.slice(0, 400))
  ok('no page failed', !errors.length, errors.join('\n'))
} catch (e) { bad++; console.log(`FAIL ${step}: ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n')}`); for (const p of people) await p.shot('failed') }
await browser.close()
rmSync(dir, { recursive: true, force: true })
console.log(bad ? `${bad} failed` : 'film-gone: all as it should be')
process.exit(bad ? 1 : 0)
