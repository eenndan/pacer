// The card of corners to work on, and what comes of it at the next session. Loaded by ../smoke.mjs, which says how to run them.

import { engine, expect, PHONE, RECORDING, show } from '../smoke-kit.mjs'
import { answers } from '../wait-guard.mjs'

export default {
  // WEB-282: corners out of a comparison onto the card, in one's own words, on one sheet; and of a later lap those corners alone.
  'card-next-session': { as: PHONE, walk: async ({ page, go, on, step }) => {
    // The pinned film holds the top half of a phone, a toast and the bar its foot: a button is brought between them, as a thumb would, then pressed.
    // The link to the card too (SRV-86): where it lay under the film, Playwright's own scrolling did not bring it out in 20 s.
    const press = async (name, role = 'button') => { const b = on(role, name).first(); await b.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - innerHeight * 0.65, behavior: 'instant' })); await b.click() }
    await go('?social-as=apex_otter#/compare/s156/s91?p=c2')
    await on('tab', 'Corners').or(on('radio', 'Corners')).first().click()
    await press('Keep for next session')
    await on('button', 'Kept for next session').waitFor()
    await press('Next corner')
    await press('Keep for next session')
    await press('Next session, 2 of 3', 'link')
    step('the card')
    const words = page.getByRole('textbox', { name: 'C2 in your own words' })
    // Typed, and the page is left before it is drawn again: on a slow machine the words were lost so.
    const again = page.waitForEvent('load')
    await words.evaluate((el) => {
      el.value = 'Wait for the kart to turn'
      el.dispatchEvent(new Event('input', { bubbles: true }))
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
      location.reload()
    })
    await again
    await words.waitFor()
    expect((await words.inputValue()) === 'Wait for the kart to turn', `the words after a reload: "${await words.inputValue()}"`)
    await page.getByRole('img', { name: 'Mika Marrow at the apex of C2' }).waitFor({ timeout: 40_000 })
    if (engine === 'chrome' && !show) { const n = (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page\b/g)?.length; expect(n === 1, `it prints on ${n} pages`) }
    step('a later lap')   // driven after the one the corners were picked from, whenever that was (WEB-307)
    await on('link', /^Your lap since/).first().waitFor()
    expect((await on('link', /^Your lap since/).count()) === 2, 'not the two corners that were picked')
    // WEB-334: what the driver changed, then how far the other one is still: "Level" alone read as level with them. A figure needs one behind it.
    for (const t of await on('link', /^Your lap since/).allInnerTexts()) expect(/You: (no change|\d\.\d\d s (quicker|slower))\s+(Still \d\.\d\d s to Mika|\d\.\d\d s (to|ahead of) Mika|Level with Mika)/.test(t) || /You: not measured/.test(t), `the later lap is told as "${t}"`)
    await on('button', 'Take C2 off').click()
    await words.waitFor({ state: 'detached' })
    await on('button', 'Undo').click()
    await words.waitFor()
    step('deleted with everything else')
    await go('?social-as=apex_otter#/me?privacy')
    await on('button', 'Delete…').click()
    await on('button', 'Delete for good?').click()
    await page.getByText(/^(Deleted: |There was nothing to delete)/).waitFor()
    await go('?social-as=apex_otter#/card')
    await on('link', 'Compare laps').waitFor()
  } },
  // SRV-101: a note to oneself. Four of four looked for it under Goals and in "Notes by corner", where one could set a time or write for others, and nobody found the card.
  'card-own-note': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/me?goals')
    await on('link', 'Pick a corner').click()
    await on('heading', /^Your notes on C/).waitFor()
    const n = (await on('heading', /^Your notes on C/).innerText()).replace(/\D+/, '')
    await on('button', 'Write one only you see').click()
    const words = page.getByRole('textbox', { name: `C${n} in your own words` })
    await words.waitFor()
    await page.waitForFunction(() => document.activeElement?.matches('.nc-words'))
    await page.keyboard.type('Brake at the second board')
    await page.getByText('Saved. Only you see it.').waitFor()
    step('on Home, the words too')
    await go('?social-as=apex_otter#/')
    await on('link', new RegExp(`^C${n} for your next session.*Brake at the second board`)).waitFor()
    step('there again, and the way to it')
    await go('?social-as=apex_otter#/me?goals')
    await on('link', new RegExp(`^C${n} at `)).click()
    await words.waitFor()
    expect((await words.inputValue()) === 'Brake at the second board', `the words: "${await words.inputValue()}"`)
    step('the same corner once more is the same note, and it is read there')
    await go('?social-as=apex_otter#/learn/s91?c=' + n)
    await page.getByText('Only you see: “Brake at the second board”').waitFor()
    await on('button', 'Change it').click()
    await words.waitFor()
    expect((await page.locator('.nc-one').count()) === 1 && (await words.inputValue()) === 'Brake at the second board', 'a second card for the same corner, or its words are gone')
  } },
  // SRV-86: what comes of itself does not take the place of the line with Undo. A sample opponent's lap in a duel is worked out some seconds after every load, and on a
  // busy machine it came between "Take C2 off" and Undo: the corner could not be brought back, and `card-next-session` failed there now and then. Here it comes then always:
  // its code is held back until Undo is up. No service worker, which would have it from its cache.
  'undo-outlasts-news': { as: { ...PHONE, serviceWorkers: 'block' }, walk: async ({ page, go, on, step }) => {
    let free
    const held = new Promise((ok) => { free = ok })
    await page.route(/\/assets\/drive(\w\w)?-[^/]*\.js$/, async (r) => { await held; await r.continue() })
    await go('?social-as=apex_otter#/compare/s156/s91?p=c2')
    await on('tab', 'Corners').or(on('radio', 'Corners')).first().click()
    // Clear of the pinned film first, as in `card-next-session`.
    for (const b of [on('button', 'Keep for next session').first(), on('link', 'Next session, 1 of 3')]) {
      await b.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - innerHeight * 0.65, behavior: 'instant' }))
      await b.click()
    }
    const words = page.getByRole('textbox', { name: 'C2 in your own words' }), undo = on('button', 'Undo'), news = page.getByRole('status').getByText(/ in your duel$/)
    const asked = page.waitForRequest(/\/assets\/drive(\w\w)?-[^/]*\.js$/, { timeout: 40_000 })
    await page.reload()
    await words.waitFor()
    await asked
    await on('button', 'Take C2 off').click()
    await undo.focus()   // it stays while it is in the hand
    step('the opponent drives')
    free()
    await answers(page, () => new Promise((ok, no) => { const q = indexedDB.open('pacer'); q.onerror = no; q.onsuccess = () => { const db = q.result, all = db.transaction('social').objectStore('social').getAll(); all.onsuccess = () => { db.close(); ok(all.result.some((r) => JSON.stringify(r).includes(' for the duel.'))) } } }), undefined, { what: 'the opponent drove a lap' })
    await page.waitForTimeout(1000)   // nothing is to come: what is said of the lap, some ms after it was kept, does not take Undo's place
    expect(await undo.count() === 1, `Undo is gone: "${await page.getByRole('status').allInnerTexts()}"`)
    await undo.click()
    await words.waitFor()
    step('and is told of afterwards')
    // Where there is room: on what one presses or reads it would lie, and waits (SRV-97, SRV-99). Which page has some changes with what is on it (red from 31 December on, SRV-94; and "Settings" was an address of nothing): so the page is put away here.
    // Left before it could be read, the line is not lost: it is said again on the next page.
    await page.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync('main { display: none !important }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s] })
    await news.waitFor()
    await page.evaluate(() => { location.hash = '#/about' })
    await news.waitFor({ state: 'detached' })
    await news.waitFor()
  } },
  'card-takes-over-focus': async ({ page, go, on }) => {
    await go('#/card')
    await on('link', 'Compare laps').waitFor()
    const social = (put) => page.evaluate((put) => new Promise((ok, no) => { const q = indexedDB.open('pacer'); q.onerror = no; q.onsuccess = () => { const t = q.result.transaction('social', 'readwrite'), s = t.objectStore('social'), g = put ? s.put(put) : s.get('focus:Our field'); t.oncomplete = () => { q.result.close(); ok(g.result ?? null) } } }), put)
    await social({ id: 'focus:Our field', track: 'Our field', items: [{ cid: 3, direction: -1, enter: 0.2, exit: 0.3, median: 4.2, iqr: 0.1, n: 9, of: 10, fp: 'GX010001:9:5', date: '2026-06-01', startMs: 5, lapTotal: 900, rotation: 1, verified: true, degraded: false }] })
    await page.reload()
    await on('heading', 'C3').waitFor()
    await page.getByText('4.20 s').waitFor()
    expect((await social()) === null, 'the old list is still there')
    await page.reload()
    await on('heading', 'C3').waitFor()
  },
  // WEB-320: the corners of a card on a later recording are timed between the edges they were picked with: the same laps a week later have not changed. With
  // the first recording not kept whole there is no figure, and the card says why.
  'card-later-recording': async ({ page, go, on, step }) => {
    await page.addInitScript(() => { delete window.showOpenFilePicker })
    await go('#/analyse')
    const pick = page.waitForEvent('filechooser')
    await page.evaluate(() => dispatchEvent(new Event('pacer:add')))
    await (await pick).setFiles(RECORDING)
    await page.locator('dialog.debrief').getByRole('button', { name: 'Close' }).click({ timeout: 40_000 })
    await on('group', 'Do laps begin there?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
    await on('tab', 'Coaching').click()
    await on('button', /^Add C\d+ to your focus corners/).first().click()
    await on('button', /it is a focus corner|is a focus corner/).first().waitFor()
    const store = (gone) => page.evaluate((gone) => new Promise((ok, no) => { const q = indexedDB.open('pacer'); q.onerror = no; q.onsuccess = () => {
      const t = q.result.transaction(['sessions', 'cache'], 'readwrite'), rs = t.objectStore('sessions'), cs = t.objectStore('cache'), week = 7 * 864e5, all = rs.getAll()
      all.onsuccess = () => { const r = all.result.find((x) => x.id !== 'later'), c = cs.get(r.id); c.onsuccess = () => {
        if (gone) { cs.delete(r.id); rs.put({ ...r, cached: false }); return }
        const s = c.result.session, wall = s.stats.report.wall + week, diary = { conditions: 'dry' }
        rs.put({ ...r, diary })
        s.stats.report.wall = wall
        rs.put({ ...r, id: 'later', wall, date: r.date + week, lib: undefined, diary }); cs.put({ ...c.result, id: 'later', session: s })
      } }
      t.oncomplete = () => { q.result.close(); ok() }; t.onerror = no
    } }), gone)
    step('a week later')
    await store(false)
    await go('#/card')
    await page.reload()
    await page.getByText(/^Your usual pass since, /).waitFor()
    await page.getByText('Usually: no change', { exact: true }).waitFor()
    step('the first one is not kept whole')
    await store(true)
    await page.reload()
    await page.getByText(/isn't kept whole in this browser any more/).waitFor()
  },
}
