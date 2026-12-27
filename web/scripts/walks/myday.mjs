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
    await page.getByRole('button', { name: /Leave a run out/ }).click()
    await page.getByRole('button', { name: /^Leave out the run at/ }).first().click()
    await until(page, () => document.querySelectorAll('.md-runs li').length === 1, 'it is still there')
    await page.reload()
    await page.getByRole('button', { name: /, put back$/ }).click({ timeout: 20_000 })
    await until(page, () => document.querySelectorAll('.md-runs li').length === 2, 'it does not come back')
    step('from the library')
    await go('#/library')
    await page.getByRole('link', { name: 'What the day brought' }).click({ timeout: 20_000 })
    await page.getByRole('region', { name: 'For your next day' }).waitFor({ timeout: 20_000 })
  } },
}
