// A pressed button that goes, and the key after it (SRV-105). Loaded by ../smoke.mjs, which says how to run them. What the source says of it is asked by scripts/focus_check.mjs.
import { addresses, oneHour } from '../addresses.mjs'
import { expect, RECORDING, until } from '../smoke-kit.mjs'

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
    for await (const r of addresses(page)) {
      for (let turn = 0; turn < 40; turn++) {
        // Back to the page as it is, where the last press led away or opened something.
        const away = turn && await page.evaluate((r) => (location.hash !== r ? 'gone' : document.querySelector('dialog[open], .k-sheet') ? 'sheet' : ''), r).catch(() => 'gone')
        if (!turn) await go(`?social-as=apex_otter${r}`)
        else if (away) { if (away === 'sheet') await page.keyboard.press('Escape'); await page.evaluate((r) => { if (location.hash !== r) location.hash = r }, r).catch(() => {}); await page.waitForTimeout(250); if (await page.evaluate(() => !!document.querySelector('dialog[open]')).catch(() => true)) { await page.goto('about:blank'); await go(`?social-as=apex_otter${r}`) } }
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
        // The links of it are read next (addresses.mjs), as it was before anything was pressed: a duel that was declined was the only way to one. The pages that lead to such.
        if (!next) { if (turn && /^#\/(duels|days|challenges|clubs?)\b/.test(r)) { await page.goto('about:blank'); await go(`?social-as=apex_otter${r}`); await page.waitForTimeout(300) } break }
        seen.add(next.k)
        await page.keyboard.press('Enter')
        pressed++
        await page.waitForTimeout(200)
        if (await page.evaluate(() => window.__went.length).catch(() => 0)) await page.waitForTimeout(150)   // a second mover comes a step behind
        const w = await page.evaluate(() => { const say = (e) => (e === 'waits' ? 'what loads' : !e || e === document.body ? 'nothing' : `${e.tagName.toLowerCase()} "${(e.ariaLabel ?? e.textContent).trim().slice(0, 30)}"`), [first] = window.__went; return first === undefined ? null : { first: say(first), then: say(document.activeElement), same: first === document.activeElement || !!document.activeElement?.closest('dialog, aside'), there: !!first?.isConnected } }).catch(() => null)
        // Another page has its own heading, once it is there; and a sheet, or the comments beside a film, take the focus as they open, on a slow machine that of the press before.
        if (!w || await page.evaluate((r) => location.hash.split('?')[0] !== r.split('?')[0], r)) continue
        gone++
        if (w.then === 'nothing' && w.first === 'what loads') { await page.waitForTimeout(2300); if (await page.evaluate(() => document.activeElement === document.body)) wrong.add(`${r}, "${next.name}": the focus is on nothing, also once all has loaded`) }
        else if (w.first === 'nothing' || (!w.same && w.there)) wrong.add(`${r}, "${next.name}": a key pressed at once is on ${w.first}, and the focus then goes to ${w.then}`)
      }
    }
    expect(!wrong.size, `${wrong.size}: ${[...wrong].slice(0, Number(process.env.FOCUS_MOST ?? 12)).join('\n        ')}`)
    expect(pressed > 100 && gone > 10, `only ${pressed} were pressed and ${gone} went: is it looked at any more?`)
    return `${pressed} kinds of buttons, ${gone} went as they were pressed`
  } },
  /** The browser's Back, and what lies over a page goes with it; the page that comes has the focus. */
  'back-takes-what-lies-over': async ({ page, go, on, step }) => {
    const back = async (what, to = 'h1') => {
      await page.waitForFunction(() => document.querySelector('dialog[open]'))
      await page.goBack()
      await until(page, () => !document.querySelector('dialog[open]'), `${what} stays over the page before`)
      await until(page, (to) => document.activeElement?.matches(to), `after ${what} the focus is not where the page has it`, to)
      await page.waitForTimeout(300)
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
}
