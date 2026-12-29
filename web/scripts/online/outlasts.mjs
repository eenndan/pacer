// What comes of itself does not take the place of the line with Undo (SRV-86, SRV-89), with real clicks and films that are read: PACER_SERVER=http://localhost:8787 PACER_FFMPEG=<ffmpeg> npx tsx scripts/online/outlasts.mjs
// The three lines that only a server's app says, or that need two films: the pair placed by its films, on Compare and for a comparison that was posted, and laps from before.
// As in the walk `undo-outlasts-news` (walks/cards.mjs), the code of each is held back until Undo is up, so that it comes then always.
import { chromium } from 'playwright'
import { lap, share } from './drifted.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', salt = Math.random().toString(36).slice(2, 7)
let bad = 0
const lines = []
const from = Date.now(), ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}  (${((Date.now() - from) / 1000).toFixed(0)} s)`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1', '--autoplay-policy=no-user-gesture-required'] })
async function person(name) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(30_000)
  // Every line that came and went, told of where the walk falls: once, on GitHub, the last one never came, and nothing said what had stood in its place (SRV-104).
  page.on('console', (m) => { if (m.text().startsWith('[line] ')) lines.push(`${((Date.now() - from) / 1000).toFixed(1)} s, ${name}: ${m.text().slice(7)}`) })
  await ctx.addInitScript(() => new MutationObserver((all) => { for (const { addedNodes, removedNodes } of all) for (const [how, nodes] of [['came', addedNodes], ['went', removedNodes]]) for (const n of nodes) if (n.classList?.contains('k-toast')) console.log(`[line] ${how}: ${n.textContent}`) }).observe(document, { childList: true, subtree: true }))
  await page.goto(BASE)
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => { const a = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(); if (a.error) throw new Error(`${path}: ${a.error.message}`); return a.value }, [path, args])
  await ask('more/account/local', handle)
  await page.reload()
  /** Holds the chunk of this name back; answers with what lets it come. */
  const hold = async (chunk) => { let free; const held = new Promise((ok) => { free = ok }), at = new RegExp(`/assets/${chunk}-[^/]*\\.js$`); await page.route(at, async (r) => { await held; await r.continue() }); return free }
  return { page, handle, ask, hold, button: (n) => page.getByRole('button', { name: n, exact: true }), go: (h) => page.evaluate((x) => { location.hash = x }, h) }
}
/** Undo is up and in the hand; `free` lets the news come, `come` is there once it was to be said. */
async function outlasts(what, { page, button }, free, come, news) {
  const undo = button('Undo')
  await undo.focus()   // it stays while it is in the hand
  const there = come()
  free()
  await there
  await page.waitForTimeout(1000)   // nothing is to come: other words in its place
  const stays = await undo.count() === 1
  ok(`${what}: Undo stays${stays ? '' : `, but "${await page.getByRole('status').allInnerTexts()}"`}`, stays)
  if (!stays) return
  await undo.click()
  await page.getByRole('status').getByText(news).waitFor()
  ok(`${what}: and it is told of afterwards`, true)
}
const placed = { timeout: 240_000 }
try {
  const [amy, bob, cat] = await Promise.all(['amy', 'bob', 'cat'].map(person)), follow = async (p, handle) => { await p.go(`#/u/${handle}`); await p.button('Follow').first().click() }

  // Laps this browser has from before there was a server.
  let free = await cat.hold('bringing')
  await cat.page.evaluate(() => new Promise((yes, no) => { const q = indexedDB.open('pacer', 4); q.onerror = no; q.onupgradeneeded = () => { for (const [n, keyPath] of [['sessions', 'id'], ['cache', 'id'], ['pbs', 'track'], ['social', 'id']]) if (!q.result.objectStoreNames.contains(n)) q.result.createObjectStore(n, { keyPath }) }; q.onsuccess = () => { const t = q.result.transaction('social', 'readwrite'); t.objectStore('social').put({ id: 'post:old1', post: { id: 'old1', createdAt: 1, caption: 'Old' } }); t.oncomplete = () => { q.result.close(); yes() }; t.onerror = no } }))
  await cat.page.reload()
  await follow(cat, bob.handle)
  // It counts as offered only once it is seen (#1632), so its file is what can be waited for, and the look into the store after it.
  await outlasts('laps from before', cat, free, () => cat.page.waitForResponse(/\/assets\/bringing-/).then(() => cat.page.waitForTimeout(1500)), 'A lap is in this browser from before')
  const a = await share(amy.page, amy.ask, lap(1, 4), 'one', { name: `Undo Ring ${salt}` }, `one ${salt}`), b = await share(bob.page, bob.ask, lap(1.03, -3), 'two', { id: a.track.id }, `two ${salt}`)

  // On Compare itself.
  free = await bob.hold('filmed')
  await bob.go(`#/compare/${b.id}/${a.id}?p=c2`)
  await bob.button('Keep for next session').first().click()
  await bob.button('Kept for next session').first().click()
  await outlasts('placed by the films, on Compare', bob, free, async () => { const m = bob.page.getByText('The films are being matched'); await m.waitFor(); await m.waitFor({ state: 'detached', ...placed }) }, 'some corner times have changed')

  // Posted before her browser has read them.
  free = await amy.hold('filmed')
  await amy.go(`#/compare/${b.id}/${a.id}`)
  await amy.button('Post comparison').click()
  await amy.page.getByLabel('Title').fill(`Where ${salt}`)
  await amy.button('Post').click()
  await amy.page.getByRole('heading', { name: `Where ${salt}` }).waitFor()
  await follow(amy, bob.handle)
  await outlasts('placed by the films, for a comparison that was posted', amy, free, () => amy.page.waitForResponse(/\/api\/more\/laid\/put$/, placed), 'whoever opens your comparison has the same corner times')
} catch (e) { ok(e.stack, false); console.log(`the lines that came and went:\n${lines.join('\n')}`); if (process.argv[2]) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${process.argv[2]}/fail-${i}.png` }) }
await browser.close()
process.exit(bad ? 1 : 0)
