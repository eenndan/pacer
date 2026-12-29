// What a press opens, at 400 % (320 by 256) and with letters twice as big (SRV-105): the pages themselves are `every-route-large`'s. Loaded by ../smoke.mjs, which says how to run them.
import { addresses, oneHour } from '../addresses.mjs'
import { engine, expect, PHONE, RECORDING, until } from '../smoke-kit.mjs'

const NOT = /^(Delete|Remove everything|Sign out|Choose a folder|Choose|Add (your )?video|Open a (friend's )?file|Record|Play|Pause|Mute|Sound|Follow|Like|Save this)/
/** In the page: what of the sheet on top cannot be read or reached. */
export const unread = () => {
  const d = [...document.querySelectorAll('dialog[open]')].at(-1), out = [], say = (e) => `${e.tagName.toLowerCase()}.${e.className} "${(e.ariaLabel ?? e.textContent).trim().slice(0, 30)}"`
  if (!d) return null
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }), box = d.getBoundingClientRect(), css = (e) => getComputedStyle(e)
  if (box.left < -1 || box.right > innerWidth + 1 || box.top < -1) out.push(`the sheet lies outside the window: ${[box.left, box.top, box.right, box.bottom].map(Math.round)}`)
  // Two ways to scroll: not where a row of choices goes sideways by itself.
  for (const e of [d, ...d.querySelectorAll('*')]) if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(css(e).overflowY) && /auto|scroll/.test(css(e).overflowX) && seen(e) && !e.matches('textarea, select, pre')) out.push(`scrolls sideways too, by ${e.scrollWidth - e.clientWidth} px: ${say(e)}, for ${((w) => w ? say(w) : 'what nobody sees')([...e.querySelectorAll('*')].find((w) => !w.parentElement.closest('.k-chips, .k-tabs') && w.getBoundingClientRect().right > e.getBoundingClientRect().left + e.clientLeft + e.clientWidth + 1 && seen(w)))}`)
  const walk = document.createTreeWalker(d, NodeFilter.SHOW_TEXT), range = document.createRange()
  for (let n; (n = walk.nextNode());) {
    const p = n.parentElement
    if (!n.data.trim() || !seen(p) || p.getBoundingClientRect().width < 2 || p.closest('canvas, option, pre, .soc-sr')) continue
    for (const m of n.data.matchAll(/(?<![@\w\p{L}])[\p{L}\d]{3,14}(?![\p{L}\d_])/gu) /* whole words: a longer one has no line to fit in */) {
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length)
      const rects = [...range.getClientRects()].filter((q) => q.width > 1)
      if (new Set(rects.map((q) => Math.round(q.top))).size > 1) { out.push(`"${m[0]}" is broken in two: ${say(p)}`); break }
      // Cut off by what holds it, and neither with a "…" nor to be scrolled to.
      let cut = null
      for (let b = p; b && b !== d.parentElement && !cut; b = b.parentElement) { const s = css(b), q = b.getBoundingClientRect(); if (/hidden|clip/.test(s.overflowX) && s.textOverflow !== 'ellipsis' && rects.some((r) => r.right > q.right + 2 || r.left < q.left - 2)) cut = b; if (/auto|scroll/.test(s.overflowX) || s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none') break }
      if (cut) { out.push(`"${m[0]}" is cut off by ${say(cut)}`); break }
    }
  }
  // Its end can be come to, and is not under what stands still.
  const last = [...d.querySelectorAll('button, a[href], input, select, textarea')].filter((e) => seen(e) && !e.matches(':disabled') && e.getClientRects().length).at(-1)
  if (last) {
    last.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    const there = () => { const q = last.getBoundingClientRect(), y = Math.min(q.top + q.height / 2, Math.max(q.top + 4, innerHeight - 4)), o = document.elementFromPoint(q.left + q.width / 2, y); return o && (last.contains(o) || o.contains(last) || [...last.labels ?? []].some((l) => l.contains(o))) ? '' : `${say(last)} at ${[q.x, q.y, q.width, q.height].map(Math.round)}, there is ${o ? say(o) : 'nothing'}` }
    // Or once all is scrolled to its end.
    if (there()) for (let b = last.parentElement; b && b !== d.parentElement; b = b.parentElement) b.scrollTop = b.scrollHeight
    const under = there()
    if (under) out.push(`its last button cannot be reached: ${under}`)
  }
  // What stands still in it leaves room for what it is about.
  const still = [...d.querySelectorAll('*')].filter((e) => seen(e) && css(e).position === 'sticky' && e.getBoundingClientRect().height).reduce((n, e) => n + Math.min(e.getBoundingClientRect().height, innerHeight), 0)
  if (still > innerHeight * 0.6) out.push(`${Math.round(still)} of ${innerHeight} px stand still over it`)
  return [...new Set(out)]
}
/** The sheet on top has come: nothing in it is on its way or still loading, and it and its last button stay where they are for a few pictures. Two seconds from the press were not enough on a slow machine, and a sheet that was
 *  still coming up had its last button under the window. Not longer than so many ms: one that never stands still is looked at as it is. False: there is none any more. */
