// A pressed button that goes, and the key after it (SRV-105). Loaded by ../smoke.mjs, which says how to run them. What the source says of it is asked by scripts/focus_check.mjs.
import { addresses, oneHour } from '../addresses.mjs'
import { expect, RECORDING, until } from '../smoke-kit.mjs'
import { stands } from '../wait-guard.mjs'

/** In the page, before all of its own: `went`: where the focus is as soon as what had it is gone, before the browser has drawn: there a key pressed at once goes. */
const watch = () => {
  let on = null
  addEventListener('focusin', (e) => { if (e.isTrusted || e.target !== document.body) on = e.target }, true)
  const start = () => new MutationObserver(() => {
    if (!on || on.isConnected || document.activeElement !== document.body) return
    on = null
    // The last moment before the browser draws. What takes its place may be on its way still.
    requestAnimationFrame(() => { const a = document.activeElement; window.__went.push(a !== document.body ? a : document.querySelector('[aria-busy=true]') ? 'waits' : null) })
  }).observe(document.body, { childList: true, subtree: true })
  window.__went = []
  if (document.body) start(); else addEventListener('DOMContentLoaded', start)
}
const NOT = /^(Delete|Remove everything|Sign out|Choose a folder|Choose|Add (your )?video|Open a (friend's )?file|Record)/

export default {
  /** One of each kind of button on every page, by its key; not those in a sheet, nor one that is chosen or deletes (focus_check.mjs reads the source of all). By hand, `npm run smoke -- focus-in-one-step`, after work on what is pressed: on GitHub's machine it was red one time in three for what it was too early to see, and focus_check holds each pull request. Where it goes with its press, a key pressed at once is on what came, and what the page gives the focus to is no step behind. */
  'focus-in-one-step': { as: {}, hand: true, walk: async ({ page, go }) => {
    await oneHour(page)
    await page.addInitScript(watch)
    const seen = new Set(), wrong = new Set()
    let gone = 0, pressed = 0
    // All the addresses first: a duel that was declined had been the only way to one.
    const all = []
    for await (const r of addresses(page)) { all.push(r); await go(`?social-as=apex_otter${r}`) }
    for (const r of all) {
      for (let turn = 0; turn < 40; turn++) {
        // Back to the page as it is, where the last press led away or opened something.
        const away = turn && await page.evaluate((r) => (location.hash !== r ? 'gone' : document.querySelector('dialog[open], .k-sheet') ? 'sheet' : ''), r).catch(() => 'gone')
        if (!turn) await go(`?social-as=apex_otter${r}`)
        else if (away) { if (away === 'sheet') await page.keyboard.press('Escape'); await page.evaluate((r) => { if (location.hash !== r) location.hash = r }, r).catch(() => {}); if (!await page.waitForFunction((r) => location.hash === r && !document.querySelector('dialog[open]'), r, { timeout: 2000 }).then(() => stands(page, () => [document.querySelector('main h1, main h2')?.textContent, document.querySelector('main')?.innerHTML.length])).then(() => true, () => false)) { await page.goto('about:blank'); await go(`?social-as=apex_otter${r}`) } }
        if (!turn || away) { await page.waitForFunction(() => document.querySelector('main h1, main h2') && !document.querySelector('main [aria-busy=true]'), null, { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(150) }
        // Found and given the focus in one go: on a slow machine a card that was marked first was gone before it was pressed (Home draws those near the window alone).
        await page.keyboard.press('Shift')
        const next = await page.evaluate(([seen, not]) => {
          // By its look and its first word: "Compare Hopper Hex" and "Compare Pit Lane Pixel" are one.
          const kind = (e) => `${e.className.replace(/\b(on|sure|primary)\b/g, '')} ${(e.ariaLabel ?? e.textContent).trim().split(/[\s,:]/)[0].replace(/\d+/g, '#')}`.trim()
          for (const e of document.querySelectorAll('main button:not(:disabled, [role=radio], [aria-haspopup], [aria-pressed])')) {
            const k = kind(e), name = (e.ariaLabel ?? e.textContent).trim()
            if (seen.includes(k) || new RegExp(not).test(name) || !e.checkVisibility({ visibilityProperty: true }) || e.closest('[inert]')) continue
            e.focus()
            if (document.activeElement !== e) continue
            window.__went.length = 0
            return { k, name: name.slice(0, 40) }
          }
          return null
        }, [[...seen], NOT.source])
        if (!next) break
        seen.add(next.k)
        await page.keyboard.press('Enter')
        pressed++
        // Until no more goes on, and not after a fixed time: a second mover comes a step behind.
        const goes = () => { const a = document.activeElement; return [window.__went.length, location.hash, document.querySelectorAll('dialog[open]').length, `${a?.tagName} ${a?.className} ${(a?.ariaLabel ?? a?.textContent ?? '').slice(0, 60)}`] }
        if ((await stands(page, goes, undefined, { ms: 200 }).catch(() => null))?.[0]) await stands(page, goes, undefined, { ms: 200 }).catch(() => {})
        const w = await page.evaluate(() => { const say = (e) => (e === 'waits' ? 'what loads' : !e || e === document.body ? 'nothing' : `${e.tagName.toLowerCase()} "${(e.ariaLabel ?? e.textContent).trim().slice(0, 30)}"`), [first] = window.__went; return first === undefined ? null : { first: say(first), then: say(document.activeElement), same: first === document.activeElement || !!document.activeElement?.closest('dialog, aside'), there: !!first?.isConnected } }).catch(() => null)
        // Another page has its own heading, once it is there; and a sheet, or the comments beside a film, take the focus as they open, on a slow machine that of the press before.
        if (!w || await page.evaluate((r) => location.hash.split('?')[0] !== r.split('?')[0], r)) continue
        gone++
        if (w.then === 'nothing' && w.first === 'what loads') { if (!await page.waitForFunction(() => document.activeElement !== document.body, null, { timeout: 8000 }).then(() => true, () => false)) wrong.add(`${r}, "${next.name}": the focus is on nothing, also once all has loaded`) }
        else if (w.first === 'nothing' || (!w.same && w.there)) wrong.add(`${r}, "${next.name}": a key pressed at once is on ${w.first}, and the focus then goes to ${w.then}`)
      }
    }
    expect(!wrong.size, `${wrong.size}: ${[...wrong].slice(0, Number(process.env.FOCUS_MOST ?? 12)).join('\n        ')}`)
    expect(pressed > 100 && gone > 10, `only ${pressed} were pressed and ${gone} went: is it looked at any more?`)
    return `${pressed} kinds of buttons, ${gone} went as they were pressed`
  } },
  /** `close` comes half a second after a dialog is gone, as on a slow machine, and the reader has pressed Tab by then: the focus stays where they are. One of each kind of button of a lap and of an opened session, so a new dialog there is taken in by itself; of the rest focus_check.mjs reads the source. */
  'the-focus-stays-with-the-reader': { as: {}, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => addEventListener('close', (e) => {
      if (!e.isTrusted || !(e.target instanceof HTMLDialogElement)) return
      e.stopImmediatePropagation()
      setTimeout(() => { e.target.dispatchEvent(new Event('close')); window.__closed = true }, 500)
    }, true))
    const soon = (f, timeout) => page.waitForFunction(f, null, { timeout, polling: 'raf' }).then(() => true, () => false), wrong = []
    let opened = 0, told = 0
    /** With a dialog open: shut by Escape, one Tab, and then its `close`. */
    const shut = async (what) => {
      await page.waitForTimeout(250)
      await page.evaluate(() => { window.__closed = false })
      await page.keyboard.press('Escape')
      if (!await soon(() => !document.querySelector('dialog[open]'), 1500)) return false
      await page.keyboard.press('Tab')
      const was = await page.evaluateHandle(() => document.activeElement), early = !await page.evaluate(() => window.__closed)
      if (await soon(() => window.__closed, 700) && early) told++   // a sheet of the kit goes with its dialog, and says nothing any more
      await page.waitForTimeout(150)
      const now = await page.evaluate((was) => { const a = document.activeElement; return a === was || was === document.body || !was.isConnected ? null : `${a.tagName.toLowerCase()} "${(a.ariaLabel ?? a.textContent).trim().slice(0, 40)}"` }, was)
      if (now) wrong.push(`${what}: the reader has pressed Tab, and is taken back to ${now}`)
      opened++
      return true
    }
    const all = async (where, start) => {
      step(where)
      await start()
      const at = await page.evaluate(() => location.hash), seen = []
      for (let i = 0; i < 80; i++) {
        if (await page.locator('dialog[open]').count()) await shut(`${where}, what came late`)
        await page.keyboard.press('Shift')
        const next = await page.evaluate(([seen, not]) => {
          for (const e of document.querySelectorAll('main button:not(:disabled, [role=radio], [role=tab], [aria-pressed])')) {
            const name = (e.ariaLabel ?? e.textContent).trim(), k = `${e.className} ${name.split(/[\s,:]/)[0].replace(/\d+/g, '#')}`
            if (seen.includes(k) || new RegExp(not).test(name) || e.closest('[inert]') || !e.checkVisibility({ visibilityProperty: true })) continue
            e.focus()
            if (document.activeElement === e) return { k, name: name.slice(0, 40) }
          }
          return null
        }, [seen, NOT.source])
        if (!next) { if (await soon(() => document.querySelector('dialog[open]'), 1500)) continue; return }
        seen.push(next.k)
        await page.keyboard.press('Enter')
        const over = await soon(() => document.querySelector('dialog[open]'), 500)
        if ((over && !await shut(`${where}, "${next.name}"`)) || await page.evaluate((at) => location.hash !== at, at)) await start()
        else if (!over) await page.keyboard.press('Escape')
      }
    }
    await all('a lap', async () => {
      await page.goto('about:blank')
      await go('?social-as=apex_otter#/lap/s1')
      await until(page, () => document.querySelector('main h1') && !document.querySelector('main [aria-busy=true]'), 'the lap has not come')
    })
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await page.locator('main.session .debrief-btn').waitFor()
    let first = true
    await all('a session', async () => { if (!first) { await page.evaluate(() => { location.hash = '#/analyse' }); await page.keyboard.press('Escape'); await page.waitForTimeout(400) } first = false })
    step('its keys')
    await page.locator('main .head-acts button').first().focus()
    await page.keyboard.press('?')
    await page.locator('.keys-card').waitFor()
    expect(await shut('a session, its keys'), 'the card of the keys does not close')
    step('the record of a session')
    await page.evaluate(() => { location.hash = '#/library' })
    await page.locator('.lib-dots').first().click()
    await page.getByRole('button', { name: /^Session record/ }).click()
    await page.locator('.form-dialog').waitFor()
    expect(await shut('the record of a session'), 'the record of a session does not close')
    step('a kept recording, opened again')
    await page.goto('about:blank')
    await go('#/analyse')
    await page.locator('.recent-open').focus()
    await page.keyboard.press('Enter')
    await page.locator('main.session h1').waitFor()
    await page.waitForTimeout(300)   // nothing is to come: the focus on something else
    expect(await page.evaluate(() => document.activeElement?.matches('main.session h1')), `the focus is on "${await page.evaluate(() => document.activeElement?.textContent.slice(0, 40))}", not on the page's heading`)
    expect(!wrong.length, wrong.join('\n        '))
    expect(told > 4, `of ${opened} only ${told} closed after the reader had gone on: is it looked at any more?`)
    return `${opened} dialogs, ${told} told of it late`
  } },
  /** The browser's Back, and what lies over a page goes with it; the page that comes has the focus. */
  'back-takes-what-lies-over': async ({ page, go, on, step }) => {
    const back = async (what, to = 'h1') => {
      await page.waitForFunction(() => document.querySelector('dialog[open]'))
      await page.goBack()
      await until(page, () => !document.querySelector('dialog[open]'), `${what} stays over the page before`)
      await until(page, (to) => document.activeElement?.matches(to), `after ${what} the focus is not where the page has it`, to)
      await page.waitForTimeout(300)   // nothing is to come: a second hand that takes it back
      expect(await page.evaluate((to) => document.activeElement?.matches(to), to), `${what} took the focus back from the page`)
    }
    step('mute, block or report')
    await go('?social-as=apex_otter#/tracks')
    await page.locator('main a[href^="#/track/"]').first().waitFor({ state: 'attached' })
    await page.evaluate(() => { location.hash = '#/u/mika_marrow' })
    await on('heading', /Mika Marrow/).first().waitFor()
    await page.locator('main').getByRole('button', { name: /^More/ }).first().click()
    await page.getByRole('button', { name: /^Mute, block or report/ }).focus()
    await page.keyboard.press('Enter')
    await page.locator('.soc-dialog').waitFor()
    await back('"Mute, block or report"')
    for (const [what, sheet] of [[/^Mute, block or report/, '.soc-dialog'], [/^Send/, '.k-sheet']]) {
      step(`from a lap, back to its picture on Home: ${sheet}`)
      await page.goto('about:blank')
      await go('?social-as=apex_otter#/')
      const open = page.locator('.fd-post').filter({ has: page.getByRole('button', { name: /^Follow/ }) }).getByRole('button', { name: /^Open the lap: / }).first()
      for (let i = 0; i < 30 && !await open.count(); i++) { await page.evaluate(() => scrollBy({ top: innerHeight * 0.7, behavior: 'instant' })); await page.waitForTimeout(300) }
      await page.keyboard.press('Shift')
      await open.focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => /^#\/lap\//.test(location.hash))
      await until(page, () => document.activeElement?.matches('main.soc h1') && !document.querySelector('main [aria-busy=true]'), 'the lap has not come to rest')
      await page.waitForTimeout(600)   // its picture grows out of the card
      await page.locator('main').getByRole('button', { name: what }).first().focus()
      await page.keyboard.press('Enter')
      await page.locator(sheet).waitFor()
      await back(`a lap's ${sheet}`, 'main .k-media-hit, main .fd-card')
    }
    step('the record of a session')
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
    await page.evaluate(() => { location.hash = '#/tracks' })
    await page.locator('main a[href^="#/track/"]').first().waitFor({ state: 'attached' })
    await page.evaluate(() => { location.hash = '#/library' })
    await page.locator('.lib-dots').first().click()
    await page.getByRole('button', { name: /^Session record/ }).click()
    await page.locator('.form-dialog').waitFor()
    await back('the record of a session')
  },
  /** Chosen in a sheet, and what had the keys is gone, off for a moment or elsewhere in its list: they are on something all the same, and on what one would go on with. Each was on nothing for good (SRV-105);
   *  scripts/after_choice.mjs asks it of every sheet there is, by hand. */
  'the-keys-after-a-choice': { as: {}, walk: async ({ page, go, on, step }) => {
    const press = async (b) => { await b.waitFor(); await b.focus(); await page.keyboard.press('Enter') }, sheet = page.locator('dialog[open]:not(.going)')
    /** They come to it, and are there still a while later. */
    const at = async (f, why) => { await until(page, f, why, null, 6000); await page.waitForTimeout(400); expect(await page.evaluate(f), `${why}: they were taken from it again`) }   // nothing is to come: they are on it, and stay
    const compare = async () => { await page.goto('about:blank'); await go('?social-as=apex_otter#/compare/s156/s1'); await on('button', /Mika Marrow.*0:31\.749/).first().waitFor() }
    step('a sheet from a sheet, shut')
    await compare()
    await press(on('button', /Mika Marrow.*0:31\.749/).first()); await press(sheet.getByRole('button', { name: 'Replace it' }))
    await page.getByRole('dialog', { name: 'Another lap instead' }).waitFor(); await page.keyboard.press('Escape')
    await at(() => !document.querySelector('dialog[open]') && document.activeElement?.matches('button') && /0:31\.749/.test(document.activeElement.textContent), 'the second of two sheets shut: the keys are not on what opened the first')
    step('a row that goes elsewhere in its list')
    await press(on('button', 'Chart rows')); await press(sheet.getByRole('button', { name: 'Speed', exact: true }))
    await page.locator('[data-ch=speed] .cs-rows-on[aria-pressed=false]').waitFor()
    await at(() => document.activeElement?.matches('[data-ch=speed] .cs-rows-on'), 'a row put elsewhere: the keys are not on it')
    step('a lap taken out of a comparison')
    await compare()
    await press(on('button', /Mika Marrow.*0:31\.749/).first()); await press(sheet.getByRole('button', { name: 'Take it out' }))
    await at(() => !document.querySelector('dialog[open]') && !!document.activeElement?.closest('main'), 'a lap taken out: the keys are on nothing')
    step('a button that is off for a moment')
    await page.goto('about:blank'); await go('?social-as=apex_otter#/me')
    await press(on('button', 'Edit profile').first()); await press(sheet.getByRole('button', { name: 'Save' }))
    await page.waitForTimeout(1000)   // nothing is to come: it was off and is on again
    await at(() => document.activeElement && document.activeElement !== document.body, '"Save" was pressed: the keys are on nothing')
  } },
}
