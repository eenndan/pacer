// One's own day in one view (SRV-103): from a run's first page and from the library, a run left out and put back. Loaded by ../smoke.mjs.

import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { otherKart } from '../../src/demux/otherKart.ts'
import { expect, PHONE, RECORDING, until } from '../smoke-kit.mjs'

export default {
  // In the pause between two runs (SRV-104.46): the last run against one's own best of the day, from Compare's first press; when each was stands on its chip, what to do is on the first screen, and it is kept though nobody named the track.
  'between-runs': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const run = (n, s) => (n === 1 ? RECORDING : RECORDING.slice(0, 1)).map((f) => ({ name: basename(f).replace('9001', `900${n}`), mimeType: 'video/mp4', buffer: Buffer.from(otherKart(new Uint8Array(readFileSync(f)), s, 0)) }))
    for (const n of [1, 2]) {
      step(`run ${n}`)
      await page.goto('about:blank')
      await go('#/analyse')
      await page.locator('input[type=file]').first().setInputFiles(run(n, 7200 * (n - 1)))
      await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
      await until(page, (k) => localStorage.getItem('pacer.recent') === `${k}`, `run ${n} is not kept`, n)
    }
    step('the best there is, at the first press')
    await go('#/compare')
    const way = page.locator('.ways button').first()
    await until(page, () => /^My best0:/.test(document.querySelector('.ways button')?.textContent), 'the first press is not one\'s own best')
    await way.tap()
    step('which run each is of')
    const chips = page.locator('.cs-lap .who b')
    await chips.nth(1).waitFor({ timeout: 40_000 })
    await until(page, () => [...document.querySelectorAll('.cs-lap .who b')].every((b) => /, \d+:\d\d$/.test(b.textContent)), 'a chip has no hour')
    step('what to do is kept, of a track nobody named')
    await page.locator('.ti:not(.wait)').waitFor({ timeout: 40_000 })
    const keep = page.locator('.ti').getByRole('button', { name: 'Keep for next session' }).first()
    if (await keep.count()) { await keep.tap(); await page.getByText(/^C\d+ is kept for your next session/).waitFor() }
    const names = await chips.allInnerTexts()
    const ten = await chips.first().evaluate((b) => { const was = b.textContent; b.textContent = was.replace(/\d+/, '10'); const of = [b.scrollWidth, b.clientWidth, was.replace(/\d+/, '10')]; b.textContent = was; return of })
    expect(ten[0] <= ten[1], `a lap of two figures is cut: ${ten}`)
    expect(names[0] !== names[1] && !(await chips.evaluateAll((all) => all.some((b) => b.scrollWidth > b.clientWidth))), `the chips read ${names}, ${await chips.evaluateAll((all) => all.map((b) => [b.scrollWidth, b.clientWidth]))}`)
    return `${names.join(' v ')} (${ten}); ${(await page.locator('.ti').innerText()).replace(/\s+/g, ' ')}`
  } },
  // Two tracks that nobody named had one card, and with it three corners between them (SRV-104.51).
  'two-tracks-of-no-name': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const cards = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer-community'); o.onsuccess = () => { const all = o.result.transaction('records').objectStore('records').getAll(); all.onsuccess = () => { o.result.close(); ok(all.result.filter((x) => x.c === 'session-cards').map((x) => `${x.v.name}: ${x.v.corners.length}`)) } } }))
    for (const [n, by] of [[1, 0], [3, 0.03]]) {
      for (const [k, files] of [[n, RECORDING], [n + 1, RECORDING.slice(0, 1)]]) {
        step(`recording ${k}`)
        await page.goto('about:blank')
        await go('#/analyse')
        await page.locator('input[type=file]').first().setInputFiles(files.map((f) => ({ name: basename(f).replace('9001', `900${k}`), mimeType: 'video/mp4', buffer: Buffer.from(otherKart(new Uint8Array(readFileSync(f)), 7200 * k, by)) })))
        await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
        await until(page, (k) => localStorage.getItem('pacer.recent') === `${k}`, `recording ${k} is not kept`, k)
      }
      step('a corner of it')
      await go('#/compare')
      await until(page, () => /^My best0:/.test(document.querySelector('.ways button')?.textContent), 'the first press is not one\'s own best')
      await page.locator('.ways button').first().tap()
      await page.locator('.ti:not(.wait)').waitFor(); await page.locator('.ti').getByRole('button', { name: 'Keep for next session' }).tap()
      await page.locator('.ti').getByRole('link', { name: 'Kept for next session' }).waitFor()
    }
    const all = await cards()
    expect(all.sort().join() === 'My track 2: 1,My track: 1', `the cards: ${all.join(' | ')}`)
    step('each is there by itself')
    await go('#/card')
    for (const name of ['My track', 'My track 2']) { await page.locator('.nc-tracks').getByRole('link', { name, exact: true }).tap(); await page.locator('.nc-top').getByText(name, { exact: true }).waitFor(); expect(await page.locator('.nc-list > li').count() === 1, `${name} has another's corner`) }
    return all.join(', ')
  } },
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
