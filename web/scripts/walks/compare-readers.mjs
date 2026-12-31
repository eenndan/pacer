// What three who had never seen Compare stopped at (SRV-104, second round): a visitor by a link on a phone, a coach who prepares a lap for a pupil, and the pupil who gets it. Loaded by ../smoke.mjs.

import { expect, PHONE, until } from '../smoke-kit.mjs'

const COACH = '?social-as=mika_marrow#/compare/s156/s1'
const at = (page) => page.evaluate(() => Number(document.querySelector('.cmp-scrub input').value) / 1000)
const still = (page) => until(page, () => { const v = [...document.querySelectorAll('.cmp-stage video')]; return v.length > 1 && v.every((x) => x.paused && !x.seeking && x.readyState > 1) }, 'the films do not come to rest')
/** The names of a page's rows that lie over one another there. */
const onEachOther = (page, q) => page.evaluate((q) => { const all = [...document.querySelectorAll(q)].filter((e) => e.offsetWidth).map((e) => [e.innerText.replace(/\s+/g, ' '), e.getBoundingClientRect()]); return all.flatMap(([a, r], i) => all.slice(i + 1).flatMap(([b, s]) => (r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1 ? [`"${a}" and "${b}"`] : []))) }, q)
const chosen = async (page, on, name) => { const part = page.getByRole('group', { name: 'Part of the lap' }).getByRole('button', { name, exact: true }); if (await part.isVisible()) await part.click(); else for (let i = 0; i < 12 && !(await on('button', `${name}; back to the whole lap`).count()); i++) { await on('button', 'Next corner').first().click(); await page.waitForTimeout(150) } }

