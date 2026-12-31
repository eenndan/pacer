// Who was quicker, and by how much (SRV-97.6): a sentence with a name, and no sign to be read. Loaded by ../smoke.mjs, which says how to run them.
import { engine, expect, PHONE } from '../smoke-kit.mjs'
import { asked } from './review-read.mjs'

/** The number in the names of the sample's duels: they are others every half week (community/api/duels.ts withMe), and one that was written down here was gone the next. */
const half = (page) => page.evaluate(() => Math.floor((Date.now() - 9 * 3600e3) / (3.5 * 864e5)))
export default {
  // "Compare −0.146": four of four asked whose the minus is. On a card it is a sentence; near ones say that it is not sure, and a card of somebody to follow does not cut that off.
  'who-was-quicker': { as: PHONE, walk: async ({ page, go }) => {
    await go('?social-as=apex_otter#/')
    // Cards are drawn as one comes to them, and no more once one is away: those above grow meanwhile and push one that was there out again. So all of it is read in the moment the sentence is there.
    const read = () => page.evaluate(() => { const all = (q) => [...document.querySelectorAll(q)].map((e) => e.innerText), words = all('.fd-post .fd-gap'), first = words.find((t) => /\d\.\d{3}\ss quicker than /.test(t)); return first ? { first, words, buttons: all('.fd-compare') } : null })
    let got = await read()
    for (let i = 0; i < 40 && !got; i++) { await page.evaluate(() => scrollBy({ top: innerHeight * 0.8, behavior: 'instant' })); await page.waitForTimeout(500); got = await read() }
    expect(got, 'no card on Home says who was quicker')
    const { first, words, buttons } = got
    expect(buttons.length, 'no Compare beside it')
    expect(buttons.every((t) => /^(Compare|See where)$/.test(t.trim())), `beside Compare: ${buttons.join(' / ')}`)
    expect(words.every((t) => !/[−+▲▼]|level/i.test(t)), `a sign on a card: ${words.join(' / ')}`)
    await go('?social-as=apex_otter#/activity')
    const why = page.locator('.fd-person .k-meta')
    await why.first().waitFor()
    const cut = await why.evaluateAll((all) => all.filter((e) => /GPS|than you/.test(e.textContent) && e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent))
    expect(!cut.length, `cut off: ${cut.join(' / ')}`)
    return first
  } },
  // The gap in words is longer than the figure was: a review was 12 px wider than the phone in Firefox and in Safari's engine, whose letters are wider. Here narrower phones show it.
  // Until a driver's name is there the handle is, one long word: 20 px too wide where the page was slow. Of one who is gone it stays.
  'quicker-has-room': { as: { ...PHONE, viewport: { width: 360, height: 780 } }, walk: async ({ page, go }) => {
    for (const width of [360, 340, 320]) {
      await page.setViewportSize({ width, height: 780 })
      for (const at of ['#/review/rq-s8', '#/reviews', '#/duels', '#/records', '#/vs/apex_otter/mika_marrow', '#/vs/apex_otter/mika_marrow_gone', '#/activity', '#/']) {
        await go(`?social-as=apex_otter${at}`)
        await page.waitForTimeout(700)
        // As it is, and with letters a little wider, as another machine's are: a duel's two buttons had not a pixel to spare here, and were 18 px too wide on GitHub, in the hour that such a card was on top.
        // With what it is that reaches there: Home is another each day, and by the width alone it was not found again.
        for (const em of [0, 0.04]) {
          const [over, who] = await page.evaluate(([w, em]) => {
            if (em) for (const e of document.querySelectorAll('main *')) e.style.letterSpacing = `${em}em`
            const o = document.documentElement.scrollWidth - w
            return [o, o > 0 ? [...document.querySelectorAll('body *')].filter((e) => Math.abs(e.getBoundingClientRect().right + scrollX - w - o) < 2).slice(-4).map((e) => `${e.tagName}.${e.className?.baseVal ?? e.className} "${(e.innerText ?? '').replace(/\s+/g, ' ').slice(0, 60)}"`).join(' / ') : '']
          }, [width, em])
          expect(over <= 0, `${at} is ${over} px wider than a phone of ${width}${em ? ', its letters a little wider' : ''}: ${who}`)
        }
      }
    }
  } },
  // A duel that was a draw has "Start your own" beside "Compare" on Home: 18 px too wide for 320 with letters as wide as GitHub's machines have. Which card is there goes by the hour, so the row is put here by hand.
  'draw-has-room-for-both': { as: { ...PHONE, viewport: { width: 320, height: 780 } }, walk: async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/duels')
    await on('heading', 'Duels').first().waitFor()
    const over = await page.evaluate(() => {
      document.documentElement.style.setProperty('--font', 'Verdana, "DejaVu Sans"')
      const card = document.createElement('article')
      card.className = 'fd-card fd-post du-feed'
      card.innerHTML = '<div class="du-feed-acts"><a class="k-icon-btn"><svg width="24" height="24"></svg></a><a class="k-btn small">Start your own</a><a class="k-btn small"><svg width="18" height="18"></svg>Compare</a></div>'
      document.querySelector('main').append(card)
      const row = card.firstElementChild, end = row.getBoundingClientRect().right
      return getComputedStyle(row).display === 'flex' ? Math.max(...[...row.children].map((e) => e.getBoundingClientRect().right - end)) : 'not laid out: its style is not here'
    })
    expect(over <= 0.5, `its buttons go ${over} px over their row`)
  } },
  // How far ahead a record is, and whether that is sure, are up to four lines in half of 320 px less a scroll bar: the time went up into the two buttons.
  'records-have-room': { as: { ...PHONE, viewport: { width: 305, height: 780 } }, walk: async ({ page, go }) => {
    await go('?social-as=apex_otter#/records')
    await page.locator('.rcd-held').nth(3).waitFor()
    const met = await page.locator('.rcd').evaluateAll((all) => all.filter((c) => { const t = c.querySelector('.rcd-foot .k-time')?.getBoundingClientRect(), b = c.querySelector('.rcd-acts')?.getBoundingClientRect(); return t && b?.width && t.top < b.bottom - 4 }).map((c) => c.innerText.replace(/\s+/g, ' ')))
    expect(!met.length, `the time is among the buttons: ${met.join(' / ')}`)
  } },
  // Four of four coaches stopped where "C2 Level" stood under "+0.317, You ahead" at C2, did not know what "the cursor's place" is, and saw two planes to send with (SRV-97.7).
  'review-says-of-what': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/review/rq-s9')
    await page.getByText(/^Hopper Hex was 0\.205\ss quicker than Gravel Gecko\.$/).waitFor()
    await page.getByText('Gravel Gecko, against Hopper Hex, in C2 alone').waitFor()
    await page.locator('.rn-facts').first().getByText(/^0\.\d\d s slower$/).waitFor()
    expect(!(await page.getByRole('main').getByRole('button', { name: /^Send to/ }).count()), 'a second button to send with, at the top')
    // By there, and with a name: no sign beside it.
    await page.locator('input[type=range]').first().evaluate((e) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, String(Number(e.max) * 0.2)); e.dispatchEvent(new Event('input', { bubbles: true })) })
    const told = page.locator('.cmp-delta').filter({ hasText: /ahead on the lap so far/ })
    await told.waitFor()
    const says = (await told.innerText()).replace(/\s+/g, ' ')
    expect(/^0\.\d{3} s (Gravel Gecko|Hopper Hex) ahead on the lap so far$/.test(says), `on the films: ${says}`)
    await on('button', /^Move to where the film is$/).click()
    const note = page.getByRole('textbox', { name: /^Note at .*\d+ m$/ })
    // Put there it stays there: the metre was gone once the note was added, and off a corner the next one stood at "0 m" and Send was grey with no word why.
    const at = (await note.getAttribute('aria-label')).replace('Note at ', '')
    await note.fill('Look further ahead here')
    await on('button', `Add note at ${at}`).click()
    await page.locator('.rn-at').getByText(at).waitFor()
    // No corner chooses itself: "C2: work on this first" went out in a coach's name who had not said so. The only one they gave a tip for is what they said; with two of them, or none, Send asks (SRV-97.10).
    await on('button', 'Send review, 1 note').click()
    await on('alert').getByText('Where should Gravel Gecko begin? Choose a corner, then send.').waitFor()
    expect(!(await page.getByText(/work on this first”/).count()), 'a corner chose itself')
    // Another corner, chosen under the films: the note goes there, and the films say what it comes to before they run.
    await on('button', 'C9').first().click()
    await page.getByRole('textbox', { name: 'Note at C9' }).waitFor()
    await page.locator('.cmp-delta').getByText(/^Hopper Hex quicker in C9$/).waitFor()
    await page.getByRole('textbox', { name: 'Note at C9' }).fill('In turn 2 you brake too early')
    await on('button', 'You write of C2: put it there').click()
    await on('button', 'Add note at C2').click()
    await page.getByText('Gravel Gecko reads “C2: work on this first” above your notes, where your tip is.').waitFor()
    await on('button', 'More').click()
    await on('dialog', 'Gravel Gecko’s request').getByRole('button', { name: /^Send this request to somebody/ }).click()
    await page.getByRole('dialog', { name: /^Send/ }).waitFor()
    return says
  } },
  // "You +0.48" on the map of a duel that is led by 0.693: a plus for who leads. On the way it is so far, and at the end the lead itself.
  'duel-says-one-lead': { as: { ...PHONE, reducedMotion: 'reduce' }, walk: async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/duels')
    await go(`?social-as=apex_otter#/duel/dm-${await half(page)}-won`)
    const gap = page.locator('.du-gap'), top = (await page.locator('.du-lead strong').innerText()).match(/\d\.\d{3}/)[0], at = (share) => on('slider', 'Moment of the lap').evaluate((e, s) => { e.value = String(1000 * s); e.dispatchEvent(new Event('input', { bubbles: true })) }, share)
    await gap.waitFor()
    await at(1)
    await gap.getByText(new RegExp(`^You ${top}\\ss quicker$`)).waitFor()
    const seen = []
    for (const s of [0.2, 0.4, 0.6, 0.8]) { await at(s); seen.push(await gap.innerText()) }
    expect(seen.every((t) => /^(Level so far|.+ \d+\.\d\d\ss ahead so far)$/.test(t)), `on the way: ${seen.join(' / ')}`)
    // A corner played alone comes to what the row above says of it. It stands at the end by itself now: a corner that is chosen then is played all the same.
    const c = page.locator('.du-strip-row button:not(.level)').first(), by = await c.locator('small').innerText()
    await c.click()
    await page.locator('.du-cut').getByText(`${by} s`).waitFor()
    // The map goes to the corner's start a moment after its words are there: put to the end before that, it went back (WebKit).
    await page.waitForFunction(() => Number(document.querySelector('.du-race input[type=range]').value) < 500)
    await at(1)
    await gap.getByText(new RegExp(`${by.replace('.', '\\.')}\\ss quicker in C\\d+$`)).waitFor().catch(async () => { throw new Error(`the row says ${by}, the map ${await gap.innerText()}`) })
    return seen.join(' / ')
  } },
  // Four times the size on a phone: both pages were wider than it, a name went under the other half and the figure over the map was cut off.
  'review-and-duel-large': { as: PHONE, walk: async ({ page, ctx, go }) => {
    if (engine !== 'chrome') return 'only Chrome lets a walk set the default size'
    await asked(page, go)
    const cdp = await ctx.newCDPSession(page)
    const now = await half(page)
    for (const standard of [32, 64]) for (const width of [320, 390]) {
      await cdp.send('Page.setFontSizes', { fontSizes: { standard } }); await page.setViewportSize({ width, height: 844 })
      for (const at of ['#/review/rq-own', '#/review/rq-s9', '#/review/rq-s27', `#/duel/dm-${now}-won`, `#/duel/dm-${now}-ask`]) {
        await page.goto('about:blank'); await go(`?social-as=apex_otter${at}`)
        await page.locator(at.includes('duel') ? '.du-gap' : '.rs-player').waitFor(); await page.waitForTimeout(400)
        // At the end of the lap the map says most.
        if (at.includes('duel')) await page.getByRole('slider', { name: 'Moment of the lap' }).evaluate((e) => { e.value = '1000'; e.dispatchEvent(new Event('input', { bubbles: true })) })
        // GitHub's letters are a sixth wider than those here: both are looked at, and what sticks out is named.
        for (const font of ['its own font', 'a wide font']) {
          if (font === 'a wide font') { await page.evaluate(() => document.documentElement.style.setProperty('--font', 'Verdana, "DejaVu Sans"')); await page.waitForTimeout(300) }
          const { over, out } = await page.evaluate((w) => {
            const slides = (e) => { for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) if (getComputedStyle(q).overflowX !== 'visible') return true; return false }, out = []
            for (const e of document.querySelectorAll('main *')) {
              const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()), told = e.matches('.du-gap, .du-lead strong, .du-name, .du-race-map, .du-race-map canvas')   // these lie in a box that cuts
              if (!e.checkVisibility() || (slides(e) && !told)) continue
              const r = document.createRange(); r.selectNodeContents(e)
              const b = (words ? r : e).getBoundingClientRect()
              if (b.width && (b.right > w + 1 || b.left < -1)) out.push(`${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} "${e.textContent.trim().slice(0, 30)}" from ${Math.round(b.left)} to ${Math.round(b.right)}`)
            }
            return { over: document.documentElement.scrollWidth - w, out }
          }, width)
          expect(over <= 0 && !out.length, `${at} at ${width} px, letters of ${standard}, ${font}: ${over} px too wide: ${out.slice(-6).join(' / ')}`)
        }
      }
    }
  } },
}
