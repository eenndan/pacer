// The server stops under an open page, as it does for every update, and is back after twenty seconds: what is read is given up after seven, and some of it is asked in two rounds (SRV-102): PACER_SERVER=http://localhost:8787 node scripts/online/stopped.mjs [--all | parts of addresses]
// Each kind of page, and twice: once it is all there, and while it still asks. In none of them is an error that nobody caught. What a page asks by itself is asked meanwhile too: as one comes back to it, and pulls down for what is new.
// By itself some of the pages, for each pull request; `--all`: every kind, and each also while it still loads. `--trace`: what each error's page had asked before.
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { addresses } from '../addresses.mjs'
import { sampleDrive } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', args = process.argv.slice(2), ALL = args.includes('--all'), only = args.filter((a) => !a.startsWith('--')), salt = Math.random().toString(36).slice(2, 7), AWAY = 20_000, TRACE = args.includes('--trace')
const browser = await chromium.launch({ channel: 'chrome', args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${new URL(BASE).hostname}`] })
/** What the server names as changed (server/src/live.ts), all of it at once. */
const WORDS = ['sets', 'comments', 'stories', 'reactions', 'highlights', 'duel-talk', 'club-posts', 'votes', 'upcoming', 'thread-marks', 'review-marks', 'place-reactions', 'analysis-talk', 'my-drivers', 'activity', 'threads', 'duels', 'challenges', 'reviews', 'review-asks', 'my-reviews', 'clubs', 'races', 'days', 'analyses', 'goals', 'collections', 'people', 'laps', 'circle', 'privacy', 'reader', 'kept', 'tried']
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const at = ([r, after]) => `${r}${after === Infinity ? '' : ', still loading'}`
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-GB', serviceWorkers: 'block' })
const ask = async (path, ...a) => { const r = await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(a.map((v, i) => [i, v])) })).json(); if (r.error) throw new Error(`${path}: ${r.error.message}`); return r.value }
await ctx.addInitScript(() => {
  const hold = window.__uncaught = [], asked = []; Error.stackTraceLimit = 40
  const f = window.fetch; window.fetch = function (u, o) { asked.push(`${u} ${new Error().stack.split('\n').slice(2, 14).map((l) => l.trim().replace(/https?:\/\/[^/]+\/assets\//, '')).join(' < ')}`); return f.call(this, u, o) }
  addEventListener('unhandledrejection', (e) => hold.push({ what: String(e.reason?.message ?? e.reason), stack: String(e.reason?.stack ?? '').split('\n').slice(1, 12).map((l) => l.trim().replace(/https?:\/\/[^/]+\/assets\//, '')).join(' < '), asked: asked.slice(-6) }))
  addEventListener('error', (e) => { if (e.error) hold.push({ what: String(e.error.message), stack: String(e.error.stack) , asked: [] }) })
})
/** One page of its own, whose server can be gone. */
async function visit(r, after, during) {
  const page = await ctx.newPage(); let gone = false, answers = 0; const lines = new Set()
  try {
    await page.route((u) => /^\/(api|media)\//.test(u.pathname), async (route) => {
      if (gone) return route.abort('connectionrefused')
      try { const a = await route.fetch(); if (gone) return await route.abort('connectionreset'); await route.fulfill({ response: a }); if (new URL(route.request().url()).pathname.startsWith('/api/') && ++answers === after) stop() } catch { await route.abort('connectionreset').catch(() => {}) }
    })
    await page.routeWebSocket(/\/api\/live/, (ws) => { if (gone) return ws.close({ code: 1001 }); const s = ws.connectToServer(); lines.add(ws); ws.onClose(() => lines.delete(ws)); s.onMessage((m) => ws.send(m)); ws.onMessage((m) => s.send(m)) })
    const stop = () => { if (gone) return
      // Its last words: of all that can change something did, and what the page asks for then has no answer.
      for (const l of lines) l.send(JSON.stringify({ names: WORDS, gone: { all: ['nobody'], feed: ['nobody'], following: ['nobody'] } }))
      gone = true; for (const l of lines) void l.close({ code: 1001 }).catch(() => {}) }
    await page.goto(`${BASE}/${r}`)
    if (after === Infinity) { await page.waitForFunction(() => document.querySelector('main') && !document.querySelector('main :is([aria-busy=true], .k-skel)'), null, { timeout: 15_000 }).catch(() => {}); await wait(11_000); if (!lines.size) throw new Error('no line to the server stood: nothing was told') /* what is new is said once in ten seconds, from the page's own start on */ } else await Promise.race([wait(6000), (async () => { while (!gone) await wait(50) })()])
    stop()
    const back = during && await during(page)
    await wait(2500)
    // As one comes back to it, and pulls it down for what is new.
    await page.evaluate(() => { for (const is of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { value: is, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) } dispatchEvent(new Event('focus')); dispatchEvent(new Event('pacer:again')) })
    await wait(AWAY - 2500); gone = false; if (back) await back(); await wait(1500)   // nothing is to come: an error would be there by now
    return await page.evaluate(() => window.__uncaught)
  } finally { await page.close() }
}
try {
  await ask('more/account/local', `stopped_${salt}`)
  const drive = await sampleDrive(), lap = await ask('social/share', { track: { name: `Stopped ring ${salt}` }, lapTimeS: drive.lapTimeS, trace: drive.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'Wide at the hairpin', visibility: 'public' })
  await ask('social/comment', lap.id, 'mine')
  // Her own recording is kept in this browser: Home, the library and Compare ask about it by themselves.
  const pages = [], first = await ctx.newPage()
  await first.goto(`${BASE}/#/analyse`); await first.locator('input[type=file]').first().setInputFiles(['GX019001.MP4', 'GX029001.MP4'].map((n) => fileURLToPath(new URL(`../../src/demux/fixtures/${n}`, import.meta.url))))
  await first.getByRole('button', { name: 'Open analysis', exact: true }).click({ timeout: 90_000 }); await first.getByRole('main').getByRole('button', { name: 'Share', exact: true }).waitFor(); await wait(3000)
  if (!ALL && !only.length) pages.push(`#/lap/${lap.id}`, '#/', '#/watch', '#/compare', '#/activity', '#/messages', '#/me', '#/stories/sideways_sable', '#/club/c-six-speed', '#/u/apex_otter', '#/analyse')
  else for await (const r of addresses(first, [`#/lap/${lap.id}`, '#/', '#/watch', '#/compare', '#/explore', '#/activity', '#/messages', '#/me', '#/clubs', '#/days', '#/duels', '#/challenges', '#/reviews', '#/friends', '#/records', '#/tracks', '#/analysis', '#/puzzle', '#/library', '#/card', '#/me?progress', '#/me?goals', '#/me?saved', '#/me?privacy', '#/search?q=otter', '#/about', '#/following', '#/drivers', `#/compare/s156/${lap.id}`, '#/lap/s1', '#/lap/s1/analysis', '#/learn/s1', '#/session/s1', '#/u/apex_otter', '#/u/apex_otter?progress', '#/vs/apex_otter/mika_marrow', '#/club/c-six-speed', '#/analyse', '#/stories/sideways_sable'], [])) { pages.push(r); await first.goto(`${BASE}/${r}`).catch(() => {}) }
  await first.close()
  const todo = pages.filter((r) => !only.length || only.some((o) => r.includes(o))).flatMap((r) => (ALL ? [2, Infinity] : [Infinity]).map((after) => [r, after]))
  // A sheet that is opened meanwhile and is nothing without an answer: it says so, and "Try again" brings it. After every other page this browser may have what it asks for, and then it is there.
  todo.push(['#/u/apex_otter', Infinity, async (page) => {
    await page.getByRole('button', { name: /^More about/ }).filter({ visible: true }).first().click(); await page.getByRole('button', { name: /^Challenge to a duel/ }).click()
    const sheet = page.getByRole('dialog', { name: 'New duel' }), again = sheet.getByRole('button', { name: 'Try again' }), there = sheet.getByRole('heading', { name: 'Where' })
    await (ALL ? again.or(there) : again).first().waitFor({ timeout: 40_000 }); if (await there.count()) return null
    // Once the line is back a page may ask again by itself (online/instead.mjs), and the button goes from under the press: either way brings it.
    return async () => { await Promise.race([again.click({ timeout: 15_000 }).catch(() => {}), there.waitFor({ timeout: 15_000 })]); await there.waitFor({ timeout: 15_000 }) }
  }])
  console.log(`     ${pages.length} pages, ${todo.length} times stopped`)
  const seen = new Map()
  await Promise.all(Array.from({ length: 6 }, async () => { for (let x; (x = todo.shift());) for (const e of await visit(...x).catch((e) => [{ what: `the walk: ${e.message}`, stack: '', asked: [] }])) { const k = `${e.what} | ${e.stack}`, had = seen.get(k); if (had) had.at.push(at(x)); else seen.set(k, { ...e, at: [at(x)] }) } }))
  for (const e of seen.values()) { bad++; console.log(`FAIL ${e.what}\n     at ${e.at.slice(0, 6).join(', ')}${e.at.length > 6 ? ` and ${e.at.length - 6} more` : ''}\n     ${e.stack}${TRACE ? `\n       ${e.asked.join('\n       ')}` : ''}`) }
} catch (e) { bad++; console.log(`FAIL ${e.stack}`) } finally { await browser.close() }
console.log(bad ? `${bad} that nobody caught` : 'ok   no error that nobody caught')
process.exit(bad ? 1 : 0)
