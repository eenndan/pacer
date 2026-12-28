// An ordinary evening of one driver of a full store, in a browser: what each page asks the server, how often, and what it reads of the database (SRV-99). It checks nothing; what a question may read is held by `npm run most` (server/).
//   node scripts/online/spent.mjs http://localhost:8885 many_7 [out.json]   (the store: node ../server/scripts/many.mjs --city --state <folder>). WIDE=1: at a desk. FIRST=1: with nothing kept from before
// They look at Home and scroll down it, open a lap and its driver, look at their track and its leaderboard, compare, look around, read what is new, write to somebody, and look at their club and their own page.
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
const [BASE, handle, out] = process.argv.slice(2), asks = []
const browser = await chromium.launch({ channel: process.env.PACER_CHANNEL ?? 'chrome', headless: true, args: ['--mute-audio'] })
const ctx = await browser.newContext({ viewport: process.env.WIDE ? { width: 1440, height: 900 } : { width: 390, height: 844 } }), page = await ctx.newPage()
let at = 'before', files = 0
page.on('response', async (r) => {
  const p = new URL(r.url()).pathname, here = at
  if (!p.startsWith('/api/')) return void files++
  if (p === '/api/live') return
  const cost = JSON.parse((await r.allHeaders().catch(() => ({})))['x-cost'] ?? '[]'), sum = (i) => cost.reduce((n, x) => n + (x[i] ?? 0), 0)
  asks.push({ at: here, p: p.slice(5), body: r.request().postData() ?? '', s: r.status(), rows: sum(0), wrote: sum(1), db: sum(2), all: cost.map((x) => [x[0], x[3]]) })
})
page.on('pageerror', (e) => console.log('ERR', at, e.message))
const ask = async (p, ...a) => (await (await ctx.request.post(`${BASE}/api/${p}`, { headers: { Origin: BASE }, data: Object.fromEntries(a.map((v, i) => [i, v])) })).json()).value
const quiet = async (ms = 1200) => { await page.waitForTimeout(ms); await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {}) }
const go = async (h, scrolls = 0) => { at = h.split('/').slice(0, 2).join('/') + (h.split('/').length > 2 ? '/…' : ''); await page.evaluate((x) => { location.hash = x }, h); await quiet(); for (let i = 0; i < scrolls; i++) { await page.mouse.wheel(0, 2500); await quiet(700) } }
await ask('more/account/local', handle)
const feed = (await ask('social/feed')).items, list = (x) => x?.items ?? x ?? [], mine = list(await ask('social/userLaps', handle)).slice(0, 1), club = (await ask('more/clubs/mine')).sort((a, b) => b.members - a.members)[0]?.id ?? 'many-club-1', talk = list(await ask('community/messages/threads', null))[0]?.id, track = mine[0]?.track.id ?? 'many-1'
await page.goto(`${BASE}/#/`); await quiet(3500)
if (!process.env.FIRST) { asks.length = files = 0; at = '#/'; await page.reload(); await quiet(3500) } else for (const a of asks) a.at = '#/'
at = '#/'
for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 2500); await quiet(700) }
await go(`#/lap/${feed[0].id}`, 1); await go(`#/u/${feed[0].author.handle}`, 1); await go(`#/lap/${feed[3].id}`)
await go(`#/track/${track}`, 2)
if (mine[0]) { await go(`#/lap/${mine[0].id}`, 1); await go(`#/compare/${mine[0].id}/${feed[1].id}`) }
await go('#/watch'); for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); await quiet(900) }
await go('#/explore', 2); await go('#/records'); await go('#/challenges'); await go('#/clubs'); await go(`#/club/${club}`, 1); await go('#/activity', 1); await go('#/messages')
if (talk) await go(`#/messages/${talk}`)
await go('#/me', 2); await go('#/me?progress', 1); await go('#/')
await browser.close()
const by = (k) => { const m = new Map(); for (const a of asks) { const x = m.get(a[k]) ?? { n: 0, rows: 0, db: 0, wrote: 0, max: 0, body: '' }; m.set(a[k], x); x.n++; x.rows += a.rows; x.db += a.db; x.wrote += a.wrote; if (a.rows >= x.max) { x.max = a.rows; x.body = a.body } } return [...m].sort((a, b) => b[1].rows - a[1].rows) }
const all = asks.reduce((n, a) => n + a.rows, 0), bad = asks.filter((a) => a.s >= 400)
console.log(`${handle}: ${asks.length} questions and ${files} files, ${all} rows, ${Math.round(all / asks.length)} a question, ${asks.reduce((n, a) => n + a.wrote, 0)} written, ${asks.reduce((n, a) => n + a.db, 0).toFixed(0)} ms of the database${bad.length ? `; ${bad.length} refused: ${[...new Set(bad.map((a) => `${a.s} ${a.p}`))].join()}` : ''}`)
const say = (k, most) => { for (const [n, x] of by(k).slice(0, most)) console.log(`${String(x.rows).padStart(8)} rows ${String(x.n).padStart(4)}x  the most ${String(x.max).padStart(6)}  ${n}${k === 'p' ? ` ${x.body.slice(0, 90)}` : ''}`) }
say('at', 30); console.log(); say('p', 40)
if (out) writeFileSync(out, JSON.stringify(asks))
