// Compare in a computer's window (SRV-103, docs/walks/2026-12-29-desk-compare.md): films, map, curves and the corner's figures together, without a scroll, each following the others; and its keys. Loaded by ../smoke.mjs.

import { demo, expect, RECORDING, until } from '../smoke-kit.mjs'
import { stands } from '../wait-guard.mjs'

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
/** A lap's page (SRV-103): the curve and the line were two screens under the film, and what is lost where stood between them. */
const lap = (width, height) => async ({ page, go, on, step }) => {
  await page.setViewportSize({ width, height })
  await go('?social-as=apex_otter#/lap/s1')
  const plot = page.getByRole('slider', { name: 'Position on the lap' }), said = () => plot.getAttribute('aria-valuetext')
  await plot.waitFor()
  await page.locator('.dr li').nth(7).waitFor()
  step('film, line, curve and corners in one window')
  const out = await page.evaluate(() => ['.ls', '.lp-map', '.lt-plot', '.lp-tab:not([hidden])', '.lp-acts'].filter((q) => { const r = document.querySelector(`.lp.desk ${q}`)?.getBoundingClientRect(); return !r || r.height < 36 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth }))
  expect(!out.length, `not whole in the window: ${out.join(', ')}`)
  expect(/Mika Marrow/.test(await said()), `the curve has not the lap the corners are told against: ${await said()}`)
  step('by keys: the list, the film and the curve go to that corner')
  await page.keyboard.press('8')
  await until(page, () => document.querySelector('.dr li.loop b')?.textContent === 'C8' && /C8/.test(document.querySelector('.ls-chip.on')?.textContent), 'not at C8')
  await until(page, () => { const r = document.querySelector('.dr li.loop').getBoundingClientRect(), b = document.querySelector('.lp-tab:not([hidden])').getBoundingClientRect(); return r.top >= b.top - 1 && r.top < b.bottom - 40 }, 'the row of C8 is out of sight')
  await page.keyboard.press('Shift+ArrowUp')
  await until(page, () => document.querySelector('.dr li.loop b')?.textContent === 'C7', 'back does not lead back')
  step('and with the curve in hand too')
  await plot.focus()
  await page.keyboard.press('2')
  await until(page, () => document.querySelector('.dr li.loop b')?.textContent === 'C2', 'with the curve in hand the figures are dead')
  await until(page, () => /^InSlowestOutTime, sBrakesThis lap8462713\.08~?32 mMika Marrow8974812\.7\d~?31 m$/.test(document.querySelector('.dr li.loop .dr-tab')?.textContent), 'the figures of C2 are other ones')
  await page.keyboard.press('0')
  step('what is said of it is beside it too, and leads to its place')
  await on('radio', '5 comments').click()
  await page.getByLabel('Add a comment', { exact: true }).waitFor()
  expect(!await page.locator('.dr').isVisible(), 'the corners lie under the comments')
  await page.locator('.lp-side').getByRole('button').filter({ hasText: '0:08.7' }).first().click()
  await until(page, () => /C2/.test(document.querySelector('.lt-plot').getAttribute('aria-valuetext')), 'the curve did not go to C2')
  step('one line alone')
  await on('button', 'Record, Mika Marrow').click()
  await until(page, () => !/Mika/.test(document.querySelector('.lt-plot').getAttribute('aria-valuetext')), 'the other line stays')
}
export default {
  'desk-lap': { as: MOUSE, walk: lap(1440, 900) },
  'desk-lap-low': { as: MOUSE, walk: lap(1280, 650) },
  /** Whoever writes goes on writing, whatever becomes of the window; what one came for from Activity is open; and the pens have room. */
  'desk-lap-said': { as: { viewport: { width: 1190, height: 700 } }, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/lap/s1')
    const field = page.getByLabel('Add a comment', { exact: true })
    await field.fill('In second')
    step('the window grows')
    await page.setViewportSize({ width: 1250, height: 700 })
    await page.locator('.lp.desk').waitFor()
    await until(page, () => document.activeElement?.closest('.cm') && document.activeElement.value === 'In second', 'who was writing has lost the field')
    step('the pens')
    await page.locator('.lp-side').getByRole('radio', { name: 'Corners' }).click()
    await on('button', 'Comment on C5').click()
    await page.locator('.lp-side .cm-at').getByRole('button', { name: 'Draw' }).click()
    await page.locator('.ld-tools').getByRole('button', { name: 'Done' }).waitFor()
    const on_ = await page.locator('.ld-tools').evaluate((t) => { const l = t.closest('.ls').getBoundingClientRect(), b = [...t.querySelectorAll('button')].map((e) => [e.ariaLabel ?? e.textContent, e.getBoundingClientRect()]); return b.flatMap(([n, r], i) => [...(r.right > l.right || r.bottom > innerHeight ? [`${n} is cut`] : []), ...b.slice(i + 1).filter(([, q]) => r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1).map(([m]) => `${n} on ${m}`)]) })
    expect(!on_.length, on_.join(', '))
    step('words that are not sent yet are there when one comes back')
    await page.evaluate(() => { location.hash = '#/tracks' })
    await page.locator('.lp').waitFor({ state: 'detached' })
    await page.evaluate(() => { location.hash = '#/lap/s1' })
    await field.waitFor()
    expect(await field.inputValue() === 'In second', `there is "${await field.inputValue()}"`)
    step('from Activity')
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/activity')
    await page.locator('main a[href*="#/lap/"][href*="?talk"]').first().click()
    await page.locator('.lp.desk').waitFor()
    await until(page, () => document.querySelector('.lp-side [aria-checked=true]')?.textContent.includes('comment'), 'what one came for is not open')
    await page.locator('.lp-side .cm').waitFor()
  } },
  /** The recording at a desk (docs/walks/2026-12-29-desk-recording.md): one figure for a corner, the same corner on another lap, one picture on from anywhere, and what is said of a lap that was spoiled. */
  'desk-recording-corner': { as: MOUSE, walk: async ({ page, go, on, step }) => {
    await demo({ go, on })
    // The sample's film takes the drawn view's place once it is there, and with that the line that is said over it.
    await page.locator('.slot-video video').waitFor()
    await page.locator('.pass-say').waitFor({ state: 'attached' })
    const lap = (n) => page.locator('.laps tbody tr').nth(n - 1), film = (t) => until(page, (t) => new RegExp(t).test(document.querySelector('.fs-read').innerText.replace(/\s+/g, ' ')), `the film does not say ${t}`, t), say = (t) => until(page, (t) => document.querySelector('.pass-say')?.textContent.includes(t), `the line over the film does not say ${t}`, t)
    await lap(2).click()
    step('what a corner cost is one figure: over the film, in the table, and where the next loss is')
    await page.keyboard.press('n')
    await say('C1 cost +0.40 s')
    await film('\\+0\\.40 ?s in C1')
    await page.keyboard.press('Escape')
    await on('tab', 'Corners').click()
    await page.locator('.stats-lapcorners .cn-play').first().click()
    await film('\\+0\\.40 ?s in C1')
    await film('vs best')
    await say('3.56 s, slowest 46.9 km/h')
    step('another lap is that lap at the same corner, by key and by its row')
    await page.locator('.head').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('ArrowDown')
    await say('lap 3 through C1 (3.50 s, slowest 48.5 km/h)')
    await on('tab', 'Laps').click()
    await lap(7).click()
    await say('lap 7 through C1')
    step('and after one picture on, which ends the pass and not the look at it')
    await page.locator('.head').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('Alt+Shift+ArrowRight')
    await film('in C1')
    await page.keyboard.press('ArrowDown')
    await say('lap 8 through C1')
    step('and out of a table that scrolls, where a cell was just pressed')
    await on('tab', 'Corners').click()
    await on('tab', 'Lap by lap').click()
    await page.locator('.stats-bylap tbody tr').nth(2).locator('td').nth(1).click()
    await say('lap 3 through C1')
    await page.keyboard.press('ArrowDown')
    await say('lap 4 through C1')
    await on('tab', 'Laps').click()
    step('and Esc is the whole lap, after which a row is that lap from its start')
    await page.keyboard.press('Escape')
    await lap(5).click()
    await until(page, () => /^LAP 5 0:0[01]\./.test(document.querySelector('.fs-read').innerText.replace(/\s+/g, ' ')) && !document.querySelector('.pass-say').textContent, 'lap 5 does not begin at its line')
    step('one picture on and back, with nothing in hand')
    const film_ = (is) => until(page, (is) => { const v = document.querySelector('.slot-video video'); return v.paused === is && !v.seeking && v.readyState > 1 }, is ? 'the film does not stand' : 'the film does not run', is)
    // Now and then no picture comes after the press, four times by now, and nobody knows why: what the film did is told with it. (Asking for its pictures from here on, it never happened.)
    await page.evaluate(() => { const v = document.querySelector('.slot-video video'), L = window.__L = [], t0 = performance.now(), n = (x) => L.push(`${Math.round(performance.now() - t0)} ${x} ct=${v.currentTime.toFixed(4)}${v.paused ? ' P' : ''}${v.seeking ? ' S' : ''}`); for (const e of ['play', 'pause', 'seeking', 'seeked', 'playing', 'waiting']) v.addEventListener(e, () => n(e)); addEventListener('keydown', (e) => n(`key ${e.altKey ? 'A+' : ''}${e.code} on ${document.activeElement?.tagName}`), true); window.__n = n })
    await film_(false)
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('Space')
    await film_(true)
    // By the pictures that are drawn: on a slow machine the film's own clock is ahead of them by one or two.
    await page.evaluate(() => { const v = document.querySelector('.slot-video video'), f = (_, m) => { window.__n(`frame ${m.mediaTime.toFixed(4)}`); window.__drawn = m.mediaTime; v.requestVideoFrameCallback(f) }; window.__n('listens'); v.requestVideoFrameCallback(f) })
    await page.keyboard.press('Alt+Shift+ArrowRight')   // one, to have a picture to count from
    await page.waitForFunction(() => window.__drawn !== undefined, null, { timeout: 20_000 }).catch(async () => { throw new Error('no picture is drawn: ' + (await page.evaluate(() => window.__L.slice(-22).join(' | ')))) })
    const go_on = async (key, times, by) => {
      const was = await stands(page, () => window.__drawn)   // the one before may be landing still
      for (let i = 0; i < times; i++) await page.keyboard.press(key)
      await until(page, ([was, by]) => Math.abs(window.__drawn - was - by) < 0.012, `${times} times ${key} is not ${times} pictures`, [was, by])
      await film_(true)
    }
    await go_on('Alt+Shift+ArrowRight', 1, 1 / 30)
    await go_on('Alt+Shift+ArrowLeft', 1, -1 / 30)
    await go_on('Alt+Shift+ArrowRight', 2, 2 / 30)   // the second while the first is on its way: it was lost without a word
    await on('button', 'One frame on').waitFor()
    step('without the lap that was spoiled')
    await on('tab', 'Corners').click()
    await on('tab', 'All laps').click()
    const c5 = () => page.locator('.stats-table.corners tbody tr').nth(4).innerText().then((t) => t.replace(/\s+/g, ' '))
    expect(/3\.44 6\.35 3\.57 ±0\.99/.test(await c5()), `C5 with every lap: ${await c5()}`)
    await page.getByText('Lap 6 was slow, and is counted here.').waitFor()
    await page.locator('.stats-table.corners tbody tr').nth(4).locator('td').nth(3).hover()   // the fourth figure is the spread, whose words are σ's
    await until(page, () => [...document.querySelectorAll('[role=tooltip]')].some((e) => !e.hidden && /σ counts every one/.test(e.textContent)), 'the spread has the words of another column')
  } },
  /** Stopped, the film's clock is not that of the picture that is drawn: where it stood just at the next one's, the step to that was not made (SRV-103). Seen once in 40 stops; here it is made to stand there. */
  'one-picture-on-where-the-clock-is': { as: MOUSE, walk: async ({ page, go, on, step }) => {
    await demo({ go, on })
    const film = page.locator('.slot-video video'), stood = () => stands(page, () => { const v = document.querySelector('.slot-video video'); return v.paused && !v.seeking && v.readyState > 1 ? window.__drawn : null })
    await film.waitFor({ state: 'attached' })
    // What is drawn, what was asked for last, and a clock that can be told to stand elsewhere until the next is asked for.
    await film.evaluate((v) => {
      const f = (_, m) => { window.__drawn = m.mediaTime; v.requestVideoFrameCallback(f) }, own = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
      v.requestVideoFrameCallback(f)
      Object.defineProperty(v, 'currentTime', { get: () => window.__clock ?? own.get.call(v), set: (t) => { window.__clock = undefined; window.__asked = t; own.set.call(v, t) } })
      document.activeElement?.blur()
    })
    await page.keyboard.press('Space')
    await until(page, () => window.__drawn !== undefined && !document.querySelector('.slot-video video').paused, 'the film does not run')
    await page.keyboard.press('Space')
    const by_one = async (key, by) => {
      const was = await stood()
      await page.keyboard.press(key)
      await until(page, ([was, by]) => Math.abs(window.__drawn - was - by / 30) < 0.012, `${key}: the picture stays as it was`, [was, by])
      await stood()
      return page.evaluate(() => window.__asked)
    }
    const on_ = await by_one('Alt+Shift+ArrowRight', 1), back = await by_one('Alt+Shift+ArrowLeft', -1)
    step('the clock stands where the next one is asked for')
    await page.evaluate((t) => { window.__clock = t }, on_)
    await by_one('Alt+Shift+ArrowRight', 1)
    step('and where the one before is')
    await page.evaluate((t) => { window.__clock = t }, back)
    await by_one('Alt+Shift+ArrowLeft', -1)
  } },
  /** Left out in the lap's own menu, it is out of the corners' tables, which say so, and is back by one press. */
  'desk-lap-left-out': { as: MOUSE, walk: async ({ page, go, on }) => {
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await page.getByRole('button', { name: 'Open analysis' }).click({ timeout: 40_000 })
    const all = async () => { await on('tab', 'Corners').click(); await on('tab', 'All laps').click() }, table = () => page.locator('.stats-table.corners tbody').innerText()
    await all()
    const was = await table()
    expect(!await page.locator('.stats-table.corners th', { hasText: 'Slowest' }).count(), 'a column with nothing in it')
    await on('tab', 'Laps').click()
    await page.locator('#lap2').getByRole('button', { name: /more$/ }).click()
    await page.getByRole('menuitem', { name: /leave it out/ }).click()
    await page.locator('.k-toast').filter({ hasText: "Lap 2 doesn't count any more" }).waitFor({ timeout: 20_000 })
    await all()
    await page.getByText('Without lap 2, as you wanted.').waitFor()
    await until(page, (was) => document.querySelector('.stats-table.corners tbody').innerText !== was, 'the corners are those with lap 2', was)
    await on('button', 'Count lap 2 again').click()
    await until(page, (was) => document.querySelector('.stats-table.corners tbody')?.innerText === was, 'the corners are not as they were', was)
    await page.getByText('Without lap 2').waitFor({ state: 'detached' })
  } },
  /** A recording in a low window: two of seven corners were to be seen, each without its way out. */
  'desk-recording-low': { as: MOUSE, walk: async ({ page, go, on, step }) => {
    await page.setViewportSize({ width: 1280, height: 650 })
    await demo({ go, on })
    await on('tab', 'Corners').click()
    const grid = page.locator('.stats-lapcorners')
    await grid.locator('tbody tr').nth(6).waitFor()
    step('every corner, and its way out')
    const at = await grid.evaluate((t) => { const box = (e) => e.getBoundingClientRect(), exit = [...t.querySelectorAll('th')].find((h) => h.textContent === 'Exit'); return { low: box(t.querySelector('tbody tr:last-child')).bottom, exit: box(exit).right, dots: box(t.querySelector('th.end')).left } })
    expect(at.low <= 650 && at.exit <= at.dots + 1, `the last corner ends at ${at.low} of 650, Exit at ${at.exit}, under the dots from ${at.dots}`)
    step('the curve has room')
    const tall = await page.evaluate(() => [document.querySelector('.slot-chart').getBoundingClientRect().height, document.querySelector('.pane-map').getBoundingClientRect().top - document.querySelector('.pane-video').getBoundingClientRect().top])
    expect(tall[0] > 215 && tall[1] === 0, `the curve has ${tall[0]} px, the map begins ${tall[1]} under the film`)
    step('the keys for a corner')
    await page.locator('.t-keys').waitFor()
    await page.keyboard.press('Alt+ArrowRight')
    await until(page, () => /C1/.test(document.querySelector('.pass-say').textContent), 'the keys it names do nothing')
  } },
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
