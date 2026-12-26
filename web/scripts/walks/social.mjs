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
  // A name typed left everybody in the list, so whoever was meant was far below; and an address of a page here was words (SRV-101).
  'found-by-name-and-written-to': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/messages')
    await on('button', 'New message').click()
    const sheet = on('dialog', 'New message'), rows = sheet.getByRole('group', { name: 'Drivers' }).getByRole('button'), find = sheet.getByRole('searchbox', { name: 'Search drivers' })
    await rows.nth(5).waitFor()
    await find.fill('kerb her')
    expect((await rows.count()) === 1 && /Kerb Heron/.test(await rows.first().innerText()), `searched for, there are ${await rows.count()}`)
    await rows.first().click()
    expect(!(await find.inputValue()) && (await rows.count()) > 5, 'the name stays in the way of the next one')
    await sheet.getByRole('button', { name: 'Chat', exact: true }).click()
    step('an address')
    const chat = page.getByRole('region', { name: 'Kerb Heron' }), href = new URL('#/lap/s3', page.url()).href
    await chat.getByRole('textbox').fill(`This one: ${href}.`)
    await chat.getByRole('button', { name: 'Send', exact: true }).click()
    await chat.getByRole('link', { name: href }).click()
    await page.waitForURL(/#\/lap\/s3$/)
  } },
  // Another's lap: its link is at hand, its picture has its driver on it, and a story is looked at before it is up, and says who drove (SRV-101).
  'anothers-lap-passed-on': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/lap/s3')
    const who = (await page.getByRole('main').getByRole('link', { name: /@/ }).first().innerText()).split('\n')[0].trim(), send = on('dialog', 'Send')
    await on('button', 'Send').first().click()
    await send.getByText('Copy link').waitFor()
    const rows = await send.locator('.sd-acts').innerText(), at = (x) => rows.indexOf(x)
    expect(at('Copy link') < at('Add to story') && at('Copy link') < at('Challenge to a duel'), `the link is below: ${rows}`)
    step('a picture')
    await send.getByRole('button', { name: 'Picture', exact: true }).click()
    const picture = on('dialog', 'Picture')
    await picture.getByRole('button', { name: 'Save', exact: true }).waitFor()
    expect(!(await picture.getByText('Driver', { exact: true }).count()), "its driver's name can be left off another's lap")
    await page.keyboard.press('Escape')
    step('a story')
    await on('button', 'Send').first().click()
    await send.getByRole('button', { name: 'Add to story' }).click()
    const story = on('dialog', 'Add to your story')
    await story.getByRole('textbox', { name: 'Your words' }).fill('Look at that exit')
    await story.getByRole('button', { name: 'Add to story' }).click()
    await on('button', 'View').click()
    await page.getByText('Look at that exit').waitFor()
    expect((await page.locator('.st-place').first().innerText()).startsWith(who), `the story does not say ${who} drove: ${await page.locator('.st-place').first().innerText()}`)
  } },
}
