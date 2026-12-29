// One's own day in one view (SRV-103): from a run's first page and from the library, a run left out and put back. Loaded by ../smoke.mjs.

import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { otherKart } from '../../src/demux/otherKart.ts'
import { expect, PHONE, RECORDING, until } from '../smoke-kit.mjs'

export default {
  'myday': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const run = (n, s) => RECORDING.map((f) => ({ name: basename(f).replace('9001', `900${n}`), mimeType: 'video/mp4', buffer: Buffer.from(otherKart(new Uint8Array(readFileSync(f)), s, 0)) })), runs = page.locator('.md-runs li')
    for (const n of [1, 2]) {
      step(`run ${n}`)
      await page.goto('about:blank')
      await go('#/analyse')
      await page.locator('input[type=file]').first().setInputFiles(run(n, 7200 * (n - 1)))
      await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
      await until(page, (k) => localStorage.getItem('pacer.recent') === `${k}`, `run ${n} is not kept`, n)
    }
    step('its day')
    await page.getByRole('link', { name: 'Your day so far' }).click({ timeout: 20_000 })
    await page.getByRole('region', { name: 'For your next day' }).waitFor({ timeout: 20_000 })
    expect(await runs.count() === 2, 'the two runs are not both there')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the phone')
    step('one of them left out, and put back after a reload')
    await page.getByRole('button', { name: /Say who drove/ }).click()
    await page.getByRole('button', { name: /^Not mine: the run at/ }).first().click()
    await until(page, () => document.querySelectorAll('.md-runs li').length === 1, 'it is still there')
    await page.reload()
    await page.getByRole('button', { name: /, put back$/ }).click({ timeout: 20_000 })
    await until(page, () => document.querySelectorAll('.md-runs li').length === 2, 'it does not come back')
    // A camera that went to and fro between two drivers: the other one's best lap was "your best lap of the day", and nowhere could it be said whose it was (SRV-100).
    step('whose run it was')
    await page.getByRole('button', { name: /Say who drove/ }).click()
    await page.getByRole('button', { name: /^Not mine: the run at/ }).last().click()
    await page.getByLabel('Who drove it?').fill('Pavel')
    await on('button', 'Keep that').click()
    const his = page.getByRole('region', { name: 'Pavel’s runs' })
    await his.waitFor({ timeout: 20_000 })
    await page.goto('about:blank')
    await go('#/library')
    await page.getByText(/^\d\d:\d\d.*Pavel · 3 laps/).waitFor()
    await page.getByRole('link', { name: 'What the day brought' }).click({ timeout: 20_000 })
    await his.waitFor({ timeout: 20_000 })
    expect(await runs.count() === 1, 'his run is among mine')
    await go('#/')
    await page.getByText('Your last recording').waitFor()
    expect(await page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const r = o.result.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => { o.result.close(); ok(r.result.map((x) => x.driver ?? '').sort().join()) } } })) === ',Pavel', 'it is not kept whose it was')
    await go('#/library')
    await page.getByRole('link', { name: 'What the day brought' }).click({ timeout: 20_000 })
    await his.getByRole('button', { name: 'This was mine' }).click({ timeout: 20_000 })
    await until(page, () => document.querySelectorAll('.md-runs li').length === 2, 'it is not mine again')
    step('said of one, in the library')
    await go('#/library')
    await page.getByRole('button', { name: /^More for / }).first().click()
    await page.getByRole('button', { name: /^Who drove it/ }).click()
    await page.getByRole('textbox', { name: 'Who drove it? Empty: you' }).fill('  Pavel   K ')
    await on('button', 'Save').click()
    await page.getByText(/· Pavel K · 3 laps/).waitFor()
    await page.getByRole('button', { name: /^More for / }).first().click()
    await page.getByRole('button', { name: /^Who drove it/ }).click()
    await page.getByRole('textbox', { name: 'Who drove it? Empty: you' }).fill('')
    await on('button', 'Save').click()
    await page.getByText(/Pavel K/).waitFor({ state: 'detached' })
    step('from the library')
    await go('#/library')
    await page.getByRole('link', { name: 'What the day brought' }).click({ timeout: 20_000 })
    await page.getByRole('region', { name: 'For your next day' }).waitFor({ timeout: 20_000 })
  } },
}
