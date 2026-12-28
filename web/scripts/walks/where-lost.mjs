// "Where do I lose it?" (SRV-104.26): eight of twelve asked it of Compare, and read "Nothing for you to try. No corner stands out". Loaded by ../smoke.mjs, which says how to run them.
import { expect, PHONE } from '../smoke-kit.mjs'

const flat = (t) => t.replace(/\s+/g, ' ').trim()

export default {
  // Two laps of one's own, by where the time is: in several corners together, in a third, in one place too small to be sure of; and which of the two is meant.
  'where-it-is-lost': { as: PHONE, walk: async ({ page, go, step }) => {
    const seen = []
    for (const [pair, head, says] of [['s71/s127', 'You lose most from C1 to C3', '0.27 of the 0.44 s against your other lap. The rest is a little everywhere.'], ['s77/s127', 'You lose most in the last third', '0.27 of the 0.59 s against your other lap. No one corner stands out.'], ['s13/s37', 'You may lose it in C6', '0.08 s against your other lap. 0.08 s shows there, where GPS is sure only from 0.15 s.']]) {
      step(pair)
      await page.goto('about:blank')
      await go(`?social-as=velvet_vole#/compare/${pair}`)
      await page.locator('.ti h2').waitFor()
      const [h, p] = [flat(await page.locator('.ti h2').innerText()), flat(await page.locator('.ti p').innerText())]
      expect(h === head && p === says, `${pair}: ${h} | ${p}`)
      // The quicker one is "your other lap", with its day as in the row over it; the line on the film is of the slower: it was called the other one too.
      const first = flat(await page.locator('.cs-first b').innerText())
      expect(/^Your other lap \(.+\) was 0\.\d{3} s quicker$/.test(first), `first: ${first}`)
      if (pair !== 's13/s37') { await page.locator('.cs-most').waitFor(); const on = flat(await page.locator('.cs-most > span').innerText()); expect(/^You lose most in /.test(on), `on the film: ${on}`) }
      seen.push(h)
    }
    return seen.join('; ')
  } },
  // SRV-101: over the films stood "You lose most in Line – C1" and under them "in the middle third"; whoever was ahead and asked where the other is quicker read "Nothing for you to try".
  'one-answer-where': { as: PHONE, walk: async ({ page, go, step }) => {
    const seen = {}
    for (const pair of ['s127/s71', 's77/s127', 's71/s127', 's127/s77', 's13/s37', 's37/s13']) {
      step(pair)
      await page.goto('about:blank')
      await go(`?social-as=velvet_vole#/compare/${pair}`)
      const head = page.locator('.ti h2')
      await head.waitFor()
      await page.waitForTimeout(3200)   // so long the films wait for what is usual
      const h = flat(await head.innerText()), film = page.locator('.cs-most > span'), on = await film.count() ? flat(await film.innerText()) : ''
      expect(!/^Nothing/.test(h), `${pair}: ${h}`)
      const place = /lose most (.+)$/.exec(h)?.[1]
      if (/lose/.test(h) && on) expect(!!place && on.toLowerCase().includes(place.replace(/ together$/, '').split(' ').pop().toLowerCase()), `${pair}: under the films "${h}", over them "${on}"`)
      expect((await head.boundingBox()).y < 660, 'the answer is not on the first screen')
      seen[h] = 1
    }
    return Object.keys(seen).join('; ')
  } },
  // "What to try is told for corners" stood at the place a pupil lost the most in, a straight (SRV-101).
  'what-differs-on-a-straight': { as: PHONE, walk: async ({ page, go }) => {
    await go('?social-as=velvet_vole#/compare/s71/s127?p=2')
    const says = page.locator('.ti p'), head = page.locator('.ti h2')
    await page.waitForFunction(() => / \u2013 /.test(document.querySelector('.ti h2')?.textContent ?? ''))
    const t = flat(await says.innerText())
    expect(/^(\d\.\d\d s (lost|won) here|Level here, as far as GPS can tell)\. You .*(begin|end|as fast).* your other lap\.$/.test(t), `${await head.innerText()}: ${t}`)
    return t
  } },
  // Five of five who came to send a comparison scrolled past the button under the tabs, and two ended on a page that would have posted a private question to everybody (SRV-101).
  'send-from-a-comparison': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/compare/s156/s1')
    const send = on('button', 'Send this comparison')
    await send.waitFor()
    const at = await send.boundingBox()
    expect(at.y < 200 && at.x + at.width <= 390, `it stands at ${at.x}, ${at.y}`)
    await send.click()
    await page.getByRole('dialog').getByRole('button', { name: /^(Send to somebody else|Kerb Heron|Mika Marrow)/ }).or(page.getByRole('dialog').getByRole('searchbox')).first().waitFor()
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
    await page.locator('.cs-map-line').getByText('Too close to tell in 8 of 13 parts').waitFor()
    await on('radio', 'Gain').click()
    await page.locator('.cs-map-line').getByText('Red: you lose time to your other lap there. Green: you win it.').waitFor()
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
    await page.locator('.cs-most button').click()
    await page.locator('.ti').getByRole('button', { name: /^Watch C1/ }).click()
    await page.waitForTimeout(500)
    expect(await is() === first, `watched, it says: ${await is()}`)
  } },
}
