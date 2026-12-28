// A review as the driver reads it who asked (SRV-97.8). Loaded by ../smoke.mjs, which says how to run them; with a server behind it: ../online/answered.mjs.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { dist, expect, PHONE, until } from '../smoke-kit.mjs'

/** A question of one's own at Corrie Pass with three answers, two of them by one driver who changed their mind, in this browser's own store. */
export const asked = async (page, go) => {
  await go('?social-as=apex_otter#/')
  await page.evaluate(async () => {
    const H = 36e5, now = Date.now(), db = await new Promise((ok, no) => { const q = indexedDB.open('pacer-community', 1); q.onupgradeneeded = () => q.result.createObjectStore('records', { keyPath: ['c', 'id'] }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) })
    const rv = (id, by, at, first, summary, notes) => ['reviews', { id, by, of: 'rq-own', at, first, summary, notes: notes.map(([atM, kind, text], i) => ({ id: `${id}-${i}`, atM, kind, text })) }]
    const all = [['review-asks', { id: 'rq-own', by: 's-1', postId: 's70', vs: 's49', ask: 'Where do I lose so much to Mika?', corners: [], people: ['s-22', 's-14'], at: now - 72 * H }],
      rv('rv-1', 's-14', now - 48 * H, 1, 'The first one.', [[124, 'try', 'Brake ten metres later.']]), rv('rv-2', 's-22', now - 26 * H, 8, 'The last corner costs you the straight.', [[994, 'try', 'Open the wheel sooner.']]),
      rv('rv-3', 's-14', now - 2 * H, 8, 'Forget C1 for now.', [[124, 'try', 'Only after that: brake one board later.'], [306, 'keep', 'Quicker than Mika here.'], [994, 'try', 'Carry more speed in.']])]
    await new Promise((ok, no) => { const tx = db.transaction('records', 'readwrite'); for (const [c, v] of all) tx.objectStore('records').put({ c, id: v.id, v }); tx.oncomplete = ok; tx.onerror = no })
    db.close()
  })
  await page.reload()
}
export default {
  // Three of three landed on the oldest answer, which said the opposite of the one they had pressed, four screens above the newest; its film played out of sight; and "Tried" was pressed for "I will", for nothing led to the next recording.
  'review-read': { as: { ...PHONE, reducedMotion: 'reduce' }, walk: async ({ page, go, on, step }) => {
    await asked(page, go)
    await go('?social-as=apex_otter#/review/rq-own')
    step('the newest first')
    const main = page.getByRole('main'), all = main.getByRole('group', { name: 'Answers, the newest first' }).getByRole('button'), y = async (l) => (await l.boundingBox()).y
    await main.getByText('Carry more speed in.').first().waitFor()
    const says = (await all.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
    // The sample may answer too, a minute after the question.
    expect(/Mika Marrow Newest · 2 h C8 first/.test(says[0]) && says.some((t) => /Wet Line Wren .*C8 first/.test(t)) && says.some((t) => /Mika Marrow .*before their newer one C1 first/.test(t)), says.join(' | '))
    expect(await y(main.locator('.ra-first')) < await y(page.locator('.rs-player')), 'the films stand over the words')
    expect(!(await page.locator('.rs-chart').isVisible()), 'the curves are open')
    step('its film')
    await main.getByRole('button', { name: 'Play C8 on the film' }).click()
    await page.waitForFunction(() => { const t = document.querySelector('.rs-player').getBoundingClientRect().top; return t > -40 && t < 200 })
    await page.locator('.rv-says').getByText('Carry more speed in.').waitFor()
    step('map and curves')
    await main.getByText('Map and curves').click()
    expect(await page.locator('.rs-chart canvas').first().evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return d.some((v) => v) }), 'the curves are blank')
    step('another answer')
    await all.filter({ hasText: 'Wet Line Wren' }).click()
    await main.getByText('Open the wheel sooner.').first().waitFor()
    expect(!(await main.getByText('Carry more speed in.').count()), 'two answers stand there at once')
    step('kept for the next session')
    await main.getByRole('button', { name: 'Keep C8 for next session' }).click()
    await main.getByRole('link', { name: 'See what is kept' }).click()
    await page.waitForURL(/#\/card/)
    // The words themselves are waited for: the review says "C8" too, and stands there until the card has come (red in Safari's engine, SRV-94).
    const read = () => main.evaluate((e) => e.innerText + [...e.querySelectorAll('textarea, input')].map((x) => x.value).join(' ')).catch(() => '')
    let card = await read()
    for (let i = 0; i < 100 && !/Wet: Open the wheel sooner\./.test(card); i++) { await page.waitForTimeout(200); card = await read() }
    expect(/Wet: Open the wheel sooner\./.test(card), `the card is without the words: ${card.slice(0, 300)}`)
    return says[0]
  } },
  // The page stood at the very edge of what a page may bring: sheets that a press opens, and the words of the whole comparison for one figure, came before its films (SRV-94).
  'review-first-things-first': { as: { ...PHONE, serviceWorkers: 'block' }, walk: async ({ page, go, on, step }) => {
    const late = ['Sheet', 'say', 'walk'], held = [], files = readdirSync(join(dist, 'assets'))
    // Under another name none of them would be missed here.
    for (const n of late) expect(files.some((f) => f.startsWith(`${n}-`) && f.endsWith('.js')), `the build has no ${n}`)
    let hold = true
    await page.route((u) => /\/assets\/(Sheet|say|walk)-[\w-]+\.js$/.test(u.pathname), (r) => (hold ? void held.push(r) : r.continue()))
    await go('?social-as=chicane_moth#/review/rq-s9')
    step('films, map and a note without them')
    await page.locator('.rs-player .cmp-pic').nth(1).waitFor()
    await until(page, () => { const c = document.querySelector('.rs-map canvas'); return !!c?.width && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v) }, 'the map is blank')
    await page.getByRole('textbox', { name: /^Note at/ }).fill('Brake later')
    await on('button', /^Add note/).click()
    await on('button', /^Send review, 1 note/).waitFor()
    step('the menu, pressed twice before its sheet is there')
    const more = on('button', 'More').first(), sheets = page.locator('dialog[open]')
    await more.click()
    await more.click()
    await until(page, () => !document.querySelector('dialog[open]'), 'a sheet stands there, and was held back')
    expect(held.some((r) => /\/Sheet-/.test(r.request().url())), 'the sheet came before it was let through')
    hold = false
    for (const r of held.splice(0)) await r.continue()
    await on('dialog').getByText('Send this request to somebody').waitFor()
    await page.waitForTimeout(300)
    expect(await sheets.count() === 1, `${await sheets.count()} sheets`)
    await page.keyboard.press('Escape')
    await until(page, () => !document.querySelector('dialog[open]') && document.activeElement?.ariaLabel === 'More', 'after the menu the focus is not on its button')
  } },
}
