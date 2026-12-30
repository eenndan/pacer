// Where the gap stands while a corner is played on a phone (SRV-104.53): it lay over the corner and the karts, and all eight who walked stopped at it. Loaded by ../smoke.mjs.
import { expect, PHONE, until } from '../smoke-kit.mjs'

const UP = { width: 390, height: 844 }, SIDE = { width: 844, height: 390 }, at = '?social-as=apex_otter#/compare/s156/s1'
const meets = (a, b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1
export default {
  // Drawn on the track: where the painter puts the karts, their rings and the corner's name is asked of the canvas, for as long as each corner plays.
  'gap-beside-the-drawn-karts': { as: PHONE, walk: async ({ page, ctx, go, step }) => {
    await ctx.addInitScript(() => {
      delete window.VideoEncoder   // the sample then has no films
      const P = CanvasRenderingContext2D.prototype, put = (c, x, y, what) => {
        if (!c.canvas.closest?.('.cmp-stage .dm')) return
        const m = c.getTransform(), r = c.canvas.getBoundingClientRect(), k = r.width / c.canvas.width, X = r.x + k * (m.a * x + m.c * y + m.e), Y = r.y + k * (m.b * x + m.d * y + m.f), q = document.querySelector('.cmp-delta[data-part]')?.getBoundingClientRect(), n = window.__drawn ??= { kart: 0, ring: 0, name: 0, over: [] }
        if (!q || X < r.x || X > r.right || Y < r.y || Y > r.bottom) return   // outside the map it is not seen
        n[what]++
        if (q.top >= r.bottom - 1 || q.right <= r.x + 1) return   // beside the map, and not over it
        const by = what === 'kart' ? 16 : 5
        if (X > q.left - by && X < q.right + by && Y > q.top - by && Y < q.bottom + by) n.over.push(`${what} at ${Math.round(X)}, ${Math.round(Y)}`)
      }
      const { fillText, arc } = P
      P.fillText = function (t, x, y, ...a) { if (x === 0 && /^[12]$/.test(t)) put(this, x, y, 'kart'); else if (/^C\d+$/.test(t)) put(this, x, y, 'name'); return fillText.call(this, t, x, y, ...a) }
      P.arc = function (x, y, r, ...a) { if (r > 4 && r < 6) put(this, x, y, 'ring'); return arc.call(this, x, y, r, ...a) }
    })
    const said = []
    for (const [how, size] of [['upright', UP], ['on its side', SIDE]]) {
      await page.setViewportSize(size)
      for (let n = 1; n <= 8; n++) {
        step(`${how}, C${n}`)
        await page.goto('about:blank')
        await go(`${at}?p=c${n}`)
        await until(page, () => document.querySelector('.cmp-delta[data-part]') && document.querySelector('.cmp-stage .cmp-other'), 'no gap over the track')
        if (await page.locator('.cmp-play').first().getAttribute('aria-label') === 'Play') await page.locator('.cmp-play').first().click()
        await page.evaluate(() => { window.__drawn = { kart: 0, ring: 0, name: 0, over: [] } })
        await until(page, () => window.__drawn.kart > 60 && window.__drawn.ring > 0, 'the karts do not drive')
        const drawn = await page.evaluate(() => window.__drawn)
        expect(!drawn.over.length, `the gap lies over ${drawn.over.length} of ${drawn.kart + drawn.ring + drawn.name}: ${drawn.over[0]}`)
      }
      said.push(`${how}: 8 corners`)
    }
    return said.join(', ')
  } },
  // Films: under its horizon a picture has the road and the kart, over it the sky.
  'gap-beside-the-films': { as: PHONE, walk: async ({ page, go, step }) => {
    const said = []
    for (const [how, size] of [['upright', UP], ['on its side', SIDE]]) for (const view of ['stack', 'side']) for (const n of [2, 3]) {
      step(`${how}, ${view}, C${n}`)
      await page.setViewportSize(size)
      await page.goto('about:blank')
      await go(`${at}?p=c${n}&v=${view}`)
      await until(page, () => document.querySelector('.cmp-delta[data-part]')?.textContent.includes(' s') && document.querySelectorAll('.cmp-stage .cmp-pic').length === 2, 'no gap over the films')
      for (const wide of [false, true]) {
        // Another machine's letters are a sixth wider, and the words over the films then took a second line.
        if (wide) await page.locator('.cmp-delta').evaluate((e) => { for (const x of e.children) x.style.letterSpacing = x.localName === 'b' ? '0' : '.09em' })
        const gap = await page.locator('.cmp-delta').boundingBox(), pics = await page.locator('.cmp-stage .cmp-pic').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + r.height * 0.3, width: r.width, height: r.height * 0.7 } })), chips = await page.locator('.cmp-stage .cmp-chip').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }))
        expect(gap.x >= 0 && gap.y >= 0 && gap.x + gap.width <= size.width && gap.y + gap.height <= size.height, `the gap is out of sight: ${JSON.stringify(gap)}`)
        expect(![...pics, ...chips].some((r) => meets(gap, r)), `the gap ${JSON.stringify(gap)} lies over the road or a time: ${JSON.stringify([...pics, ...chips])}`)
        if (n === 2) said.push(`${how}, ${view}${wide ? ', wide letters' : ''}: ${Math.round(gap.width)} x ${Math.round(gap.height)}`)
      }
    }
    return said.join('; ')
  } },
}
