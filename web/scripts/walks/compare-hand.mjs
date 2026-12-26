// Compare in the hand (SRV-95): a phone's first screen, by one thumb. Loaded by ../smoke.mjs, which says how to run them.

import { expect, PHONE } from '../smoke-kit.mjs'

export default {
  // What to try and its button are seen without a scroll once all has come in, also where a browser's bars leave 667 px; from corner to corner what is under them stands
  // still; and two quick taps on the way to a corner do not put it on the card.
  'compare-thumb': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const seen = () => page.locator('.ti .k-btn').evaluate((b) => { const r = b.getBoundingClientRect(), x = r.x + r.width / 2; return { foot: Math.round(r.bottom), in: [r.top + 2, r.bottom - 2].every((y) => b.contains(document.elementFromPoint(x, y))) } }), said = []
    for (const [width, height, at] of [[390, 844, ''], [390, 844, '?p=c2'], [375, 667, '?p=c2']]) {
      step(`${width}x${height}${at}`)
      await page.setViewportSize({ width, height })
      await page.goto('about:blank')
      await go(`?social-as=apex_otter#/compare/s156/s1${at}`)
      await page.getByRole('region', { name: 'To try in C2' }).getByRole('button', { name: 'Keep for next session' }).waitFor()
      await page.locator('.cs-loss li').first().waitFor()
      if (at) await page.locator('.us-all').waitFor()
      await page.waitForTimeout(500)
      const b = await seen()
      expect(b.in, `the button is out of sight: its foot at ${b.foot} of ${height}`)
      said.push(b.foot)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    step('from corner to corner')
    const tops = new Set()
    for (let i = 0; i < 8; i++) { await on('button', 'Next corner').first().tap(); await page.waitForTimeout(150); tops.add(await page.locator('.cs-share').evaluate((e) => e.offsetTop)) }
    expect(tops.size === 1, `what is under it stood at ${[...tops]}`)
    step('two quick taps')
    await on('button', 'Next corner').first().tap()
    const way = page.getByRole('region', { name: 'C3: nothing to try' }).getByRole('button', { name: /^Go to C2: 0\.\d\d s lost$/ }), r = await way.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height * 0.7
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    const keep = page.getByRole('region', { name: 'To try in C2' }).getByRole('button', { name: 'Keep for next session' })
    await keep.waitFor()
    await page.waitForTimeout(700)
    expect(await keep.count(), 'the second tap put the corner on the card')
    await keep.tap()
    await page.getByRole('region', { name: 'To try in C2' }).getByRole('link', { name: 'Kept for next session' }).waitFor()
    return `the button ends at ${said.join(', ')} px`
  } },
}
