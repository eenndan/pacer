// Who comes by a friend's link and has never filmed (SRV-101, docs/walks/2026-12-29-by-a-link.md). Loaded by ../smoke.mjs, which says how to run them.
import { expect, PHONE, RECORDING } from '../smoke-kit.mjs'

export default {
  'a-lap-of-ones-own': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => { delete window.showOpenFilePicker })
    const says = page.getByRole('dialog', { name: 'A lap of your own' }), shut = async () => { await page.keyboard.press('Escape'); await says.waitFor({ state: 'detached' }) }
    step('asked for beside the button')
    await go('#/me')
    await on('button', 'What you need, and what to do at the track').tap()
    await says.getByText('Pacer is free.').waitFor()
    for (const t of ['Hero 5 to 11, or 13.', 'RaceChrono', 'Switch GPS on', 'in a hall there is no GPS']) expect(await says.getByText(t).count() === 1, `it does not say: ${t}`)
    step('who has the file goes on from there')
    await Promise.all([page.waitForEvent('filechooser'), says.getByRole('button', { name: 'I have such a file' }).tap()])
    await says.waitFor({ state: 'detached' })
    // Somebody who only went to look for it is not told a second time.
    const files = await page.locator('input#file').elementHandle(), none = () => files.evaluate((e) => e.dispatchEvent(new Event('cancel')))
    await none(); await page.waitForTimeout(400)   // nothing is to come: the same sheet once more
    expect(!(await says.count()), 'the same sheet again')
    step('who has none, and shuts the files again, is told')
    const [asks] = await Promise.all([page.waitForEvent('filechooser'), on('button', 'Add your video').tap()])
    await none(); await says.waitFor(); await shut()
    step('not somebody who has filmed before')
    await asks.setFiles(RECORDING)
    await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
    await page.evaluate(() => { location.hash = '#/me' })
    await page.getByRole('navigation', { name: 'My page' }).waitFor()
    await none()
    await page.waitForTimeout(500)   // nothing is to come: the sheet of who has no recording
    expect(!(await says.count()), 'who has recordings is told what a camera is')
  } },
}
