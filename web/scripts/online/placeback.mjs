// Back is back where one was, also when the page takes its time (SRV-94): PACER_SERVER=http://127.0.0.1:8787 node scripts/online/placeback.mjs
// A page further down is left for a lap; on the way back its answers are held for as long as a slow line, or a slow machine, holds them. A hand on the page ends it: nobody is thrown about.
import { chromium } from 'playwright'
import { sampleDrive } from '../../../server/scripts/client.mjs'
import { stands } from '../wait-guard.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', salt = Math.random().toString(36).slice(2, 7)
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${more}`}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } })).newPage(), handle = `ann_${salt}`
  page.setDefaultTimeout(15_000)
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => { const a = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(); if (a.error) throw new Error(`${path}: ${a.error.code}: ${a.error.message}`); return a.value }, [path, args])
  await page.goto(BASE)
  await ask('more/account/local', handle)
  await page.reload()
  const given = await sampleDrive()
  delete given.trace.openMs
  let lap
  for (let i = 0; i < 18; i++) lap = (await ask('social/share', { track: lap ? { id: lap.track.id } : { name: `Back ${salt}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: `Lap ${i}`, visibility: 'public' }))
  let late = 0
  await page.route('**/api/**', async (r) => { if (late) await new Promise((k) => setTimeout(k, late)); await r.continue().catch(() => {}) })
  const y = () => page.evaluate(() => Math.round(scrollY))
  // [how late the answers are on the way back, ms; opened in the frame of the scroll itself; who scrolls meanwhile]
  for (const [says, ms, once, hand] of [['at once', 0, true], ['answers 3 s late', 3000], ['answers 3 s late, and a hand on the page', 3000, false, 'wheel'],
    ['answers 5 s late, and scrolled as a screen reader does it', 5000, false, 'quiet']]) for (const at of [`#/u/${handle}`, ...(once ? ['#/explore', '#/'] : [])]) {
    late = 0
    await page.goto(`${BASE}/?${Math.random()}${at}`)
    await page.waitForFunction(() => document.documentElement.scrollHeight > innerHeight + 390 && !document.querySelector('main [aria-busy=true]'))
    await stands(page, () => document.documentElement.scrollHeight, undefined, { ms: 400 })
    const was = await page.evaluate(async ([h, once]) => { scrollTo(0, 390); const y = scrollY; if (!once) await new Promise((k) => setTimeout(k, 500)); location.hash = h; return y }, [`#/lap/${lap.id}`, once])
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent && scrollY === 0)
    await page.waitForTimeout(500)
    late = ms
    await page.evaluate(() => { window.lapPage = document.querySelector('main h1'); history.back() })
    await page.waitForFunction(() => !window.lapPage.isConnected)   // for a moment the lap's page stands at that place itself
    if (hand) {
      await page.waitForTimeout(hand === 'wheel' ? 1000 : 3000)
      if (hand === 'wheel') await page.mouse.wheel(0, 1)
      else await page.evaluate(() => { const room = document.createElement('div'); room.style.height = '3000px'; document.querySelector('main').append(room); scrollTo(0, 60) })
      await page.waitForFunction(() => !document.querySelector('main [aria-busy=true]'))   // its answers are there, and it could go
    } else await page.waitForFunction((y) => Math.abs(scrollY - y) < 3 && !document.querySelector('main [aria-busy=true]'), was).catch(() => {})
    await page.waitForTimeout(600)   // nothing is to come: it stays there
    const now = await page.evaluate(() => scrollY)
    if (hand) ok(`${at.split('/')[1] || 'home'}, ${says}: it is let go`, now < was - 50, `${was} became ${now}`)
    else ok(`${at.split('/')[1] || 'home'}, ${says}`, was > 300 && Math.abs(now - was) < 3, `${was} became ${now}`)
  }
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
