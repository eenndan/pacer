// What a track's page says of the place itself (SRV-103, docs/walks/2026-12-28-track.md): nobody found on it how many corners there are, what a usual lap is, what to do there, or that there is another layout. Loaded by ../smoke.mjs.

import { expect, PHONE, until } from '../smoke-kit.mjs'

const row = (page, name) => page.locator('.tp-place > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd')

export default {
  'a-track-says-what-it-is': { as: PHONE, walk: async ({ page, go, step }) => {
    await go('?social-as=apex_otter#/track/quillmere')
    step('how long it is, its corners and which way round')
    await row(page, 'Track').filter({ hasText: /^754 m, 8 corners, 6 left and 2 right, anticlockwise/ }).waitFor()
    step('what is usual, in the class it shows')
    expect(/^0:3\d\.\d to 0:3\d\.\d\s*Best laps of the middle \d+ of \d+ Senior drivers$/.test(await row(page, 'Usual').innerText()), await row(page, 'Usual').innerText())
    step('where the reader stands')
    expect(/^\d+(st|nd|rd|th) of \d+, \d\.\d{3}\ss (behind|ahead of) \S/.test(await row(page, 'You').innerText()), await row(page, 'You').innerText())
    step('where the reader loses the most, what to do there, and beside whom')
    await row(page, 'Quicker').locator('b').waitFor()
    const find = await row(page, 'Quicker').innerText()
    expect(/^C\d, \d\.\d\d\s*s\. \S.*\n?Your 0:3\d\.\d{3} beside \S/s.test(find), find)
    step('who drives there')
    expect(/Quillmere Early Grid[^]*Most often: \S/.test(await row(page, 'Here').innerText()), await row(page, 'Here').innerText())
    step('and the leaderboard begins on the first screen')
    expect((await page.locator('.tp-tabs').boundingBox()).y < 640, `the lists begin at ${(await page.locator('.tp-tabs').boundingBox()).y}`)
    step('another part begins at its beginning')
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    await page.locator('.tp-tabs button', { hasText: 'About' }).click()
    await page.locator('#tp-turns').waitFor()
    await until(page, () => { const t = document.querySelector('.tp-tabs').getBoundingClientRect(), h = document.querySelector('#tp-turns').getBoundingClientRect(); return h.top >= t.bottom - 1 && h.top < innerHeight / 2 }, 'the heading is out of sight')
    step('and a press where nothing was scrolled past moves nothing')
    await page.evaluate(() => scrollTo(0, 60))
    await page.locator('.tp-tabs button', { hasText: 'Laps' }).click()
    await page.waitForTimeout(200)   // nothing is to come: a page that moves under the press
    expect(await page.evaluate(() => scrollY) === 60, `the page moved to ${await page.evaluate(() => scrollY)}`)
    step('its advice leads to the two laps')
    await row(page, 'Quicker').locator('a').click()
    await until(page, () => location.hash.startsWith('#/compare/'), 'the advice does not lead to Compare')
  } },
  'a-track-to-who-never-drove-it': { as: PHONE, walk: async ({ page, go, step }) => {
    await go('#/track/quillmere')
    await row(page, 'Track').filter({ hasText: '8 corners' }).waitFor()
    step('who has no lap there is told of none to better')
    expect(!(await page.locator('.tp-find').count()), 'a stranger is told what to find')
    expect(/Best laps of the middle \d+ of \d+ Senior drivers/.test(await row(page, 'Usual').innerText()), await row(page, 'Usual').innerText())
  } },
  /** The place kept for the facts is as tall as they are: the tabs slid 47 px as they came, and who pressed "Corners" just then pressed nothing. */
  'a-tracks-tabs-stay': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go }) => {
    await page.addInitScript(() => { window.__at = []; const f = () => { const e = document.querySelector('.tp-tabs'); if (e) window.__at.push(Math.round(e.getBoundingClientRect().top + scrollY)); requestAnimationFrame(f) }; f() })
    for (const who of ['', '?social-as=apex_otter']) {
      await page.goto('about:blank')
      await go(`${who}#/track/quillmere`)
      await row(page, 'Track').filter({ hasText: '8 corners' }).waitFor()
      if (who) await row(page, 'Quicker').locator('b').waitFor()
      await page.waitForTimeout(300)   // nothing is to come: anything that moves the tabs once more
      const at = await page.evaluate(() => window.__at)
      expect(Math.max(...at) - Math.min(...at) <= 22, `${who ? 'with a lap there' : 'a stranger'}: the tabs stood at ${[...new Set(at)].join(', ')}`)   // half of their height
    }
  } },
}
