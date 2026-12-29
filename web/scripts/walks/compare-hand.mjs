// Compare in the hand (SRV-95): a phone's first screen, by one thumb. Loaded by ../smoke.mjs, which says how to run them.

import { engine, expect, PHONE, until } from '../smoke-kit.mjs'
import { stands } from '../wait-guard.mjs'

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
    // In letters as wide as GitHub's machine and some phones have them: a sentence took a third line there, and the page jumped (SRV-104).
    await page.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync('.ti p { letter-spacing: .045em }'); document.adoptedStyleSheets.push(s) })
    const tops = new Set()
    for (let i = 0; i < 8; i++) { await on('button', 'Next corner').first().tap(); await page.waitForTimeout(150); tops.add(await page.locator('.cs-share').evaluate((e) => e.offsetTop)) }
    expect(tops.size === 1, `what is under it stood at ${[...tops]}`)
    step('two quick taps')
    await on('button', 'Next corner').first().tap()
    await page.evaluate(() => scrollTo(0, 0))   // the tap may have moved the page to come to its button
    const way = page.getByRole('region', { name: 'C3: nothing to try' }).getByRole('button', { name: /^Go to C2 with the way out: you lose 0\.\d\d s$/ })
    // Where it is once it stands still and nothing is over it: measured while the card still moved, both taps went beside it (SRV-94).
    await way.tap({ trial: true })
    const r = await way.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height * 0.7
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    const keep = page.getByRole('region', { name: 'To try in C2' }).getByRole('button', { name: 'Keep for next session' })
    await keep.waitFor()
    await page.waitForTimeout(700)   // nothing is to come: what the second tap would do
    expect(await keep.count(), 'the second tap put the corner on the card')
    await keep.tap()
    await page.getByRole('region', { name: 'To try in C2' }).getByRole('link', { name: 'Kept for next session' }).waitFor()
    return `the button ends at ${said.join(', ')} px`
  } },
  // One claim and one figure at a place (SRV-95): a corner with its way out says how it adds up; two laps that GPS cannot tell apart have no list of what is lost; a loss goes up in the bar
  // under the films as in the chart; what else there is stands on the first screen; and one's own laps have their day.
  'compare-one-claim': { as: PHONE, walk: async ({ page, go, on, step }) => {
    step('what adds up')
    await go('?social-as=apex_otter#/compare/s156/s1')
    await page.locator('.cs-loss li').first().waitFor()
    const adds = (t, of) => { const m = /(\d\.\d+) \+ (\d\.\d+) s/.exec(t); expect(m && Math.abs(1000 * m[1] + 1000 * m[2] - 1000 * of) <= (/\.\d\d$/.test(of) ? 5.01 : 0.01), `${t.replace(/\s+/g, ' ')} is not ${of}`); return m[0] }
    const said = (await page.locator('.cs-say').innerText()).replace(/\s+/g, ' '), sum = adds(said, /lose ([\d.]+) s/.exec(said)[1]), row = page.locator('.cs-row').filter({ hasText: 'C2 with the way out' })
    adds(await row.innerText(), /\+(\d\.\d{3})/.exec(await row.innerText())[1])
    step('the tabs')
    await page.evaluate(() => scrollTo(0, 0))
    const at = await page.locator('.k-tabs').evaluate((e) => ({ foot: Math.round(e.getBoundingClientRect().bottom), nav: document.querySelector('#nav').getBoundingClientRect().top }))
    expect(at.foot < at.nav, `they end at ${at.foot}, under the bar at ${at.nav}`)
    await on('radio', 'Map').first().tap()
    await on('radio', 'Losses').first().tap()
    await page.waitForTimeout(700)
    const first = await page.locator('.cs-loss li').first().evaluate((e) => e.getBoundingClientRect().bottom)
    expect(first < at.nav, `pressed, the first loss ends at ${first}`)
    step('which way a loss goes')
    // The last samples of the lap, which is behind: its edge is over the line of nothing lost.
    const up = await page.locator('.cmp-scrub > canvas').evaluate((c) => { const w = c.width, h = c.height, d = c.getContext('2d').getImageData(w - 8, 0, 1, h).data, solid = [...Array(h).keys()].filter((y) => d[4 * y + 3] > 240), red = solid.filter((y) => d[4 * y] > d[4 * y + 2] + 60); return { red: red[0], last: [...Array(h).keys()].filter((y) => d[4 * y + 3] > 40).at(-1) } })
    expect(up.red < up.last - 8, `the edge at ${up.red}, the lowest line at ${up.last}`)
    step('own laps')
    await on('button', /^Add/).first().tap()
    const mine = page.locator('section[data-in=Mine] .cp-row')
    await mine.first().waitFor()
    const all = await mine.allInnerTexts()
    expect(new Set(all).size === all.length && all.every((t) => /\d/.test(t.split('·')[1] ?? '')), `alike: ${all.join(' | ')}`)
    step('a browser with its bars')
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/compare/s1/s39')
    await page.locator('.cs-foot').waitFor()
    const low = await page.locator('.k-tabs').evaluate((e) => e.getBoundingClientRect().bottom - document.querySelector('#nav').getBoundingClientRect().top)
    expect(low < 0, `the tabs are ${low} px under the bar`)
    const two = await page.getByRole('group', { name: 'The laps compared' }).locator('.cs-lap .who').allInnerTexts()
    expect(two.length === 2 && two[0] !== two[1], `two of one’s own: ${two.join(' | ')}`)
    return `${sum}; tabs end at ${at.foot} of ${at.nav}; ${all.length} laps`
  } },
  // Four laps put there by clicks, read in miles and feet (SRV-95): one's own are told apart by their day, and nothing on the page or in its pictures is in metres.
  ...Object.fromEntries([['compare-four-in-miles'], ['compare-four-in-miles-phone', PHONE]].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => { localStorage.setItem('pacer.units', 'mph'); window.__drawn = new Set(); const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__drawn.add(String(t)); return f.call(this, t, ...a) } })
    step('two more')
    await go('?social-as=apex_otter#/compare/s156/s1')
    await page.locator('.cs-loss li').first().waitFor()
    await on('button', /^Add/).first().click()
    const mine = page.locator('section[data-in=Mine] .cp-row[aria-pressed=false]')
    await mine.first().click()
    await page.waitForURL(/compare\/s156\/s1\/s\d+\?/)
    await mine.first().click()
    await page.waitForURL(/compare\/s156\/s1\/s\d+\/s\d+\?/)
    await page.locator('dialog[open]').waitFor({ state: 'detached' })
    const chips = await page.getByRole('group', { name: 'Whose losses' }).getByRole('button').allInnerTexts()
    expect(chips.length === 3 && new Set(chips.map((c) => c.replace(/^\d\s*/, ''))).size === 3, `the laps are called ${chips.join(' | ')}`)
    step('metres')
    const seen = async (at) => { const bad = await page.evaluate(() => { const o = [...window.__drawn], w = document.createTreeWalker(document.querySelector('.cs'), NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) o.push(n.data); return o.filter((t) => /km\/h|\d\s?k?m$|\d\s?k?m[ .,)]/.test(t)) }); expect(!bad.length, `${at}: ${bad.join(' | ')}`) }
    for (const t of as ? ['Losses', 'Map', 'Charts', 'Corners'] : ['Who is quicker where', 'Time lost and won', 'Speed', 'Lines driven']) {
      const show = async (name) => { await on('button', 'Map view').first().click(); await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${name}`) }).click() }
      if (as) await on('radio', t).first().click(); else await show(t)
      if (t === 'Map') await show('Lines driven')
      await page.waitForTimeout(500)
      await seen(t)
    }
    expect(await page.evaluate(() => [...window.__drawn].some((t) => /^\d+ ft$/.test(t))), 'no bar in feet')
    return chips.map((c) => c.replace(/\s+/g, ' ')).join(', ')
  } }])),
  // What is moved by a drag is moved by single presses too (WCAG 2.5.7), on a phone and with a mouse.
  ...Object.fromEntries([['compare-no-drag'], ['compare-no-drag-phone', PHONE]].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
    const small = page.locator('.cmp-stage .cmp-pic.b'), at = async () => { await page.waitForTimeout(450); const [s, b] = [await page.locator('.cmp-stage').boundingBox(), await small.boundingBox()]; expect(b.x >= s.x && b.y >= s.y && b.x + b.width <= s.x + s.width && b.y + b.height <= s.y + s.height, `the small picture is not on the large one: at ${Math.round(b.x - s.x)},${Math.round(b.y - s.y)}`); return `${Math.round(b.x - s.x)},${Math.round(b.y - s.y)}` }
    step('the small picture')
    await go('#/compare/s156/s1?p=c2&v=pip')
    await page.locator('.cs-loss li').first().waitFor()
    const seen = [await at()]
    for (let i = 0; i < 4; i++) { if (as) await on('button', /^View and options/).tap(); await on('button', 'Move the small picture').click(); seen.push(await at()) }
    expect(new Set(seen).size === 4 && seen[4] === seen[0], `it stood at ${seen.join(' ')}`)
    // The name is the corner; the line over it is the place (SRV-102).
    step('a corner by its name')
    // The bar with its names is not there in a wide window, where the curves have them (SRV-103): one a little narrower.
    if (!as) await page.setViewportSize({ width: 1190, height: 900 })
    await page.goto('about:blank')
    await go('#/compare/s156/s1')
    await page.locator('.cs-loss li').first().waitFor()
    const n = await page.locator('.cmp-tick span', { hasText: /^C2$/ }).boundingBox()
    await page.mouse.click(n.x + n.width / 2, n.y + n.height / 2)
    await page.waitForFunction(() => /[?&]p=c2/.test(location.hash) && document.querySelectorAll('.cmp-tick').length === 1)
    step('the seam')
    if (!as) await page.setViewportSize({ width: 1440, height: 900 })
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
    // In between a phone and a tablet the row over the pictures is hidden, on an upright tablet it is full, and in full screen the bar lay on it.
    if (!as) for (const [width, height, full] of [[700, 900], [744, 1133], [768, 1024], [1440, 900, true]]) {
      step(`${width} wide${full ? ', full screen' : ''}`)
      await page.setViewportSize({ width, height })
      for (const [v, names] of [['wipe', ['Seam left', 'Seam right']], ['pip', ['Move the small picture']]]) {
        await page.goto('about:blank')
        await go(`#/compare/s156/s1?p=c2&v=${v}`)
        await page.locator('.cs-loss li').first().waitFor()
        if (full) await on('button', 'Full screen').click()
        for (const n of names) {
          const b = on('button', n)
          await b.click()
          const bad = await b.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width < 40 || r.height < 40 ? `${r.width}x${r.height}` : [[4, 0.5], [r.width - 4, 0.5], [r.width / 2, 0.1], [r.width / 2, 0.9]].every(([x, y]) => e.contains(document.elementFromPoint(r.x + x, r.y + y * r.height))) ? '' : 'under something' })
          expect(!bad, `${n}: ${bad}`)
        }
      }
    }
    return seen.join(' ')
  } }])),
  // With text of twice the size the small picture's speed was cut, and the gap lay on the large one's.
  'compare-large-text': { as: PHONE, walk: async ({ page, ctx, go, on }) => {
    if (engine !== 'chrome') return 'only Chrome lets a walk set the default size'
    await (await ctx.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 32 } })
    for (const [width, height] of [[390, 844], [390, 667], [360, 640]]) {
    await page.setViewportSize({ width, height })
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/compare/s156/s1?p=c2&v=pip')
    await page.locator('.cs-loss li').first().waitFor()
    for (let i = 0; i < 3; i++) {
    if (i) { await on('button', /^View and options/).tap(); await on('button', 'Move the small picture').tap() }
    await stands(page, () => [...document.querySelectorAll('.cmp-stage .cmp-pic, .cmp-stage .cmp-v, .cmp-delta')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] }))
    const wrong = await page.evaluate(() => {
      const out = [], large = document.querySelector('.cmp-stage .cmp-pic.a .cmp-v'), box = (e) => e.getBoundingClientRect(), text = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect() }, gap = box(document.querySelector('.cmp-delta'))
      for (const p of document.querySelectorAll('.cmp-stage .cmp-pic')) {
        const v = p.querySelector('.cmp-v'), t = text(v), b = box(p), c = box(p.querySelector('.cmp-chip'))
        if (t.right > Math.min(b.right, c.right) + 1 || t.bottom > Math.min(b.bottom, c.bottom) + 1) out.push(`${v.textContent} is cut in ${p.className}`)
        if (t.left < gap.right && t.right > gap.left && t.top < gap.bottom && t.bottom > gap.top) out.push(`the gap lies on ${v.textContent}`)
      }
      const s = box(document.querySelector('.cmp-stage .cmp-pic.b')), l = text(large)
      if (l.left < s.right && l.right > s.left && l.top < s.bottom && l.bottom > s.top) out.push(`the small picture lies on ${large.textContent}`)
      if (getComputedStyle(document.querySelector('.cs-pin')).position === 'sticky') out.push('the films stay, and fill the screen')
      return out
    })
    expect(!wrong.length, `${width}x${height}, moved ${i} times: ${wrong.join('; ')}`)
    }
    }
  } },
  // Six things a first visitor and a coach with three laps stopped at.
  'compare-first-corner-late': { as: PHONE, walk: async ({ page, go, on }) => {
    // The films are on their way still when the next corner is asked for: they came, and played the corner before it under its name.
    await page.addInitScript(() => { const was = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState').get; Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get() { return window.__late ? 0 : was.call(this) } }); window.__late = true })
    await go('#/compare/s156/s1')
    await page.locator('.cs-most').getByText(/ loses? most in C2/).first().waitFor()
    await on('button', 'Next corner').first().tap()
    await on('button', 'C1; back to the whole lap').waitFor()
    await page.evaluate(() => { window.__late = false })
    await page.waitForTimeout(1500)
    const [line, at, ends] = await page.evaluate(() => { const r = document.querySelector('.cmp-scrub input'); return [document.querySelectorAll('.cs-most').length, Number(r.value), [Number(r.min), Number(r.max)]] })
    expect(!line, 'the line over the films is still there')
    const seen = await page.evaluate(async () => { const v = document.querySelector('.cmp-stage video'), out = []; for (let i = 0; i < 20; i++) { out.push(v.currentTime); await new Promise((ok) => setTimeout(ok, 100)) } return Math.min(...out) })
    expect(seen > 1.5, `the film plays from ${seen.toFixed(1)} s, C1 begins at 2.4`)
    // And another place of the lap, by the bar.
    await page.goto('about:blank')
    await go('#/compare/s156/s1')
    await page.locator('.cs-most').waitFor()
    const b = await page.locator('.cmp-scrub input').boundingBox()
    await page.touchscreen.tap(b.x + b.width * 0.7, b.y + b.height / 2)
    await page.evaluate(() => { window.__late = false })
    await page.waitForTimeout(1500)
    const there = await page.locator('.cmp-scrub input').evaluate((r) => Number(r.value))
    expect(there > 650 && !(await page.locator('.cs-most').count()), `from 70 % it went to ${there / 10} %`)
    return `at ${at} of ${ends}`
  } },
  'compare-pick-stays': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/compare')
    await on('button', 'Pick two laps').click()
    const sheet = on('dialog', 'Pick two laps')
    await sheet.getByRole('button').filter({ hasText: 'You drive here' }).first().click()
    const row = sheet.locator('.cp-row').nth(1)
    await row.waitFor()
    await page.waitForTimeout(400)
    const was = Math.round((await row.boundingBox()).y), all = () => sheet.locator('.cp-row').evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight }).map((e) => `${e.dataset.key} ${Math.round(e.getBoundingClientRect().top / 4)}`).join()), were = await all()
    await row.tap()
    await sheet.getByText('Your film, from any camera').waitFor({ state: 'attached' })
    await page.waitForTimeout(1200)
    const now = await sheet.locator('.cp-row[aria-pressed=true]').evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)))
    expect(now.some((y) => Math.abs(y - was) <= 4), `the lap that was pressed at ${was} is at ${now}`)
    // And so do the others, one of which is pressed next (SRV-101: three of six got the one that slid under the thumb).
    expect(await all() === were, `another lap stands under the thumb: ${were} became ${await all()}`)
    step('the same lap in a second list, and taken back')
    await sheet.locator('.cp-row[aria-pressed=true]').first().tap()
    await sheet.getByText('Pick the first lap').waitFor()
    await page.waitForTimeout(1600)
    const twice = await sheet.locator('.cp-row').evaluateAll((all) => { const i = all.findLastIndex((e, k) => all.findIndex((x) => x.dataset.key === e.dataset.key) < k); all[i]?.scrollIntoView({ block: 'center' }); return i })
    expect(twice > 0, 'no lap stands in two lists: the walk has nothing to press')
    await page.waitForTimeout(300)
    const again = sheet.locator('.cp-row').nth(twice), before = Math.round((await again.boundingBox()).y), key = await again.getAttribute('data-key')
    await again.tap()
    await sheet.getByText(/, and\?$/).waitFor()
    await page.waitForTimeout(1200)
    const after = await sheet.locator(`.cp-row[data-key="${key}"]`).evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)))
    expect(Math.abs(after.at(-1) - before) <= 4, `the lap that was pressed at ${before}, in the second list, is at ${after}`)
  } },
  // A message says a corner: it is that one that opens, not the whole lap at its beginning.
  'compare-link-to-a-corner': async ({ page, go, on }) => {
    await go('#/compare/s156/s1?p=c2')
    await page.locator('.cs-loss li').first().waitFor()
    await on('button', 'Send').first().click()
    const link = await page.evaluate(() => new Promise((ok) => { navigator.clipboard.writeText = async (t) => ok(t); const look = () => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => /Copy link/.test(x.textContent + x.ariaLabel)); if (b) b.click(); else setTimeout(look, 50) }; look() }))
    expect(/[?&]at=\d+&to=\d+/.test(link), `the link is ${link}`)
    await page.goto('about:blank')
    await go(link.slice(link.indexOf('#')))
    await page.getByRole('region', { name: 'C2 in full' }).waitFor()
    return link.split('#')[1]
  },
  'compare-every-corner-in-reach': async ({ page, go, on }) => {
    await go('#/compare/s156/s1/s50')
    const c = page.getByRole('group', { name: 'Part of the lap' }).getByRole('button', { name: 'C8', exact: true })
    await on('button', 'All 3').waitFor()
    const seen = await c.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })
    expect(seen, 'C8 lies under something')
  },
  // SRV-95: three laps, both films stopped at a brake point: the link, a message and a post open that table at that place, and not the first two laps at the corner's beginning.
  'compare-sent-as-it-stood': async ({ page, go, on, step }) => {
    await page.addInitScript(() => { if (navigator.clipboard) navigator.clipboard.writeText = async (t) => { window.__copied = t } })
    const place = () => page.evaluate(() => { const r = document.querySelector('.cmp-scrub input'); return Number(r.value) / 1000 }), laps = () => page.getByRole('group', { name: 'The laps compared' }).locator('.cs-lap').count()
    const stand = async () => { await on('button', 'Brake').click(); await until(page, () => [...document.querySelectorAll('.cmp-stage video')].every((v) => v.paused), 'the films play on'); await page.waitForTimeout(400); return place() }
    const opened = async (what, at) => {
      await page.getByRole('region', { name: 'C2 in full' }).waitFor()
      await page.waitForTimeout(500)
      const [n, is] = [await laps(), await place()]
      expect(n === 3 && Math.abs(is - at) < 0.0005, `${what}: ${n} laps at ${is}, sent with 3 at ${at}`)
      expect(await page.locator('.cs-lap[data-slot="1"][data-focus]').count(), `${what}: another lap is looked at`)
    }
    const table = async () => { await page.goto('about:blank'); await go('#/compare/s156/s1/s50?p=c2'); await page.locator('.cs-loss li').first().waitFor(); return stand() }
    step('the link')
    const at = await table()
    await on('button', 'Send').first().click()
    const sheet = on('dialog', 'Send')
    await sheet.getByText(/^3 laps at /).waitFor()
    await sheet.getByRole('button', { name: /^Copy link/ }).click()
    await page.waitForFunction(() => window.__copied)
    const link = await page.evaluate(() => window.__copied)
    await page.goto('about:blank')
    await go(link.slice(link.indexOf('#')))
    await opened(`the link ${link}`, at)
    step('the sheet\u2019s own ways')
    await table()
    await on('button', 'Send').first().click()
    await sheet.getByRole('button', { name: 'Post comparison' }).click()
    await page.waitForURL(/more=s50&standsM=/)
    step('a story')
    await table()
    await on('button', 'Send').first().click()
    await sheet.getByRole('button', { name: 'Add to story' }).click()
    await on('dialog', 'Add to your story').getByRole('button', { name: 'Add to story' }).click()
    await on('button', 'View').click()
    const where = await page.getByRole('link', { name: 'See where' }).first().getAttribute('href')
    expect((where.match(/\?/g) ?? []).length === 1 && /&f=1&(r=0\.5&)?of=/.test(where), `it leads to ${where}`)
    step('the part that begins at the line')
    await page.goto('about:blank')
    await go('#/compare/s156/s1?at=37.7&to=103&from=0&f=1')
    await page.locator('.cs-loss li').first().waitFor()
    await page.waitForURL(/[?&]p=0(&|$)/)
    step('a corner there is not, and a hand on the films')
    await page.goto('about:blank')
    await go('#/compare/s156/s1?p=c99&at=0.3')
    await page.locator('.cs-loss li').first().waitFor()
    await on('button', 'C5').first().click()
    await page.waitForTimeout(600)
    expect(await place() > 0.4, `C5 opened at ${await place()}`)
    step('a message')
    await table()
    await on('button', 'Send').first().click()
    await sheet.getByRole('button', { name: /^Send to (?!somebody else)/ }).first().click()
    const who = on('dialog', 'Send to')
    await who.getByRole('button', { name: 'Send', exact: true }).click()
    await on('button', 'See it').click()
    await page.locator('.ms-card .cc-open').last().click()
    await opened('the message', at)
    step('a post')
    await table()
    await on('button', 'Post comparison').click()
    await page.getByLabel('Title').fill('Three at the brakes')
    await on('button', 'Post').click()
    await page.getByRole('heading', { name: 'Three at the brakes' }).waitFor()
    await on('link', 'Open in Compare').first().click()
    await page.waitForURL(/#\/compare\//)
    await page.waitForTimeout(1500)
    const [n, is] = [await laps(), await place()]
    expect(n === 3 && Math.abs(is - at) < 0.0005, `the post: ${n} laps at ${is}, posted with 3 at ${at}`)
    return link.split('#')[1]
  },
}
