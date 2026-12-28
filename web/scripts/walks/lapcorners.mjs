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
    expect(all.length > 4 && all.every((t) => /^(As quick as \S.*|\d\.\d\d\s+s (slower|quicker)|No GPS here)$/.test(t)), `a corner is not judged: ${all.join(' | ')}`)
    step('the last corner is called so, and the picture has its number')
    expect(/Last corner/.test(await rows.last().innerText()), 'the last corner has no name')
    expect(await page.locator('.ls-numbers b').count() === all.length || await page.locator('.ls video').count(), 'the corners have no number on the picture')
    step('all of it in a sentence, on the first screen')
    const sum = page.locator('.lp-sum')
    expect((await sum.boundingBox()).y < 720 && /the last corner|every corner|slower than|quicker than/.test(await sum.innerText()), await sum.innerText())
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
  'a-lap-laid-over-is-a-step': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go, step }) => {
    await go('?social-as=apex_otter#/lap/s11')
    const chip = page.getByRole('group', { name: 'Laid over it' }).getByRole('button', { name: /^Record / })
    await chip.click()
    await until(page, () => /^#\/lap\/s11\?vs=|^#\/lap\/s11\/vs\//.test(location.hash) || location.hash !== '#/lap/s11', 'the record is not laid over it')
    step('Back takes it off again, and the lap is still there')
    await page.goBack()
    await until(page, () => location.hash === '#/lap/s11' && document.querySelector('.lp-main'), 'Back does not lead to the lap alone')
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
  } },
}