export const stands = (page, most = 10_000) => page.evaluate(async (most) => {
  const to = performance.now() + most, top = () => [...document.querySelectorAll('dialog[open]')].at(-1)
  let was = '', same = 0
  while (performance.now() < to && same < 6) {
    await new Promise((ok) => requestAnimationFrame(ok))
    const d = top()
    if (!d) { same = 0; if (performance.now() > to - most + 2000) return false; continue }
    const comes = d.getAnimations({ subtree: true }).some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime)) || [...d.querySelectorAll('[aria-busy=true], .k-skel')].some((e) => e.checkVisibility())
    const at = [d, [...d.querySelectorAll('button, a[href], input, select, textarea')].at(-1)].map((e) => { const q = e?.getBoundingClientRect(); return q && [q.x, q.y, q.width, q.height].map(Math.round) }), is = JSON.stringify([at, d.querySelectorAll('*').length])
    same = !comes && is === was ? same + 1 : 0
    was = is
  }
  return !!top()
}, most)
/** On a pull request a third of the pages, another third with the next one: all of them took 225 and 188 s on GitHub, and everybody waited for that. The batch into main asks all, and so does it by hand. By the number of the run, so one that is
 *  run again looks at the same. `LARGE_THIRD=0`, 1 or 2: that one by hand. */
export const third = process.env.LARGE_THIRD ?? (process.env.GITHUB_EVENT_NAME === 'pull_request' && process.env.GITHUB_BASE_REF !== 'main' ? Number(process.env.GITHUB_RUN_NUMBER) % 3 : null)
export const FEW = third !== null
/** Which third a page is of: all that begin with the same word together, for they have the same sheets, and were pressed twice where they were torn apart. The nine with most to press are dealt here by what they
 *  cost, and any other by its letters, whatever was met before it: by every third page one third had 75 presses and the others 41 and 51, and was called stuck at 180 s where they took 90 (#1844). */
