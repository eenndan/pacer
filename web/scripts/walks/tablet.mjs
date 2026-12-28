// A tablet, half of one, a small laptop and a phone held across (SRV-105): what each page shows before anybody scrolls. Loaded by ../smoke.mjs, which says how to run them.
import { addresses, oneHour } from '../addresses.mjs'
import { expect } from '../smoke-kit.mjs'
import { everyPage } from './sight.mjs'

const TOUCH = { deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }
/** Half a tablet, one on its side, a small laptop, a phone held across. */
const WINDOWS = [[678, 768], [1024, 768], [1280, 720], [844, 390]]
/** A film with words on it and an open lap fill the window by design; so does a way in, whose buttons stand at its foot. */
const WHOLE = /^#\/(watch|stories|recap|analyse|learn|session|lap\/|compare\/|review\/|duel\/|analysis\/)/
/** In the page: of the room between the bars, how much the tallest picture takes, and where the page's own parts (Leaderboard, Corners, …) end. */
const first = () => {
  const dock = document.querySelector('#nav.dock')?.getBoundingClientRect(), main = document.querySelector('main'), top = parseFloat(getComputedStyle(document.body).paddingTop), room = (dock?.height ? dock.top : innerHeight) - top, wrong = []
  const there = (e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('.fst'), name = (e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} in .${e.parentElement.getAttribute('class') ?? ''}`
  for (const e of main.querySelectorAll('img, video, canvas, .k-media, .k-art')) {
    const r = e.getBoundingClientRect()
    if (there(e) && r.width > 150 && r.height > room * 0.78) { wrong.push(`${name(e)} takes ${Math.round(100 * r.height / room)} % of the window's height`); break }
  }
  const parts = [...main.querySelectorAll('.k-tabs, .pf-tabs')].filter(there)[0], end = parts && (parts.getBoundingClientRect().bottom + scrollY - top) / room
  if (end > 0.95) wrong.push(`the page's parts end at ${Math.round(100 * end)} % of the window: whoever presses one sees nothing change`)
  return wrong
}

export default {
  /** The covers of a club, a track and a driver were all there was on a phone held across: each part of a club looked the same, and a record of 600 px stood in a window of 390. */
  'first-window': { as: { ...TOUCH, viewport: { width: 678, height: 768 } }, walk: async ({ page, go }) => {
    await oneHour(page)
    const wrong = new Map()
    let pages = 0
    for await (const r of addresses(page)) {
      if (WHOLE.test(r)) { await go(`?social-as=apex_otter${r}`); continue }   // gone to all the same: for the links on it
      pages++
      await go(`?social-as=apex_otter${r}`)
      for (const [width, height] of WINDOWS) {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(150)
        // Here and not once before: a part that only a wide window has comes with it.
        await page.waitForFunction(() => document.querySelector('main')?.textContent.trim() && ![...document.querySelectorAll('main :is([aria-busy=true], .k-skel)')].some((e) => e.checkVisibility()), null, { timeout: 6000 }).catch(() => {})
        for (const w of await page.evaluate(first)) wrong.set(`${r}: ${w}`, [...wrong.get(`${r}: ${w}`) ?? [], `${width}x${height}`])
      }
      await page.setViewportSize({ width: WINDOWS[0][0], height: WINDOWS[0][1] })
    }
    const all = [...wrong].map(([w, at]) => `${w} (${at.join(', ')})`)
    expect(!all.length, `${all.length}: ${all.slice(0, 14).join('\n        ')}`)
    return `${pages} pages in ${WINDOWS.length} windows`
  } },
  /** Words that lie on each other, are cut, are too faint or run over, and what has no name: as on a phone (sight.mjs). */
  // Two, a look each: in one they took 196 and 201 s of the 220 there are on GitHub's machine, and once more (SRV-102).
  'every-page-tablet': { as: { ...TOUCH, viewport: { width: 678, height: 844 } }, walk: (w) => everyPage(w, 16, [['light', 678]], '?social-as=apex_otter') },
  'every-page-tablet-dark': { as: { ...TOUCH, viewport: { width: 820, height: 844 } }, walk: (w) => everyPage(w, 16, [['dark', 820]], '?social-as=apex_otter') },
}
