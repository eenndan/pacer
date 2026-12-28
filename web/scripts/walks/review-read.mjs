// A review as the driver reads it who asked (SRV-97.8). Loaded by ../smoke.mjs, which says how to run them; with a server behind it: ../online/answered.mjs.
import { expect, PHONE } from '../smoke-kit.mjs'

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
}
