// Whole tasks with the keys alone, as somebody goes about them who hears the page (SRV-105): where the focus is after each step, and what is said. Loaded by ../smoke.mjs.
import { expect, until } from '../smoke-kit.mjs'
import { aDay, postFor } from './sight.mjs'

/** All that is said aloud from now on, in window.__said. */
const listens = (page) => page.addInitScript(() => {
  window.__said = []
  new MutationObserver((all) => { for (const m of all) { const at = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest('[role=status], [role=alert], [aria-live=polite]'), t = at?.textContent.trim(); if (t) window.__said.push(t) } }).observe(document, { subtree: true, childList: true, characterData: true })
})
const says = (page, line) => until(page, (line) => window.__said.some((t) => t.includes(line)), `"${line}" is not said`, line, 8000)
const has = (page, what, why) => until(page, (what) => (document.activeElement?.ariaLabel ?? document.activeElement?.textContent ?? '').trim().startsWith(what) && document.activeElement !== document.body, why, what, 8000).catch(async (e) => { throw new Error(`${e.message}; it is on ${await page.evaluate(() => { const a = document.activeElement; return `${a.tagName}.${a.className} "${(a.ariaLabel ?? a.textContent).trim().slice(0, 40)}"` })}`) })
/** As a key does it: the focus is seen, and Enter. */
const enter = async (page, b) => {
  await b.click({ trial: true })   // there, still, and not off: a sheet's button is until what it asks for has come
  await page.keyboard.press('Shift')
  await b.focus()
  await page.keyboard.press('Enter')
}

