// Who was quicker, and by how much (SRV-97.6): a sentence with a name, and no sign to be read. Loaded by ../smoke.mjs, which says how to run them.
import { expect, PHONE } from '../smoke-kit.mjs'

export default {
  // "Compare −0.146": four of four asked whose the minus is. On a card it is a sentence; near ones say that it is not sure, and a card of somebody to follow does not cut that off.
  'who-was-quicker': { as: PHONE, walk: async ({ page, go }) => {
    await go('?social-as=apex_otter#/')
    const said = page.locator('.fd-post .fd-gap').filter({ hasText: /\d\.\d{3}\ss quicker than / }).first()
    for (let i = 0; i < 40 && !(await said.count()); i++) { await page.evaluate(() => scrollBy({ top: innerHeight * 0.8, behavior: 'instant' })); await page.waitForTimeout(500) }   // cards are drawn as one comes to them
    await said.waitFor()
    const first = await said.innerText()
    const buttons = await page.locator('.fd-compare').allInnerTexts(), words = await page.locator('.fd-post .fd-gap').allInnerTexts()
    expect(buttons.every((t) => /^(Compare|See where)$/.test(t.trim())), `beside Compare: ${buttons.join(' / ')}`)
    expect(words.every((t) => !/[−+▲▼]|level/i.test(t)), `a sign on a card: ${words.join(' / ')}`)
    await go('?social-as=apex_otter#/activity')
    const why = page.locator('.fd-person .k-meta')
    await why.first().waitFor()
    const cut = await why.evaluateAll((all) => all.filter((e) => /GPS|than you/.test(e.textContent) && e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent))
    expect(!cut.length, `cut off: ${cut.join(' / ')}`)
    return first
  } },
  // The gap in words is longer than the figure was: a review was 12 px wider than the phone in Firefox and in Safari's engine, whose letters are wider. Here narrower phones show it.
  'quicker-has-room': { as: { ...PHONE, viewport: { width: 360, height: 780 } }, walk: async ({ page, go }) => {
    for (const width of [360, 340, 320]) {
      await page.setViewportSize({ width, height: 780 })
      for (const at of ['#/review/rq-s8', '#/reviews', '#/duels', '#/records', '#/vs/apex_otter/mika_marrow', '#/activity', '#/']) {
        await go(`?social-as=apex_otter${at}`)
        await page.waitForTimeout(700)
        const over = await page.evaluate((w) => document.documentElement.scrollWidth - w, width)
        expect(over <= 0, `${at} is ${over} px wider than a phone of ${width}`)
      }
    }
  } },
  // How far ahead a record is, and whether that is sure, are up to four lines in half of 320 px less a scroll bar: the time went up into the two buttons.
  'records-have-room': { as: { ...PHONE, viewport: { width: 305, height: 780 } }, walk: async ({ page, go }) => {
    await go('?social-as=apex_otter#/records')
    await page.locator('.rcd-held').nth(3).waitFor()
    const met = await page.locator('.rcd').evaluateAll((all) => all.filter((c) => { const t = c.querySelector('.rcd-foot .k-time')?.getBoundingClientRect(), b = c.querySelector('.rcd-acts')?.getBoundingClientRect(); return t && b?.width && t.top < b.bottom - 4 }).map((c) => c.innerText.replace(/\s+/g, ' ')))
    expect(!met.length, `the time is among the buttons: ${met.join(' / ')}`)
  } },
}
