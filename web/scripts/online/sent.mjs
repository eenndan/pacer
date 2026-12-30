// What a phone on a slow line is sent as it opens a lap, Home and Explore, and what waits for what (SRV-99.38): PACER_SERVER=http://localhost:<port> node scripts/online/sent.mjs [--all] against a store that is full (server/scripts/many.mjs --city).
// Signed in it is a phone that was here before, for one that never was asks more; signed out it is new. Bytes as the host would send them (brotli). "Deep": so many questions one after another, each asked once the one before was answered. It measures and holds nothing.
import { brotliCompressSync, constants } from 'node:zlib'
import { chromium } from 'playwright'

const BASE = (process.env.PACER_SERVER ?? '').replace('127.0.0.1', 'localhost'), all = process.argv.includes('--all'), WHO = process.env.WHO ?? 'many_2'
if (!/^http:\/\/localhost:/.test(BASE)) { console.error('PACER_SERVER=http://localhost:<port>'); process.exit(1) }
const { as } = await import('../../../server/scripts/client.mjs'), size = (s) => brotliCompressSync(Buffer.from(s), { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length, kb = (n) => (n / 1000).toFixed(1), host = new URL(BASE).host
const browser = await chromium.launch({ channel: 'chrome' }), lap = (await (await as(WHO)).ask('social/feed')).items[0].id
for (const [name, at, before] of [['a lap', `/#/lap/${lap}`, '/#/'], ['Home', '/#/', '/#/explore'], ['Explore', '/#/explore', '/#/'], ['a lap, signed out', `/#/lap/${lap}`], ['Home, signed out', '/#/'], ['Explore, signed out', '/#/explore']]) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  if (before) { const [n, v] = (await as(WHO)).cookie().split('='); await c.addCookies([{ name: n, value: v.split(';')[0], url: BASE }]); const q = await c.newPage(); await q.goto(BASE + before); await q.waitForTimeout(15_000); await q.close() }
  // 1.6 Mb/s down, 300 ms there and back.
  const p = await c.newPage(), cdp = await c.newCDPSession(p), asks = [], t0 = Date.now(), now = () => Date.now() - t0
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 2e5, uploadThroughput: 1e5 })
  p.on('request', (r) => { const u = new URL(r.url()); if (u.host === host && u.pathname.startsWith('/api/')) asks.push({ path: u.pathname.slice(5), body: r.postData() ?? '', from: now(), r }) })
  p.on('requestfinished', async (r) => { const x = asks.find((y) => y.r === r); if (!x) return; x.to = now(); x.n = size(await (await r.response()).text().catch(() => '')) })
  await p.goto(BASE + at)
  for (let i = 0, quiet = 0; i < 160 && quiet < 14; i++) { await p.waitForTimeout(250); quiet = asks.length && asks.every((x) => x.n !== undefined) ? quiet + 1 : 0 }
  const of = asks.filter((x) => x.n !== undefined).sort((a, b) => a.from - b.from), by = new Map()
  for (const x of of) { x.deep = 1 + Math.max(0, ...of.filter((y) => y.to <= x.from + 5).map((y) => y.deep ?? 0)); const s = by.get(x.path) ?? [0, 0]; by.set(x.path, [s[0] + 1, s[1] + x.n]) }
  console.log(`${name}: ${of.length} questions, ${kb(of.reduce((n, x) => n + x.n, 0))} KB, ${Math.max(...of.map((x) => x.deep))} deep, the last answer after ${kb(Math.max(...of.map((x) => x.to)))} s\n     ${[...by].sort((a, b) => b[1][1] - a[1][1]).slice(0, 10).map(([k, [n, b]]) => `${k}${n > 1 ? ` ${n}x` : ''} ${kb(b)}`).join(', ')}`)
  if (all) for (const x of of) console.log(`     ${String(x.from).padStart(6)} to ${String(x.to).padStart(6)} ms, ${x.deep} deep, ${kb(x.n).padStart(5)} KB  ${x.path} ${x.body.slice(0, 100)}`)
  await c.close()
}
await browser.close()
