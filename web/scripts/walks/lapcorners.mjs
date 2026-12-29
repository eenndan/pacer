// A lap's page says how good each corner was (SRV-103, docs/walks/2026-12-28-lap-page.md): "was my last corner good?" had a time and three speeds for an answer. Loaded by ../smoke.mjs.

import { expect, PHONE, until } from '../smoke-kit.mjs'

export default {
  'was-that-corner-good': { as: PHONE, walk: async ({ page, go, step }) => {
    await go('?social-as=apex_otter#/lap/s1')
    const rows = page.locator('#corners .dr li'), said = rows.locator('.dr-says b')
    await rows.first().waitFor()
    step('each corner is held against the quickest lap there, and it is said which that is')
    expect(/^Against the quickest Senior lap here, \S.*, \d:\d\d\.\d{3}$/.test(await page.locator('.dr-head p').first().innerText()), await page.locator('.dr-head p').first().innerText())
    const all = await said.allInnerTexts()
    expect(all.length > 4 && all.every((t) => /^(As quick as \S.*|\d\.\d\d\s+s (slower|quicker)(, won back on the way out)?|No GPS here)$/.test(t)), `a corner is not judged: ${all.join(' | ')}`)
    step('the last corner is called so, and the picture has its number')
    expect(/Last corner/.test(await rows.last().innerText()), 'the last corner has no name')
    expect(await page.locator('.ls-numbers b').count() === all.length || await page.locator('.ls video').count(), 'the corners have no number on the picture')
    step('all of it in a sentence, on the first screen')
    const sum = page.locator('.lp-sum')
    // Under the driver's own words, of which this lap has two lines; and the whole of it over the corners (SRV-101).
    expect((await sum.boundingBox()).y + 21 < (await page.locator('#nav').boundingBox()).y && /last corner|the last|every corner|nowhere slower/i.test(await sum.innerText()), await sum.innerText())
    expect(/\ss slower than \S.*Lost in C/.test(await page.locator('.dr-sum').innerText()), await page.locator('.dr-sum').innerText())
    step('the figures are a press away, and the picture says how good it was')
    expect(!(await rows.last().locator('.dr-fig').isVisible()), 'the figures stand there unasked')
    await rows.last().locator('.dr-go').click()
    await rows.last().locator('.dr-fig').waitFor()
    await until(page, () => /^C\d+ .*(as quick as|s (slower|quicker) than) \S.*(, the blue dot)?$/i.test(document.querySelector('.ls-stand')?.textContent ?? ''), 'the picture does not say it')
    step('a comment from a corner is about all of it')
    await rows.last().locator('.dr-say').click()
    await page.locator('.cm-pick [aria-checked=true]', { hasText: / to / }).waitFor()
    step('the quickest itself is held against the next')
    await go('?social-as=apex_otter#/lap/s156')
    await page.locator('.dr-head p', { hasText: 'This is the quickest Senior lap here.' }).waitFor()
  } },
  // What a stranger, a week and a tablet had stopped at on it (SRV-101, 105).
  'back-from-the-record': { as: { viewport: { width: 1190, height: 900 } } /* wider it has "Compare" alone (SRV-103) */, walk: async ({ page, go, step }) => {
    await go('?social-as=apex_otter#/lap/s11')
    const chip = page.getByRole('group', { name: 'Laid over it' }).getByRole('button', { name: /^Record / })
    await chip.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    const at = await page.evaluate(() => scrollY)
    await chip.click()
    await until(page, () => location.hash.startsWith('#/compare/'), 'the record does not lead to Compare')
    step('Back leads to the lap, where one was in it')
    await page.goBack()
    await until(page, (at) => location.hash === '#/lap/s11' && !!document.querySelector('.lp-main') && Math.abs(scrollY - at) < 80, `Back is not at the lap, ${at} down`, at)
    step('laid over in the analysis it is a step too')
    await go('?social-as=apex_otter#/lap/s11/analysis')
    await chip.click()
    await until(page, () => /^#\/lap\/s11\/analysis\/vs\//.test(location.hash), 'it is not laid over')
    await page.goBack()
    await until(page, () => location.hash === '#/lap/s11/analysis' && !!document.querySelector('.lp-beside [aria-pressed=true]') && /This lap/.test(document.querySelector('.lp-beside [aria-pressed=true]').textContent), 'Back does not take it off')
    await go('?social-as=apex_otter#/lap/s11')
    step('the ranking says of how many, and which lap of the driver stands in it')
    await page.locator('.lm-of', { hasText: /^Each driver's best .+ lap here, \d+ drivers?\./ }).waitFor()
    step('what the colours mean')
    expect(await page.locator('.lt-map .k-heat').innerText() === 'slow\nfast' || /slow[\s\S]*fast/.test(await page.locator('.lt-map .k-heat').innerText()), 'the map does not say which colour is quick')
  } },
  'comments-beside-the-film': { walk: async ({ page, go, on, step }) => {
    for (const [width, height] of [[820, 1180], [1024, 768], [844, 390]]) {
      step(`${width} x ${height}`)
      await page.setViewportSize({ width, height })
      await go('?social-as=apex_otter#/lap/s1')
      await page.locator('#corners .dr-say').nth(1).click()
      const field = page.getByRole('combobox', { name: 'Add a comment' }).or(page.getByRole('textbox', { name: 'Add a comment' })).first()
      await field.waitFor()
      await page.waitForTimeout(700)
      const [a, b] = await Promise.all([page.locator('.ls').boundingBox(), page.locator('.cm-form').first().boundingBox()])
      expect(b.x >= a.x + a.width - 1, `the comments lie over the film: ${Math.round(b.x)}, which ends at ${Math.round(a.x + a.width)}`)
      expect(width > 999 || a.y > -a.height / 2 && a.y < height / 2, `the film is out of sight, at ${Math.round(a.y)}`)
    }
    step('a second remark is about the same corner')
    await on('radio', / to /).waitFor()
    const field = page.getByRole('combobox', { name: 'Add a comment' }).or(page.getByRole('textbox', { name: 'Add a comment' })).first()
    await field.fill('Later on the brakes here')
    await page.locator('.cm-send').click()
    await page.getByText('Later on the brakes here').first().waitFor()
    await page.waitForTimeout(900)
    await page.locator('.cm-pick [aria-checked=true]', { hasText: / to / }).waitFor()
    step('half written, it stays with its corner while the lap goes on')
    await field.fill('And here')
    await page.locator('.ls-bar').getByRole('slider').fill('800')
    await page.waitForTimeout(800)
    await page.locator('.cm-pick [aria-checked=true]', { hasText: /^C2.* to / }).waitFor()
  } },
  // The comment on a corner lay on it each time it came round, and one written meanwhile was about the whole lap (SRV-101).
  'corner-goes-round-in-sight': { as: { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }, walk: async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/lap/s1')
    await page.locator('#corners .dr-say').nth(1).click()
    const field = page.getByRole('combobox', { name: 'Add a comment' }).or(page.getByRole('textbox', { name: 'Add a comment' })).first()
    await field.fill('Later on the brakes here')
    await page.locator('.cm-send').click()
    await page.getByText('Later on the brakes here').first().waitFor()
    await page.keyboard.press('Escape')
    await page.locator('#corners .dr-go').nth(1).click()
    for (let i = 0; i < 24; i++) { await page.waitForTimeout(200); if (await page.locator('.pl-said').count()) throw new Error('what was said of the corner lies on it') }
    await page.locator('.lp-acts').getByRole('button', { name: /comment/ }).click()
    await page.locator('.cm-pick [aria-checked=true]', { hasText: /^C2.* to / }).waitFor({ timeout: 4000 }).catch(() => { throw new Error('a remark made while C2 goes round is not about C2') })
    // Half written it stays with C2, though nothing goes round any more.
    await field.fill('Later still')
    await page.locator('.ls-chip.on').evaluate((e) => e.click())
    await page.waitForTimeout(700)
    await page.locator('.cm-pick [aria-checked=true]', { hasText: /^C2.* to / }).waitFor({ timeout: 2000 }).catch(() => { throw new Error('the half written remark lost its corner') })
  } },
  // The row's menu names a lap, and that one goes out: not the best (SRV-103).
  'share-this-lap-is-this-lap': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go, on }) => {
    await go('#/analyse')
    await page.getByRole('button', { name: /Try the demo/ }).first().click()
    const rows = page.locator('table tbody tr').filter({ hasText: /\d:\d\d\.\d{3}|\d\d\.\d{3}/ })
    await page.locator('dialog.debrief').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('dialog.debrief').waitFor({ state: 'detached' })
    await rows.nth(1).waitFor()
    await page.waitForTimeout(500)
    const said = await rows.nth(1).innerText()
    await rows.nth(1).click({ button: 'right' })
    await page.getByText('Share this lap').click()
    const dialog = page.getByRole('dialog').last()
    await dialog.waitFor()
    await page.waitForTimeout(800)
    const time = /(\d+:)?\d\d\.\d{3}/.exec(said)[0]
    expect((await dialog.innerText()).replace(/\s/g, '').includes(time), `${time} was pressed, and it offers: ${(await dialog.innerText()).slice(0, 160)}`)
    // The menu at the top names the lap that is chosen, and beside it the best (SRV-100): each is what it says; so with its film.
    for (const name of [/^Vertical clip of your best lap, \d+$/, /^Post lap 2$/, /^Post your best lap, \d+$/]) {
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      await page.locator('.head-acts').getByRole('button', { name: /Share/ }).first().click()
      const item = page.getByRole('menuitem', { name }), n = /\d+/.exec(await item.innerText())[0], its = /(\d+:)?\d\d\.\d{3}/.exec(await page.locator(`#lap${n}`).innerText())[0]
      await item.click()
      await dialog.waitFor()
      await page.waitForTimeout(800)
      const [m, s] = its.includes(':') ? its.split(':') : [0, its], of = /clip/.test(name) ? `${(60 * m + +s).toFixed(1)}sofvideo` : its
      expect((await dialog.innerText()).replace(/\s/g, '').includes(of), `${name} of ${its} offers: ${(await dialog.innerText()).slice(0, 160)}`)
    }
    // Ten names, and not a word which of them the lap fits (SRV-100).
    await dialog.getByRole('button', { name: /^Track/ }).first().click()
    await page.getByText('Your lap has the shape of none of these. Type the name of your track.').waitFor()
    expect(await page.getByRole('button', { name: /Your lap fits it/ }).count() === 0, 'it is said of none and of one')
  } },
  // "Every lap, every corner" ended at C4 of seven with half the panel free, and a mouse that rested on it brought a third of a window of small print about somebody's recording (SRV-101; two of two).
  'every-corner-in-sight': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go, on }) => {
    await go('#/analyse')
    await page.getByRole('button', { name: /Try the demo/ }).first().click()
    await page.locator('dialog.debrief').waitFor()
    await page.keyboard.press('Escape')
    await on('tab', 'Corners').click()
    await page.getByText('Lap by lap').click()
    const box = page.getByRole('region', { name: /^Corners by lap/ }), rest = page.locator('.stats-rest'), out = () => box.evaluate((e) => [...e.querySelectorAll('thead th')].filter((h) => h.getBoundingClientRect().right > e.getBoundingClientRect().right + 2).map((h) => h.textContent))
    await box.waitFor()
    expect((await box.locator('thead th').count()) > 7 && !(await out()).length && !(await rest.count()), `out of sight: ${await out()}`)
    await box.locator('thead th').nth(3).hover()
    await page.waitForTimeout(1200)
    const tip = await page.locator('.stats-hover:not([hidden])').allInnerTexts()
    expect(!tip.length, `small print over the table: ${tip[0]?.slice(0, 120)}`)
    await page.setViewportSize({ width: 330, height: 800 })
    await rest.waitFor()
    expect((await rest.innerText()).trim() === [(await out())[0], (await out()).at(-1)].filter((x, i, a) => a.indexOf(x) === i).join(' to '), `it names ${await rest.innerText()}`)
    await rest.click()
    await rest.waitFor({ state: 'detached' })
  } },
}
