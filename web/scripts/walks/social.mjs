// Saving, sending, posting and writing, as somebody does who knows it from elsewhere (SRV-101; docs/walks). Loaded by ../smoke.mjs, which says how to run them.

import { expect, PHONE } from '../smoke-kit.mjs'

export default {
  // Two of six could not find how a lap gets into a collection: Save did not say it, a new one was empty with no way to fill it, and sent it was two laps compared.
  'saved-into-a-collection': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const save = async (n) => { await go(`?social-as=apex_otter#/lap/s${n}`); await on('button', 'Save').first().click(); await on('button', 'Add to collection').waitFor() }
    await save(3)
    await save(5)
    step('out of Saved, and the line goes with it')
    await on('button', 'Save').first().click()
    await page.getByText('Removed from Saved').waitFor()
    expect(!(await on('button', 'Add to collection').count()), 'a lap that is no longer saved is still offered to a collection')
    await on('button', 'Save').first().click()
    step('the lap is there before an album that is not')
    await go('?social-as=apex_otter#/me?saved')
    await on('heading', 'All saved').waitFor()
    await page.getByRole('list', { name: 'Saved laps' }).or(page.locator('.sv .pt')).first().waitFor()
    const [laps, albums] = await Promise.all(['All saved', 'Collections'].map((n) => on('heading', n).evaluate((e) => e.getBoundingClientRect().top)))
    expect(laps < albums, 'the empty album comes before the laps')
    step('a new one, filled from what was saved')
    await on('button', 'New collection').click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Hairpins to learn from')
    await on('button', 'Create').click()
    await on('button', 'Add saved laps').click()
    const rows = on('dialog', 'Your saved laps').locator('button[aria-pressed]')
    await rows.nth(1).waitFor()
    for (const i of [0, 1]) await rows.nth(i).click()
    expect((await rows.evaluateAll((l) => l.filter((e) => e.getAttribute('aria-pressed') === 'true').length)) === 2, 'not two chosen')
    await page.keyboard.press('Escape')
    await page.getByText(/^2 laps/).waitFor()
    step('sent, it is a collection')
    // Nobody but its owner sees it as it was made: sent so, it was nothing to whoever got it.
    await on('button', 'Send').click()
    await on('button', 'Let others see it').click()
    await on('radio', 'Public').click()
    await on('dialog', 'Edit collection').getByRole('button', { name: 'Save' }).click()
    await page.getByText(/^2 laps · Public/).waitFor()
    await on('button', 'Send').click()
    const sheet = on('dialog', 'Send')
    await sheet.getByText('Hairpins to learn from').waitFor()
    await sheet.getByText('Collection · 2 laps').waitFor()
  } },
}
