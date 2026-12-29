// The ways to a day (SRV-49), three people, real clicks: PACER_SERVER=http://localhost:8787 PACER_PYTHON=<python with numpy> node scripts/online/dayfound.mjs [folder for pictures]
// Ann and Ben post a lap of one track; Ben is told of it under his, on Home, on hers and at the track; Cem has a link and no account, and brings a lap a day late.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { unbroken } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), web = fileURLToPath(new URL('../..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-day-'))
let bad = 0, step = ''
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }, now = (s) => { step = s; console.log(`     ${s}`) }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`); return a.result[0].results.rows }
const host = new URL(BASE).hostname, browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${host}`] }), errors = []
async function person(name, viewport, signedIn = true) {
  const ctx = await browser.newContext({ viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage(), handle = `df_${name}_${salt}`
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (e) => errors.push(`${name} ${String(e.stack).split('\n').slice(0, 4).join(' ')}`))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  await page.goto(BASE)
  const ask = (path, ...args) => page.evaluate(async ([p, a]) => (await (await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json()).value, [path, args])
  const enter = async () => { await ask('more/account/local', handle); await page.reload(); return ask('social/me') }
  return { page, ask, handle, enter, me: signedIn ? await enter() : null, line: page.locator('.dl'), go: (h) => page.evaluate((x) => { location.hash = x }, h), button: (n) => page.getByRole('button', { name: n }).first(), shot: async (n) => { if (shots) { await page.waitForTimeout(800); await page.screenshot({ path: `${shots}/found-${n}.png` }) } } }
}
let files
async function post(p, words) {
  await p.go('#/analyse')
  await p.page.locator('input[type=file]').first().setInputFiles(files)
  await p.page.getByRole('button', { name: 'Open analysis', exact: true }).click()
  await p.page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
  await p.page.getByRole('menuitem', { name: /^Post lap/ }).click()
  const sheet = p.page.getByRole('dialog').filter({ hasText: 'Post a lap' }), send = sheet.getByRole('button', { name: /^(Next|Post)$/ }), name = p.page.getByRole('textbox', { name: "Track's name" }), // On a slow machine the moment under the post is a toast instead (Won.tsx): Home's own line tells of the day then.
    there = p.page.getByRole('article').filter({ hasText: words }).first()
  await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
  await send.click()
  await name.or(there).first().waitFor()
  if (await name.isVisible()) { await name.fill(`Day Ring ${salt}`); await name.press('Enter') }
  await there.waitFor()
  await p.page.waitForTimeout(2500)
  return (await p.ask('social/userLaps', p.handle)).items[0]
}
const flat = async (l) => (await l.first().innerText()).replace(/\s+/g, ' ')
try {
  files = execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nfor p in sg.generate(sys.argv[2], laps=3, chapters=1, ffmpeg=None).paths: print(p)', join(web, '..'), dir], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n')
  const [ann, ben, cem] = [await person('ann', { width: 1440, height: 900 }), await person('ben', { width: 390, height: 844 }), await person('cem', { width: 390, height: 844 }, false)]
  await db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('follow', '${ann.me.id}', '${ben.me.id}', 1), ('follow', '${ben.me.id}', '${ann.me.id}', 1)`)

  await unbroken(864e5, 90)   // two on one day
  now('Ann posts first, Ben after her')
  const hers = await post(ann, `one ${salt}`)
  ok('alone there: she is told of nobody', (await ann.line.count()) === 0)
  const his = await post(ben, `two ${salt}`)
  await ben.line.first().waitFor()
  await ben.page.waitForTimeout(1500)
  ok(`he is told: ${await flat(ben.line)}`, new RegExp(`^${ann.me.name} drove (here|at .+) too`).test(await flat(ben.line)))
  ok('once', (await ben.line.count()) === 1)
  await ben.shot('1-posted')
  ok('Ann heard nothing of it', !(await ann.ask('social/activity', null)).items.some((i) => i.kind === 'day'))

  now('the line on Home, on her lap, at the track')
  await ben.go(`#/lap/${hers.id}`)
  await ben.line.waitFor()
  await ben.shot('2-lap')
  await ben.go(`#/track/${hers.track.id}`)
  await ben.line.waitFor()
  await ben.shot('3-track')
  await ben.go('#/')
  await ben.line.waitFor()
  await ben.shot('4-home')
  await ben.button('Put aside').click()
  await ben.page.reload()
  await ben.page.locator('.fd-feed article').first().waitFor()
  await ben.page.waitForTimeout(2000)
  ok('put aside: gone, and gone when the page is opened again', (await ben.line.count()) === 0)
  await ann.page.reload()
  await ann.line.waitFor()
  await ann.shot('5-home')
  await ann.line.locator('a').click()
  await ann.button('Save this day').click()
  await ann.page.waitForURL(/#\/day\/dy-/)
  await ann.button('Who was there too?').waitFor()
  const id = /dy-[^?]+/.exec(ann.page.url())[0], { key } = await ann.ask('community/days/dayLink', id)

  now('Cem opens the link, with no account')
  await cem.page.goto(`${BASE}/#/day/${id}?k=${key}`)
  await cem.page.reload()
  await cem.button('I was there').waitFor()
  await cem.shot('6-link')
  const box = await cem.button('I was there').boundingBox(), dock = await cem.page.locator('#nav').boundingBox()
  ok('who asks, what it is and what to press are in one screen', box.y + box.height < dock.y && await cem.page.getByText('no password').isVisible())
  await cem.button('I was there').click()
  await cem.page.getByRole('dialog').waitFor()
  await cem.shot('7-signin')
  cem.me = await cem.enter()
  await cem.button('I was there').click()
  await cem.button('Add your lap').waitFor()
  await cem.shot('8-in')

  now('his lap comes when that day has passed')
  await db(`UPDATE days SET from_at = from_at - 86400000, to_at = to_at - 86400000 WHERE id = '${id}'`)
  const late = await post(cem, `three ${salt}`)
  await cem.go(`#/lap/${late.id}`)
  await cem.page.locator('.lp-main > .dl').waitFor()
  ok(`he is asked: ${await flat(cem.page.locator('.lp-main > .dl'))}`, (await flat(cem.page.locator('.lp-main > .dl'))).startsWith('Is it from your day here'))
  await cem.shot('9-late')
  await cem.page.locator('.lp-main > .dl a').click()
  await cem.button('Put your lap in').click()
  await cem.page.getByRole('checkbox').first().click()
  await cem.page.locator('.dy-bests li').first().waitFor()
  ok('and it is in it by his hand', (await cem.ask('community/days/day', id)).bests.some((p) => p.id === late.id))
  void his
} catch (e) { ok(`${step}: ${String(e).split('\n').slice(0, 3).join(' ')}`, false); if (shots) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shots}/found-failed-${i}.png` }) }
await db(`DELETE FROM users WHERE handle LIKE 'df_%_${salt}'`)
rmSync(dir, { recursive: true, force: true })
ok(`no error in any page${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
