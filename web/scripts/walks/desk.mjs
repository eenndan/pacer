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
  expect(await page.locator('.cs-below .cs-corners').count() === 1 && await page.locator('.cs-below .cs-head').count() === 1, 'the cards or the words are gone')
}
const MOUSE = { viewport: { width: 1440, height: 900 } }
export default {
  'desk-in-one-window': { as: MOUSE, walk: walk(1440, 900) },
  'desk-in-a-low-window': { as: MOUSE, walk: walk(1280, 720) },
}