const DEALT = [['', 'messages', 'watch'], ['compare', 'lap'], ['me', 'club', 'learn', 'analysis']]
const thirdOf = (r) => { const word = r.slice(2).split(/[/?]/)[0], is = DEALT.findIndex((some) => some.includes(word)); return is >= 0 ? is : ([...word].reduce((n, c) => n + c.charCodeAt(0), 0) + 2) % 3 }
const every = (how, size, standard) => async ({ page, ctx, go }) => {
  if (engine !== 'chrome') return 'only Chrome lets a walk set the default size'
  await oneHour(page)
  await (await ctx.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard } })
  await page.setViewportSize(size)
  const seen = new Set(), wrong = new Set()
  let opened = 0
  /** By its kind: one that went before it was looked at is pressed once more, on the page anew. */
  const gone = new Set()
  const look = async (r, name, kind) => {
    if (!await stands(page) && !gone.has(kind)) { gone.add(kind); seen.delete(kind); return void await page.goto('about:blank') }
    opened++
    let bad = []
    for (let i = 0; i < 8; i++) { await page.waitForTimeout(250); bad = await page.evaluate(unread).catch((e) => [e.message.split('\n')[0]]) ?? ['it was gone before it was looked at']; if (!bad.length && i) break }
    for (const b of bad) wrong.add(`${r} at ${how}, "${name}": ${b}`)
  }
  const calm = () => page.waitForFunction(() => document.querySelector('main h1, main h2') && !document.querySelector('main [aria-busy=true]'), null, { timeout: 4000 }).catch(() => {})
  for await (const r of addresses(page)) {
    // The links of all are read all the same: a page is found by those before it.
    if (FEW && thirdOf(r) !== Number(third)) { await go(`?social-as=apex_otter${r}`); continue }
    await go(`?social-as=apex_otter${r}`)
    await calm()
    for (let turn = 0; turn < 60; turn++) {
      const name = await page.evaluate(([seen, not]) => {
        for (const e of document.querySelectorAll('main button:not(:disabled, [role=radio], [role=tab], [aria-pressed], [aria-expanded])')) {
          const n = (e.ariaLabel ?? e.textContent).trim(), k = `${e.className} ${n.split(/[\s,:]/)[0].replace(/\d+/g, '#')}`
          if (seen.includes(k) || new RegExp(not).test(n) || !e.checkVisibility({ visibilityProperty: true }) || e.closest('[inert]')) continue
          e.focus(); e.click()
          return [k, n.slice(0, 40), e.hasAttribute('aria-haspopup')]
        }
        return null
      }, [[...seen], NOT.source])
      if (!name) break
      seen.add(name[0])
      if (await page.waitForFunction(() => document.querySelector('dialog[open]'), null, { timeout: name[2] ? 2000 : 450, polling: 'raf' }).then(() => true, () => false)) {
        await look(r, name[1], name[0])
        await page.keyboard.press('Escape')
        await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 1500 }).catch(() => {})
      }
      // One that took longer to come, on a slow machine: it is not passed over.
      else if (await page.waitForFunction(() => document.querySelector('dialog[open]'), null, { timeout: 100 }).then(() => true, () => false)) await look(r, name[1], name[0])
      if (await page.evaluate((r) => location.hash !== r || !!document.querySelector('dialog[open]'), r).catch(() => true)) { await page.goto('about:blank'); await go(`?social-as=apex_otter${r}`); await calm() }
    }
  }
  expect(!wrong.size, `${wrong.size}: ${[...wrong].slice(0, Number(process.env.LARGE_MOST ?? 15)).join('\n        ')}`)
  expect(opened > (FEW ? 10 : 25), `only ${opened} were opened: is it looked at any more?`)
  return `${opened} sheets${FEW ? `, of the ${['first', 'second', 'last'][third]} third of the pages` : ''}`
}
export default {
  'every-sheet-at-400': { as: {}, walk: every('400 %', { width: 320, height: 256 }, 16) },
  /** An opened recording and Compare, whose pictures stay in sight: there is room under them, and all that Export asks can be come to. */
  'recording-at-400': { as: {}, walk: async ({ page, ctx, go, on, step }) => {
    if (engine !== 'chrome') return 'only Chrome lets a walk set the default size'
    await page.setViewportSize({ width: 320, height: 256 })
    const room = async (what) => { const is = await page.evaluate(() => { const all = [...document.querySelectorAll('body *')].filter((e) => /fixed|sticky/.test(getComputedStyle(e).position) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('dialog')).map((e) => e.getBoundingClientRect()).filter((r) => r.width > innerWidth / 2 && r.height > 8); return all.reduce((n, r) => n + Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)), 0) }); expect(is < 140, `${what}: ${Math.round(is)} of 256 px stand still`) }
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await page.locator('.side-head').waitFor()
    await page.evaluate(() => scrollTo({ top: 500, behavior: 'instant' }))
    await room('an opened recording')
    step('export')
    await page.locator('.xp-open').click()
    const last = page.locator('.xp-foot button').last()
    await last.waitFor()
    for (const e of [page.locator('.xp-side button').first(), page.locator('.xp-side button').last(), last]) { await e.scrollIntoViewIfNeeded(); expect(await e.evaluate((b) => { const r = b.getBoundingClientRect(), o = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return b.contains(o) }), `"${await e.innerText()}" cannot be reached`) }
    await page.keyboard.press('Escape')
    step('what is on a lap at Home, on its picture')
    await go('?social-as=apex_otter#/')
    await page.locator('.fd-media .fd-foot').first().waitFor()
    const over = () => [...document.querySelectorAll('.fd-media')].filter((m) => { const f = m.querySelector('.fd-foot'); return f && f.getBoundingClientRect().top < m.getBoundingClientRect().top - 1 }).map((m) => m.innerText.replace(/\s+/g, ' ').slice(0, 40))
    await until(page, () => document.querySelector('.fd-media').offsetHeight > 0, 'no picture of a lap')
    expect(!(await page.evaluate(over)).length, `cut off by the top of its picture: ${await page.evaluate(over)}`)
    step('letters twice as big: the figures')
    await (await ctx.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 32 } })
    await page.setViewportSize({ width: 390, height: 844 })
    const cut = (sel) => page.locator(sel).evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.textContent.trim().slice(0, 20)))
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/compare/s156/s1?t=corners')
    await page.locator('.cs-all td[data-is]').first().waitFor()
    await until(page, () => 'big' in document.documentElement.dataset && document.querySelector('.cs-all td[data-is]').getBoundingClientRect().right <= innerWidth + 1, 'what is lost in each part is cut off at the right')
    expect(!(await cut('.cs-all td, .cs-card:first-child td')).length, `cut off at the right: ${await cut('.cs-all td, .cs-card:first-child td')}`)
  } },
  'every-sheet-in-large-letters': { as: PHONE, walk: every('letters of 200 %', { width: 390, height: 844 }, 32) },
}
