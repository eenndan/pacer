// Who was quicker, and by how much (SRV-97.6): a sentence with a name, and no sign to be read. Loaded by ../smoke.mjs, which says how to run them.
import { expect, PHONE } from '../smoke-kit.mjs'

export default {
  // "Compare −0.146": four of four asked whose the minus is. On a card it is a sentence; near ones say that it is not sure, and a card of somebody to follow does not cut that off.
  'who-was-quicker': { as: PHONE, walk: async ({ page, go }) => {
    await go('?social-as=apex_otter#/')
    const said = page.locator('.fd-post .fd-gap').filter({ hasText: /\d\.\d{3}\ss quicker than / }).first()
    for (let i = 0; i < 12 && !(await said.count()); i++) { await page.evaluate(() => scrollBy({ top: innerHeight * 0.8, behavior: 'instant' })); await page.waitForTimeout(500) }   // cards are drawn as one comes to them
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
}
