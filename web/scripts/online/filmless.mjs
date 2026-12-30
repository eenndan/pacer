// An app in which nobody has put up a film, by somebody without an account (SRV-101): PACER_SERVER=http://127.0.0.1:8787 node scripts/online/filmless.mjs
// In Watch each lap is driven, beside the lap it is held against; Explore says whose each is, and what "Video" is without one; a picture pressed there is still there; the puzzle tells its answer.
import { chromium } from 'playwright'
const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787'
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${JSON.stringify(more)}`}`) }
const browser = await chromium.launch({ channel: process.env.PACER_CHANNEL ?? 'chrome', headless: true, args: ['--mute-audio'] })
const seen = (l, ms = 15000) => l.first().waitFor({ timeout: ms }).then(() => true, () => false)
try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await ctx.newPage(), at = `${viewport.width}: `
    page.on('pageerror', (e) => ok(`${at}no error in the page`, false, e.message))
    const go = (hash) => page.goto(`${BASE}/${hash}`), main = page.getByRole('main')

    await go('#/watch')
    const drive = page.locator('.w-item:not([inert]) .w-pic .dm canvas[aria-hidden]')
    ok(`${at}a lap in Watch is driven`, await seen(drive))
    // Two in their own colours, and the ground moves under them.
    const karts = () => drive.first().evaluate((c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let warm = 0, cold = 0, sum = 0
      for (let i = 0; i < d.length; i += 4) { if (d[i] > 200 && d[i + 2] < 90) warm++; if (d[i + 2] > 200 && d[i] < 110) cold++; sum = (sum * 31 + d[i] + i * (d[i + 1] > 60)) % 1e9 }
      return { warm, cold, sum }
    })
    const both = async (ms = 9000) => { let k; for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 150))) { k = await karts().catch(() => null); if (k?.warm > 60 && k.cold > 60) return k } return null }
    const one = await both()
    ok(`${at}...beside the one it is held against`, !!one)
    ok(`${at}...and it moves`, !!one && await page.waitForFunction(([was, sel]) => { const c = document.querySelector(sel), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum = (sum * 31 + d[i] + i * (d[i + 1] > 60)) % 1e9; return sum !== was }, [one.sum, '.w-item:not([inert]) .w-pic .dm canvas[aria-hidden]']).then(() => true, () => false))
    const first = await page.locator('.w-item:not([inert]) .w-time').first().textContent()
    await page.keyboard.press('ArrowDown')
    ok(`${at}...the next one too`, await page.waitForFunction((t) => document.querySelector('.w-item:not([inert]) .w-time')?.textContent !== t, first).then(() => true, () => false) && await seen(drive))

    const tracks = []
    for (let i = 0; i < 4; i++) {
      tracks.push(await page.locator('.w-item:not([inert]) .w-where, .w-item:not([inert]) a[href^="#/track/"]').first().textContent())
      const now = await page.locator('.w-item:not([inert]) .w-time').first().textContent()
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction((t) => document.querySelector('.w-item:not([inert]) .w-time')?.textContent !== t, now)
    }
    ok(`${at}...and not one track four times running`, new Set(tracks).size > 1, tracks)

    await go('#/explore')
    await main.locator('.pt:not(.k-skel)').first().waitFor()
    const nameless = await main.locator('.pt:not(.k-skel)').evaluateAll((all) => all.filter((t) => ![...t.querySelectorAll('.pt-what small')].filter((s) => s.offsetHeight).at(-1)?.textContent.trim() || [...t.querySelectorAll('.pt-what small')].filter((s) => s.offsetHeight).length < 2).length)
    ok(`${at}each lap in Explore says where it was and whose it is`, nameless === 0, nameless)
    await main.getByRole('button', { name: 'Video', exact: true }).click()
    ok(`${at}"Video" says that there is none yet`, await seen(main.getByText('Nobody has put up a film yet')))
    await page.evaluate(() => { location.hash = '#/tracks' })
    await main.locator('a[href^="#/track/"]').first().waitFor({ state: 'attached' })
    await page.evaluate(() => { location.hash = '#/explore' })
    ok(`${at}...and is not what Explore opens with the next time`, await seen(main.locator('.pt:not(.k-skel)')))
    // Left in the very moment that it came: it was noted a moment later, and by nobody then (SRV-98).
    await page.evaluate(() => new MutationObserver((_, o) => { if (document.body.innerText.includes('Nobody has put up a film yet')) { o.disconnect(); location.hash = '#/tracks' } }).observe(document.body, { childList: true, subtree: true }))
    await main.getByRole('button', { name: 'Video', exact: true }).click()
    await page.waitForFunction(() => location.hash === '#/tracks')
    await main.locator('a[href^="#/track/"]').first().waitFor({ state: 'attached' })
    await page.evaluate(() => { location.hash = '#/explore' })
    ok(`${at}...nor where one left as it came`, await seen(main.locator('.pt:not(.k-skel)')))
    const photo = main.locator('a.pt:has(> img)')
    for (let i = 0; i < 40 && !await photo.count(); i++) { await main.locator('.pt:not(.k-skel)').last().scrollIntoViewIfNeeded(); await page.waitForTimeout(200) }
    await photo.first().click()
    await page.locator('.ls-foot').waitFor()
    ok(`${at}the picture that was pressed is on the lap's page`, await seen(page.locator('.ls-pic img')))

    await go('#/puzzle')
    await main.getByRole('button', { name: 'Lap 1', exact: true }).click()
    await main.getByRole('button', { name: 'Corner 1', exact: true }).click()   // the puzzle is another every day, and some tracks have a C10
    await main.getByRole('button', { name: 'Show the answer' }).click()
    ok(`${at}the puzzle tells its answer`, await seen(main.getByRole('region', { name: 'The answer' })))
    ok(`${at}...and asks for no account`, !await page.getByRole('dialog').count())
    ok(`${at}...a corner that is level has no bar`, await main.locator('.pz-gains li').evaluateAll((all) => all.every((l) => (l.children[2].textContent === 'Level') === (l.querySelector('.track i').offsetWidth === 0))))
    await ctx.close()
  }
} finally { await browser.close() }
console.log(bad ? `${bad} FAILED` : 'all of it')
process.exitCode = bad ? 1 : 0
