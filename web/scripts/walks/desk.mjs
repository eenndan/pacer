// Compare in a computer's window (SRV-103, docs/walks/2026-12-29-desk-compare.md): films, map, curves and the corner's figures together, without a scroll, each following the others; and its keys. Loaded by ../smoke.mjs.

import { expect, until } from '../smoke-kit.mjs'

/** What of the four is not whole in the window. */
const cut = (page) => page.evaluate(() => ['.cmp-view', '.cs-map-box', '.cs-chart', '.cs-now', '.ti'].filter((q) => { const r = document.querySelector(`.cs-fold ${q}`)?.getBoundingClientRect(); return !r || r.height < 60 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth }))
/** Two of them that lie on one another. */
const over = (page) => page.evaluate(() => { const all = ['.cs-bar', '.cmp-view', '.cmp-bar', '.cs-charts', '.cs-map', '.ti', '.cs-now'].map((q) => [q, document.querySelector(`.cs-fold ${q}`).getBoundingClientRect()]); return all.flatMap(([a, r], i) => all.slice(i + 1).flatMap(([b, s]) => (r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1 ? [`${a} on ${b}`] : []))) })

const walk = (width, height) => async ({ page, go, step }) => {
  await page.setViewportSize({ width, height })
  const now = page.locator('.cs-now'), title = now.locator('header b')
  const all = async (what) => { const [c, o] = [await cut(page), await over(page)]; expect(!c.length && !o.length, `${what}: not whole in the window: ${c.join(', ') || 'none'}; ${o.join(', ')}`) }
  await go('?social-as=apex_otter#/compare/s156/s1')
  await now.locator('table').waitFor()
  step('films, map, curves and figures in one window')
  await all('as it opens')
  expect(await page.locator('.cs-fold .cmp-parts').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'a corner is cut off in the row of them')
  expect(await title.innerText() === 'C2', `the figures are of ${await title.innerText()}, and C2 costs the most`)
  step('by keys: the next corner is the one after the one that is lit, and all of them follow')
  await now.locator('header span').click()
  await page.keyboard.press('Shift+ArrowDown')
  await until(page, () => document.querySelector('.cs-now header b').textContent === 'C3' && document.querySelector('.cmp-parts [aria-pressed=true]').textContent === 'C3' && /C3/.test(document.querySelector('.ti').ariaLabel), 'one of them did not go to C3')
  await all('at C3')
  const top = (await now.boundingBox()).y
  await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Shift+ArrowUp'); await page.keyboard.press('Shift+ArrowUp')
  await until(page, () => document.querySelector('.cs-now header b').textContent === 'C2', 'back does not lead back')
  expect(Math.abs((await now.boundingBox()).y - top) < 2, 'the figures move from corner to corner')
  step('the corner with the longest words')
  await page.keyboard.press('8')
  await until(page, () => document.querySelector('.cs-now header b').textContent === 'C8', 'not at C8')
  await all('at C8')
  expect(!(await now.locator('td, tbody th').evaluateAll((l) => l.some((e) => e.scrollWidth > e.clientWidth + 1))), 'a cell of the figures runs over')
  step('and what else is told of the laps is under it')
  // Beside the films and once more in the panel under them, a reader of the screen heard the same table and the same thirds twice.
  await page.getByRole('region', { name: 'C8 in full' }).getByRole('button', { name: 'Next corner' }).waitFor()
  expect(await page.getByRole('rowheader', { name: 'Brakes before the apex' }).count() === 1 && await page.getByRole('img', { name: /^By thirds of the corner/ }).count() <= 1, 'the figures of the corner are in the page twice')
  expect(await page.locator('.cs-below .cs-corners').count() === 1 && await page.locator('.cs-below .cs-head').count() === 1, 'the cards or the words are gone')
}
const same = (page, what) => until(page, () => { const n = document.querySelector('.cs-now header b')?.textContent, t = document.querySelector('.ti')?.ariaLabel ?? ''; return !!n && new RegExp(`${n}(?!\\d)`).test(t) }, `${what}: the figures are of another corner than what to try`)
const MOUSE = { viewport: { width: 1440, height: 900 } }
export default {
  'desk-in-one-window': { as: MOUSE, walk: walk(1440, 900) },
  'desk-in-a-low-window': { as: MOUSE, walk: walk(1280, 720) },
  /** What to try, the figures and "next corner" have one answer (compare/lit.ts); each had its own. */
  'desk-of-one-corner': { as: { ...MOUSE, reducedMotion: 'reduce' }, walk: async ({ page, go, step }) => {
    await go('?social-as=apex_otter#/compare/s156/s1')
    const now = page.locator('.cs-now'), name = () => now.locator('header b').innerText()
    await now.locator('table').waitFor()
    step('nothing plays by itself: the next one is the one after the one that is shown')
    await same(page, 'as it opens')
    await now.locator('header span').click()
    await page.keyboard.press('Shift+ArrowDown')
    await until(page, () => document.querySelector('.cs-now header b').textContent === 'C3', 'the next one after C2 is not C3')
    step('from loss to loss, with the ways out of the corners')
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400); await same(page, `after ${i + 1} times down`) }
    const at = await name()
    await page.keyboard.press('Escape')
    await same(page, `the whole lap again, after ${at}`)
  } },
  /** Three laps, and all their films at once: the curves keep their room, and nothing lies on anything. */
  'desk-of-three': { as: MOUSE, walk: async ({ page, go, step }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await go('?social-as=apex_otter#/compare/s156/s1/s50?p=c3')
    await page.locator('.cs-now table').waitFor()
    for (const what of ['three laps', 'all three films']) {
      step(what)
      if (what !== 'three laps') { await page.locator('.cs-fold .cmp-all').click(); await page.locator('.cmp-stage[data-grid]').waitFor(); await page.waitForTimeout(400) }
      const [c, o, h] = [await cut(page), await over(page), await page.locator('.cs-chart').evaluate((e) => e.clientHeight)]
      expect(!c.length && !o.length && h > 190, `${what}: ${c.join(', ')} ${o.join(', ')}; the curves have ${h} px`)
    }
  } },
  /** A window that grew under a film in full screen made the page anew, and took the film out of it. */
  'desk-comes-and-goes': { as: { viewport: { width: 1366, height: 620 } }, walk: async ({ page, go, step }) => {
    await go('?social-as=apex_otter#/compare/s156/s1?p=c3')
    await page.locator('.cs-corners').waitFor()
    expect(!await page.locator('.cs-desk').count(), 'a low window has the desk')
    step('full screen, in which the window is taller')
    await page.evaluate(() => { window.__was = document.querySelector('.cmp'); Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => window.__full ? window.__was : null }); window.__full = true })
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.waitForTimeout(700)   // nothing is to come: the page made anew for the taller window
    expect(await page.evaluate(() => window.__was.isConnected), 'the film was taken out of full screen')
    step('and back, the window taller for good: the desk, at the same corner')
    await page.evaluate(() => { window.__full = false; document.dispatchEvent(new Event('fullscreenchange')) })
    await page.locator('.cs-desk .cs-now', { hasText: 'C3' }).waitFor()
    step('a window that grows from a phone’s is the desk at once, and not a page between the two')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('.cs-phone').waitFor()
    await page.evaluate(() => { window.__between = 0; new MutationObserver(() => { if (document.querySelector('.cs:not(.cs-desk, .cs-phone)')) window.__between++ }).observe(document.querySelector('main'), { childList: true, subtree: true }) })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('.cs-desk .cs-now table').waitFor()
    expect(!await page.evaluate(() => window.__between), 'another page was made on the way')
  } },
}
