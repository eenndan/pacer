// "Where do I lose it?" (SRV-104.26): eight of twelve asked it of Compare, and read "Nothing for you to try. No corner stands out". Loaded by ../smoke.mjs, which says how to run them.
import { expect, PHONE, until } from '../smoke-kit.mjs'

const flat = (t) => t.replace(/\s+/g, ' ').trim()

export default {
  /** Lost and won, sure and unsure are told to who sees no red, no green or no colours (SRV-105): on the maps by how wide the line is, in the figures by their sign and by a sign of doubt. */
  'told-without-colours': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => { const was = CanvasRenderingContext2D.prototype.stroke; window.__drawn = {}; CanvasRenderingContext2D.prototype.stroke = function (...a) { if (this.lineWidth > 2.1 && this.canvas.closest('.cs-map-box')) window.__drawn[String(this.strokeStyle).toLowerCase()] = this.lineWidth /* nor the charts' lines */; return was.apply(this, a) } })
    await go('?social-as=velvet_vole#/compare/s44/s159?t=corners')
    const cells = page.locator('.cs-all td[data-is]:not([colspan])')
    await cells.first().waitFor()
    const all = await cells.evaluateAll((l) => l.map((e) => [e.dataset.is, e.textContent, getComputedStyle(e, '::before').content.includes('\u2248')]))
    expect(all.some(([is]) => is === 'level') && all.some(([is]) => is !== 'level'), `all alike: ${JSON.stringify(all)}`)
    for (const [is, text, doubt] of all) expect((is === 'level') === doubt && /^[+−]/.test(text), `"${text}" is ${is}, and ${doubt ? 'has' : 'has no'} sign of doubt`)
    step('the map of what is lost and won')
    await go('#/compare/s44/s159?t=map')
    await on('button', 'Map view').first().click()
    await page.getByRole('button', { name: /^Time lost and won/ }).click()
    await page.locator('.cs-map-line').getByText(/^Red and wide: .* Green and thin: /).waitFor()
    // By what each colour is more of: red or green. What lies under the line has none.
    const widths = () => page.evaluate(() => { const out = { lost: [], won: [] }; for (const [c, w] of Object.entries(window.__drawn)) { const [r, g] = c[0] === '#' ? [1, 3].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/[\d.]+/g).map((x) => Number(x) * (c.startsWith('color(') ? 255 : 1)); if (r - g > 25) out.lost.push(w); else if (g - r > 25) out.won.push(w) } return out })
    // Every canvas is drawn anew in the other theme: what was drawn before the press is forgotten.
    await page.evaluate(() => { window.__drawn = {}; document.documentElement.dataset.theme = 'light' })
    let lost = [], won = []
    for (let i = 0; i < 100 && !(lost.length > 1 && won.length > 1); i++) { ({ lost, won } = await widths()); await page.waitForTimeout(100) }
    expect(lost.length > 1 && won.length > 1 && Math.min(...lost) > Math.max(...won) + 1, `lost is ${lost} wide, won ${won}`)
  } },
  // Two laps of one's own, by where the time is: in several corners together, in a third, in one place too small to be sure of; and which of the two is meant.
  'where-it-is-lost': { as: PHONE, walk: async ({ page, go, step }) => {
    const seen = []
    for (const [pair, head, says] of [['s71/s127', 'You lose most from C1 to C3', '0.27 of the 0.44 s against your other lap. The rest is a little everywhere.'], ['s77/s127', 'You lose most in the last third, C4 to C6', '0.27 of the 0.59 s against your other lap. No one corner stands out.'], ['s13/s37', 'You may lose it in C6', '0.08 s against your other lap. 0.08 s shows there, where GPS is sure only from 0.15 s.']]) {
      step(pair)
      await page.goto('about:blank')
      await go(`?social-as=velvet_vole#/compare/${pair}`)
      await page.locator('.ti h2').waitFor()
      const [h, p] = [flat(await page.locator('.ti h2').innerText()), flat(await page.locator('.ti p').innerText())]
      expect(h === head && p === says, `${pair}: ${h} | ${p}`)
      // The quicker one is "your other lap", with its day as in the row over it; the line on the film is of the slower: it was called the other one too.
      const first = flat(await page.locator('.cs-first b').innerText())
      expect(/^Your other lap \(.+\) was 0\.\d{3} s quicker$/.test(first), `first: ${first}`)
      if (pair !== 's13/s37') { await page.locator('.cs-most').waitFor(); const on = flat(await page.locator('.cs-most > button > span').innerText()); expect(/^You lose most in /.test(on), `on the film: ${on}`) }
      seen.push(h)
    }
    return seen.join('; ')
  } },
  // The map has the colour of what is lost together, and says what red is; the list has the parts of a run, and says whose + and − are.
  'where-on-the-map-and-in-the-list': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=velvet_vole#/compare/s71/s127')
    await page.locator('.cs-most').waitFor()
    const list = page.locator('.cs-loss'), run = list.getByRole('button', { name: /^C1 to C3 together/ })
    await run.waitFor()
    if (await run.getAttribute('aria-expanded') !== 'true') await run.click()
    for (const name of ['C1:', 'C1 to C2:', 'C2:', 'C2 to C3:', 'C3:']) await list.locator('.cs-sub button[aria-label^="' + name + '"]').first().waitFor()
    await list.getByRole('button', { name: /^8 more, too close to tell/ }).click()
    await list.getByText('+ is time you lose there against your other lap, − is time you win.').first().waitFor()
    await on('radio', 'Map').or(on('tab', 'Map')).first().click()
    await page.locator('.cs-map-line').getByText('Thin and grey: too close to tell. Dashed: 2', { exact: true }).waitFor()
    await on('button', 'Map view').first().click()
    await on('button', /^Time lost and won/).click()
    await page.locator('.cs-map-line').getByText('Red and wide: you lose time to your other lap there. Green and thin: you win it.').waitFor()
  } },
  // The figure on the map is that of the same place in the list; it says in words where one is slower; and the whole lap is in one list, in the order it is driven, which comes to the gap (SRV-104.29).
  'the-whole-lap-in-one-list': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => { window.__drawn = ''; const was = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...at) { window.__drawn += t; return was.call(this, t, ...at) } })
    await go('?social-as=velvet_vole#/compare/s88/s127?t=map')
    await page.locator('.cs-map-line').getByText(/ quicker: between C1 and C2, C4, C6 with the way out/).waitFor()
    await page.locator('.cs-map-line').getByText(/you are quicker: C1$/).waitFor()
    await page.waitForFunction(() => /C6 and out\+0\.48/.test(window.__drawn) && /C1−0\.41/.test(window.__drawn)   /* digit by digit (ink.ts figures) */)
    expect(!(await page.evaluate(() => window.__drawn.includes('+0.29'))), 'the map has the corner alone as well')
    step('in one list')
    await on('radio', 'Corners').or(on('tab', 'Corners')).first().click()
    const list = page.locator('.cs-all')
    await list.getByText('+ is time you lose against Hopper Hex, − is time you win. ≈, in grey: too close for GPS to tell.').waitFor()
    const [rows, sum] = await list.evaluate((e) => [[...e.querySelectorAll('tbody tr')].map((r) => [r.querySelector('th').textContent, Number(r.lastElementChild.textContent.replace('−', '-'))]), Number(e.querySelector('tfoot tr').lastElementChild.textContent)])
    expect(rows.length === 13 && rows[0][0] === 'Line – C1' && rows[12][0] === 'C6 – line', `the parts: ${rows.map((r) => r[0]).join(', ')}`)
    expect(sum === 0.468 && Math.abs(rows.reduce((s, r) => s + r[1], 0) - sum) < 0.0005, `${rows.map((r) => r[1]).join(' ')} come to ${sum}`)
    await list.getByRole('button', { name: 'C4', exact: true }).click()
    await page.waitForURL(/[?&]p=c4(&|$)/)
  } },
  // What to try is said of the corner that costs most, how much there is to win, and why it is not the stretch the film names; and nowhere is said where one is quicker nowhere (SRV-104.30).
  'try-where-most-is-lost': { as: PHONE, walk: async ({ page, go, step, on }) => {
    for (const [pair, film, head, why] of [['s75/s199', 'C1 with the way out', 'Try in C1', ''], ['s116/s199', 'C3 to C5', 'Try in C8', 'You lose more from C3 to C5, but not in one place. Of single corners this one costs most: 0.42 s with the way out.'], ['s197/s199', 'C1 to C3', 'Try in C1', '0.30 of the 0.53 s is in C1 with the way out.']]) {
      step(pair)
      await page.goto('about:blank')
      await go(`?social-as=velvet_vole#/compare/${pair}`)
      await page.locator('.cs-most').waitFor()
      const [most, h, w] = [flat(await page.locator('.cs-most > button > span').innerText()), flat(await page.locator('.ti h2').innerText()), flat((await page.locator('.ti-why').allInnerTexts()).join())]
      // The film says what to do, in the same corner as what stands under it (SRV-104.52); where the most is lost, the list.
      await page.locator('.cs-loss li').first().waitFor()
      const first = flat(await page.locator('.cs-loss li .what b').first().innerText()).replace(' – ', ' to ')
      expect(most.startsWith(`${head.replace('Try in', 'In')}: `) && / 0\.\d\d s lost$/.test(most) && first === film && h === head && w === why, `${pair}: ${most} | ${h} | ${w}`)
      expect(!/together, no one part alone/i.test(await page.locator('.wy').getAttribute('aria-label')), `${pair}: no part stands out, and one does`)
    }
    step('nowhere')
    await page.goto('about:blank')
    await go('?social-as=velvet_vole#/compare/s71/s127')
    await page.getByText('Where you are quicker: nowhere that GPS can tell.').waitFor()
    await on('radio', 'Map').or(on('tab', 'Map')).first().click()
    await page.locator('.cs-map-line').getByText('you are quicker: nowhere').waitFor()
  } },
  // An answer turned for its reader stays on the post's own lap, which is the second here; with another lap in the place of the first it is a comparison like any (SRV-104.31).
  'a-turned-answer-until-another-lap': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=velvet_vole#/compare/s88/s127?of=an-x&on=s127')
    await page.locator('.cs-loss li').first().waitFor()
    await on('radio', 'Usual').waitFor()   // her other laps are asked about on that lap too
    await page.waitForURL(/[?&]on=s127(&|$)/)
    step('another lap')
    await on('group', 'The laps compared').getByRole('button', { name: /Hopper Hex/ }).first().click()
    await page.getByRole('button', { name: /^Replace it/ }).or(page.getByRole('menuitem', { name: /^Replace it/ })).first().click()
    const sheet = on('dialog', 'Another lap instead')
    await sheet.getByRole('button', { name: /\d:\d\d\.\d{3}/ }).filter({ hasNotText: 'Hopper Hex' }).first().click()
    await sheet.waitFor({ state: 'hidden' })
    await page.waitForURL((u) => !u.hash.includes('#/compare/s88/') && !/[?&]on=/.test(u.hash))
    await page.locator('.cs-loss li').first().waitFor()
  } },
  // Asked out of a stretch that plays, it is about its corners and goes to the driver one compares with; of the whole lap about none (SRV-104.35). And Send is at the top.
  'asked-about-that-place': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=marshal_mallow#/compare/s16/s121')
    await page.locator('.cs-most button').click()
    await page.locator('.cs-most').waitFor({ state: 'detached' })
    const sheet = on('dialog', 'Ask for a review'), chosen = async () => (await sheet.locator('.k-chip[aria-pressed=true]').allInnerTexts()).filter((t) => /^C\d/.test(t))
    await page.locator('.cs-share').getByRole('button', { name: 'Ask for a review' }).click()
    await sheet.getByRole('button', { name: /^C4/ }).waitFor()
    expect((await chosen()).map((t) => t.slice(0, 2)).join() === 'C2,C3,C4', `about ${await chosen()}`)
    expect((await sheet.locator('.rq-people [aria-pressed=true]').allInnerTexts()).join().startsWith('Bram Brakes'), 'the driver is not chosen')
    await sheet.getByRole('button', { name: 'What could I do better there?' }).click()
    const go_ = await sheet.getByRole('button', { name: 'Ask Bram Brakes', exact: true }).boundingBox()
    expect(go_ && go_.y + go_.height <= page.viewportSize().height, 'the button is under the list of drivers')
    await sheet.getByRole('button', { name: 'Ask Bram Brakes', exact: true }).click()
    await page.waitForURL(/#\/review\//)
    await page.getByText(/^You asked Bram Brakes · C2, C3, C4 ·/).first().waitFor()
    await page.goto('about:blank')
    await go('?social-as=marshal_mallow#/compare/s16/s121')
    const send = page.getByRole('button', { name: 'Send this comparison' })
    await send.waitFor()
    const [a, b] = await Promise.all([send.boundingBox(), page.locator('.cs-pin').boundingBox()])
    expect(a.y + a.height <= b.y + 1, 'Send is not over the films')
    await send.click()
    await on('dialog', 'Send').waitFor()
  } },
  // At a computer one types at once: into a chat that is opened, for whom it is sent to, and what is asked (SRV-104.36). On a phone the field waits, or the keyboard would lie over what one came for.
  'typed-at-once': async ({ page, go, on }) => {
    await go('?social-as=marshal_mallow#/u/bram_brakes')
    await on('button', /^(Message|Write)/).first().click()
    const field = page.getByRole('textbox', { name: 'Message to Bram Brakes' }), caret = (f) => f.evaluate((e) => e === document.activeElement)
    await field.waitFor()
    await page.waitForTimeout(300)
    await page.keyboard.type('Saturday?')
    expect(await field.inputValue() === 'Saturday?', `the letters went elsewhere: "${await field.inputValue()}"`)
    await go('?social-as=marshal_mallow#/compare/s16/s121')
    await on('button', 'Ask for a review').first().click()
    const ask = page.getByRole('dialog').getByRole('textbox', { name: 'Your question' })
    await ask.waitFor()
    await until(page, () => document.activeElement.matches('dialog textarea, dialog input'), 'the question has no caret')
    expect(await caret(ask), 'the caret is in another field')
    await page.keyboard.press('Escape')
    await on('dialog', 'Ask for a review').waitFor({ state: 'detached' })
    await on('button', 'Send').first().click()
    await on('dialog', 'Send').getByRole('list', { name: 'Send to' }).waitFor()
    await page.keyboard.type('Velvet', { delay: 60 })
    const who = on('dialog', 'Send to').getByRole('searchbox')
    await who.waitFor()
    await until(page, () => document.activeElement.matches('input[type="search"]') && document.activeElement.value === 'Velvet', 'what was typed is not looked for')
    expect(await caret(who), 'the caret is in another field')
  },
  // The Enter that opened a conversation is still down as its field comes: held, it sent the draft that stood there. And who has gone on by Tab stays where they are; a new message can be typed.
  'enter-held-sends-nothing': async ({ page, go, on }) => {
    await go('?social-as=marshal_mallow#/messages/th-rival')
    const field = page.getByRole('textbox', { name: /^Message to / })
    await field.fill('half a thought')
    await page.waitForTimeout(600)
    await go('?social-as=marshal_mallow#/messages')
    await page.locator('a[href*="th-rival"]').first().focus()
    await page.keyboard.down('Enter')
    for (let i = 0; i < 25; i++) { await page.waitForTimeout(40); await page.keyboard.down('Enter') }
    await page.keyboard.up('Enter')
    expect(await field.inputValue() === 'half a thought', 'the draft was sent')
    await go('?social-as=marshal_mallow#/messages')
    await on('button', 'New message').first().click()
    await page.getByRole('dialog').getByRole('button', { name: /^Velvet Vole/ }).click()
    await page.getByRole('dialog').locator('button[type=submit], .nm-foot button').first().click()
    const new_ = page.getByRole('textbox', { name: 'Message to Velvet Vole' })
    await new_.waitFor()
    await until(page, () => document.activeElement.getAttribute('aria-label') === 'Message to Velvet Vole', 'a new message has no caret')
  },
  'a-phone-waits-to-be-typed-in': { as: PHONE, walk: async ({ page, go }) => {
    await go('?social-as=marshal_mallow#/messages/th-rival')
    const field = page.getByRole('textbox', { name: /^Message to / })
    await field.waitFor()
    await page.waitForTimeout(500)   // nothing is to come: a caret, which a phone does not get
    expect(!(await field.evaluate((e) => e === document.activeElement)), 'the keyboard opens over the conversation')
  } },
  // Said in words, not left to be put together (SRV-104.34): what the other does through several corners of which none is lost by itself; that they are quicker nowhere, and where they may be; what a coach may tell them.
  'said-in-words': { as: PHONE, walk: async ({ page, go }) => {
    const card = async (at, head) => { await page.goto('about:blank'); await go(at); await page.locator('.ti h2').getByText(head, { exact: true }).waitFor(); return flat(await page.locator('.ti').innerText()) }
    const lost = await card('?social-as=marshal_mallow#/compare/s16/s121', 'You lose most from C2 to C4')
    expect(/You are on average about 2 km\/h slower than they are out of the three corners, and in C3 4 km\/h slower at the slowest point\. You brake at the same places\./.test(lost), lost)
    expect(/On average about 2 km\/h slower out of the three corners/.test(flat(await page.locator('.cs-loss .cs-row').first().innerText())), 'the list says something else')
    const level = await card('?social-as=marshal_mallow#/compare/s16/s121?p=c3', 'Try in C3')
    expect(/^Try in C3 Carry 4 km\/h more at the slowest point: \d+ km\/h\. C3 is part of C2 to C4, where you lose 0\.40 s; by itself it is too close to tell\./.test(level), level)
    const ahead = await card('?social-as=pebble_pike#/compare/s41/s181', 'Marshal Mallow is quicker nowhere for sure')
    expect(/ 0\.\d\d s in C2 and 0\.\d\d s on the way out, each too little for GPS to be sure of\. You win most in C3 with the way out, 0\.29 of the 0\.45 s\. For Marshal Mallow to try there: \w+/.test(ahead), ahead)
    const coach = await card('?social-as=pebble_pike#/compare/s181/s41', 'Marshal Mallow loses most in C3 with the way out')
    expect(/0\.29 of the 0\.45 s against you\. They are quicker nowhere for sure\. For Marshal Mallow to try there: \w+/.test(coach), coach)
    const there = await card('?social-as=pebble_pike#/compare/s181/s41?p=c3', 'C3')
    expect(/You are 0\.\d\d s quicker here\. For Marshal Mallow to try: carry 9 km\/h more/.test(there), there)
  } },
  // A reviewer's words on a corner stand under Compare's own tip for it, with their name and the way to the review; and where nobody said anything there is nothing (SRV-104.32).
  'a-reviewers-word-at-its-corner': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=tuck_n_roll#/compare/s141/s23?p=c5')
    const word = page.locator('.ti-word')
    await page.locator('.ti h2').getByText('Try in C5').waitFor()
    await word.getByText('Pit Lane Pixel on C5:').waitFor()
    // Of the same thing as Compare's own tip over it: it said "leave the corner" where all else said "at the slowest point" (SRV-97.37).
    const said = flat(await word.innerText()), tip = flat(await page.locator('.ti').innerText())
    expect(said.endsWith('“Keep more speed at the slowest point.” From their review of these two laps.') && /more at the slowest point/.test(tip), `${said} / ${tip}`)
    // Pressed, the review opens at that corner and not at the one to work on first.
    await word.click()
    await page.waitForURL(/#\/review\/rq-s23\?n=/)
    await page.locator('.rv-says').getByText('C5').waitFor()
    // Beside another driver: whom their words were against, and what "level" leaves out.
    await page.evaluate(() => { location.hash = '#/compare/s16/s23?p=c6' })
    await word.getByText('Pit Lane Pixel on C6:').waitFor()
    expect(flat(await word.innerText()).endsWith('From their review against Captain Understeer, not Bram Brakes.'), flat(await word.innerText()))
    const level = flat(await page.locator('.ti p').first().innerText())
    // Which of the two comes first is near a limit, and Firefox, whose sines differ in the last figure, has the other.
    expect(/^(?:Carry \d+ km\/h more at the (?:slowest point|exit): \d+ km\/h|Get on the throttle sooner: \d+ km\/h more at the exit)\. Level in C6 itself, but you lose 0\.\d\d s right after it\.$/.test(level), level)
    await page.evaluate(() => { location.hash = '#/compare/s141/s23?p=c1' })
    await page.locator('.ti h2').getByText(/C1$/).waitFor()
    await page.waitForTimeout(600)
    expect(!(await word.count()), 'words at a corner of which nothing was said')
    // From one corner with words to another they do not go and come back, with all that stands under them.
    await page.evaluate(() => { location.hash = '#/compare/s141/s23?p=c5' })
    await word.getByText('Pit Lane Pixel on C5:').waitFor()
    await page.evaluate(() => { window.gone = 0; new MutationObserver(() => { if (!document.querySelector('.ti-word')) window.gone++ }).observe(document.querySelector('.ti'), { childList: true, subtree: true }) })
    await page.getByRole('button', { name: 'Next corner' }).first().click()
    await word.getByText('Pit Lane Pixel on C6:').waitFor()
    expect(!(await page.evaluate(() => window.gone)), 'the words went and came back')
  } },
  // Two laps of one driver, of two days: the post says which is which; "Lap 1 was quicker than Lap 2" stood there.
  'two-days-by-their-days': { as: PHONE, walk: async ({ page, go }) => {
    await go('?social-as=velvet_vole#/analysis/new?a=s37&b=s13')
    await page.getByText(/^The lap shared \S+ \S+ was 0\.084\ss quicker than the lap shared \S+ \S+$/).first().waitFor()
  } },
  // Back on a phone closed the comparison, and not what lay over it; and closed by hand it leaves nothing behind to go back over.
  'back-closes-the-options': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=velvet_vole#/duels')
    await on('heading', 'Duels').first().waitFor()
    await page.evaluate(() => { location.hash = '#/compare/s71/s127' })
    const sheet = on('dialog', 'View and options'), at = () => page.evaluate(() => location.hash)
    await on('button', 'View and options').click()
    await sheet.waitFor()
    await page.goBack()
    await sheet.waitFor({ state: 'hidden' })
    expect((await at()).startsWith('#/compare/s71/s127'), `Back led to ${await at()}`)
    await on('button', 'View and options').click()
    await sheet.getByRole('button', { name: 'Wipe' }).click()
    await sheet.waitFor({ state: 'hidden' })
    await page.waitForTimeout(600)
    expect(await page.evaluate(() => !history.state?.sheet) && /v=wipe/.test(await at()), `closed by a choice: ${await at()}`)
    await page.goBack()
    await page.waitForFunction(() => location.hash === '#/duels')
  } },
  // What is chosen in the options stays once they close: they have an entry of their own in the history, and what was written over that one went with it.
  'options-outlast-their-sheet': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=velvet_vole#/compare/s71/s127')
    const sheet = on('dialog', 'View and options'), quarter = sheet.getByRole('button', { name: '¼×' })
    for (const leave of ['by its ground', 'by Back']) {
      await on('button', /^View and options/).click()
      await quarter.waitFor()
      if (leave === 'by its ground') await quarter.click()
      await page.waitForTimeout(900)
      if (leave === 'by Back') await page.goBack(); else await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'hidden' })
      await page.waitForTimeout(900)
      const at = await page.evaluate(() => location.hash)
      expect(/[?&]r=0?\.25/.test(at), `closed ${leave}: ${at}`)
    }
    await on('button', /^View and options/).click()
    expect(await quarter.getAttribute('aria-pressed') === 'true', 'the speed is another')
  } },
  // Pressed to be watched, it is told as it was: "C1. Level here" came in its place.
  'watched-and-told-the-same': { as: PHONE, walk: async ({ page, go }) => {
    await go('?social-as=tuck_n_roll#/compare/s16/s23')
    const head = page.locator('.ti h2'), is = async () => flat(await head.innerText())
    await page.locator('.cs-most').waitFor()
    const first = await is()
    expect(first === 'You lose most in C1 with the way to it', `it says: ${first}`)
    await page.locator('.ti').getByRole('button', { name: /^Watch C1/ }).click()
    await page.waitForTimeout(500)
    expect(await is() === first, `watched, it says: ${await is()}`)
  } },
}