export default {
  // The films begin by themselves; "Pause" pressed just then is a pause, and the place gone to next is where the post begins.
  'compare-paused-as-it-begins': async ({ page, go, on }) => {
    await page.addInitScript(() => {
      // Pressed by the page itself, in the moment in which the button says so: a hand is as quick, a walk is not.
      let done = false
      new MutationObserver(() => { const b = document.querySelector('.cmp-play'); if (done || b?.getAttribute('aria-label') !== 'Pause' || !document.querySelector('.cs-most')) return; done = true; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); window.__pressed = true }).observe(document, { subtree: true, childList: true, attributes: true })
    })
    await go(COACH)
    await until(page, () => window.__pressed, 'the films do not begin by themselves')
    await on('button', 'Play').first().waitFor({ timeout: 3000 }).catch(() => { throw new Error('"Pause" was pressed as the films began, and they run on') })
    await page.locator('.cmp-scrub input').evaluate((e) => { e.value = String(0.2815 * 1000); e.dispatchEvent(new Event('input', { bubbles: true })) })
    await on('button', 'Post comparison').click()
    await page.getByLabel('Title').waitFor()
    await still(page)
    expect(Math.abs(await at(page) - 0.2815) < 0.002, `the post begins at ${await at(page)}, the films were stopped at 0.2815`)
  },
  // Posted while they run: the post begins where they were, not at the line, and has no note nobody wrote.
  'compare-posted-as-it-runs': async ({ page, go, on }) => {
    await go(COACH)
    await until(page, () => document.querySelector('.cmp-play')?.getAttribute('aria-label') === 'Pause' && document.querySelector('.cmp-scrub input').value > 40, 'the films do not begin by themselves')
    const was = await at(page)
    await on('button', 'Post comparison').click()
    await page.getByLabel('Title').waitFor()
    await still(page)
    expect(await at(page) >= was - 0.03, `the post begins at ${await at(page)}, the films were at ${was}`)
    expect(!await page.locator('.an-note-place').count(), 'there is a note already')
  },
  // A note is of the corner that is chosen, of the place that was pressed, and of its own moment; words need no drawing.
  'compare-notes-of-a-coach': async ({ page, go, on, step }) => {
    await go('?social-as=mika_marrow#/analysis/new?a=s1&b=s156')
    const places = page.locator('.an-note-place'), facts = page.locator('.an-facts')
    await still(page)
    step('a corner is chosen')
    await on('button', 'C8').click()
    await still(page)
    await on('button', 'Note here').click()
    expect(/^\D*\d?\s*C8\b/.test(await places.last().innerText()), `with C8 chosen the note is of ${await places.last().innerText()}`)
    expect(/brakes ~\d+ m before the apex, against only briefly/.test(await facts.last().innerText()), `of the brakes it says: ${await facts.last().innerText()}`)
    await on('button', 'Whole lap').first().click()
    step('one of the suggested')
    await on('button', /^Note at C6/).click()
    await still(page)
    const c6 = await at(page), pin = page.locator('.cmp-pin[title^="Note A, C6"]'), box = await pin.boundingBox()
    step('pressed on the strip, a little under it')
    await page.mouse.click(box.x + box.width / 2 - 5, box.y + box.height - 4)
    await until(page, (was) => Math.abs(document.querySelector('.cmp-scrub input').value / 1000 - was) > 0.002, 'the strip pressed under the note went to the note', c6, 4000)
    await still(page)
    await places.first().click()
    await still(page)
    step('pressed a little beside it')
    await page.mouse.click(box.x + box.width / 2 - 10, box.y + 12)
    await until(page, (was) => Math.abs(document.querySelector('.cmp-scrub input').value / 1000 - was) > 0.005, 'the strip pressed beside the note went to the note', c6, 4000)
    await still(page)
    step('words without a drawing')
    await on('button', 'Draw on the picture').click()
    await page.getByLabel('Say what you see').fill('Still on the brake')
    await on('button', 'Save').click({ timeout: 3000 }).catch(() => { throw new Error('words alone cannot be saved') })
    await until(page, () => [...document.querySelectorAll('.an-notes textarea')].some((e) => e.value === 'Still on the brake'), 'the words are in no note')
    step('and words for a note that is there')
    await page.locator('.cmp-pin').last().focus()
    await page.keyboard.press('Enter')
    await places.last().click()
    await still(page)
    await on('button', 'Draw on the picture').click()
    await page.getByLabel('Say what you see').fill('The same place')
    await on('button', 'Save').click()
    await until(page, () => [...document.querySelectorAll('.an-notes textarea')].pop().value === 'The same place', 'they are not in the note of that place')
    const said = (await facts.allInnerTexts()).map((t) => /\d+ km\/h here, against \d+/.exec(t)?.[0])
    expect(said.length === 3 && said.every(Boolean) && said[0] !== said[1], `two moments of one corner say: ${said.join(' | ')}`)
  },
  // Neither of the two has a film: their names, times and gap are clear of one another, in large letters too (SRV-105's fault 4).
  'compare-no-film-names': { as: PHONE, walk: async ({ page, ctx, go }) => {
    await ctx.addInitScript(() => { delete window.VideoEncoder })
    const cdp = await ctx.newCDPSession(page)
    for (const [letters, width] of [[16, 390], [16, 320], [32, 390], [32, 320]]) {
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: letters } })
      await page.setViewportSize({ width, height: 844 })
      await page.goto('about:blank')
      await go('#/compare/s10/s44')
      await until(page, () => /\d/.test(document.querySelector('.cmp-delta b')?.textContent ?? ''), 'no gap')
      await page.waitForTimeout(500)
      // Once more in a font a tenth wider than the Mac's, as GitHub's machines have it.
      for (const font of ['its own font', 'a wide font']) {
        if (font === 'a wide font') { await page.evaluate(() => document.documentElement.style.setProperty('--font', 'Verdana, "DejaVu Sans"')); await page.waitForTimeout(300) }
        const bad = await onEachOther(page, '.cmp-stage :is(.cmp-chip, .cmp-delta)')
        expect(!bad.length, `letters of ${letters}, ${width} wide, ${font}: ${bad.join('; ')} lie on one another`)
      }
    }
  } },
  // The slowest point has a stop of its own, and a corner that is braked for only briefly is told so everywhere.
  'compare-slowest-and-brief': async ({ page, go, on, step }) => {
    await go(COACH)
    await page.locator('.cs-loss li').first().waitFor()
    await chosen(page, on, 'C2')
    await on('button', 'Slowest').click()
    await still(page)
    await until(page, () => { const v = document.querySelectorAll('.cmp-chip .cmp-v .v')[1].textContent, row = [...document.querySelectorAll('.cs-now tr')].find((r) => /^Slowest/.test(r.textContent)); return row?.lastElementChild.firstChild.textContent === v }, 'stopped at the slowest point the film has another speed than the card')
    step('C8')
    await chosen(page, on, 'C8')
    await page.locator('.cs-now').getByText('brief, ~35 m, and after it').waitFor({ timeout: 4000 }).catch(() => { throw new Error('the chart has two bars, the card tells of one') })
    await page.locator('.cs-panel').getByRole('button', { name: /See each brake point/ }).click()
    await page.getByText(/^Slows only briefly, ~35 m before the apex$/).first().waitFor({ timeout: 6000 }).catch(() => { throw new Error('beside "brief, ~35 m" it says that no braking was found') })
    await page.keyboard.press('Escape')
  },
  // On a phone the author's words are in sight while they are told, and a corner of the table is that corner, round and round.
  'compare-told-on-a-phone': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=mika_marrow#/analysis/new?a=s1&b=s156&atM=174&toM=232&standsM=172')
    await page.locator('.an-notes textarea').first().fill('Look how slow you are here. You wait too long with the throttle.')
    await page.getByLabel('Title').fill('Beside mine')
    await page.evaluate(() => { window.__rows = []; const look = () => { const at = [...document.querySelectorAll('.an-talk > :is(h2, form)')].map((e) => e.getBoundingClientRect().y), by = Math.round(at[1] - at[0]); if (at.length > 1 && window.__rows.at(-1) !== by) window.__rows.push(by); requestAnimationFrame(look) }; look() })
    await on('button', 'Post').click()
    await page.getByRole('heading', { name: 'Beside mine' }).waitFor()
    step('a question about the note that is read there')
    // Nothing comes in above the row once it is there: a press that was under way as the comments came was lost.
    await page.getByText('Nobody has said anything yet.').waitFor()
    await page.waitForTimeout(100)
    const moved = await page.evaluate(() => window.__rows)
    expect(moved.length === 1, `the row to write in stood ${moved.join(', then ')} px under its heading`)
    await on('button', 'At a place').click()
    await page.locator('.k-chip[aria-label="C2, where the films stand"]').click({ timeout: 3000 }).catch(() => { throw new Error('"At a place" does not offer C2 as the place where the films stand, whose note stands there') })
    step('the story')
    await on('button', 'Play the story').click()
    await page.getByText('Held').waitFor()
    const words = await page.locator('.an-caption .an-words').boundingBox(), dock = await page.locator('.dock').boundingBox()
    expect(words.y > 0 && words.y + words.height <= dock.y, `held there, the words are at ${Math.round(words.y)} to ${Math.round(words.y + words.height)}, the screen ends at ${Math.round(dock.y)}`)
    step('C4 of the table')
    await page.locator('.an-table .an-go', { hasText: 'C4' }).click()
    await until(page, () => { const e = document.querySelector('.cmp-scrub input'); return e && (e.max - e.min) / 1000 < 0.3 }, 'it plays the lap and not the corner', null, 5000)
    const said = await page.locator('.an-caption').innerText()
    expect(/^C4/.test(said) && !/how slow/.test(said), `C4 plays, and under it is: ${said.slice(0, 80)}`)
    await page.locator('.an-table .an-go', { hasText: 'C8' }).click()
    await page.locator('.an-caption').getByText('0.12 s of it won back on the way out').waitFor({ timeout: 4000 }).catch(() => { throw new Error('C8 has lost 0.15 s here and 0.04 in Compare, and nothing says why') })
    // Its note was written where C2 is being braked for: the table counts that to C2, and so does what stands under it.
    for (const [by, press] of [['the table', () => page.locator('.an-table .an-go', { hasText: 'C2' }).click()], ["the player's own row", async () => { await page.locator('.an-table .an-go', { hasText: 'C4' }).click(); await page.waitForTimeout(300); await page.getByRole('group', { name: 'Part of the lap' }).getByRole('button', { name: 'C2', exact: true }).click() }]]) {
      await press()
      await page.locator('.an-caption .an-words').getByText('Look how slow').waitFor({ timeout: 4000 }).catch(async () => { throw new Error(`C2 chosen in ${by}, the words of its note are not there: ${(await page.locator('.an-caption').innerText()).slice(0, 80)}`) })
    }
  } },
  // Whoever got a comparison of their lap, on a phone: what to do, where, in whose words, and one press to see it; the maker's page once it is asked for.
  'compare-got-on-a-phone': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=mika_marrow#/analysis/new?a=s1&b=s156&atM=174&toM=232&standsM=200')
    await page.locator('.an-notes textarea').first().fill('Look how slow you are here. Get on the throttle.')
    await page.getByLabel('Title').fill('For Saturday')
    await on('button', 'Post').click()
    await page.getByRole('heading', { name: 'For Saturday' }).waitFor()
    const at = await page.evaluate(() => location.hash)
    await page.goto('about:blank')
    await go(`?social-as=apex_otter${at}`)
    step('what to do')
    await page.getByRole('heading', { name: 'Be done with the brakes ~11 m sooner.' }).waitFor()
    const said = (await page.locator('.an-got').innerText()).replace(/\s+/g, ' '), dock = await page.locator('.dock').boundingBox(), film = await page.locator('.an-got-film').boundingBox()
    expect(/C2, left/.test(said) && /Mika: Look how slow you are here\. Get on the throttle\./.test(said) && /Pacer sees brakes and speed, not the throttle\./.test(said) && /It costs you 0\.35 s, and 0\.08 s more on the way out\./.test(said) && /C8 \+0\.15/.test(said), `it says: ${said.slice(0, 400)}`)
    expect(film.y + film.height <= dock.y + 1, `the films end at ${Math.round(film.y + film.height)}, the screen at ${Math.round(dock.y)}`)
    step('seen')
    await page.evaluate(() => { window.__lit = [0, 0]; const look = () => { document.querySelectorAll('.an-got-lights > span').forEach((e, i) => { if (e.dataset.on) window.__lit[i]++ }); const [a, b] = document.querySelectorAll('.an-got-lights > span'); if (b?.dataset.on && !a.dataset.on) window.__apart = true; requestAnimationFrame(look) }; look() })
    await on('button', 'Watch C2').click()
    await page.getByText('Mika means this moment').waitFor()
    const { lit, apart } = await page.evaluate(() => ({ lit: window.__lit, apart: !!window.__apart }))
    expect(lit[0] && lit[1] && apart, `the brakes are lit ${lit.join(' and ')} pictures, and theirs never alone`)
    await page.getByText('Mika means this moment').waitFor({ state: 'detached' })
    await on('button', 'Pause').click()
    await until(page, () => [...document.querySelectorAll('.an-got video')].every((v) => v.paused), 'paused, the films run on')
    step('the others')
    const order = await page.getByRole('group', { name: 'Corners' }).getByRole('button').allInnerTexts()
    expect(order.map((t) => t.slice(0, 2)).join() === 'C2,C6,C8,C4', `what comes back on the way out is not after what is lost: ${order.join()}`)
    await page.getByRole('group', { name: 'Corners' }).getByRole('button', { name: /^C4/ }).click()
    await page.getByRole('heading', { name: 'You are 0.17 s quicker here. Keep doing it.' }).waitFor()
    await page.getByRole('group', { name: 'Corners' }).getByRole('button', { name: /^C2/ }).click()
    step('kept, and asked')
    await on('button', 'Keep C2 for next session').click()
    await on('link', /^C2 is kept/).waitFor()
    await page.getByLabel('Ask Mika about C2').fill('Before the kerb?')
    await on('button', 'Send').click()
    await on('link', 'See your chat').click()
    await page.locator('.ms-card').last().waitFor()
    // A press on its map opens it, as one on its words does.
    await page.locator('.ms-card .cc-map').first().click({ position: { x: 30, y: 30 } })
    await until(page, () => /^#\/(analysis|compare)\//.test(location.hash), 'the map in a message leads nowhere')
    await page.goBack()
    await page.getByText('Before the kerb?').last().waitFor()
    step('found again from Home, and all of it')
    await go('?social-as=apex_otter#/')
    await page.getByRole('link', { name: /^C2 for your next session at Quillmere Park/ }).click()
    await until(page, () => [...document.querySelectorAll('textarea, input')].some((e) => e.value.startsWith('Mika: Look how slow')), 'what the coach said of it is not on the card')
    await go(`?social-as=apex_otter${at}`)
    await on('button', /^All of it/).click()
    await on('button', 'Play the story').waitFor()
    step('laps whose losses Compare tells together, and the driver who was the quicker one')
    for (const [q, by, to, first] of [['a=s140&b=s185', 'apex_otter', 'lift_n_coast', true], ['a=s156&b=s1', 'apex_otter', 'mika_marrow', false]]) {
      await page.goto('about:blank')
      await go(`?social-as=${by}#/analysis/new?${q}`)
      await page.getByLabel('Title').fill('Another')
      await on('button', 'Post').click()
      await page.getByRole('heading', { name: 'Another' }).waitFor()
      const there = await page.evaluate(() => location.hash)
      await page.goto('about:blank')
      await go(`?social-as=${to}${there}`)
      await page.locator(first ? '.an-got h1' : '.an-read .an-title').waitFor({ timeout: 8000 }).catch(() => { throw new Error(`${q}, for ${to}: ${first ? 'nothing to do is said' : 'told what to do by the slower one'}`) })
    }
  } },
  // A press on a name in a ranking asks who was quicker over the lap: that comes first, once, with how sure it is, and in a post and a message as well (SRV-104.17).
  'compare-who-was-quicker': { as: PHONE, walk: async ({ page, go, on, step }) => {
    for (const [name, lap, says, sure] of [['Chicane Moth', 's111', /^Chicane Moth was 0\.240\ss quicker$/, /^Over the whole lap\. GPS is sure of that\.$/], ['Mika Marrow', 's132', /^By the clock Mika Marrow was 0\.018\ss quicker$/, /^Too close for GPS to be sure \(under 0\.07\ss\)\.$/]]) {
      step(`from the ranking, ${name}`)
      await page.goto('about:blank')
      await go('?social-as=apex_otter#/track/cinder-point')
      await page.getByRole('link', { name: `${name}: compare with my lap` }).first().click()
      await page.waitForURL(/#\/compare\//)
      // In some weeks they have a duel with who looks, and the lap they drove in it is their best then: the one asked about here is still there.
      if (!page.url().includes(`/compare/${lap}/`)) { await page.goto('about:blank'); await go(`?social-as=apex_otter#/compare/${lap}/s187`) }
      await page.locator('.cs-first').waitFor()
      await page.locator('.cs-most').waitFor()
      const [b, small, at, film] = await Promise.all([page.locator('.cs-first b').innerText(), page.locator('.cs-first small').innerText(), page.locator('.cs-first').boundingBox(), page.locator('.cs-pin').boundingBox()])
      expect(says.test(b) && sure.test(small) && at.y + at.height <= film.y + 1, `first it says: ${b} | ${small}, at ${Math.round(at.y)}, the films at ${Math.round(film.y)}`)
      // Every other figure of seconds on the first screen says of what it is.
      const [gap, most] = await Promise.all([page.locator('.cmp-stage > .cmp-delta').innerText(), page.locator('.cs-most > button > span').innerText()])
      expect(/so far/.test(gap) && /^In C\d+: [a-z].*\s+\d\.\d\d s lost$/.test(most), `on the film: ${gap} | ${most}`)
    }
    step('in a post')
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/')
    const post = page.locator('article', { hasText: 'Comparison' }).filter({ hasText: 'Wet Line Wren' }).filter({ has: page.locator('.an-result') }).first()
    await post.locator('.an-result').scrollIntoViewIfNeeded()
    expect(/^Wet Line Wren was 0\.114\ss quicker than you$/.test(await post.locator('.an-result b').innerText()) && !(await post.locator('.k-delta').count()), `the post says ${await post.innerText()}`)
    await post.locator('.an-live').waitFor()
    expect(!(await post.locator('.cmp-delta').isVisible()), 'while it plays a second gap stands on it')
    step('in a message')
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/compare/s111/s187')
    await on('button', 'Send', { exact: true }).click()
    await on('dialog', /^Send/).getByText(/^Chicane Moth was 0\.240\ss quicker than Apex Otter$/).waitFor()
  } },
  // Nor is the line under a phone's film of the corner before it.
  'compare-line-of-what-plays': { as: PHONE, walk: async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/compare/s156/s1')
    await on('button', /^C8 with the way out/).click()
    await until(page, () => document.querySelector('.cmp-scrub input').min > 500, 'it plays nothing of its own')
    if (await on('button', 'Pause').first().isVisible()) await on('button', 'Pause').first().click()
    // It begins before the corner, where the one before it is still the nearer.
    await page.locator('.cmp-scrub input').evaluate((e) => { e.value = e.min; e.dispatchEvent(new Event('input', { bubbles: true })) })
    await page.waitForTimeout(500)
    const name = await page.locator('.wy-n').innerText()
    expect(/^C8/.test(name), `C8 and the way out of it is what plays, the line under the film is of ${name}`)
  } },
  // What plays is what is offered to be tried and kept.
  'compare-try-what-plays': async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/compare/s156/s1')
    await on('button', /^C8 with the way out/).click()
    await page.getByRole('region', { name: /^To try in C8|^C8: nothing to try/ }).waitFor({ timeout: 4000 }).catch(async () => { throw new Error(`C8 plays with the way out of it, and beside it is: ${(await page.locator('.ti').innerText()).slice(0, 60)}`) })
  },
}
