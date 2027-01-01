// One's own page: what most come for is on its first part, and the rest where its name says (SRV-103, docs/walks/2026-12-28-own-page.md). Loaded by ../smoke.mjs.

import { expect, PHONE, until } from '../smoke-kit.mjs'

export default {
  // SRV-101: "Add your video" opens the phone's files and says nothing. Two of two who had no lap yet looked for what kind of video it takes, on three pages, and gave up.
  'what-it-takes': { as: PHONE, walk: async ({ page, go, step }) => {
    await go('#/library')
    await page.getByText('It takes a GoPro with GPS, or a timing app on your phone.').waitFor()
    await page.getByRole('button', { name: 'What you need, and what to do at the track' }).tap()
    await page.getByRole('dialog').getByText('Hero 5 to 11, or 13.').waitFor()
    await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'detached' })
    step('and where one creates')
    await page.locator('#nav .create, .create').first().evaluate((b) => b.click())
    await page.getByRole('dialog').getByText("A GoPro with GPS, or a lap timer's file").waitFor()
  } },
  // Six people who did not know the page looked for these through signs without words, four screens of charts and a row whose end was out of sight.
  'my-page-first': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/me')
    step('the parts have names')
    const parts = page.getByRole('navigation', { name: 'My page' }).getByRole('link')
    await parts.first().waitFor()
    expect((await parts.allInnerTexts()).join() === 'Overview,Laps,Progress,Goals,Saved', `the parts are ${await parts.allInnerTexts()}`)
    step('each track, its best time, and the year')
    const tracks = page.getByRole('region', { name: 'Your best times' }), rows = tracks.getByRole('listitem')
    await rows.first().waitFor()
    expect(await rows.count() >= 4 && (await rows.allInnerTexts()).every((t) => /\d:\d\d\.\s*\d{3}/.test(t)), 'a track has no time')
    expect((await rows.first().boundingBox()).y < 600, 'the first track is not on the first screen')
    await tracks.getByRole('link', { name: /^\d{4}: \d+ laps? shared at \d+ tracks?$/ }).waitFor()
    step('that year, and a year that has only begun')
    await tracks.getByRole('link', { name: /shared at/ }).click(); await page.locator('.rc-time').waitFor()
    const now = new Date().getFullYear()
    await go(`?social-as=apex_otter#/recap/${now}`)
    const before = page.getByRole('link', { name: `See ${now - 1}` }); await before.or(page.locator('.rc-time')).first().waitFor()
    if (await before.isVisible()) { await before.click(); await page.locator('.rc-time').waitFor() }
    await go('?social-as=apex_otter#/me'); await rows.first().waitFor()
    step('a best time is that lap, the last as well as the first')
    for (const row of [rows.first(), rows.last()]) {
      const time = (await row.innerText()).match(/\d:\d\d\.\s*\d{3}/)[0].replace(/\s/g, '')
      await row.getByRole('link').click()
      await until(page, (s) => /^#\/lap\//.test(location.hash) && document.querySelector('main h1, #social h1')?.innerText.startsWith(s), 'it is not the lap of that time', time)
      await go('?social-as=apex_otter#/me'); await rows.first().waitFor()
    }
    step('the figures lead somewhere')
    await go('?social-as=apex_otter#/me')
    await on('button', /Shared$/).click()
    await until(page, () => location.hash === '#/me?laps' && document.querySelectorAll('.pt.told').length > 3, 'Shared does not lead to the laps')
    expect(await page.locator('.pt.told').first().locator('.pt-what > small').count() === 2, 'a lap says neither its track nor its day')
    step('an old address')
    await go('?social-as=apex_otter#/me?videos')
    await page.locator('.pf-tabs [aria-current=page]', { hasText: 'Laps' }).waitFor()
  } },
}
