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
}
