// Posting, a lap's page, comments, clubs, profiles and tracks. Loaded by ../smoke.mjs, which says how to run them.

import { demo, expect, PHONE, RECORDING, until } from '../smoke-kit.mjs'

export default {
  'post-a-win': { as: PHONE, walk: async ({ page, go, on, step }) => {
    // What is said of a lap as it is posted (WEB-332): the first, a quicker, a slower one; once, under two seconds, over at a touch, its time hidden by nothing.
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await on('group', 'Do laps begin there?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor({ state: 'attached' })
    await page.evaluate(() => {
      window.__said = []
      new MutationObserver(() => {
        const s = document.querySelector('.won-bar [role=status]')?.textContent ?? '', over = document.querySelector('.won:not(.end)')
        if (s && window.__said.at(-1) !== s) window.__said.push(s)
        if (over) window.__from ??= performance.now()
        else if (window.__from && !window.__took) window.__took = performance.now() - window.__from
      }).observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true })
    })
    const bar = on('group', 'Your new post')
    const post = async (i) => {
      await page.evaluate(() => { location.hash = '#/analyse' })
      await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).first().click()
      await on('menuitem', /^Post lap/).click()
      const sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
      await sheet.getByRole('button', { name: 'Lap', exact: true }).click()
      await sheet.getByRole('radiogroup', { name: 'Lap', exact: true }).getByRole('radio').nth(i).click()
      await page.evaluate(() => { window.__said.length = 0; delete window.__from; delete window.__took })
      await sheet.getByRole('button', { name: 'Post', exact: true }).click()
      await until(page, () => window.__from, 'the moment does not begin', null, 20_000)   // it lasts a second: looked for from outside, it had gone by on a slow machine (SRV-94)
      expect(await bar.count() === 1, 'an earlier post is still told of')
    }
    const says = async (line, praise) => {
      await until(page, () => window.__took && window.__said.length, 'the moment does not end, or says nothing')
      const { said, took, hid } = await page.evaluate(() => {
        const t = document.querySelector('article:has(.won-bar) .k-time').getBoundingClientRect(), at = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2)
        return { said: window.__said, took: window.__took, hid: !!at?.closest('.k-toasts, #nav') || t.top < 0 || t.bottom > innerHeight }
      })
      expect(said.length === 1 && said[0] === `Posted. ${line}`, `said: ${said.join(' | ')}`)
      expect(!hid, 'the time is covered')
      expect(praise === undefined || await page.locator('.mk-sparks').count() === 0, 'sparks for a lap that won nothing')
      return Math.round(took)
    }
    step('the first')
    await post(1)
    const took = await says('Your first Rental lap at Harbour Loop')
    step('a quicker one, cut short')
    await post(2)
    await page.touchscreen.tap(200, 300)
    const cut = await says('0.188 s quicker than your best here')
    expect(cut < took, `a touch does not end it: ${cut} of ${took} ms`)
    expect((await page.evaluate(() => location.hash)) === '#/', 'the touch that ended it opened the lap')
    step('a slower one')
    await post(0)
    await says('One more lap to learn from, 0.176 s off your best here', false)
    step('one tap')
    await bar.getByRole('button', { name: 'Story' }).click()
    await bar.getByRole('button', { name: 'In your story' }).waitFor()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => { const t = document.querySelector('article:has(.won-bar) .k-time').getBoundingClientRect(), b = document.querySelector('.k-toast')?.getBoundingClientRect(); return !!b && (b.top >= t.bottom || b.bottom <= t.top) }), 'the line in passing is not there, or on the time')
    await bar.getByRole('button', { name: 'Send' }).click()
    await on('dialog', 'Send').waitFor()
    return `${took} ms, cut short ${cut} ms`
  } },
  'lap-page-phone': { as: PHONE, walk: async ({ page, go, on, step }) => {
    // The lap's page in one screen (WEB-332), and all that was folded, by the keyboard.
    await go('#/lap/s1')
    const main = page.getByRole('main'), press = async (b) => { await b.focus(); await page.keyboard.press('Enter') }
    await main.getByRole('button', { name: /Each corner$/ }).waitFor()
    const at = await page.evaluate(() => { const b = (q) => document.querySelector(q).getBoundingClientRect(); return { acts: b('.lp-acts').bottom, dock: b('#nav').top, drivers: [...document.querySelectorAll('.lp-main a[href^="#/u/"]')].filter((a) => a.getClientRects().length && /Apex Otter/.test(a.textContent)).length } })
    expect(at.acts <= at.dock, `the actions end at ${at.acts}, the navigation begins at ${at.dock}`)
    expect(at.drivers === 1, `the driver ${at.drivers} times`)
    step('how much there is to read')
    // From 54 words it had grown to 116 in a day, each of them good, and what the driver had written was pushed off the screen (SRV-101). What the driver wrote is not counted.
    const n = await page.evaluate(() => { const own = document.querySelector('.lp-about > p'), w = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT); let n = 0; for (let t; (t = w.nextNode());) { const g = document.createRange(); g.selectNodeContents(t); const r = g.getBoundingClientRect(); if (t.data.trim() && !own?.contains(t) && r.width > 2 && r.height > 2 && r.bottom > 2 && r.top < document.querySelector('#nav').getBoundingClientRect().top - 2 && getComputedStyle(t.parentElement).visibility !== 'hidden') n += t.data.trim().split(/\s+/).length } return n })
    expect(n <= 70, `${n} words on the first screen`)
    expect(await page.evaluate(() => document.querySelector('.lp-about > p').getBoundingClientRect().bottom < document.querySelector('#nav').getBoundingClientRect().top), "the driver's own words are not on it")
    step('the emoji')
    expect(!(await page.locator('#lp-react').isVisible()), 'the emoji are not folded')
    await press(main.getByRole('button', { name: 'More', exact: true }))
    await press(on('dialog', 'More').getByRole('button', { name: 'React at a place on the lap' }))
    await until(page, () => !!document.activeElement?.closest('#lp-react'), 'the focus is not on the emoji that were asked for')
    step('the menu')
    await press(main.getByRole('button', { name: 'More', exact: true }))
    const menu = on('dialog', 'More')
    await menu.getByRole('link', { name: 'Learn this lap' }).waitFor()
    // Whoever goes on at once is left where they went.
    await press(menu.getByRole('button', { name: 'Put the reactions away' }))
    await press(main.getByRole('button', { name: 'More', exact: true }))
    await press(menu.getByRole('button', { name: 'React at a place on the lap' }))
    await until(page, () => !document.querySelector('dialog[open]'), 'the menu stays')
    await page.keyboard.press('Shift')
    await main.getByRole('button', { name: 'More', exact: true }).focus()
    await page.waitForTimeout(600)
    expect(await page.evaluate(() => document.activeElement?.ariaLabel === 'More'), 'the focus was taken from where one had gone on to')
    await page.keyboard.press('Enter')
    await menu.getByRole('link', { name: 'Learn this lap' }).waitFor()
    await press(menu.getByRole('button', { name: /^Beat this lap/ }))
    await menu.getByRole('button', { name: 'Goal set' }).waitFor()
    await press(menu.getByRole('button', { name: 'Mute, block or report' }))
    await page.getByRole('dialog').getByText(/Report/).first().waitFor()
    await page.keyboard.press('Escape')
    await until(page, () => !document.querySelector('dialog:modal'), 'the sheet stays')
    step('the telemetry')
    await press(main.getByRole('button', { name: 'Open the telemetry' }))
    await main.getByRole('button', { name: 'Brake', exact: true }).waitFor()
    await until(page, () => document.activeElement?.textContent === 'Show less', 'the focus is lost')
    await page.keyboard.press('Enter')
    await until(page, () => document.activeElement?.getAttribute('aria-label') === 'Open the telemetry', 'the focus is lost on the way back')
  } },
  'share-demo-to-feed': async ({ page, go, on, step }) => {
    await demo({ go, on })
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
    await on('menuitem', /^Post lap/).click()
    const words = 'A smoke lap, in no hurry', sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
    await sheet.getByRole('button', { name: 'Post', exact: true }).click()
    step('on Home')
    await page.getByRole('article').filter({ hasText: words }).waitFor()
    await page.reload()
    await page.getByRole('article').filter({ hasText: words }).waitFor()
  },
  'fair-reference': async ({ page, go, on, step }) => {
    // What a lap was driven with (WEB-283): typed on the sheet, on its page, the weight taken away again; and beside a rival's in the studio.
    await demo({ go, on })
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
    await on('menuitem', /^Post lap/).click()
    const words = 'Weighed in', sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
    step('its setup')
    await sheet.getByRole('button', { name: 'More details' }).click()
    await sheet.getByRole('button', { name: /^Kart and weight Add/ }).click()
    const panel = page.locator('.mk-panel')
    await panel.getByRole('button', { name: 'Two-stroke' }).click()
    await panel.getByRole('textbox', { name: 'Tyre age' }).fill('3')
    expect(!(await panel.getByRole('radiogroup', { name: 'Who sees your weight' }).count()), 'it is asked who sees a weight nobody typed')
    await panel.getByRole('textbox', { name: /^Weight/ }).fill('9')
    await panel.getByText('40 to 3000 kg').waitFor()
    await panel.getByRole('textbox', { name: /^Weight/ }).fill('162,5')
    expect(await panel.getByRole('radio', { name: 'Only me' }).getAttribute('aria-checked') === 'true', 'a weight does not start as mine alone')
    await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click()
    await page.getByText('Two-stroke · tyres 3 sessions · 162.5 kg (only me)').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Post', exact: true }).click()
    step('its page')
    await on('button', 'See it').click({ delay: 90 })   // as soon as it is there, with a finger's length of a press (WEB-292)
    await page.getByText('Two-stroke · tyres 3 sessions · 162.5 kg').waitFor()
    await page.getByText('only you see the weight').waitFor()
    // In a file to a friend with one more lap of the recording: the weight in neither, then in both.
    step('in a file')
    const texts = async () => page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__saved)).getFile()).text())
    for (const weight of [false, true]) {
      await page.getByRole('main').getByRole('button', { name: 'More', exact: true }).click()
      await page.getByRole('dialog').getByText('Send to a friend').click()
      if (!weight) {
        await page.getByRole('dialog').getByRole('textbox', { name: /name/i }).fill('Weighed')
        await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click()
      }
      const form = page.locator('form.save'), mine = form.getByRole('switch', { name: /My weight/ })
      await form.locator('.k-chips button').first().click()
      expect(await mine.getAttribute('aria-checked') === 'false', 'the weight goes in a file unasked')
      if (weight) await mine.click()
      await form.getByText(weight ? /your weight with the kart/ : /your other lap/).waitFor()
      await page.waitForTimeout(500)
      await form.getByRole('button', { name: /^Save file/ }).click()
      await page.getByRole('button', { name: 'Done' }).click()
      await page.getByRole('dialog', { name: 'Send to a friend' }).waitFor({ state: 'detached' })
      const text = await texts(), n = text.split('"weightKg":162.5').length - 1, laps = text.split('"kartType":"Two-stroke"').length - 1
      expect(laps === 2 && n === (weight ? 2 : 0) && !text.includes('weightFor'), `a file of ${laps} laps has ${n} weights, asked for: ${weight}`)
      await page.getByRole('dialog', { name: 'Send to a friend' }).waitFor({ state: 'detached' })   // on its way out it still takes the Escape
      await page.keyboard.press('Escape')
      await page.getByRole('dialog', { name: 'Your lap' }).waitFor({ state: 'detached' })
    }
    step('the weight taken away')
    await page.getByRole('main').getByRole('button', { name: 'More', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^Edit/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Leave it out' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByText('only you see the weight').waitFor({ state: 'detached' })
    await page.getByText('Two-stroke · tyres 3 sessions', { exact: true }).waitFor()
    // Typed once more, and off every lap at once, from Settings (WEB-292): it is nowhere in this browser then.
    step('off every lap')
    const edit = on('dialog', 'Edit lap')
    await edit.waitFor({ state: 'detached' })   // the lap's own sheet is still there under it
    await page.getByRole('dialog').getByRole('button', { name: /^Edit/ }).click()
    await edit.getByRole('textbox', { name: /^Weight/ }).fill('2999,3')   // no figure along a lap is the same
    await edit.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByText('Two-stroke · tyres 3 sessions · 2999.3 kg').waitFor()
    await edit.waitFor({ state: 'detached' })
    const kept = () => page.evaluate(async () => {
      const out = []
      for (const { name } of await indexedDB.databases()) {
        const db = await new Promise((ok) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result) })
        for (const s of db.objectStoreNames) out.push(...await new Promise((ok) => {
          const r = db.transaction(s).objectStore(s).getAll()
          r.onsuccess = () => ok(r.result.flatMap((x) => { const t = JSON.stringify(x), at = t.search(/2999\.3(?!\d)/); return at < 0 ? [] : [`${name} ${s} ${x.id}: ${t.slice(Math.max(0, at - 24), at + 8)}`] }))
        }))
        db.close()
      }
      return [...out, ...Object.keys(localStorage).filter((k) => localStorage[k].includes('2999.3'))]
    })
    expect((await kept()).length === 1, `the weight is kept in ${await kept()}`)
    await go('#/me?privacy')
    await page.getByText('On 1 lap I shared').waitFor()
    await on('button', 'Remove my weight').click()
    await page.getByRole('dialog').getByText(/already saved or sent still hold it/).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove my weight' }).click()
    await page.getByText('On no lap I shared').waitFor()
    expect(!(await kept()).length, `the weight is still kept in ${await kept()}`)
    step('in the studio')
    await go('#/compare/s156/s1')
    const both = on('group', 'What they were driven with')
    await both.waitFor()
    return (await both.innerText()).replace(/\s+/g, ' ')
  },
  /** Who writes on while the comment before is still "Posting" (a slow phone) presses Enter once: it was passed over without a word (SRV-94). Here the
   *  second Enter comes before the first is kept. */
  'comment-upon-comment': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/lap/s3')
    await on('button', /comments?$/).or(page.getByRole('main').getByRole('button', { name: /[Cc]omment/ })).first().click()
    const box = page.getByRole('combobox', { name: 'Add a comment' }).filter({ visible: true }).last(), list = page.getByRole('listitem').filter({ visible: true })
    await page.locator('.cm-form .k-av').waitFor()   // who writes is known: only so is one seen on its way
    // `then` is written, and Enter pressed on it, before `first` is kept; `on` is written on after that.
    const both = (first, then, on) => box.evaluate(async (e, { first, then, on }) => {
      const press = () => e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })), pending = () => document.querySelector('.cm-list .pending')
      const write = async (v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); await Promise.resolve() }
      await write(first)
      press()
      for (let i = 0; i < 100 && !pending(); i++) await new Promise((ok) => setTimeout(ok))
      if (!pending()) throw new Error('the first was never seen on its way')
      await write(then)
      press()
      if (on) await write(then + on)
    }, { first, then, on })
    const sent = async () => { await until(page, () => !document.querySelector('.cm-list .pending'), 'it is on its way for good'); await page.waitForTimeout(500) }
    await both('First the brakes', 'Then the throttle')
    for (const said of ['First the brakes', 'Then the throttle']) await list.filter({ hasText: said }).last().waitFor()
    await sent()
    expect((await list.filter({ hasText: 'Then the throttle' }).count()) === 1 && !(await box.inputValue()), 'it is there twice, or still in the field')
    // Who writes on has not said that it is done.
    await both('Now the line', 'And the', ' kerb, I thi')
    await list.filter({ hasText: 'Now the line' }).last().waitFor()
    await sent()
    expect(!(await list.filter({ hasText: 'And the' }).count()) && (await box.inputValue()) === 'And the kerb, I thi', `half a sentence is posted, or lost: "${await box.inputValue()}"`)
  } },
  'comment-at-a-place': async ({ page, go, on }) => {
    await go('#/lap/s1')
    await on('button', 'Comment on C3').click()
    const said = 'Later on the brakes here'
    await page.getByRole('combobox', { name: 'Add a comment' }).fill(said)
    await page.keyboard.press('Enter')
    const mine = page.getByRole('listitem').filter({ hasText: said }).last()
    await mine.getByRole('button', { name: /^Go to C3 · / }).click()
    await page.waitForTimeout(500)   // it is shown before it is written
    await page.reload()
    await page.getByRole('listitem').filter({ hasText: said }).first().waitFor()
  },
  club: async ({ page, go, on }) => {
    await go('#/club/c-six-speed?tab=more')
    await on('button', 'Join the club').click()
    await on('button', 'Pin a note').click()
    const said = 'Wait for the kart to turn'
    await page.getByRole('textbox', { name: /^Note at C/ }).fill(said)
    await on('button', /^Pin at C/).click()
    await page.getByText(said).waitFor()
    await page.reload()
    await page.getByText(said).waitFor()
    await go('#/club/c-six-speed?tab=results')
    await on('button', 'New day').click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Winter test')
    await on('button', 'Make the day').click()
    await on('heading', 'Winter test').waitFor()
    await go('#/club/c-six-speed?tab=results')
    await page.getByRole('link', { name: /^Track day: (?!Winter)/ }).first().click()
    // Which day stands first goes by the hour; one in which no corner had a quickest keeps its times folded.
    const times = page.locator('.cd-even > summary'), c2 = on('button', /^C2: everybody/)
    await times.or(c2).first().waitFor()
    if (await times.count()) await times.click()
    await c2.click()
    await on('link', 'Watch C2 in Compare').click()
    await page.waitForURL(/#\/compare\/.+p=c2/)
  },
  'profile-follow': async ({ page, go, on, step }) => {
    const driver = page.locator('main.soc').getByRole('button', { name: /^Follow(ing)?$/ })
    step('the page opened before the follow is kept')
    await go('#/u/apex_otter')   // the page's code is there: nothing holds it up
    await driver.waitFor()
    await go('#/explore')
    await on('link', 'Drivers').click()
    await on('button', 'Follow Kerb Heron').evaluate((b) => { b.click(); location.hash = '#/u/kerb_heron' })
    await driver.waitFor()
    expect(await driver.textContent() === 'Following', 'it does not know of the follow')
    step('and after')
    await go('#/explore')
    await on('link', 'Drivers').click()
    await on('button', 'Follow Lift N. Coast').click()
    await go('#/u/lift_n_coast')
    await on('button', /^Following/).waitFor()
    await go('#/u/apex_otter')
    await on('button', 'Follow').click()
    await on('button', /^Following/).waitFor()
    await go('#/following')
    await page.getByRole('article', { name: /^Apex Otter/ }).first().waitFor()
  },
  /** Explore's tabs are there before the page under them, and stay where they are when it comes (SRV-94): on a wide screen they went 31 px aside, so that a press
   *  begun on "Tracks" ended beside it and did nothing. Here each page's own files are held back until its tabs have been measured. */
  'explore-tabs-stay': { as: { serviceWorkers: 'block' }, walk: async ({ page, ctx, go }) => {
    for (const to of ['explore', 'tracks', 'records', 'explore?drivers', 'clubs', 'challenges']) {
      let release
      const held = new Promise((ok) => { release = ok })
      await ctx.route(/\/assets\/(Explore|TrackPage|Records|Clubs|Challenges)-[\w-]+\.js/, async (r) => { await held; await r.continue() })
      const where = () => page.locator('.soc-tabs a').evaluateAll((all) => all.map((a) => { const r = a.getBoundingClientRect(); return `${a.textContent} ${Math.round(r.x)},${Math.round(r.y)}` }).join(' · '))
      await page.goto('about:blank')
      const there = go(`#/${to}`)
      there.catch(() => {})   // said below, not as a rejection nobody handles
      await page.locator('main.soc > .soc-skel').waitFor()
      const before = await where()
      release()
      await there
      await page.locator('main.soc > .soc-skel').waitFor({ state: 'detached' })
      const after = await where()
      expect(before && before === after, `#/${to}: the tabs move as the page comes: ${before} -> ${after}`)
      await ctx.unrouteAll({ behavior: 'ignoreErrors' })
    }
  } },
  'track-corner-kings': async ({ page, go, on }) => {
    await go('#/explore')
    await on('link', 'Tracks').click()
    await on('link', /^Quillmere Park, /).first().press('Enter')   // the link lies over its whole row, and has no box of its own
    await on('radio', 'Corners').click()
    await on('button', 'C3: the board').click()
    await on('heading', 'C3').waitFor()
    await on('link', /^Watch both in C3/).first().click()
    await on('group', 'The laps compared').waitFor()
  },
  // On a phone the corner is a sheet, which writes the address as it closes: over that of the link that was pressed in it, when the sheet heard of the new page first.
  'track-corner-kings-phone': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('#/track/quillmere?tab=corners')
    await on('button', 'C3: the board').click()
    const sheet = on('dialog', 'C3')
    await sheet.getByRole('link', { name: /^Watch both in C3/ }).first().click()
    await on('group', 'The laps compared').waitFor()
    const at = await page.evaluate(() => location.hash)
    expect(at.startsWith('#/compare/'), `the page is Compare, the address ${at}`)
    await page.goBack()
    await page.waitForFunction(() => location.hash.startsWith('#/track/quillmere?'))
    await sheet.waitFor()
  } },
}
