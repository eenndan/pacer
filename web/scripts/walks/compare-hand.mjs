// Compare in the hand (SRV-95): a phone's first screen, by one thumb. Loaded by ../smoke.mjs, which says how to run them.

import { engine, expect, PHONE } from '../smoke-kit.mjs'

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
  // What is moved by a drag is moved by single presses too (WCAG 2.5.7), on a phone and with a mouse.
  ...Object.fromEntries([['compare-no-drag'], ['compare-no-drag-phone', PHONE]].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
    const small = page.locator('.cmp-stage .cmp-pic.b'), at = async () => { await page.waitForTimeout(450); const [s, b] = [await page.locator('.cmp-stage').boundingBox(), await small.boundingBox()]; return `${Math.round(b.x - s.x)},${Math.round(b.y - s.y)}` }
    step('the small picture')
    await go('#/compare/s156/s1?p=c2&v=pip')
    await page.locator('.cs-loss li').first().waitFor()
    const seen = [await at()]
    for (let i = 0; i < 4; i++) { if (as) await on('button', /^View and options/).tap(); await on('button', 'Move the small picture').click(); seen.push(await at()) }
    expect(new Set(seen).size === 4 && seen[4] === seen[0], `it stood at ${seen.join(' ')}`)
    step('the seam')
    await page.goto('about:blank')
    await go('#/compare/s156/s1?p=c2&v=wipe')
    const seam = on('slider', /^Seam: /), is = async (n, what) => { const [v, r, s] = [await seam.getAttribute('aria-valuenow'), await seam.boundingBox(), await page.locator('.cmp-stage').boundingBox()], x = Math.round((100 * (r.x + r.width / 2 - s.x)) / s.width), y = Math.round((100 * (r.y + r.height / 2 - s.y)) / s.height); expect(Number(v) === n && [x, y].includes(n), `${what}: told at ${v}, it stands at ${x}, ${y}`) }
    await seam.waitFor()
    await on('button', 'Seam right').click(); await is(60, 'right')
    await on('button', 'Seam left').click(); await on('button', 'Seam left').click(); await is(40, 'left')
    for (let i = 0; i < 6; i++) await on('button', 'Seam left').click()
    await is(0, 'to the end')
    await on('button', 'Centre').click(); await is(50, 'the middle')
    await on('button', 'Turn').click(); await on('button', 'Seam down').click(); await is(60, 'down')
    return seen.join(' ')
  } }])),
  // With text of twice the size the small picture's speed was cut, and the gap lay on the large one's.
  'compare-large-text': { as: PHONE, walk: async ({ page, ctx, go }) => {
    if (engine !== 'chrome') return 'only Chrome lets a walk set the default size'
    await (await ctx.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 32 } })
    await go('?social-as=apex_otter#/compare/s156/s1?p=c2')
    await page.locator('.cs-loss li').first().waitFor()
    await page.waitForTimeout(600)
    const wrong = await page.evaluate(() => {
      const out = [], box = (e) => e.getBoundingClientRect(), text = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect() }, gap = box(document.querySelector('.cmp-delta'))
      for (const p of document.querySelectorAll('.cmp-stage .cmp-pic')) {
        const v = p.querySelector('.cmp-v'), t = text(v), b = box(p), c = box(p.querySelector('.cmp-chip'))
        if (t.right > Math.min(b.right, c.right) + 1 || t.bottom > Math.min(b.bottom, c.bottom) + 1) out.push(`${v.textContent} is cut in ${p.className}`)
        if (t.left < gap.right && t.right > gap.left && t.top < gap.bottom && t.bottom > gap.top) out.push(`the gap lies on ${v.textContent}`)
      }
      if (getComputedStyle(document.querySelector('.cs-pin')).position === 'sticky') out.push('the films stay, and fill the screen')
      return out
    })
    expect(!wrong.length, wrong.join('; '))
  } },
}
