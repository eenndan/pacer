// By hand, some 15 minutes: every sheet and menu there is, opened by a key; each thing in it chosen by a key; and where the keys, and so a screen reader, are 0.1, 0.5 and 2 s later on a processor a quarter as quick (SRV-105).
//   npm run build && node scripts/after_choice.mjs [--only '^#/lap/'] [--workers 4] [--rate 4] [--out after.json]
// It goes by what is on the pages (addresses.mjs), so a new page and a new sheet are taken in by themselves. Each choice has a browser of its own: one that deletes takes nothing from the next.
// Red: the keys are on nothing, or under a sheet, seven seconds later. What was so and is mended is held by the walk `the-keys-after-a-choice`.
import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { addresses, oneHour } from './addresses.mjs'

const after = (k, none) => { const i = process.argv.indexOf(k); return i < 0 ? none : process.argv[i + 1] }
const dist = after('--dist', fileURLToPath(new URL('../dist', import.meta.url))), workers = Number(after('--workers', 4)), rate = Number(after('--rate', 4)), only = new RegExp(after('--only', '')), out = after('--out', '')
const TYPE = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' }
const server = createServer((q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0])
  try { const bytes = readFileSync(join(dist, path === '/' ? 'index.html' : path)); r.setHeader('content-type', TYPE[extname(path) || '.html'] ?? 'application/octet-stream'); r.end(bytes) } catch { r.statusCode = 404; r.end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`
/** These open a window of the system's own. */
const NOT = "^(Add (your )?video|Open a (friend's )?file|Open a lap file|Record|Choose a folder|Choose a |Choose file|Print)"
/** Of a list with a hundred alike (drivers, laps) so many are chosen; of what a sheet offers to do, more. */
const ALIKE = 3, ROWS = 20

/** In the page. */
const eyes = () => {
  const ON = 'button:not(:disabled), a[href], [role=menuitem], [role=menuitemradio], [role=option]'
  const seen = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length && !e.closest('[inert]')
  const top = () => [...document.querySelectorAll('dialog[open]:not(.going)')].at(-1) ?? [...document.querySelectorAll('[role=menu], [role=listbox]')].filter(seen).at(-1) ?? null
  const name = (e) => (e?.ariaLabel ?? e?.textContent ?? '').trim().replace(/\s+/g, ' ')
  const key = (e) => `${e.tagName}.${(e.getAttribute('class') ?? '').trim()} ${name(e).split(/[\s,:]/)[0].replace(/\d+/g, '#')}`
  const title = () => { const t = top(); return t && (t.ariaLabel ?? document.getElementById(t.getAttribute('aria-labelledby'))?.textContent ?? t.querySelector('h1, h2')?.textContent ?? t.className).trim().slice(0, 40).replace(/\d+/g, '#') }
  window.eyes = {
    top, title,
    /** What can be pressed: in the sheet on top, or on the page. */
    list: (not) => { const t = top(), all = new Map(); for (const e of t ? t.querySelectorAll(ON) : document.querySelectorAll('main button:not(:disabled, [role=radio], [role=tab]), #nav button, #topbar button')) if (seen(e) && !new RegExp(not).test(name(e)) && !all.has(key(e))) all.set(key(e), name(e).slice(0, 40)); return [...all] },
    get: (k) => { const t = top(); return [...(t ?? document).querySelectorAll(ON)].find((e) => seen(e) && key(e) === k && (t || !e.closest('dialog'))) },
    now: () => {
      const a = document.activeElement, d = [...document.querySelectorAll('dialog[open]')].at(-1), going = d?.classList.contains('going')
      const where = !a || a === document.body ? 'nothing' : d?.contains(a) ? (going ? 'going' : 'sheet') : d && !going ? 'under a sheet' : a.closest('#nav, #topbar') ? 'menu' : 'page'
      return { where, on: `${a?.tagName.toLowerCase()} "${a === document.body ? '' : name(a).slice(0, 40)}"`, hash: location.hash, title: title() }
    },
  }
}
const browser = await chromium.launch({ channel: 'chrome' })
const fresh = async (slow) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', locale: 'en-GB' }), page = await ctx.newPage()
  await oneHour(page); await page.addInitScript(eyes)
  if (slow > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow })
  return { ctx, page }
}
const go = async (page, r) => { await page.goto(`${base}?social-as=apex_otter${r}`); await page.waitForFunction(() => document.querySelector('main h1, main h2') && !document.querySelector('main [aria-busy=true]'), null, { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(300) }
const press = async (page, k) => {
  await page.waitForFunction((k) => !!window.eyes.get(k), k, { timeout: 8000, polling: 200 }).catch(() => {})
  if (!await page.evaluate((k) => { const e = window.eyes.get(k); e?.scrollIntoView({ block: 'center', behavior: 'instant' }); e?.focus(); return !!e && document.activeElement === e }, k)) return false
  await page.keyboard.press('Enter')
  return true
}
const opens = (page, ms) => page.waitForFunction(() => !!window.eyes.top(), null, { timeout: ms, polling: 'raf' }).then(() => true, () => false)

const jobs = [], pressed = new Set(), sheets = new Set(), chosen = new Set(), alike = new Map(), rows = []
/** What there is to choose in the sheet that is open, come to by `path`. */
const take = async (page, r, path) => {
  const title = await page.evaluate(() => window.eyes.title()), away = `${r.slice(2).split(/[/?]/)[0]} ${path[0][0]}`
  if (!sheets.has(title) || (path.length === 1 && !chosen.has(away))) jobs.push({ r, path, k: 'Escape', name: 'Escape' })
  sheets.add(title); chosen.add(away)
  for (const [k, name] of await page.evaluate((not) => window.eyes.list(not), NOT)) {
    const one = `${title} > ${k}`, kind = `${title} > ${k.split(' ').slice(0, -1).join(' ')}`, n = alike.get(kind) ?? 0
    if (chosen.has(one) || n >= (/k-row|menu/.test(kind) || kind.endsWith('BUTTON.') ? ROWS : ALIKE)) continue
    chosen.add(one); alike.set(kind, n + 1); jobs.push({ r, path, k, name })
  }
}
/** Which buttons of a page open something. */
const find = async (r) => {
  const word = r.slice(2).split('?')[0].split('/').map((x, i) => (i && !/^(new|vs|analysis)$/.test(x) ? '*' : x)).join('/') + (r.split('?')[1] ?? '')
  let { ctx, page } = await fresh(1)
  const anew = async () => { await ctx.close().catch(() => {}); ({ ctx, page } = await fresh(1)); await go(page, r) }
  await go(page, r)
  for (const [k, name] of await page.evaluate((not) => window.eyes.list(not), NOT)) {
    const one = `${/nav-i/.test(k) ? '' : word} ${k}`
    if (pressed.has(one)) continue
    pressed.add(one)
    try {
      if (!await press(page, k)) continue
      if (await opens(page, 1200)) { await page.waitForTimeout(700); await take(page, r, [[k, name]]) }
      await page.keyboard.press('Escape'); await page.waitForTimeout(350)
      if (await page.evaluate((r) => location.hash !== r || !!window.eyes.top(), r)) await anew()
    } catch { await anew() }
  }
  await ctx.close()
}
const choose = async ({ r, path, k, name }) => {
  const { ctx, page } = await fresh(rate), row = { r, path: path.map((x) => x[1]), choice: name }
  rows.push(row)
  try {
    await go(page, r)
    for (const [p] of path) { if (!await press(page, p) || !await opens(page, 6000)) throw new Error(`it does not come to ${p}`); await page.waitForTimeout(700) }
    const was = await page.evaluate(() => window.eyes.now()), t0 = Date.now(), at = row.at = []
    row.sheet = was.title
    if (k === 'Escape') await page.keyboard.press('Escape'); else if (!await press(page, k)) throw new Error(`it is not there: ${k}`)
    for (const ms of [100, 500, 2000]) { await page.waitForTimeout(Math.max(0, ms - (Date.now() - t0))); at.push(await page.evaluate(() => window.eyes.now())) }
    if (/nothing|under/.test(at[2].where)) { await page.waitForTimeout(5000); at.push(await page.evaluate(() => window.eyes.now())) }
    const end = at[2].title
    if (k !== 'Escape' && end && end !== was.title && path.length < 3 && !sheets.has(end)) await take(page, r, [...path, [k, name]])
  } catch (e) { row.not = e.message.split('\n')[0] }
  await ctx.close()
}

{ const { ctx, page } = await fresh(1); for await (const r of addresses(page)) { await go(page, r); if (only.test(r)) jobs.push({ r }) } await ctx.close() }
console.log(`${jobs.length} pages`)
let busy = 0, done = 0
await Promise.all(Array.from({ length: workers }, async () => {
  for (;;) {
    const job = jobs.shift()
    if (!job) { if (!busy) return; await new Promise((ok) => setTimeout(ok, 300)); continue }
    busy++
    await (job.k ? choose(job) : find(job.r)).catch((e) => console.error(`      ${job.r}: ${e.message.split('\n')[0]}`))
    busy--
    if (++done % 40 === 0) console.log(`      ${done} done, ${jobs.length} to do`)
  }
}))
await browser.close(); server.close()
if (out) writeFileSync(out, JSON.stringify(rows, null, 1))
const lost = rows.filter((x) => x.at?.[3] && /nothing|under/.test(x.at[3].where)), late = rows.filter((x) => x.at?.[3] && !lost.includes(x)), not = rows.filter((x) => x.not)
const say = (what, all) => { for (const x of all) console.log(`${what} ${x.r}  ${[...x.path, x.choice].join(' > ')}: ${x.not ?? x.at.map((a) => `${a.where} ${a.on}`).join(' / ')}`) }
say('LOST ', lost); say('late ', late); say('not  ', not)
console.log(`${rows.length} choices in ${sheets.size} sheets: after ${lost.length} the keys are on nothing for good, after ${late.length} for more than 2 s; ${not.length} were not come to`)
process.exit(lost.length ? 1 : 0)
