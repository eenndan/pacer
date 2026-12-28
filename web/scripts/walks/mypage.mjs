// One's own page: what most come for is on its first part, and the rest where its name says (SRV-103, docs/walks/2026-12-28-own-page.md). Loaded by ../smoke.mjs.

import { expect, PHONE, until } from '../smoke-kit.mjs'

export default {
  // SRV-101: "Add your video" opens the phone's files and says nothing. Two of two who had no lap yet looked for what kind of video it takes, on three pages, and gave up.
  'what-it-takes': { as: PHONE, walk: async ({ page, go, step }) => {
    await go('#/library')
    await page.getByText("It takes a GoPro with GPS (Hero 5 to 11, or 13). Only a phone? Time yourself with an app such as RaceChrono and add its CSV or VBO file. A phone's film alone has no lap times in it.").waitFor()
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
    step('a track leads to its own chart, the last as well as the first')
    const last = tracks.getByRole('listitem').filter({ hasText: /laps|quicker/ }).last(), name = (await last.locator('b').innerText()).split(',')[0]
    await last.getByRole('link').click()
    const chart = page.getByRole('region', { name: new RegExp(`^${name},`) }).first()
    await chart.waitFor()
    await until(page, (n) => { const r = [...document.querySelectorAll('.soc-progress')].find((x) => x.getAttribute('aria-label').startsWith(n))?.getBoundingClientRect(); return r && r.top > 90 && r.top < 400 }, 'the chart that was pressed for is not in sight', name)
    step('one with a single lap leads to that lap')
    await go('?social-as=apex_otter#/me')
    const one = tracks.getByRole('link', { name: /, 1 lap/ })
    await rows.first().waitFor()
    if (await one.count()) expect(/^#\/(lap|session)\//.test(await one.first().getAttribute('href')), 'a single lap leads to a chart')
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
