// A duel and Compare say the same thing the same way (SRV-104.21 to .25). Loaded by ../smoke.mjs, which says how to run them.
import { expect, PHONE } from '../smoke-kit.mjs'

const flat = (t) => t.replace(/\s+/g, ' ').trim()

export default {
  // "Jon leads by 0.175 s" and right below "Jon quicker in 0", beside a 1 for oneself: three of three asked how he leads then (SRV-101, docs/walks/2026-12-29-desk.md).
  'duel-lead-without-a-corner': { as: { ...PHONE, reducedMotion: 'reduce' }, walk: async ({ page, go }) => {
    await go('?social-as=ada_afterburn#/duels')
    await page.getByRole('heading', { name: 'Duels' }).first().waitFor()
    await page.evaluate(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open('pacer-community', 1); r.onupgradeneeded = () => r.result.createObjectStore('records', { keyPath: ['c', 'id'] }); r.onsuccess = () => ok(r.result); r.onerror = no }), now = Date.now(), DAY = 864e5, st = db.transaction('records', 'readwrite').objectStore('records')
      st.put({ c: 'duels', id: 'du-odd', v: { id: 'du-odd', by: 's-20', to: 's-8', trackId: 'corrie-pass', vehicleClass: 'Senior', format: 'best', days: 7, askedAt: now - 9 * DAY, answer: { at: now - 8 * DAY, yes: true }, result: { from: { id: 's70', at: now - 2 * DAY, s: 48.845 }, to: { id: 's184', at: now - 3 * DAY, s: 48.985 }, scores: [48.845, 48.985], starts: [null, null], winner: 'from' } } })
      await new Promise((ok, no) => { st.transaction.oncomplete = ok; st.transaction.onerror = no }); db.close()
    })
    await page.goto('about:blank')
    await go('?social-as=ada_afterburn#/duel/du-odd')
    await page.locator('.du-lead strong').getByText(/^You won by 0\.140\ss$/).waitFor()
    const says = flat(await page.locator('.du-strip').innerText())
    expect(/quicker in 2/.test(says) && /You ahead in no one corner/.test(says) && /The lead adds up in the close corners and between them/.test(says) && !/quicker in 0/.test(says), `the corners: ${says}`)
  } },
  // "You 0, Max Kessler 0" and "=" under every corner stood right under "You lead by 0.209 s"; and the two laps changed sides and colours on the way to Compare.
  'duel-no-single-corner': { as: { ...PHONE, reducedMotion: 'reduce' }, walk: async ({ page, go, on, step }) => {
    await go('?social-as=ada_afterburn#/duels')
    await page.getByRole('heading', { name: 'Duels' }).first().waitFor()
    // A finished one with no corner that tells: the sample has none, and a record of its own is put in.
    await page.evaluate(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open('pacer-community', 1); r.onupgradeneeded = () => r.result.createObjectStore('records', { keyPath: ['c', 'id'] }); r.onsuccess = () => ok(r.result); r.onerror = no }), now = Date.now(), DAY = 864e5, st = db.transaction('records', 'readwrite').objectStore('records')
      st.put({ c: 'duels', id: 'du-walk', v: { id: 'du-walk', by: 's-20', to: 's-8', trackId: 'corrie-pass', vehicleClass: 'Shifter', format: 'best', days: 7, askedAt: now - 9 * DAY, answer: { at: now - 8 * DAY, yes: true }, result: { from: { id: 's210', at: now - 2 * DAY, s: 44.118 }, to: { id: 's35', at: now - 3 * DAY, s: 44.325 }, scores: [44.118, 44.325], starts: [null, null], winner: 'from' } } })
      await new Promise((ok, no) => { st.transaction.oncomplete = ok; st.transaction.onerror = no }); db.close()
    })
    await page.goto('about:blank')
    await go('?social-as=ada_afterburn#/duel/du-walk')
    await page.locator('.du-lead strong').getByText(/^You won by 0\.207\ss$/).waitFor()
    const strip = page.locator('.du-strip'), says = flat(await strip.innerText()), way = /most of it, (\d\.\d\d s from C\d+ to C\d+)\./.exec(says)?.[1]
    expect(/^Each corner by itself is too close for GPS to tell\. Together they do: most of it, /.test(says) && way && !/=|quicker in/.test(says), `the corners: ${says}`)
    const top = flat(await page.locator('.du-lead').innerText())
    expect(top.includes(`Most of it: ${way}`), `at the top: ${top}, below: ${way}`)
    // At the start both dots lie on one place: each is to be seen, so they are told apart by what the map says of its colours too.
    await page.getByText(/^A piece in colour: that one was quicker there, though some tell only together\. Dashed: .+\. Thin and grey: too close for GPS to tell\.$/).waitFor()
    const sides = async (box) => page.locator(box).evaluateAll((all) => all.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
    // The other one of the two, who was asked: the same way round for whoever reads.
    step('for the other one')
    await page.goto('about:blank')
    await go('?social-as=oversteer_owl#/duel/du-walk')
    await page.locator('.du-lead strong').getByText(/^Ada Afterburn won by 0\.207\ss$|^You lost by 0\.207\ss$/).waitFor()
    const [left, right] = await sides('.du-name')
    expect(/^Ada Afterburn/.test(left) && /^You/.test(right), `for Owl, left and right: ${left} / ${right}`)
    await strip.waitFor()
    const way2 = flat(await page.locator('.du-lead').innerText())
    expect(way2.includes(`Most of it: ${way}`), `for Owl: ${way2}`)
    const href = await on('link', 'Compare the laps').getAttribute('href')
    expect(/compare\/s210\/s35\?of=du-walk$/.test(href), `Owl goes to ${href}`)
    // To Compare last: WebKit tells of each file and film it had begun as errors, if that page is left while it comes in.
    await page.goto('about:blank')
    await go('?social-as=ada_afterburn#/duel/du-walk')
    await strip.waitFor()
    step('to Compare')
    const [first, second] = await sides('.du-name')
    expect(/^Oversteer Owl/.test(first) && /^You/.test(second), `in the duel, left and right: ${first} / ${second}`)
    await on('link', 'Compare the laps').click()
    await page.locator('.cs-first').getByText(/^You were 0\.207\ss quicker$/).waitFor()
    const laps = (await on('group', 'The laps compared').getByRole('button').allInnerTexts()).map(flat).filter((t) => /\d\.\d{3}/.test(t))
    expect(/Oversteer Owl/.test(laps[0]) && /You/.test(laps[1]), `in Compare, first and second: ${laps.join(' / ')}`)
    return way
  } },
  // Pressed for C5, then C2, then C7: each time the figure on the films was still the last place's, under the new one's name. And a picture saved of it says who and of what, without a sign.
  'compare-figure-of-the-place': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => {
      // A film that takes its time to get somewhere: it goes on saying where it was.
      const was = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get() { return this.__was ?? was.get.call(this) }, set(v) { if (window.__slow) { this.__was ??= was.get.call(this); clearTimeout(this.__t); this.__t = setTimeout(() => { delete this.__was }, 2500) } was.set.call(this, v) } })
    })
    await go('?social-as=ada_afterburn#/compare/s178/s162')
    await page.locator('.cs-most').getByText(/^You lose most in C8 with the way out\s*0\.\d\d\ss, and win about as much elsewhere$/).waitFor()
    // The films play on arrival, and the place goes on with them: here they stand.
    await on('button', /^Pause/).first().click({ timeout: 6000 }).catch(() => {})
    const gap = page.locator('.cmp-stage > .cmp-delta'), bar = page.locator('.cmp-scrub input')
    const read = async () => flat(await gap.innerText())
    await bar.evaluate((e) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); set.call(e, '300'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })) })
    await page.waitForTimeout(1500)
    const before = await read()
    await page.evaluate(() => { window.__slow = true })
    await bar.evaluate((e) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); set.call(e, '700'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })) })
    await page.waitForTimeout(700)
    const during = await read()
    await page.waitForTimeout(3000)
    const after = await read(), num = (t) => Number(/\d\.\d{3}/.exec(t)[0])
    expect(before !== after && Math.abs(num(during) - num(after)) < 0.02, `before ${before}, on the way ${during}, there ${after}`)
    step('a picture of it')
    await page.evaluate(() => { window.__slow = false })
    await on('button', 'Save a picture').click()
    const told = await on('dialog', 'Picture').getByRole('img').getAttribute('aria-label')
    expect(/; \d\.\d{3} s, ((You|Turbo Turnip) ahead, On the lap so far|Level so far, Too close for GPS to be sure)$/.test(told), `the picture: ${told}`)
    return `${before} → ${after}`
  } },
  // An answer stood at the very end and nothing at the top said so; and in its row was a green "−0.184" where the other one was the quicker.
  'comparison-answered': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=ada_afterburn#/analysis/new?a=s210&b=s74&atM=120&toM=190')
    await page.locator('.an-notes textarea').first().fill('Where do you lift here?')
    await page.getByLabel('Title').fill('My old lap beside yours')
    await on('button', 'Post').first().click()
    await page.getByRole('heading', { name: 'My old lap beside yours' }).waitFor()
    const at = await page.evaluate(() => location.hash)
    expect(!(await page.getByText(/ answered: /).count()), 'answered before anybody did')
    step('the other answers')
    await page.goto('about:blank')
    await go(`?social-as=turbo_turnip${at}`)
    await on('button', 'Answer with my lap').first().click()
    const lap = page.getByRole('dialog').getByText('0:43.750'), title = page.getByLabel('Title')
    await lap.or(title).first().waitFor()
    if (await lap.count()) await lap.click()
    await title.fill('I do not lift, I roll through')
    await on('button', 'Post').first().click()
    await page.getByRole('heading', { name: 'I do not lift, I roll through' }).waitFor()
    step('and that is said at the top')
    await page.goto('about:blank')
    await go(`?social-as=ada_afterburn${at}`)
    const link = page.getByRole('link', { name: 'Turbo Turnip answered: I do not lift, I roll through' })
    await link.waitFor()
    const y = (await link.boundingBox()).y, row = flat(await page.locator('#an-answers .an-row').innerText())
    expect(y < 420, `it stands at ${Math.round(y)}`)
    expect(/Turbo Turnip was 0\.368 s quicker than you/.test(row) && !/[+−]\d/.test(row), `its row: ${row}`)
    await link.click()
    await page.getByRole('heading', { name: 'I do not lift, I roll through' }).waitFor()
    // There, too, the reader is second and blue, and what is measured is theirs (SRV-104.28): they were orange and first in an answer, and + was the other's loss.
    step('the answer, as it is for whoever was answered')
    const films = async () => (await page.locator('.cmp-stage .cmp-chip b').allInnerTexts()).map(flat).join(' / ')
    await page.locator('.cmp-stage .cmp-chip').nth(1).waitFor()
    expect(/^1 ?Turbo Turnip \/ 2 ?You$/.test(await films()), `the films: ${await films()}`)
    await page.locator('.an-table').getByText('You, against Turbo Turnip: + is time lost in that corner alone, − is time won.').waitFor()
    const cell = (name) => page.locator('.an-table tr').filter({ has: page.getByRole('button', { name, exact: true }) }).locator('td').first().locator('small').innerText().then(flat)
    expect(/\+0\.42 s$/.test(await cell('C8')) && /−0\.25 s$/.test(await cell('C2')), `C8 ${await cell('C8')}, C2 ${await cell('C2')}`)
    expect(/compare\/s74\/s210\b/.test(await on('link', 'Open in Compare').first().getAttribute('href')), 'to Compare the other way round')
    step('a word at C3, which is at C3 for both')
    await page.getByLabel('Your comment').fill('Here I brake too early')
    await on('button', 'At a place').click()
    await on('group', 'At which place').getByRole('button', { name: 'C3', exact: true }).click()
    await page.locator('.an-talk').getByRole('button', { name: 'Send' }).click()
    const said = page.locator('.an-talk li').filter({ hasText: 'Here I brake too early' })
    await said.getByRole('button', { name: 'C3' }).waitFor()
    const there = await page.evaluate(() => location.hash)
    await page.goto('about:blank')
    await go(`?social-as=turbo_turnip${there}`)
    await said.getByRole('button', { name: 'C3' }).waitFor()
    await page.locator('.an-table').getByText(/^You, against Ada Afterburn:/).waitFor()
    return row
  } },
  // A title that was typed was not in the post, once in some forty runs: the sheet the lap was chosen in was modal still while it slid out, so the next page, which was there sooner, had no field that took the focus.
  'typed-as-the-sheet-goes': { as: PHONE, walk: async ({ page, go, on }) => {
    // Its way out takes seconds instead of a fifth of one: what was luck is so each time.
    await page.addInitScript(() => { const was = window.setTimeout; window.setTimeout = (f, ms, ...more) => was(f, ms === 190 ? 6000 : ms, ...more) })
    await go('?social-as=ada_afterburn#/analysis/new?a=s210&b=s74')
    await page.getByLabel('Title').fill('My old lap beside yours')
    await on('button', 'Post').first().click()
    await page.getByRole('heading', { name: 'My old lap beside yours' }).waitFor()
    const at = await page.evaluate(() => location.hash)
    await page.goto('about:blank')
    await go(`?social-as=turbo_turnip${at}`)
    await on('button', 'Answer with my lap').first().click()
    await page.getByRole('dialog', { name: 'Answer with' }).getByText('0:43.750').click()
    const title = page.getByLabel('Title')
    await title.waitFor()
    expect(!(await page.locator('dialog:modal').count()), 'the sheet lies over the page it led to')
    expect(await page.evaluate(() => document.activeElement?.tagName) === 'H1', "the new page's heading has not the focus")
    await title.fill('Typed at once')
    expect(await title.inputValue() === 'Typed at once', `typed, and there stands: ${await title.inputValue()}`)
  } },
  // A film that cannot be played is asked for of the server, whether it is gone. A sample's that is being drawn yet has a name for an address, and that was asked for too.
  'drawn-film-is-asked-of-nobody': { as: PHONE, walk: async ({ page, go }) => {
    await page.addInitScript(() => { window.__asked = []; const was = window.fetch; window.fetch = (u, ...o) => { window.__asked.push(String(u?.url ?? u)); return was(u, ...o) } })
    await go('?social-as=ada_afterburn#/compare/s178/s162')
    const film = page.locator('.cmp-film video').first()
    await film.waitFor()
    expect(await film.evaluate((v) => v.src.startsWith('blob:')), 'the film has no address of its own')
    await film.evaluate((v) => v.dispatchEvent(new Event('error')))
    await page.locator('.cmp-bad').getByText(/ video can't be played$/).waitFor()
    const asked = await page.evaluate(() => window.__asked.filter((u) => u.startsWith('reel:')))
    expect(!asked.length, `asked of the network: ${asked.join(', ')}`)
  } },
}
