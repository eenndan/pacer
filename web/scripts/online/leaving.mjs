// Leaving and coming back in the page (SRV-102): all of one's own taken along with its film, and read; the account closed, had back, and deleted; the laps brought into a new one out of the file, film and all; and a lost
// phone locked out from another. PACER_SERVER=http://localhost:8787 node scripts/online/leaving.mjs [folder for pictures]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices } from 'playwright'

process.env.PACER_SERVER ??= 'http://localhost:8787'
const { as, sampleDrive } = await import('../../../server/scripts/client.mjs'), { mp4 } = await import('../../../server/scripts/files.mjs')
const BASE = process.env.PACER_SERVER, shots = process.argv[2], salt = Date.now().toString(36), h = (x) => `lg_${x}_${salt}`, mail = (x) => `${h(x)}@example.test`, dir = mkdtempSync(join(tmpdir(), 'pacer-along-'))
let bad = 0, step = '', n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : `: ${saw}`}`) }, now = (s) => { step = s; console.log(`     ${s}`) }, errors = []
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch())
setTimeout(() => { console.log(`FAIL stopped after 5 minutes: ${step}`); void browser.close().finally(() => process.exit(2)) }, 300_000).unref()
async function phone(name, cookie) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-GB', acceptDownloads: true, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })
  if (cookie) { const [k, v] = cookie.split('='); await ctx.addCookies([{ name: k, value: v, url: BASE }]) }
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page)
  await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.message}`))
  await page.goto(BASE)
  const button = (what, of = page) => of.getByRole('button', { name: what, exact: true }).filter({ visible: true }).first(), sheet = page.locator('dialog.k-sheet').last(), acc = page.locator('#st-acc').locator('xpath=ancestor-or-self::*[self::section or self::div][1]')
  return { ctx, page, button, sheet, acc, go: async (hash) => { await page.evaluate((x) => { location.hash = x }, hash); await page.waitForTimeout(600) }, shot: async (what) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${String(++n).padStart(2, '0')}-${what}.png` }) } },
    ask: (path, ...a) => page.evaluate(async ([p, args]) => (await (await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json()).value, [path, a]) }
}
/** Signs in on the page, as somebody new to this phone does. */
async function enter(p, to) {
  await p.go('#/me')
  await p.page.getByLabel('E-mail').filter({ visible: true }).first().fill(to)
  await p.button('Send me a code').click()
  await p.button('Fill in').click()
}
try {
  now('what Kim has')
  const [kim, nora] = await Promise.all([as(h('kim')), as(h('nora'))]), g = await sampleDrive(), T = g.lapTimeS, track = `Leaving ${salt}`
  await kim.ask('social/updateMe', { handle: h('kim'), name: 'Kim Rowe', bio: '' })
  const of = await kim.ask('more/account/sendCode', mail('kim'), 'email'); await kim.ask('more/account/enterCode', mail('kim'), /^\d{6}/m.exec((await kim.ask('more/account/outbox', mail('kim')))[0].text)[0], 'email', of)
  const share = (caption, more = {}) => kim.ask('social/share', { track: { name: track }, lapTimeS: T, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public', ...more })
  const filmed = await share('With <b>film</b>'), second = await share('Second', { visibility: 'private', setup: { kartType: undefined, weightKg: 158 } }).catch(() => share('Second', { visibility: 'private' })), film = mp4({ s: T + 0.5 })
  await kim.ask('social/setMedia', filmed.id, { state: 'ready', video: await kim.put(film), bytes: film.length, width: 640, height: 360, durationS: T + 0.5, fps: 30, t: g.trace.t })
  await nora.ask('social/comment', filmed.id, 'Do you brake at the cone?'); await nora.ask('social/follow', h('kim')); await kim.ask('social/follow', h('nora'))
  const p = await phone('kim', kim.cookie())

  now('the menu of a lap says what goes with it')
  await p.go(`#/lap/${filmed.id}`)
  await p.page.getByText('Do you brake at the cone?').first().waitFor()
  const menu = p.page.getByRole('button', { name: /^(Your lap|More)/ }).filter({ visible: true }).first(); await menu.click(); await p.button('Delete').click()
  ok('before the last press: whose words go too, and that there is no way back', await p.page.getByText('The comment under it, comparisons and reviews go too, for everybody. Nobody can bring it back').isVisible())
  await p.shot('delete')
  await p.page.keyboard.press('Escape')

  now('taken along')
  await p.go('#/me?privacy')
  await p.button('Take everything out').click()
  await p.button('Save the file').waitFor(); await p.shot('take')
  const [file] = await Promise.all([p.page.waitForEvent('download'), p.button('Save the file').click()]), zip = join(dir, file.suggestedFilename())
  await file.saveAs(zip); await p.shot('taken'); await p.button('Done').click()
  execFileSync('python3', ['-I', '-c', 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', zip, dir])
  const read = await p.ctx.newPage(); await read.goto(`file://${join(dir, 'Open me.html')}`)
  const said = (await read.locator('body').innerText()).replace(/\s+/g, ' ')
  ok('a page to read: best time, both laps, what Nora wrote, whom she follows', [`Best times`, `0:${T.toFixed(3)}`, 'With <b>film</b>', 'only you saw it', 'Do you brake at the cone?', `@${h('nora')}`].every((x) => said.includes(x)), said.slice(0, 600))
  if (shots) await read.screenshot({ path: `${shots}/${String(++n).padStart(2, '0')}-page.png` })
  ok('the film is in it, whole', Buffer.compare(readFileSync(join(dir, decodeURI(await read.locator('video').getAttribute('src')))), Buffer.from(film)) === 0)
  await read.close()

  now('closed')
  await p.button('Close the account').click()
  const until = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Math.ceil(Date.now() / 864e5 + 14) * 864e5 - 1)
  await p.sheet.getByText(`Until ${until} you can have it all back.`).waitFor(); await p.shot('close')
  await p.sheet.getByRole('textbox').fill(h('kim'))
  // Read for longer than ten minutes (SRV-101): it said "Show that it's you first", and there was no way to.
  const d1 = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(d1)).json()).result[0].uuid
  await fetch(`${d1}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: `UPDATE sessions SET made_at = made_at - 660000 WHERE user_id = (SELECT id FROM users WHERE handle = '${h('kim')}')` }) })
  await p.button('Close the account', p.sheet).click()
  ok('who read for long is asked once more who they are, in place', await p.button(`Send a code to ${mail('kim')}`).waitFor().then(() => true, () => false)); await p.shot('close-prove')
  await p.button(`Send a code to ${mail('kim')}`).click(); await p.button('Fill in').click()
  await p.page.getByText(`You can have it all back until ${until}: sign in.`).waitFor()
  await Promise.all([p.page.waitForEvent('load'), p.button('Done').click()])
  ok('nobody finds her', await nora.fails('not-found', 'social/user', h('kim')) && await nora.fails('not-found', 'social/post', filmed.id))

  now('had back')
  await enter(p, mail('kim'))
  await p.page.getByText(`Until ${until} you can have it all back`).waitFor(); await p.shot('back')
  // The page of the closed one has her name too: this one's button goes when she is back.
  await p.button('Bring my account back').click(); await p.page.getByRole('heading', { name: 'Your account is closed' }).waitFor({ state: 'detached' })
  await p.page.getByText(`@${h('kim')}`).first().waitFor()
  ok('all is there again', (await nora.ask('social/user', h('kim'))).user.name === 'Kim Rowe' && (await nora.ask('social/comments', filmed.id)).length === 1 && (await p.ask('social/me')).handle === h('kim'))

  now('deleted at once, and begun anew')
  await p.go('#/me?privacy'); await p.button('Close the account').click(); await p.button('I need no days: delete it at once…').click(); await p.shot('at-once')
  await p.sheet.getByRole('textbox').fill(h('kim')); await p.button('Delete it for good', p.sheet).click()
  await p.page.getByText('Everything you shared is deleted.').waitFor()
  await Promise.all([p.page.waitForEvent('load'), p.button('Done').click()])
  await enter(p, mail('anew'))
  await p.page.getByLabel('Name', { exact: false }).filter({ visible: true }).first().fill('Kim Anew')
  await p.page.getByLabel('Username').fill(h('anew')).catch(() => {})
  await p.shot('name'); await p.page.locator('.si button[type=submit]').filter({ visible: true }).click()
  for (let i = 0; i < 40; i++) { const x = await p.ask('more/account/state'); if (x.me && !x.fresh) break; await p.page.waitForTimeout(250) }

  now('the laps out of the file')
  await p.go('#/'); await p.go('#/me?privacy')
  const pick = async (path) => { const [c] = await Promise.all([p.page.waitForEvent('filechooser'), p.button('Bring laps from a file').click()]); await c.setFiles(path) }
  await pick(fileURLToPath(import.meta.url))
  ok('another file is none, and which it is is said', await p.page.getByText('Choose the zip whose name begins with pacer-').waitFor().then(() => true, () => false))
  await pick(zip)
  await p.page.getByText('2 laps are in the file.').waitFor(); await p.shot('bring')
  await p.button('Bring 2 laps').click()
  await p.page.getByText('2 laps brought.').waitFor({ timeout: 60_000 }); await p.shot('brought')
  const me = (await p.ask('social/me')).handle, mine = (await p.ask('social/userLaps', me)).items, one = mine.find((l) => l.caption === 'With <b>film</b>'), whole = one && await p.ask('social/post', one.id)
  // The track goes by the line: this one's is that of a track of the sample, and where nobody has a lap any more a track is in no list.
  ok('both are there: time, words, film; for oneself alone, as chosen', mine.length === 2 && one.lapTimeS === filmed.lapTimeS && whole.media.video?.bytes === film.length && mine.every((l) => l.visibility === 'private'), JSON.stringify([mine.length, one?.lapTimeS, filmed.lapTimeS, whole?.media.video?.bytes, film.length, mine.map((l) => l.visibility), one?.track.name, track]))
  ok('what Nora wrote is not: it was hers', !whole.commentCount)
  await p.button('Done').click()
  await pick(zip); ok('once more brings none twice', await p.page.getByText('You have had all of these from this file.').waitFor().then(() => true, () => false)); await p.button('Done').click()

  now('a lost phone')
  await p.button('Add a passkey').click(); await p.acc.getByText('Passkey: ').first().waitFor()
  const next = await phone('next'); await enter(next, mail('anew')); await next.page.getByText(`@${me}`).first().waitFor()
  await next.go('#/me?privacy'); await next.button('Lock out every other device').click(); await next.button('Lock them out').waitFor(); await next.shot('lost')
  // On the lost one lies what was open (SRV-101): one page as it is, and one asleep, whose line comes back a moment after.
  const page2 = await p.ctx.newPage(), shows = (q) => q.evaluate((x) => document.body.innerText.includes(x), me), waitsFor = async (f) => { for (let i = 0; i < 200; i++) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 100)) } return false }
  await p.go('#/me'); await page2.goto(`${BASE}/#/me`); ok('both pages of the lost one show whose they are', await waitsFor(() => shows(p.page)) && await waitsFor(() => shows(page2)))
  const line = await p.ctx.newCDPSession(page2), asleep = (offline) => line.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await line.send('Network.enable'); await asleep(true)
  await next.button('Lock them out').click(); await next.sheet.getByText(/: locked out$|^Every other device is locked out$/).waitFor(); await next.shot('locked')
  ok('it says what is still on it, and asks after the mail', /Still on it: recordings/.test(await next.sheet.innerText()) && /password of /.test(await next.sheet.innerText()))
  ok('what lay open there is gone, with nothing pressed', await waitsFor(async () => !(await shows(p.page))))
  await asleep(false); await page2.evaluate(() => dispatchEvent(new Event('online'))); ok('also where it was asleep', await waitsFor(async () => !(await shows(page2)))); await page2.close()
  await next.button('See what was done in your name').click(); await next.sheet.getByText(/the last seven days, from any device/).waitFor(); ok('what was done in their name is told', /Posted a lap at/.test(await next.sheet.innerText()), await next.sheet.innerText()); await next.shot('lately'); await next.page.keyboard.press('Escape')
  await next.button('What is still on the lost one').click(); ok('and what is still on it can be read again', await next.sheet.getByText('Still on it:').waitFor().then(() => true, () => false)); await next.shot('again'); await next.page.keyboard.press('Escape')
  ok('the lost one is signed out', (await p.ask('social/me')) === null && (await next.ask('social/me'))?.handle === me)
  await p.page.reload(); await p.go('#/me')
  if (await p.button('Use a passkey').isVisible().catch(() => false)) await p.button('Use a passkey').click()
  await p.page.waitForTimeout(2500); await p.shot('thief')
  ok('and its passkey opens nothing', (await p.ask('social/me')) === null)
} catch (e) { ok(`${step}: ${String(e).split('\n').slice(0, 5).join(' ')}`, false); if (shots) for (const [i, q] of browser.contexts().flatMap((c) => c.pages()).entries()) await q.screenshot({ path: `${shots}/failed-${i}.png` }).catch(() => {}) }
ok('no error in the page', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
