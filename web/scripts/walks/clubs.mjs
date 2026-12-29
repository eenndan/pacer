// Clubs, boards and what comes of itself (SRV-97). Loaded by ../smoke.mjs, which says how to run them.
import { expect, PHONE, until } from '../smoke-kit.mjs'

/** What is pressed or typed in under the line that is up; null: none is. */
const under = (page) => page.evaluate(() => {
  const t = document.querySelector('.k-toast')?.getBoundingClientRect()
  if (!t?.width) return null
  const dock = document.querySelector('.dock')
  return [...dock ? [dock] : [], ...document.querySelectorAll('a[href], button, input, textarea')].filter((e) => !e.closest('.k-toasts')).filter((e) => { const r = e.getBoundingClientRect(); return r.width && !(e.matches('a') && r.height > 90) && r.top < t.bottom && r.bottom > t.top && r.left < t.right && r.right > t.left }).map((e) => (e.ariaLabel ?? e.textContent).trim().slice(0, 40))
})

/** One's own duel is driven on while a page is read: `at` is where it stands, with `on` in sight. */
const news = (at, on, block = 'start') => async ({ page, go, step }) => {
  step(`${at}, while the other drives`)
  await go(`?social-as=apex_otter${at}`)
  await page.locator(on).first().waitFor()
  await page.evaluate(([on, block]) => document.querySelector(on).scrollIntoView({ behavior: 'instant', block }), [on, block])
  let first = 0, last = 0
  const met = new Set(), end = Date.now() + 40_000
  while (Date.now() < end && !(first && Date.now() - last > 1000)) {
    const names = await under(page)
    if (names) { first ||= Date.now(); last = Date.now(); for (const n of names) met.add(n) }
    await page.waitForTimeout(100)
  }
  expect(!met.size, `the news lay over ${[...met].join(', ')}`)
  expect(last - first < 9000, `it was there for ${last - first} ms`)
  expect(first, 'it was never said, though the top of Home has a place for it')
  return `there for ${last - first} ms`
}

export default {
  // "Mika Marrow drove 45.504 s in your duel" lay on the bar at the foot for 14 s: it goes where nothing is pressed, or it is not said.
  // A sample opponent's lap is worked out some seconds after a load, as in `undo-outlasts-news`.
  /** Who goes by keys through a club that still comes in: the week's corner came above the notes, higher than the box that held its place, and what had the focus was under the window's edge (SRV-103). */
  'focus-stays-as-a-club-comes': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go }) => {
    await page.addInitScript(() => new MutationObserver(() => { const b = !window.__early && document.querySelector('.k-skel + [aria-labelledby=cl-notes] .k-chip'); if (b) { window.__early = b; b.focus() } }).observe(document, { childList: true, subtree: true }))
    let early = 0
    for (let i = 0; i < 4; i++) {
      await page.goto('about:blank')
      await go('?social-as=apex_otter#/club/c-six-speed?tab=more')
      await page.locator('.cb-bench').waitFor()
      if (!await page.evaluate(() => !!window.__early)) continue   // all at once this time: nothing came above it
      early++
      const at = await page.evaluate(() => new Promise((y) => requestAnimationFrame(() => y([window.__early === document.activeElement, window.__early.getBoundingClientRect().bottom, innerHeight]))))
      expect(!at[0] || at[1] <= at[2], `what has the focus ends at ${at[1]} of ${at[2]}`)
    }
    return `${early} of 4 came in two parts`
  } },
  'news-lies-on-no-button': { as: PHONE, walk: news('#/track/quillmere', '.tp-hero') /* on its picture; since SRV-103 there are words from edge to edge further down, where it is not said */ },
  /** A finger is no smaller on a tablet, and there the line lay on "Send review" (SRV-105). */
  'news-on-a-tablet': { as: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true }, walk: news('#/review/rq-s8', '.rw-end', 'end') },
  // "level with 22nd" was not understood, nor was "level with Pit Lane Pixel": that places so near could be the other way round is said once, under the list (SRV-101.26).
  'near-is-said-once': async ({ page, go }) => {
    await go('#/track/cinder-point')
    await page.locator('.bd-podium li').filter({ hasText: 'Chicane Moth' }).waitFor()
    const near = page.getByText('GPS measures no closer')
    await near.waitFor()
    expect(await near.count() === 1 && !(await page.getByRole('main').getByText(/level with/i).count()), 'it is said more than once, or beside a name')
  },
  // A finger or a voice's double tap presses "Show all", the button goes, and the focus was on nothing: keepPlace.ts sees to keys alone.
  'show-all-goes-on': async ({ page, go, on, step }) => {
    for (const [what, hash] of [['the days of a club', '?social-as=apex_otter#/club/c-early-grid?tab=results'], ['the days', '?social-as=apex_otter#/days']]) {
      step(what)
      await go(hash)
      const all = on('button', /^Show all \d+$/).first()
      await all.waitFor()
      const had = await all.evaluate((b) => [...b.parentElement.children].filter((x) => /^[OU]L$/.test(x.tagName)).at(-1).children.length)
      await all.click()
      await until(page, (had) => { const li = document.activeElement?.closest('li'); return li && [...li.parentElement.children].indexOf(li) === had }, `after "Show all" of ${what} the focus is not on the first that is new`, had)
    }
  },
  // A club's own page began with "Leave the club", "Edit", "Close the club" (SRV-101), then with asking somebody in, which is sought a few times a year (SRV-98): it begins with what the club has.
  'club-begins-with-what-it-has': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/clubs')
    await page.getByRole('main').getByRole('link', { name: /Quillmere Early Grid/ }).first().click()
    const next = page.getByRole('main').getByRole('heading', { level: 2 }).first(), more = on('button', /^More about/)
    await next.waitFor()
    const [bottom, high] = await Promise.all([next.evaluate((e) => e.getBoundingClientRect().bottom), page.evaluate(() => innerHeight)])
    expect(bottom < high && !(await page.getByRole('main').getByRole('button', { name: 'Leave the club' }).count()), 'Leave is on the page, or what the club has first is not in sight')
    step('somebody asked in, from its menu')
    await more.click()
    await on('button', 'Add a friend').waitFor()
    step('left, and asked first')
    await on('button', 'Leave the club').click()
    await page.waitForTimeout(450)   // a second tap on its heels is no answer
    await on('button', 'Leave it now?').click()
    await on('button', 'Join the club').waitFor()
  } },
  // Edit is behind the three dots now (who made it and left: scripts/online/eyes.mjs).
  'club-edited-from-its-dots': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/club/new')
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Early Birds')
    await on('button', 'Make the club').click()
    await on('button', /^More about/).click()
    step('edited from there')
    await on('button', 'Edit').click()
    await page.getByRole('textbox', { name: 'What it is about' }).fill('Before eight')
    await on('button', 'Save').click()
    await page.getByText('Before eight').waitFor()
  } },
}