export default {
  // With a mouse nothing says that a row goes on: the fourth card was cut through, in a window half empty (SRV-101, docs/walks/2026-12-29-desk.md).
  'drivers-to-follow-whole': async ({ page, go }) => {
    await go('?social-as=apex_otter#/activity')
    const row = page.locator('.ac-near .fd-people')
    await row.waitFor()
    const cut = await row.evaluate((ul) => { const u = ul.closest('.ac').getBoundingClientRect(); return [...ul.children].filter((c) => { const r = c.getBoundingClientRect(); return r.width && (r.right > u.right + 1 || r.left < u.left - 1) }).map((c) => c.innerText.split('\n')[0]) })
    expect(!cut.length, `cut off: ${cut}`)
  },
  // The keys of Compare on a lap's page: Space scrolled it away and the arrows did nothing (SRV-101, docs/walks/2026-12-29-desk.md).
  'lap-by-keys': async ({ page, go, step }) => {
    await go('?social-as=apex_otter#/lap/s1')
    await page.locator('#corners .dr-go').first().waitFor()
    const up = () => page.evaluate(() => scrollY)
    /** Where the page is once it stands: the same for a quarter of a second. */
    const rests = () => page.evaluate(async () => { for (let y = scrollY, since = performance.now(); performance.now() - since < 250;) { await new Promise((ok) => setTimeout(ok, 30)); if (scrollY !== y) { y = scrollY; since = performance.now() } } return scrollY })
    await until(page, () => document.querySelector('.ls.playing'), 'the lap does not play', null, 8000)
    await page.keyboard.press('Space')
    await until(page, () => !document.querySelector('.ls.playing'), 'Space does not stop it', null, 3000)
    step('further down Space is the page’s own')
    await page.locator('#telemetry').evaluate((e) => { e.scrollIntoView() })
    const y = await rests()
    await page.keyboard.press('Space')
    // Chrome glides there, and on a slow machine it begins after a second: one look after 0.7 s was red nine times of ten.
    await until(page, (y) => scrollY > y || scrollY + innerHeight > document.documentElement.scrollHeight - 4, `it stayed at ${y}`, y)
    await rests()   // from the middle of its way it would glide on
    await page.evaluate(() => scrollTo(0, 0))
    step('a second on, and back')
    const clock = async () => { const [, m, s] = /(\d+):(\d+\.\d+)/.exec(await page.locator('.ls-bar input[type=range]').getAttribute('aria-valuetext')); return m * 60 + Number(s) }, was = await clock()
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight')
    for (let i = 0; i < 100 && await clock() - was < 1.88; i++) await page.waitForTimeout(50)
    await page.waitForTimeout(400)   // nothing is to come: the lap does not play on from there, and the page does not move
    const on2 = await clock()
    expect(Math.abs(on2 - was - 2) < 0.12 && await up() === 0, `two seconds on: from ${was} to ${on2}, the page at ${await up()}`)
    step('corner by corner')
    await page.keyboard.press('Shift+ArrowDown')
    await page.locator('.ls-chip.on').waitFor({ timeout: 3000 })
    const one = await page.locator('.ls-chip.on').innerText()
    await page.keyboard.press('Shift+ArrowDown')
    await until(page, (t) => document.querySelector('.ls-chip.on')?.innerText !== t, 'the next corner does not come', one, 3000)
    step('after a press on the time bar too')
    await page.locator('.ls-bar input[type=range]').click()
    await page.keyboard.press('3'); await page.locator('.ls-chip.on', { hasText: 'C3' }).waitFor({ timeout: 3000 })
    step('Space stops the film, and does not press what was pressed last')
    await page.keyboard.press('0'); await page.locator('.ls-chip.on').waitFor({ state: 'detached', timeout: 3000 })
    await page.locator('#corners .dr-go').nth(1).click()
    await until(page, () => document.querySelector('.ls.playing'), 'the corner does not play', null, 3000)
    await page.evaluate(() => scrollTo(0, 0)); await page.keyboard.press('Space')
    await until(page, () => !document.querySelector('.ls.playing'), 'Space does not stop the corner', null, 3000)
    await page.locator('.ls-chip.on', { hasText: 'C2' }).waitFor({ timeout: 3000 })
    await page.keyboard.press('0'); await page.locator('.ls-chip.on').waitFor({ state: 'detached', timeout: 3000 })
    step('in a field they are letters')
    const field = page.getByRole('combobox', { name: 'Add a comment' }).or(page.getByRole('textbox', { name: 'Add a comment' })).first()
    await page.getByRole('radio', { name: /comments?$/ }).click()   // beside the corners, in a computer's window (SRV-103)
    await field.click(); await page.keyboard.type('In 3 it slid')
    expect(await field.inputValue() === 'In 3 it slid' && !(await page.locator('.ls-chip.on').count()), `the field has ${await field.inputValue()}`)
  },
  'duel-by-keys': async ({ page, go, on, step }) => {
    await listens(page)
    await go('?social-as=apex_otter#/duels')
    await enter(page, on('radio', /^Asked/))
    step('declined')
    await enter(page, on('button', 'Decline').first())
    await says(page, 'Declined')
    step('a new one: each choice is one stop, and the arrows go in it')
    await enter(page, on('button', /^(New duel|Challenge somebody)$/).first())
    await enter(page, on('dialog', 'New duel').locator('.du-people button').first())
    const where = on('radiogroup', 'Track and class').getByRole('radio')
    await where.nth(1).waitFor()
    await page.keyboard.press('Shift')
    await where.first().focus()
    await page.keyboard.press('ArrowRight')
    expect(await where.nth(1).evaluate((r) => r === document.activeElement && r.ariaChecked === 'true'), 'the arrow does not take the next track')
    await page.keyboard.press('Alt+ArrowUp')
    expect(await where.nth(1).evaluate((r) => r === document.activeElement), 'Alt and an arrow is the browser\'s, and took another track')
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement.closest('[role=radiogroup]')?.ariaLabel) === 'How it is won', 'Tab stays among the tracks')
    await page.keyboard.press('Shift+Tab')
    expect(await where.nth(1).evaluate((r) => r === document.activeElement), 'Tab back does not come to the chosen track')
    step('sent: its page has the focus')
    await enter(page, on('button', /^Challenge /).last())
    await until(page, () => location.hash.startsWith('#/duel/') && !document.querySelector('dialog') && document.activeElement?.matches('main h1'), 'after the sheet closed the focus is not on the heading of the duel', undefined, 8000)
  },
  // As WebKit has it, where those that capture are called first: a sheet that did ended before its page turned, and the focus went to the way back.
  'duel-sent-by-phase': { as: { serviceWorkers: 'block' } /* the page's file is not there yet: that decides it */, walk: async ({ page, go, on }) => {
    await page.route(/\/DuelPage[^/]*\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 300)); await r.continue() })
    await page.addInitScript(() => {
      const all = [], add = window.addEventListener, off = window.removeEventListener, by = (o) => o === true || !!o?.capture
      window.addEventListener = function (t, f, o) { if (t !== 'hashchange') return add.call(this, t, f, o); if (!all.some((x) => x.f === f && x.first === by(o))) all.push({ f, first: by(o) }) }
      window.removeEventListener = function (t, f, o) { if (t !== 'hashchange') return off.call(this, t, f, o); const i = all.findIndex((x) => x.f === f && x.first === by(o)); if (i >= 0) all.splice(i, 1) }
      add.call(window, 'hashchange', async (e) => { const now = [...all]; for (const first of [true, false]) for (const x of now) if (x.first === first && all.includes(x)) { typeof x.f === 'function' ? x.f.call(window, e) : x.f.handleEvent(e); await null } })
    })
    await go('?social-as=apex_otter#/duels')
    const key = async (b) => { await page.keyboard.press('Shift'); await b.focus(); await page.keyboard.press('Enter') }, tracks = on('radiogroup', 'Track and class').getByRole('radio')
    await key(on('button', 'New duel').first())
    await key(on('dialog', 'New duel').locator('.du-people button').first())
    await tracks.nth(1).waitFor()
    await page.keyboard.press('Shift')
    await tracks.first().focus()
    await page.keyboard.press('ArrowRight')
    const send = on('button', /^Challenge /).last()
    await send.click({ trial: true })
    // A slow machine: a fifth of a second to a frame. The rule that keeps one's place looks by the clock, the page's heading by the frame.
    await page.evaluate(() => { const was = window.requestAnimationFrame; window.requestAnimationFrame = (f) => was(() => setTimeout(() => f(performance.now()), 200)) })
    await key(send)
    await until(page, () => location.hash.startsWith('#/duel/') && !document.querySelector('dialog') && document.activeElement?.matches('main h1'), 'the focus is not on the heading of the duel', undefined, 8000)
  } },
  'day-by-keys': async ({ page, go, on, step }) => {
    await listens(page)
    await go('?social-as=apex_otter#/days')
    await enter(page, page.locator('.dy-card a').first())
    await enter(page, on('button', /^(Make it a day|Save this day)$/))
    const field = on('textbox', 'Say something')
    await field.waitFor()
    step('a word, sent with its button')
    await field.focus()
    await page.keyboard.type('Dry until noon')
    await page.keyboard.press('Tab')
    await has(page, 'Send', 'Tab does not come to Send')
    await page.keyboard.press('Enter')
    await says(page, 'Sent')
    await has(page, 'Say something', 'after a word was sent the focus is not in its field')
    step('taken back')
    await enter(page, on('button', 'Take this back'))
    await says(page, 'Taken back')
  },
  'board-by-keys': async ({ page, go, on }) => {
    await listens(page)
    await go('#/track/quillmere')
    await enter(page, on('button', 'Rental').first())
    await says(page, 'Rental: ')
    await has(page, 'Rental', 'the focus left the filter')
    // As many as before may be left: it is said all the same, for the line says of what.
    await enter(page, on('button', 'This year'))
    await says(page, 'Rental, this year: ')
    await enter(page, on('tab', 'Corners').or(on('radio', 'Corners')))
    // Early in a year nobody has driven in it yet, and that is said instead (1 January 2027).
    await until(page, () => !!document.querySelector('.kg-list') || /No corners to hold here/.test(document.querySelector('main').innerText), 'the corners are not there')
    // Of the corners alone: the leaderboard has said "Rental: " before them.
    await page.evaluate(() => { window.__said = [] })
    await enter(page, on('button', 'This year'))
    await until(page, () => window.__said.some((t) => /^Rental: \d+ corners?/.test(t)), 'the corners do not say what is left', null, 8000)
  },
  // What came in with SRV-103 and 104: a comparison one was sent, and one's own day.
  'sent-by-keys': { as: { viewport: { width: 390, height: 844 } }, walk: async ({ page, go, on, step }) => {
    await listens(page)
    const at = await postFor(page, go, on, 'mika_marrow', 'a=s1&b=s156&atM=174&toM=232&standsM=200')
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/activity')
    await page.locator('main h1').first().waitFor()
    await page.evaluate((to) => { location.hash = to }, at)
    await has(page, 'Be done with the brakes', 'the focus is not on what to do')
    step('another corner')
    await enter(page, on('group', 'Corners').getByRole('button', { name: /^C4/ }))
    await says(page, 'You are 0.17 s quicker here')
    step('asked')
    await on('textbox', 'Ask Mika about C4').focus()
    await page.keyboard.type('And here?')
    await enter(page, on('button', 'Send'))
    await says(page, 'Sent to Mika')
    await has(page, 'Ask Mika about C4', 'after a question was sent the focus is not in its field')
  } },
  'review-by-keys': { as: { viewport: { width: 390, height: 844 } }, walk: async ({ page, go, on, step }) => {
    await listens(page)
    await go('?social-as=chicane_moth#/review/rq-s9')
    const note = page.getByRole('textbox', { name: /^Note at/ })
    for (const [text, then] of [['Brake later', '1 note'], ['And off sooner', '2 notes']]) {
      step(text)
      await note.focus()
      await page.keyboard.type(text)
      await enter(page, on('button', /^Add note/))
      await says(page, `: ${then}`)
      await has(page, 'Note at', 'after a note was added the focus is not where the next is written')
    }
    step('taken out')
    await enter(page, on('button', /^Take the note out/).last())
    await says(page, 'Taken out: 1 note left')
    step('asked where to begin')
    await enter(page, on('button', /^Send review/))
    await on('alert').getByText('Choose a corner, then send.').waitFor()
    await until(page, () => document.activeElement?.getAttribute('role') === 'radio', 'asked where to begin, the focus is not on the corners')
    await page.keyboard.press('Enter')
    step('sent')
    await enter(page, on('button', /^Send review/))
    await on('button', 'Delete your review').waitFor()
    await says(page, 'Sent to ')
    await until(page, () => document.activeElement !== document.body && (document.activeElement?.ariaLabel || document.activeElement?.textContent.trim()), 'after the review was sent the focus is on nothing that says its name')
  } },
  /** On a wide window the end of the form stands still at its foot: what has the focus is never under it (SRV-105: a note was taken out unseen). */
  'review-in-sight': { as: { viewport: { width: 1280, height: 800 } }, walk: async ({ page, go, on, step }) => {
    await go('?social-as=chicane_moth#/review/rq-s9')
    const note = page.getByRole('textbox', { name: /^Note at/ }), wrong = []
    await enter(page, on('button', 'All corners'))
    for (const text of ['Brake later', 'And off sooner']) {
      await note.focus()
      await page.keyboard.type(text)
      await enter(page, on('button', /^Add note/))
      await until(page, () => /^Note at/.test(document.activeElement?.ariaLabel) && !document.activeElement.value, 'the note is not added')
      step('the field again')
      for (const key of [null, ...Array(10).fill('Tab'), 'End', ...Array(10).fill('Shift+Tab')]) {
        // The last stop of the page, and from there back: Tab leaves it for the browser's own.
        if (key === 'End') { await page.locator('.rw :is(button, input, textarea):not(:disabled)').last().focus(); continue }
        if (key) await page.keyboard.press(key)
        // Once it has come to rest: WebKit scrolls to what has the focus after it has it. A second is not what somebody waits for a ring.
        const hidden = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => { const e = document.activeElement, r = e.getBoundingClientRect(), o = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); done(e === document.body ? 'nothing' : (o && (e.contains(o) || o.contains(e))) ? '' : `"${(e.ariaLabel ?? e.textContent).trim().slice(0, 40)}" at ${[r.x, r.y, r.width, r.height].map(Math.round)}, under ${o?.tagName}.${o?.className}`) })))
        let under = await hidden()
        for (let i = 0; i < 9 && under && under !== 'nothing'; i++) { await page.waitForTimeout(100); under = await hidden() }
        if (under === 'nothing') { const last = await page.evaluate(() => window.__last?.isConnected && window.__last === [...document.querySelectorAll('main :is(button, input, select, textarea, a[href]):not(:disabled)')].filter((e) => e.checkVisibility() && e.tabIndex >= 0).at(-1)); if (last) continue }
        await page.evaluate(() => { window.__last = document.activeElement })
        if (under) wrong.push(`${key ?? 'after the note was added'}: the focus is out of sight, on ${under}`)
      }
    }
    expect(!wrong.length, [...new Set(wrong)].join('\n        '))
  } },
  'my-day-by-keys': { as: { viewport: { width: 390, height: 844 } }, walk: async ({ page, go, on, step }) => {
    await listens(page)
    const day = await aDay(page, go, on)
    await page.goto('about:blank')
    await go(day)
    await until(page, () => document.activeElement?.matches('main h1'), 'the focus is not on the day')
    expect(await page.locator('.md-run').evaluateAll((all) => all.length === 2 && all.every((e) => /–/.test(e.textContent) || /, usual lap /.test(e.ariaLabel))), 'a run does not say its usual lap')
    await enter(page, on('button', /Say who drove/))
    step('left out')
    await enter(page, on('button', /^Not mine: the run at/).first())
    await says(page, 'left out: this page is of 1 run now')
    step('put back')
    await enter(page, on('button', /put back$/))
    await says(page, 'put back: this page is of 2 runs now')
    await has(page, 'Done', 'the focus is not where runs are left out')
  } },
  'club-by-keys': async ({ page, go, on, step }) => {
    await listens(page)
    await go('?social-as=apex_otter#/club/new')
    await on('textbox').first().focus()
    await page.keyboard.type('Sunday lot')
    await enter(page, on('button', 'Make the club'))
    await until(page, () => document.activeElement?.matches('main h1') && document.activeElement.textContent.includes('Sunday lot'), 'the focus is not on the name of the new club')
    await enter(page, on('radio', 'Laps'))   // the corners are under it (SRV-101)
    for (const [open, then, line] of [['Choose the corner', on('button', 'Use this corner'), ' this week'], ['Change the cover', on('dialog', 'Cover').getByRole('button', { name: 'Corrie Pass' }), 'Cover changed']]) {
      step(open)
      if (open === 'Change the cover') await enter(page, on('button', /^More about/))
      await enter(page, on('button', open))
      await enter(page, then)
      await says(page, line)
      await has(page, open === 'Change the cover' ? 'More about Sunday lot' : open, `after "${open}" the focus is not where it was`)
    }
  },
  // Pressed with a mouse, gone on with by the keys: what opened the sheet is gone when it closes, for the club has a corner by then and its button stands elsewhere. The focus was on
  // nothing, and the next Tab began at the top of the page: only who had come to the button by a key was known. Here the sheet closes late, so that it is so each time.
  'sheet-by-mouse-then-keys': async ({ page, go, on, step }) => {
    await page.addInitScript(() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, ms === 190 ? 1500 : ms, ...a) })
    await go('?social-as=apex_otter#/club/new')
    await on('textbox').first().focus()
    await page.keyboard.type('Sunday lot')
    await enter(page, on('button', 'Make the club'))
    const use = on('button', 'Use this corner'), open = async () => { await on('radio', 'Laps').click(); await on('button', 'Choose the corner').click(); await use.click({ trial: true }) }, gone = () => page.locator('dialog').waitFor({ state: 'detached' })
    const tab = async () => { for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); if (await use.evaluate((b) => b === document.activeElement)) return } throw new Error('Tab does not come to "Use this corner"') }
    const club = page.url()
    step('by the keys, after a press on the title of the sheet too')
    await open()
    await tab()
    await on('dialog', "This week's corner").getByRole('heading').click()
    await tab()
    await page.keyboard.press('Enter')
    await gone()
    await has(page, 'Choose the corner', 'after a sheet whose button is gone the focus is not at its place')
    step('by the mouse alone: nobody is moved')
    await go(club.slice(club.indexOf('?')).replace(/#.*/, '#/club/new'))
    await on('textbox').first().fill('Monday lot')
    await on('button', 'Make the club').click()
    await open()
    await use.click()
    await gone()
    await page.waitForTimeout(1000)
    expect(await page.evaluate(() => document.activeElement === document.body), 'a mouse alone, and the focus was put somewhere')
    step('a finger in a field that goes: nobody is moved')
    await page.evaluate(() => { const f = document.createElement('input'), next = document.createElement('button'); f.ariaLabel = 'Goes'; next.textContent = 'Next to it'; document.querySelector('main').prepend(f, next) })
    await on('textbox', 'Goes').click()
    await page.keyboard.type('a')
    await on('textbox', 'Goes').evaluate((f) => f.remove())
    await page.waitForTimeout(500)
    expect(await page.evaluate(() => document.activeElement === document.body), 'a field pressed by hand went, and the focus was put elsewhere')
    step('and by the keys the next has it')
    await page.evaluate(() => { const f = document.createElement('input'); f.ariaLabel = 'Goes'; document.querySelector('main').prepend(f) })
    await page.keyboard.press('Tab')
    await on('textbox', 'Goes').focus()
    await on('textbox', 'Goes').evaluate((f) => f.remove())
    await has(page, 'Next to it', 'a field gone from under the keys left the focus on nothing')
  },
}
