// A visit of ten pages by somebody of a full store who was here before: how many questions, which, how large (SRV-85). It checks nothing.
//   node scripts/online/visit.mjs http://localhost:8885 many_7 3000   (the store: node ../server/scripts/many.mjs --city --state <folder>; ms spent on each page)
import { chromium } from 'playwright'
const [BASE, handle, dwell = '3000', log] = process.argv.slice(2)
const browser = await chromium.launch({ channel: process.env.PACER_CHANNEL ?? 'chrome', headless: true, args: ['--mute-audio'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await ctx.newPage(), asks = [], uses = []
let at = 'open'
page.on('pageerror', (e) => console.log('ERR', at, e.message))
if (log) page.on('console', (m) => { if (m.text().startsWith('READER')) uses.push(`${at} ${m.text()}`) })
const T0 = Date.now()
if (process.env.TELL) page.on('request', (r) => { if (r.url().endsWith(process.env.TELL)) console.log(Date.now() - T0, at, r.postData()) })
page.on('response', async (r) => { const p = new URL(r.url()).pathname; if (!p.startsWith('/api/') ) return; const here = at; let n = 0; try { n = (await r.body()).length } catch {} ; asks.push([here, p.slice(5), n, r.status()]) })
await ctx.request.post(BASE + '/api/more/account/local', { headers: { Origin: BASE, 'Content-Type': 'application/json' }, data: { 0: handle } })
const first = (await (await ctx.request.post(BASE + '/api/social/feed', { headers: { Origin: BASE, 'Content-Type': 'application/json' }, data: {} })).json()).value.items[0].id
at = '#/'
await page.goto(BASE + '/#/'); await page.waitForTimeout(4000); console.log('first ever', asks.filter((x) => /circle.(known|reader)/.test(x[1])).map((x) => (x[2] / 1024).toFixed(1)).join(' ')); asks.length = 0
await page.reload(); await page.waitForTimeout(+dwell)
for (const h of ['#/explore', '#/records', '#/tracks', '#/track/many-1', `#/lap/${first}`, '#/user/many_1', '#/activity', '#/messages', '#/me']) { at = h; await page.evaluate((x) => { location.hash = x }, h); await page.waitForTimeout(+dwell) }
const by = {}
for (const [, p, n] of asks) { const x = by[p] ??= [0, 0]; x[0]++; x[1] += n }
const all = Object.entries(by).sort((a, b) => b[1][1] - a[1][1])
console.log(`${asks.length} asks, ${(asks.reduce((n, a) => n + a[2], 0) / 1024).toFixed(0)} KB, dwell ${dwell}`)
for (const [p, [n, b]] of all.slice(0, 25)) console.log(String(n).padStart(4), (b / 1024).toFixed(1).padStart(9), 'KB', p)
for (const p of all.map((x) => x[0]).filter((x) => /circle/.test(x))) console.log(p, asks.filter((a) => a[1] === p).map((a) => `${a[0]}:${(a[2] / 1024).toFixed(0)}`).join(' '))
if (log) console.log([...new Set(uses)].join('\n'))
await browser.close()
