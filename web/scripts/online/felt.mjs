// A comparison of two laps of one recording says the same to its driver and to whoever reads it (SRV-95), with real clicks: PACER_SERVER=http://localhost:8787 PACER_PYTHON=<python with numpy> PACER_FFMPEG=<ffmpeg> node scripts/online/felt.mjs [folder for pictures] [folder of make_line_film.py's]
// Dana opens a made-up recording whose GPS wandered and whose camera felt the road, compares two of its laps, posts both and then the comparison; Rob opens it. Some two minutes.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', [shots, given] = process.argv.slice(2), salt = Math.random().toString(36).slice(2, 7), made = mkdtempSync(join(tmpdir(), 'pacer-felt-')), dir = given ?? join(made, 'rec')
const [A, B] = [3, 7]
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }, errors = []
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
setTimeout(() => { console.log('FAIL stopped after 8 minutes'); void browser.close().finally(() => process.exit(2)) }, 480_000).unref()
async function person(name) {
  const ctx = await browser.newContext({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage()
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.message}`))
  await page.goto(BASE)
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => { const a = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(); if (a.error) throw new Error(`${path}: ${a.error.message}`); return a.value }, [path, args])
  await ask('more/account/local', `${name}_${salt}`)
  await page.reload()
  return { page, ask, go: (h) => page.evaluate((x) => { location.hash = x }, h), shot: async (n) => { if (shots) await page.screenshot({ path: `${shots}/felt-${n}.png` }) } }
}
/** Each corner's own card: its figures, and which of them are told and which are level. */
const corners = (p) => p.page.locator('.cs-cards .cs-card').evaluateAll((all) => all.map((c) => { const t = c.querySelector('td small[data-is]'); return { name: c.querySelector('b').textContent, ms: t?.textContent ?? '', is: t?.dataset.is ?? '', all: c.innerText.replace(/\s+/g, ' ') } }))
const told = (v) => v.filter((c) => c.is === 'gain' || c.is === 'loss').map((c) => `${c.name} ${c.ms}`).join(', ')
/** What a browser has worked out and kept: in every store there is (one's own is called `pacer@<id>`), and none is made by looking. */
const rows = (p, of) => p.page.evaluate(async (of) => {
  let n = 0
  for (const { name } of await indexedDB.databases()) {
    if (!/^pacer(@|$)/.test(name)) continue
    const db = await new Promise((yes, no) => { const r = indexedDB.open(name); r.onerror = () => no(r.error); r.onsuccess = () => yes(r.result) })
    if (db.objectStoreNames.contains('social')) n += (await new Promise((yes, no) => { const q = db.transaction('social').objectStore('social').getAllKeys(); q.onerror = () => no(q.error); q.onsuccess = () => yes(q.result) })).filter((k) => String(k).startsWith(of)).length
    db.close()
  }
  return n
}, of)
const settled = async (p, line) => { await p.page.getByText(line).first().waitFor({ timeout: 240_000 }); await p.page.waitForFunction(() => !/films are being (matched|read)/.test(document.querySelector('main').innerText), null, { timeout: 240_000 }); await p.page.waitForTimeout(500) }
const FELT = 'in some corners by what the camera felt of the road'
try {
  if (!given) execFileSync(process.env.PACER_PYTHON ?? 'python3', [fileURLToPath(new URL('../make_line_film.py', import.meta.url)), dir, '--laps', '12', '--chapters', '1', '--drift', '4', '--bumps'], { stdio: ['ignore', 'ignore', 'inherit'] })
  const dana = await person('dana'), { page } = dana, main = page.getByRole('main'), sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' }), track = page.getByRole('textbox', { name: "Track's name" })
  await dana.go('#/analyse')
  await page.locator('input[type=file]').first().setInputFiles(readdirSync(dir).filter((f) => f.endsWith('.MP4')).map((f) => join(dir, f)))
  await page.getByRole('button', { name: 'Open analysis' }).click()
  await main.getByText('Analysing').waitFor({ state: 'detached' }).catch(() => {})
  await dana.go(`#/compare/open-${A}/open-${B}`)
  await settled(dana, FELT)
  const own = await corners(dana)
  ok(`her own recording says what it goes by; told of: ${told(own)}`, own.length > 3)
  await dana.shot('1-own')
  const ids = []
  for (const n of [A, B]) {
    await dana.go(`#/compare/open-${n}/open-${n === A ? B : A}`)   // Post lap: of the lap looked at
    await page.waitForTimeout(800)
    await dana.go(`#/compare/open-${n === A ? B : A}/open-${n}`)
    await main.getByRole('button', { name: `Post lap ${n}` }).click()
    await sheet.getByRole('combobox', { name: 'Caption' }).fill(`Lap ${n} ${salt}`)
    await sheet.getByRole('button', { name: /^(Next|Post)$/ }).click()
    const there = page.getByRole('article').filter({ hasText: `Lap ${n} ${salt}` }).first()
    await track.or(there).first().waitFor()
    if (await track.isVisible()) { await track.fill(`Felt ${salt}`); await track.press('Enter'); await there.waitFor() }
    const all = await dana.ask('social/userLaps', `dana_${salt}`), { id } = (all.items ?? all).find((p) => p.caption === `Lap ${n} ${salt}`)
    for (let k = 0; !(await dana.ask('social/post', id)).media?.video; k++) { if (k > 120) throw new Error(`the film of lap ${n} did not come`); await page.waitForTimeout(500) }
    ids.push(id)
  }
  const [a, b] = ids
  await dana.go(`#/compare/${a}/${b}`)
  await settled(dana, FELT)
  const posted = await corners(dana)
  ok(`the two as they were posted; told of: ${told(posted)}`, posted.length === own.length)
  await page.getByRole('button', { name: 'Post comparison' }).click()
  await page.getByLabel('Title').fill(`Where ${salt}`)
  await page.getByRole('button', { name: 'Post', exact: true }).click()
  let x, l
  for (let k = 0; k < 240 && !l?.at; k++) { x ??= (await dana.ask('community/analyses/analyses', { lapId: b })).items[0]; l = x && await dana.ask('more/laid/of', x.id); if (!l?.at) await page.waitForTimeout(500) }
  ok(`what goes with it: ${l?.at?.length} letters of places on the lap, ${l?.at?.split('.')[1]?.length ?? 0} of them on what was felt`, /^[\w-]+\.[\w-]+$/.test(l?.at ?? ''))
  ok('and nothing else', JSON.stringify(Object.keys(l ?? {}).sort()) === '["at","lap","on"]')
  const rob = await person('rob')
  await rob.go(`#/analysis/${x.id}`)
  await rob.page.getByText(FELT).first().waitFor()
  await rob.shot('2-post')
  await rob.go(`#/compare/${a}/${b}?of=${x.id}`)
  await settled(rob, FELT)
  await dana.go(`#/compare/${a}/${b}?of=${x.id}`)
  await page.reload()
  await settled(dana, FELT)
  const [hers, his] = [await corners(dana), await corners(rob)]
  ok(`Rob is told of: ${told(his)}`, told(his) === told(posted))
  ok('and every figure of every corner is the same to both, before and after it was posted', JSON.stringify(hers) === JSON.stringify(his) && JSON.stringify(his) === JSON.stringify(posted))
  const work = async (p) => (await rows(p, '~road:')) + (await rows(p, '~place:')), hers2 = await work(dana), his2 = await work(rob)
  ok(`his browser worked nothing out (${his2}), hers did (${hers2})`, his2 === 0 && hers2 > 0)
  await rob.shot('3-compare')
} catch (e) { ok(e.stack.slice(0, 700), false); if (shots) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shots}/felt-fail-${i}.png` }).catch(() => {}) }
ok(`no error on a page${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`, !errors.length)
await browser.close()
rmSync(made, { recursive: true, force: true })
process.exit(bad ? 1 : 0)
