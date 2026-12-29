// What only a browser has, and what follows its person (SRV-18), with real clicks: PACER_SERVER=http://localhost:8787 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/keep.mjs [folder for pictures]
// Ann backs up a recording and restores it on a second device, where her settings and drafts are already; Ben, at her browser, sees none of it; Cara brings the laps of the
// app that kept everything here, out of a real backup of it (dist/, `npm run build`), broken off half way and then twice over,
// after the clean-up of clips ran for somebody else at her browser. Nothing the server is sent names a file or a place.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), web = fileURLToPath(new URL('../..', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'pacer-keep-')), only = process.env.ONLY?.split(',')
const made = (to, laps, chapters) => execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nfor p in sg.generate(sys.argv[2], laps=int(sys.argv[4]), chapters=int(sys.argv[5]), ffmpeg=sys.argv[3] or None).paths: print(p)', join(web, '..'), to, process.env.PACER_FFMPEG ?? '', `${laps}`, `${chapters}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim().split('\n')
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !more ? '' : ` ${more}`}`) }
// The app that keeps everything here draws its sample's films in 3D. Where no graphics chip is, the processor does that, and a film of the driver's own took more than five minutes beside
// it: PACER_PLAIN has Chrome without any 3D, as `npm run smoke -- --plain`.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...(process.env.PACER_PLAIN ? ['--disable-gpu', '--disable-software-rasterizer'] : []), '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
const errors = [], told = []
/** What must never be said to a server: what a camera calls its files, and degrees. */
const NEVER = /G[XH]\d{6}|"(lat|lon|earth|chapters)"/i
/** Marks on a video without telemetry, as Compare keeps them, and whether they are here. */
const FILM = '[{"lap":"50.000 900","name":"GX010001.MP4","size":1,"turn":1,"marks":[{"id":"start","at":0,"t":1.5,"frame":0.04}]}]'
const MARKED = `localStorage.getItem('pacer.compare.films') === '${FILM}'`
async function device(name, viewport, base = BASE) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, extraHTTPHeaders: base === BASE ? { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } : {} }), page = await ctx.newPage()
  await ctx.addInitScript(() => { delete window.showSaveFilePicker; if (sessionStorage.getItem('two hours later')) { const now = Date.now; Date.now = () => now() + 72e5 } })
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(`${name} ${new URL(page.url()).hash} ${e.stack}`.split('\n').slice(0, 4).join(' ')))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  if (base === BASE) page.on('request', (r) => { const s = r.url() + (r.postData() ?? ''); if (r.url().includes('/api/') && !r.url().endsWith('/api/blob') && NEVER.test(s)) told.push(`${new URL(r.url()).pathname} ${NEVER.exec(s)[0]}`) })
  await page.goto(base)
  const on = (role, n) => page.getByRole(role, typeof n === 'string' ? { name: n, exact: true } : { name: n })
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => (await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json()).value, [path, args])
  const go = async (h) => { await page.evaluate((x) => { location.hash = x }, h) }
  const as = async (handle) => { await ask('more/account/local', handle); await page.goto(`${base}/#/`); await page.reload(); const { id } = await ask('social/me'); await page.waitForFunction((x) => localStorage.getItem('pacer.online.who') === x && localStorage.getItem('pacer.online.open') === x, id); await page.waitForTimeout(1500); return id }
  const db = (name, store) => page.evaluate(([name, store]) => new Promise((yes) => { const q = indexedDB.open(name); q.onupgradeneeded = () => q.transaction.abort(); q.onerror = () => yes(null); q.onsuccess = () => { const g = q.result.transaction(store).objectStore(store).getAll(); g.onsuccess = () => { q.result.close(); yes(JSON.parse(JSON.stringify(g.result))) } } }), [name, store])
  const sheet = page.locator('.bak-dialog')
  const backUp = async (to, films = true) => {
    await go('#/me?privacy')
    await page.locator('#st-kept').locator('..').getByRole('button', { name: 'Back up' }).click()
    await sheet.locator('[data-size]').waitFor()
    if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/backup-${name}.png` }) }
    const says = await sheet.innerText(), [file] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Back up', exact: true }).click()])
    await file.saveAs(to)
    await sheet.getByRole('button', { name: 'Done' }).click()
    return says
  }
  const restore = async (file, look) => {
    await go('#/me?privacy')
    const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#st-kept').locator('..').getByRole('button', { name: 'Restore' }).click()])
    await pick.setFiles(file)
    await sheet.locator('[data-adds]').waitFor()
    if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/restore-${name}.png` }) }
    if (look) { const said = await look(sheet); await sheet.waitFor({ state: 'detached' }); return said }
    const says = await sheet.innerText(), press = sheet.getByRole('button', { name: 'Restore', exact: true })
    if (await press.count()) { await press.click(); await sheet.getByRole('heading', { name: 'Restored' }).waitFor(); await sheet.getByRole('button', { name: 'Done' }).click() } else await sheet.getByRole('button', { name: 'Close', exact: true }).last().click()
    await sheet.waitFor({ state: 'detached' })
    return says
  }
  const open = async (files) => { await go('#/analyse'); await page.locator('input[type=file]').first().setInputFiles(files); await on('button', 'Open analysis').click({ timeout: 60_000 }); await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).waitFor() }
  return { ctx, page, on, ask, go, as, db, backUp, restore, open, sheet }
}
const until = async (f, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 250)) } return false }
let at = ''
const step = (s) => { at = s; console.log(`     ${s}`) }
const wide = { width: 1440, height: 900 }, phone = { width: 390, height: 844 }
async function ann() {
  const files = made(join(dir, 'a'), 3, 1), a = `kp_ann_${salt}`, b = `kp_ben_${salt}`, one = await device('ann', wide)
  step('opened before anybody is signed in, it goes with her')
  await one.open(files)
  ok('it is kept', await until(async () => (await one.db('pacer', 'sessions'))?.length === 1))
  const id = await one.as(a)
  ok('it is hers now, and nobody else\'s', await until(async () => (await one.db(`pacer@${id}`, 'sessions'))?.length === 1) && (await one.db('pacer', 'sessions')).length === 0 && (await one.db(`pacer@${id}`, 'cache')).length === 1)
  await one.go('#/library')
  await one.page.locator('.lib-dots').first().waitFor()
  // What was typed of it, as the page keeps it.
  await one.page.evaluate((n) => new Promise((yes) => { const q = indexedDB.open(n); q.onsuccess = () => { const s = q.result.transaction('sessions', 'readwrite').objectStore('sessions'), g = s.getAll(); g.onsuccess = () => { s.put({ ...g.result[0], title: 'Friday, new tyres' }); s.transaction.oncomplete = () => { q.result.close(); yes() } } } }), `pacer@${id}`)
  step('her settings, and a backup')
  await one.go('#/me?privacy')
  await one.on('radio', 'Light').click()
  await one.page.getByText('mph, feet').click()
  await one.page.evaluate((v) => { localStorage.setItem('pacer.compare.films', v); localStorage.setItem('pacer.compare.align', '{"p1 p2":[0.1,0,1,0]}') }, FILM)
  const file = join(dir, 'ann.pacerbackup'), says = await one.backUp(file)
  ok('the sheet says what the file holds, and that what is shared is not in it', /GPS coordinates/.test(says) && /file names and those of the videos you marked/.test(says) && /1 set of marks on a video/.test(says) && /all you shared, which is on the server/.test(says))
  step('Ben at her browser')
  const ben = await one.as(b)
  await one.go('#/library')
  await one.page.waitForTimeout(1500)   // nothing is to come: anything of hers
  ok('none of her recordings', (await one.page.locator('.lib-dots').count()) === 0 && !(await one.db(`pacer@${ben}`, 'sessions'))?.length)
  ok('none of her settings, line-ups or film marks', await one.page.evaluate(() => !localStorage.getItem('pacer.compare.films') && !localStorage.getItem('pacer.compare.align') && localStorage.getItem('pacer.theme') !== 'light' && localStorage.getItem('pacer.units') !== 'mph' && !(+localStorage.getItem('pacer.recent'))))
  const asked = await one.restore(file, async (s) => { const off = await s.getByRole('button', { name: 'Restore', exact: true }).isDisabled(), t = await s.locator('[data-other]').innerText(); await s.getByRole('button', { name: 'Cancel' }).click(); return `${off} ${t}` }).catch((e) => String(e))
  ok(`her backup is asked about first: ${asked.replace(/\s+/g, ' ').slice(0, 120)}`, asked.startsWith('true') && asked.includes(`@${a}`))
  ok('and left alone, nothing came of it', !(await one.db(`pacer@${ben}`, 'sessions'))?.length)
  step('Ann again')
  await one.as(a)
  await one.go('#/library')
  await one.page.getByText('Friday, new tyres').filter({ visible: true }).first().waitFor()
  ok('all of it is there again', await one.page.evaluate(() => localStorage.getItem('pacer.theme') === 'light' && localStorage.getItem('pacer.units') === 'mph' && localStorage.getItem('pacer.compare.align')?.includes('p1 p2') && localStorage.getItem('pacer.compare.films')?.includes('GX')))
  step('a choice of hers is under way when another person signs in at that browser')
  await one.go('#/me?privacy')
  await one.on('radio', 'Dark').click()
  await one.ask('more/account/local', b)
  await one.page.waitForTimeout(2500)   // nothing is to come: her choice, at the other's
  const kept = async () => (await one.ask('more/kept/since')).records.filter((r) => r.c === 'my-look').map((r) => `${r.id} ${r.v.v}`)
  ok('it is not put with the other\'s', !(await kept()).some((x) => x.startsWith('theme')))
  await one.ask('more/account/local', a)
  await one.page.reload()
  ok('and goes with hers', await until(async () => (await kept()).includes('theme dark')))
  await one.on('radio', 'Light').click()
  ok('as the next one does', await until(async () => (await kept()).includes('theme light')))
  step('her second device')
  const two = await device('ann-2', phone)
  await two.as(a)
  ok('looks as the first does', await until(() => two.page.evaluate(() => document.documentElement.dataset.theme === 'light' && localStorage.getItem('pacer.units') === 'mph')))
  ok('and has no recording, line-up or film mark of it', !(await two.db(`pacer@${id}`, 'sessions'))?.length && await two.page.evaluate(() => !localStorage.getItem('pacer.compare.align') && !localStorage.getItem('pacer.compare.films')))
  await two.go('#/me?privacy')
  await two.on('radio', 'Dark').click()
  ok('a choice there is seen here while it is open', await until(() => one.page.evaluate(() => document.documentElement.dataset.theme === 'dark')))
  const thread = await one.ask('community/messages/startThread', [b])
  await one.go(`#/messages/${thread.id}`)
  const box = (d) => d.page.getByRole('main').getByRole('textbox').first()
  await two.go(`#/messages/${thread.id}`)
  await box(two).waitFor()
  await box(one).fill('Same line in the hairpin as')
  ok('half a message is on the other device', await until(async () => (await box(two).inputValue()) === 'Same line in the hairpin as'))
  await box(one).press('Enter')
  ok('and gone from there once it is sent', await until(async () => (await box(two).inputValue()) === ''))
  step('the backup there')
  const before = (await one.ask('social/userLaps', a)).items.length
  await two.restore(file)
  await two.go('#/library')
  await two.page.getByText('Friday, new tyres').filter({ visible: true }).first().waitFor()
  ok('the recording is there with its name, and nothing was posted', (await one.ask('social/userLaps', a)).items.length === before)
  ok('and the marks on a video without telemetry', await two.page.evaluate(MARKED))
  ok('once more: nothing to do', /Nothing to do/.test(await two.restore(file)))
  step('everything taken out, and the account closed')
  const out = (await one.page.evaluate(async () => (await fetch('/api/more/account/takeOut', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).text()))
  ok('her settings are in it, no file name is', out.includes('"my-look"') && out.includes('"my-drafts"') && !NEVER.test(out.replace(/"lat"|"lon"/g, '')))
  await one.go('#/me?privacy')
  await one.on('button', 'Close the account').click()
  const shut = one.page.getByRole('dialog').filter({ hasText: 'to go on' })
  await shut.getByText('first make a backup').waitFor()
  if (shots) { await one.page.waitForTimeout(500); await one.page.screenshot({ path: `${shots}/close.png` }) }
  await shut.getByRole('textbox').fill(a)
  await shut.getByRole('button', { name: 'Close the account', exact: true }).click()
  await one.page.getByText('Your account is closed').waitFor()
  await one.on('button', 'Done').click()
  await one.page.waitForFunction(() => !localStorage.getItem('pacer.online.who'))
  ok('nothing of hers is left in the browser', await until(async () => !(await one.db(`pacer@${id}`, 'sessions')) && await one.page.evaluate((id) => !Object.keys(localStorage).some((k) => k.includes(id)), id)))
  await Promise.all([one.ctx.close(), two.ctx.close()])
}
async function cara() {
  if (!existsSync(join(web, 'dist/index.html'))) return ok('the app that keeps everything here is built (npm run build)', false)
  step('laps with videos in the app that keeps everything here')
  const files = made(join(dir, 'c'), 4, 1), port = 4300 + Math.floor(Math.random() * 300), served = await preview({ root: web, preview: { port, strictPort: true, host: 'localhost' }, logLevel: 'silent' })
  const file = join(dir, 'before.pacerbackup'), N = 3
  try {
    const old = await device('cara-before', wide, `http://localhost:${port}`)
    for (let i = 0; i < N; i++) {
      if (!i) await old.open(files); else await old.go('#/analyse')
      if (i) await old.page.getByRole('main').getByRole('button', { name: `${i}`, exact: true }).first().click({ timeout: 1500 }).catch(() => {})
      await old.page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
      await old.on('menuitem', /^Post lap/).click()
      const s = old.page.getByRole('dialog').filter({ hasText: 'Post a lap' })
      await s.getByRole('combobox', { name: 'Caption' }).fill(`Before ${i} ${salt}`)
      await s.getByRole('button', { name: /^(Next|Post)$/ }).click()
      await old.page.getByRole('article').filter({ hasText: `Before ${i} ${salt}` }).first().waitFor()
      // As long as the page is at it: writing a film takes a machine without a graphics chip minutes. It says itself when that fails.
      const began = Date.now()
      const film = async () => (await old.db('pacer', 'social')).find((r) => r.post?.caption === `Before ${i} ${salt}`)?.post.media
      await until(async () => ((await film())?.state ?? 'preparing') !== 'preparing', 300_000)
      console.log(`     (${((Date.now() - began) / 1000).toFixed(0)} s)`)
      ok(`lap ${i + 1} has its video`, (await film())?.state === 'ready', JSON.stringify(await film()))
    }
    await old.page.evaluate((v) => localStorage.setItem('pacer.compare.films', v), FILM)
    ok('its backup counts them, and the marks on a video without telemetry', /3 shared laps.*1 set of marks on a video/.test(await old.backUp(file)))
    await old.ctx.close()
    const next = await device('cara-next', wide, `http://localhost:${port}`)
    ok('in another browser it says so', /Will be added:[^\n]*1 set of marks on a video/.test(await next.restore(file)))
    ok('and the marks are there', await next.page.evaluate(MARKED))
    ok('a second time there is nothing to do', /Nothing to do/.test(await next.restore(file)))
    await next.ctx.close()
  } finally { served.httpServer.close() }
  step('restored in the online app, and brought')
  const c = await device('cara', phone), handle = `kp_cara_${salt}`, laps = async () => (await c.ask('social/userLaps', handle)).items
  await c.as(handle)
  await c.restore(file)
  ok('a restore posts nothing', (await laps()).length === 0)
  ok('and the marks on a video come along', await c.page.evaluate(MARKED))
  // The clean-up of files that belong to no lap runs in the whole browser, ten seconds after a page opens, and takes what is older than an hour.
  step('two hours later, somebody else at that browser')
  const clips = () => c.page.evaluate(async () => { const out = []; for await (const n of (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).keys()) out.push(n); return out.sort().join() }), hers = await clips()
  ok(`her laps wait with their videos (${hers.split(',').length} files)`, hers.split(',').filter((n) => n.endsWith('.mp4')).length === N)
  await c.page.evaluate(async () => { const w = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).getFileHandle('u-nobodys.mp4', { create: true })).createWritable(); await w.write('x'); await w.close(); sessionStorage.setItem('two hours later', '1') })
  await c.as(`kp_dan_${salt}`)
  ok('the clean-up takes a file that is nobody\'s', await until(async () => !(await clips()).includes('u-nobodys'), 40_000))
  await c.page.waitForTimeout(1500)   // nothing is to come: the end of one more
  ok('and none of hers', (await clips()) === hers)
  await c.page.evaluate(() => sessionStorage.removeItem('two hours later'))
  await c.as(handle)
  const bring = async () => { await c.go('#/'); await c.go('#/me?privacy'); await c.on('button', 'Bring…').click(); await c.on('button', /^Bring (\d+ laps|the lap)$/).click() }
  // The line goes dead in the middle of a video, and the page is closed over it.
  const ready = async () => { const l = await laps(); return l.length === N && l.every((p) => p.media?.state === 'ready') }
  let sent = 0
  await c.page.route('**/api/blob', (r) => { if (++sent <= 3) return r.continue() })
  await bring()
  ok('some go up', await until(async () => sent > 3, 60_000))
  await c.page.reload()
  await c.page.unrouteAll({ behavior: 'ignoreErrors' })
  const half = (await laps()).length
  ok(`broken off half way (${half} of ${N})`, half > 0 && half < N && !(await ready()))
  await bring()
  ok('the rest comes, each once, with its video', await until(ready, 90_000))
  await c.page.getByText(/are on the server|brought/).first().waitFor()
  if (shots) await c.page.screenshot({ path: `${shots}/brought.png` })
  const once = (await laps()).map((p) => p.id).sort().join()
  step('all of it a second time')
  await c.page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('pacer.online.brought:')) localStorage.removeItem(k) })
  await c.page.reload()
  await c.restore(file)
  await bring()
  ok('it goes through', await until(async () => (await c.page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith('pacer.online.brought:'))?.[1] ?? '')).split(',').length === N, 60_000))
  ok('and makes no second', (await laps()).map((p) => p.id).sort().join() === once && await ready())
  await c.ctx.close()
}
for (const [name, f] of Object.entries({ ann, cara })) {
  if (only && !only.includes(name)) continue
  try { await f() } catch (e) {
    ok(`${at}: ${String(e).split('\n').slice(0, 4).join(' ')}`, false)
    if (shots) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shots}/fail-${name}-${i}.png` }).catch(() => {})
  }
}
ok(`nothing the server was sent names a file or a place on Earth${told.length ? `: ${[...new Set(told)].join(', ')}` : ''}`, !told.length)
ok(`no page error, no broken answer${errors.length ? `: ${[...new Set(errors)].slice(0, 6).join('\n       ')}` : ''}`, !errors.length)
rmSync(dir, { recursive: true, force: true })
await browser.close()
process.exit(bad ? 1 : 0)
