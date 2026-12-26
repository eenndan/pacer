// By hand, on a recording of your own (SRV-29): its laps on a local server, with their video, as two people see them.
//   PACER_SERVER=http://localhost:<port of a server of its own> node scripts/online/real.mjs <folder for pictures> FILE.MP4 [FILE2.MP4 ...]
// The files are only read. Prints counts, times and sizes, nothing that shows where or when it was driven. The pictures do: keep them out of the repo.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER, [shots, ...files] = process.argv.slice(2), salt = Math.random().toString(36).slice(2, 7)
if (!BASE || /:8787\b/.test(BASE) || !files.length) { console.error('usage: PACER_SERVER=<a server of its own> node scripts/online/real.mjs <folder> FILE.MP4 ...'); process.exit(2) }
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] }), errors = []
async function person(name, viewport) {
  const ctx = await browser.newContext({ viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.stack}`.split('\n').slice(0, 4).join(' ')))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name} ${m.text().slice(0, 200)}`) })
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  await page.goto(BASE)
  await page.evaluate(async (h) => { await fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }) }, handle)
  await page.reload()
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => { const a = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(); if (a.error) throw new Error(`${path}: ${a.error.message}`); return a.value }, [path, args])
  return { page, handle, ask, main: page.getByRole('main'), on: (role, n) => page.getByRole(role, typeof n === 'string' ? { name: n, exact: true } : { name: n }), go: (h) => page.evaluate((x) => { location.hash = x }, h), shot: async (n) => { await page.waitForTimeout(900); await page.screenshot({ path: `${shots}/${n}-${name}.png` }) } }
}
const secs = (t) => `${((performance.now() - t) / 1000).toFixed(1)} s`
async function open(p) {
  const t = performance.now()
  await p.go('#/analyse')
  await p.page.locator('input[type=file]').first().setInputFiles(files)
  await p.on('button', 'Open analysis').click({ timeout: 180_000 })
  await p.main.getByRole('button', { name: 'Share', exact: true }).waitFor()
  console.log(`     opened in ${secs(t)}`)
}
/** Posts a lap: `nth` of the sheet's laps, else the one it offers. */
async function post(p, words, nth) {
  await p.main.getByRole('button', { name: 'Share', exact: true }).click()
  await p.on('menuitem', /^Post lap/).click()
  const sheet = p.page.getByRole('dialog').filter({ hasText: 'Post a lap' })
  const laps = sheet.getByRole('radio', { name: /^Lap \d/ })
  await sheet.getByRole('button', { name: 'Lap', exact: true }).click()
  await laps.first().waitFor({ state: 'attached' })
  await p.shot('lap-chosen')
  if (nth !== undefined) await laps.nth(nth).click()
  else console.log(`     ${await laps.count()} laps to choose from`)
  await sheet.getByRole('button', { name: 'Next' }).click()
  await p.shot('cover')
  await sheet.getByRole('button', { name: 'Next' }).click()
  await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
  await p.shot('words')
  await sheet.getByRole('button', { name: 'Post', exact: true }).click()
  const name = p.page.getByRole('textbox', { name: "New track's name" }), there = p.page.getByRole('article').filter({ hasText: words }).first()
  await name.or(there).first().waitFor()
  if (await name.isVisible()) { console.log('     the track is new, and asked its name'); await name.fill(`Real ${salt}`); await name.press('Enter'); await sheet.getByRole('button', { name: 'Post', exact: true }).click(); await there.waitFor() }
  const lap = (await p.ask('social/userLaps', p.handle)).items.find((x) => x.caption === words)
  const t = performance.now()
  let m
  for (let i = 0; i < 600; i++) { m = (await p.ask('social/post', lap.id)).media; if (m?.state === 'ready' || m?.state === 'failed') break; await p.page.waitForTimeout(1000) }
  const mb = m?.video ? await p.page.evaluate(async (u) => { const r = await fetch(u, { headers: { Range: 'bytes=0-0' } }); return +(r.headers.get('content-range') ?? '/0').split('/')[1] / 1e6 }, typeof m.video === 'string' ? m.video : m.video.src ?? m.video.url ?? '') .catch(() => NaN) : 0
  ok(`${words}: ${lap.lapTimeS.toFixed(3)} s, its film ${m?.state}${m?.line ? ` (${m.line})` : ''} after ${secs(t)}, ${mb.toFixed(1)} MB`, m?.state === 'ready')
  const small = m?.video?.small
  ok(`with a small one beside it${small ? `: ${small.width} wide, ${(small.bytes / 1e6).toFixed(1)} MB` : ''}`, !!small && small.bytes < m.video.bytes / 2)
  return lap
}
let at = 'start'
try {
  const [ann, ben] = await Promise.all([person('ann', { width: 1440, height: 900 }), person('ben', { width: 390, height: 844 })])
  at = 'ann opens it'; await open(ann); await ann.shot('analysis')
  at = 'ann posts'; const one = await post(ann, 'Best of the day')
  at = 'ben opens it'; await open(ben); await ben.shot('analysis')
  at = 'ben posts'; const two = await post(ben, 'Second go', 1)
  ok('one track for both, by the line of the lap', one.track.id === two.track.id)
  const board = await ben.ask('social/leaderboard', one.track.id)
  ok(`the board has both, the quicker first (${board.length})`, board.length >= 2 && board[0].post.lapTimeS <= board[1].post.lapTimeS)
  at = 'the film plays for ben'
  await ben.go(`#/lap/${one.id}`)
  ok('the film plays for Ben', await ben.page.waitForFunction(() => [...document.querySelectorAll('video')].some((v) => v.currentTime > 1 && v.videoWidth), null, { timeout: 30_000 }).then(() => true, () => false))
  await ben.shot('lap')
  at = 'compare'
  for (const p of [ben, ann]) {
    await p.go(`#/compare/${two.id}/${one.id}`)
    await p.page.getByText(/quicker in C\d|ahead of/).first().waitFor()
    ok('no figure that is none', !/NaN|undefined|Infinity/.test(await p.main.innerText()))
    await p.page.waitForTimeout(4000)
    ok('both films run', (await p.page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => v.videoWidth && v.currentTime > 0.3).length)) >= 2)
    await p.shot('compare')
  }
  at = 'what went up'
  const all = JSON.stringify([await ben.ask('social/post', one.id), await ben.ask('social/telemetry', one.id)])
  ok(`nothing of where: ${(all.length / 1e6).toFixed(2)} MB told of a lap`, !/"(lat|lon|lng|latitude|longitude|altitude|gps\w*|file\w*|serial)"/i.test(all) && !files.some((f) => all.includes(f.split('/').at(-1).replace(/\.\w+$/, ''))))
} catch (e) {
  ok(`${at}: ${String(e).split('\n').slice(0, 3).join(' ')}`, false)
  for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shots}/fail-${i}.png` })
} finally {
  ok(`no error${errors.length ? `: ${[...new Set(errors)].slice(0, 8).join('\n       ')}` : ''}`, !errors.length)
  await browser.close()
}
process.exit(bad ? 1 : 0)
