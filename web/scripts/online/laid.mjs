// What a post says of its corners is what its reader sees (SRV-62), with real clicks and films that are read: PACER_SERVER=http://localhost:8787 PACER_FFMPEG=<ffmpeg> npx tsx scripts/online/laid.mjs [folder for pictures]
// Two laps whose GPS drifted, with made-up films of a road (analysis/madeFilm.ts). Amy posts them before her browser has read the films; Bob opens the post before and after.
import { chromium } from 'playwright'
import { lap, share } from './drifted.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] }), errors = []
async function person(name, viewport) {
  const ctx = await browser.newContext({ viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(25_000)
  page.on('pageerror', (e) => errors.push(`${name} ${new URL(page.url()).hash} ${e.stack}`.split('\n').slice(0, 4).join(' ')))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  await page.goto(BASE)
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => { const a = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(); if (a.error) throw new Error(`${path}: ${a.error.message}`); return a.value }, [path, args])
  await ask('more/account/local', handle)
  await page.reload()
  return { page, handle, ask, go: (h) => page.evaluate((x) => { location.hash = x }, h), shot: async (n) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${n}-${name}.png` }) } } }
}
const BY = /Placed by the two films[.,]/, GPS = /GPS drift taken out|go by GPS, which drifted/
/** The corner times of the page's table, as they stand there. */
const corners = (p) => p.page.locator('main table').first().innerText()
try {
  const [amy, bob] = await Promise.all([person('amy', { width: 1440, height: 900 }), person('bob', { width: 390, height: 844 })])
  const a = await share(amy.page, amy.ask, lap(1, 4), 'one', { name: `Laid Ring ${salt}` }, `one ${salt}`), b = await share(bob.page, bob.ask, lap(1.03, -3), 'two', { id: a.track.id }, `two ${salt}`)
  await amy.go(`#/compare/${b.id}/${a.id}`)
  await amy.page.getByText('The films are being matched').waitFor()
  ok('while the films are read the page says so: its figures may still change (SRV-63)', true)
  await amy.page.getByRole('button', { name: 'Post comparison' }).click()
  await amy.page.getByLabel('Title').fill(`Where ${salt}`)
  await amy.page.getByRole('button', { name: 'Post', exact: true }).click()
  await amy.page.getByText(GPS).waitFor()
  const x = (await amy.ask('community/analyses/analyses', { lapId: a.id })).items[0]
  await bob.go(`#/analysis/${x.id}`)
  await bob.page.getByText(GPS).waitFor()
  const plain = await corners(bob)
  ok('posted before the films were read: both are told it goes by GPS', true)
  await bob.shot('1-gps')
  const from = Date.now()
  await amy.page.getByText('Placed by the two films now').waitFor({ timeout: 240_000 })
  console.log(`     her browser took ${((Date.now() - from) / 1000).toFixed(0)} s`)
  ok('and no longer once they are', !(await amy.page.getByText('The films are being matched').count()))
  await amy.page.reload(); await bob.page.reload()
  await Promise.all([amy, bob].map((p) => p.page.getByText(BY).waitFor()))
  const [hers, his] = [await corners(amy), await corners(bob)]
  ok('then both go by the films, his at once', his !== plain)
  ok('and every corner is the same to both', hers === his)
  await amy.shot('2-films'); await bob.shot('2-films')
  const kept = await bob.page.evaluate(() => new Promise((yes) => { const r = indexedDB.open('pacer'); r.onsuccess = () => { try { const q = r.result.transaction('social').objectStore('social').getAllKeys(); q.onsuccess = () => yes(q.result.filter((k) => String(k).startsWith('~place:')).length) } catch { yes(0) } } }))
  ok('nothing was worked out in his browser', kept === 0)
  await bob.page.locator(`a[href*="of=${x.id}"]`).first().click()
  await bob.page.locator('.cs-say').waitFor()
  await bob.page.getByText(BY).first().waitFor()
  ok('Compare, opened from the post, has it too, and keeps it in its address', bob.page.url().includes(`of=${x.id}`))
  await bob.shot('3-compare')
  await bob.ask('social/setMedia', b.id, { state: 'preparing' })
  await bob.go(`#/analysis/${x.id}`); await bob.page.reload()
  await bob.page.getByText(GPS).waitFor()
  ok('one of the films is replaced: by GPS again', true)
} catch (e) { ok(e.stack, false); if (shots) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shots}/fail-${i}.png` }) }
ok(`no error on a page${errors.length ? `: ${errors.join(' | ')}` : ''}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
