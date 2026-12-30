// A table of four laps that is sent or posted is that table (SRV-104): every driver keeps number and colour, it opens on the tab that was open and at the speed it had. Loaded by ../smoke.mjs.

import { expect, PHONE, until } from '../smoke-kit.mjs'

const seats = (page) => page.getByRole('group', { name: 'The laps compared' }).locator('.cs-lap').evaluateAll((all) => all.map((e) => `${Number(e.dataset.slot) + 1} ${e.querySelector('.who b').textContent.split(',')[0]} ${e.querySelector('.k-lap-time, .fig').textContent}`.trim()).join(' | '))
const pink = (page) => page.locator('.cs-lap[data-focus]').evaluate((e) => Number(e.dataset.slot) + 1)
const tab = (page) => page.locator('.k-tabs').getByRole('radio', { checked: true }).innerText()
const speed = (page) => page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('r'))

export default { ...Object.fromEntries([['compare-sent-in-its-colours', PHONE], ['compare-sent-in-its-colours-wide']].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
  await page.addInitScript(() => { if (navigator.clipboard) navigator.clipboard.writeText = async (t) => { window.__copied = t } })
  const table = async () => {
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/compare/s156/s1/s50/s39')
    await page.locator('.cs-loss li').first().waitFor()
    await page.getByRole('group', { name: 'Whose losses' }).getByRole('button').nth(2).click()
    const part = page.getByRole('group', { name: 'Part of the lap' }).getByRole('button', { name: 'C2', exact: true })
    if (await part.isVisible()) await part.click(); else { await on('button', 'Next corner').first().click(); for (let i = 0; i < 9 && !(await on('button', 'C2; back to the whole lap').count()); i++) await on('button', 'Next corner').first().click() }
    await on('button', 'Apex').click()
    await until(page, () => [...document.querySelectorAll('.cmp-stage video')].every((v) => v.paused && !v.seeking), 'the films play on')
    if (as) await on('radio', 'Charts').click()
    await page.waitForTimeout(500)
    return { seats: await seats(page), at: await page.evaluate(() => Number(document.querySelector('.cmp-scrub input').value) / 1000), tab: as && await tab(page) }
  }
  const same = async (what, is) => {
    await page.locator('.cs-lap[data-focus]').waitFor()
    await page.locator('.cmp-stage video').first().waitFor()
    await page.waitForTimeout(700)
    const now = await seats(page), at = await page.evaluate(() => Number(document.querySelector('.cmp-scrub input').value) / 1000)
    expect(now === is.seats && await pink(page) === 4, `${what}: ${now} with ${await pink(page)} looked at; sent was ${is.seats} with 4`)
    expect(Math.abs(at - is.at) < 0.0005, `${what}: it stands at ${at}, sent at ${is.at}`)
    expect(await speed(page) === '0.5', `${what}: it plays at ${await speed(page) ?? 1} times the speed, sent at half`)
    if (as) expect(await tab(page) === is.tab, `${what}: it opens on ${await tab(page)}, sent from ${is.tab}`)
  }
  step('the link of the sheet')
  const one = await table(), sheet = on('dialog', 'Send')
  expect(await pink(page) === 4, 'the fourth lap is not looked at')
  await on('button', 'Send').first().click()
  await sheet.getByText(/^4 laps at /).waitFor()
  expect((await sheet.locator('.cc-side').last().innerText()).startsWith('4'), `the card has ${await sheet.locator('.cc-side').last().innerText()}`)
  await sheet.getByRole('button', { name: /^Copy link/ }).click()
  await page.waitForFunction(() => window.__copied)
  const link = await page.evaluate(() => window.__copied)
  await page.goto('about:blank')
  await go(link.slice(link.indexOf('?social-as') < 0 ? link.indexOf('#') : link.indexOf('?social-as')))
  await same(`the link ${link.split('#')[1]}`, one)
  if (as) {
    step('the address itself')
    const own = await page.evaluate(() => location.hash)
    await page.goto('about:blank')
    await go(`?social-as=apex_otter${own}`)
    await same('the page loaded again', one)
  }
  step('a message')
  const two = await table()
  await on('button', 'Send').first().click()
  await sheet.getByRole('button', { name: 'Send to Mika Marrow' }).click()
  await on('dialog', 'Send to').getByRole('button', { name: 'Send', exact: true }).click()
  await on('button', 'See it').click()
  await page.locator('.ms-card .cc-open').last().click()
  await same('the message', two)
  step('a post')
  const three = await table()
  await on('button', 'Post comparison').click()
  await page.getByLabel('Title').fill('The pink one')
  const mark = () => page.locator('.an-driver .an-slot').last().evaluate((e) => [e.textContent, getComputedStyle(e).backgroundColor].join(' ')), film = () => page.locator('.cmp-pic.b .cmp-chip b i').evaluate((e) => [e.textContent, getComputedStyle(e).backgroundColor].join(' '))
  expect(/^4 /.test(await mark()) && await mark() === await film(), `written, the lap is ${await mark()}, on its film ${await film()}`)
  await on('button', 'Post').click()
  await page.getByRole('heading', { name: 'The pink one' }).waitFor()
  expect(/^4 /.test(await mark()), `posted, the lap is ${await mark()}`)
  await on('link', 'Open in Compare').first().click()
  await page.waitForURL(/#\/compare\//)
  await same('the post', three)
  step('that post, sent on')
  await page.goBack()
  await page.getByRole('heading', { name: 'The pink one' }).waitFor()
  await page.locator('.an-acts').getByRole('button', { name: 'Send' }).click()
  expect(/^4/.test(await sheet.locator('.cc-side').last().innerText()), `its card has ${await sheet.locator('.cc-side').last().innerText()}`)
  step('one of the laps is not shown to the reader')
  await page.goto('about:blank')
  await go('?social-as=apex_otter#/compare/s156/nope1/s39/s50?f=2&at=0.02')
  await page.locator('.cs-lap[data-focus]').waitFor()
  await page.waitForURL(/compare\/s156\/s39\/s50\?/)
  expect(/You/.test(await page.locator('.cs-lap[data-focus] .who b').innerText()), `looked at is ${await page.locator('.cs-lap[data-focus]').innerText()}, and not the lap that was meant`)
  step('a place outside the stretch, and an address without a speed')
  await page.evaluate(() => { location.hash = '#/compare/s156/s39/s50?at=0.7&w=0.100-0.200&r=0.25' })
  await until(page, () => Math.abs(Number(document.querySelector('.cmp-scrub input').value) - 700) < 1, 'the stretch has taken the place of what was asked for')
  await page.evaluate(() => { location.hash = '#/compare/s156/s39/s50?at=0.5' })
  await until(page, () => Math.abs(Number(document.querySelector('.cmp-scrub input').value) - 500) < 1 && !/[?&]r=/.test(location.hash), 'the speed of the address before is still there')
  return link.split('#')[1]
} }])),
  // Nothing plays that nobody let play: a film that is at its end though it stands (sent there, or its file broke off as it loaded) began the lap from its start, over the place of the address (SRV-102).
  ...Object.fromEntries([['compare-stands-where-the-link-says', PHONE], ['compare-stands-where-the-link-says-wide']].map(([name, as]) => [name, { as, walk: async ({ page, go, step }) => {
    const films = () => page.evaluate(() => [...document.querySelectorAll('.cmp-stage video')].map((v) => !v.paused)), place = () => page.evaluate(() => Number(document.querySelector('.cmp-scrub input').value))
    for (const [laps, n] of [['s156/s39', 2], ['s156', 1]]) for (const broke of [true, false]) {
      step(`${n} ${broke ? 'whose file breaks off' : 'sent to the end'}`)
      await page.goto('about:blank')
      await go(`?social-as=apex_otter#/compare/${laps}?at=0.5${n === 1 ? '' : '&loop=1'}`)
      await until(page, () => { const v = [...document.querySelectorAll('.cmp-stage video')]; return v.length && v.every((x) => x.readyState >= 2 && !x.seeking) && Math.abs(Number(document.querySelector('.cmp-scrub input').value) - 500) < 1 }, 'they do not come to the place')
      if (broke) await page.evaluate(() => { const v = document.querySelector('.cmp-stage video'); v.dispatchEvent(new Event('ended')) })
      else await page.locator('.cmp-scrub input').evaluate((e) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '1000'); e.dispatchEvent(new Event('input', { bubbles: true })) })
      await page.waitForTimeout(2500)
      expect(!(await films()).some(Boolean), `they play, at ${await place()}`)
      expect(broke ? Math.abs(await place() - 500) < 1 : await place() > 990, `they stand at ${await place()}`)
    }
  } }])),
  // A link to another corner of the laps on the table, followed while the page is about to write its own address and is too busy to read the new one: it wins.
  'compare-link-while-busy': async ({ page, go, on }) => {
    await page.addInitScript(() => {
      const frame = window.requestAnimationFrame.bind(window), late = window.setTimeout.bind(window)
      window.requestAnimationFrame = (f) => (window.__busy ? late(() => frame(f), 500) : frame(f))
      window.setTimeout = (f, ms, ...a) => late(f, window.__busy && ms > 20 && ms < 120 ? 600 : ms, ...a)   // how preact waits for a frame that does not come
    })
    await go('?social-as=apex_otter#/compare/s156/s1?p=c2')
    await page.locator('.cs-loss li').first().waitFor()
    await page.waitForTimeout(500)
    await page.evaluate(() => { [...document.querySelectorAll('.cs-charts-top .k-chip')].at(-1).click(); window.__busy = true; setTimeout(() => { location.hash = '#/compare/s156/s1?p=c8' }, 150); setTimeout(() => { window.__busy = false }, 1500) })
    await page.waitForTimeout(3000)
    await on('region', 'C8 in full').waitFor({ timeout: 3000 }).catch(() => { throw new Error('the link is lost: the page is where it was') })
  },
  // The same with a link to other laps, longer than the write waits: the ones before them were written over the link (SRV-104.42; `friend-returns` on a busy machine).
  'compare-link-to-others-while-busy': async ({ page, go, step }) => {
    await page.addInitScript(() => {
      const frame = window.requestAnimationFrame.bind(window), late = window.setTimeout.bind(window)
      window.requestAnimationFrame = (f) => (window.__busy ? late(() => frame(f), 1500) : frame(f))
      window.setTimeout = (f, ms, ...a) => late(f, window.__busy && ms > 20 && ms < 120 ? 1600 : ms, ...a)
    })
    await go('?social-as=apex_otter#/compare/s156/s1?p=c2')
    await page.locator('.cs-loss li').first().waitFor()
    await page.waitForTimeout(500)
    step('the address stays what was asked for until the page has it')
    const was = await page.evaluate(() => new Promise((done) => {
      const seen = [], look = setInterval(() => { const h = location.hash.split('?')[0]; if (h !== seen.at(-1)) seen.push(h) }, 10)
      window.__busy = true
      location.hash = '#/compare/s156/s50'
      setTimeout(() => { window.__busy = false }, 2000)
      setTimeout(() => { clearInterval(look); done(seen) }, 4500)
    }))
    expect(was.join() === '#/compare/s156/s50', `the address was ${was.join(', then ')}`)
    step('and it goes on to be written')
    await page.waitForURL((u) => u.hash.startsWith('#/compare/s156/s50?'))
    await page.locator('.cs-loss li').first().waitFor()
  },
  // Laps that are long on their way, after a pair that is on the table and after one that was refused: neither is written over what was asked for (SRV-104.42). What reads one's own laps is held back.
  'compare-link-to-slow-laps': async ({ page, go, on, step }) => {
    let let_, asked = 0
    const held = new Promise((ok) => { let_ = ok })
    await page.route(/\/assets\/ownLaps(\w\w)?-[\w-]+\.js/, async (r) => { asked++; await held; await r.continue() })
    const address = () => page.evaluate(() => location.hash.split('?')[0]), follow = (h) => page.evaluate((h) => { location.hash = h }, h)
    await go('?social-as=nobody#/compare/s156/s1')
    await page.waitForURL(/s156\/s1\?/)
    step('after a pair')
    await follow('#/compare/s50/rec:none.1')
    await page.waitForTimeout(1500)   // nothing is to come: what must not be written
    expect(asked > 0, 'nothing was held back: this walk shows nothing')
    expect(await address() === '#/compare/s50/rec:none.1', `the address was written over: ${await address()}`)
    step('after one that was refused')
    await follow('#/compare/s156/s23')
    await page.getByText("These laps can't be compared").waitFor()
    await follow('#/compare/s50/rec:none.1')
    await page.waitForTimeout(1500)   // nothing is to come: what must not be written
    expect(await address() === '#/compare/s50/rec:none.1', `after a refusal the address was written over: ${await address()}`)
    let_()
    step('and once they are there it goes on')
    await page.waitForURL((u) => /^#\/compare\/(s\d+\/s50|s50\/s\d+)\?/.test(u.hash))
    await page.locator('.cs-loss li').first().waitFor()
  },
  // The very link the page was opened by, followed once more after another corner was chosen: to the app it is no other address, and it was written over for good (SRV-104.42).
  'compare-the-same-link-again': async ({ page, go, on, step }) => {
    const link = '#/compare/s156/s1?p=c6'
    await go(`?social-as=apex_otter${link}`)
    await on('region', 'C6 in full').waitFor()
    step('after another corner')
    await on('button', 'C2').first().click()
    await page.waitForURL(/[?&]p=c2(&|$)/)
    await page.evaluate((h) => { location.hash = h }, link)
    await page.waitForURL(/[?&]p=c6&/)
    await on('region', 'C6 in full').waitFor()
    step('and the other way of writing the same two')
    await go('#/compare/s156/s1')
    await page.waitForURL(/s156\/s1\?/)
    await on('button', 'C2').first().click()
    await page.waitForURL(/[?&]p=c2(&|$)/)
    await page.evaluate(() => { location.hash = '#/lap/s1/vs/s156' })
    await page.waitForURL((u) => u.hash.startsWith('#/compare/s156/s1?'))
  },
}
