// Saving, sending, posting and writing, as somebody does who knows it from elsewhere (SRV-101; docs/walks). Loaded by ../smoke.mjs, which says how to run them.

import { expect, PHONE, RECORDING, rest, until } from '../smoke-kit.mjs'

export default {
  // Two of six could not find how a lap gets into a collection: Save did not say it, a new one was empty with no way to fill it, and sent it was two laps compared.
  'saved-into-a-collection': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const save = async (n) => { await go(`?social-as=apex_otter#/lap/s${n}`); await on('button', 'Save').first().click(); await on('button', 'Add to collection').waitFor() }
    await save(3)
    await save(5)
    step('out of Saved, and the line goes with it')
    await on('button', 'Save').first().click()
    await page.getByText('Removed from Saved').waitFor()
    expect(!(await on('button', 'Add to collection').count()), 'a lap that is no longer saved is still offered to a collection')
    await on('button', 'Save').first().click()
    step('the lap is there before an album that is not')
    await go('?social-as=apex_otter#/me?saved')
    await on('heading', 'All saved').waitFor()
    await page.getByRole('list', { name: 'Saved laps' }).or(page.locator('.sv .pt')).first().waitFor()
    const [laps, albums] = await Promise.all(['All saved', 'Collections'].map((n) => on('heading', n).evaluate((e) => e.getBoundingClientRect().top)))
    expect(laps < albums, 'the empty album comes before the laps')
    step('a new one, filled from what was saved')
    await on('button', 'New collection').click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Hairpins to learn from')
    await on('button', 'Create').click()
    await page.getByRole('main').getByRole('button', { name: 'Add laps' }).last().click()
    const rows = on('dialog', 'Add laps').locator('button[aria-pressed]')
    await rows.nth(1).waitFor()
    for (const i of [0, 1]) await rows.nth(i).click()
    expect((await rows.evaluateAll((l) => l.filter((e) => e.getAttribute('aria-pressed') === 'true').length)) === 2, 'not two chosen')
    // And one nobody saved, by its driver.
    await on('dialog', 'Add laps').getByRole('searchbox', { name: 'Find a lap' }).fill('mika')
    const found = on('dialog', 'Add laps').getByRole('button', { name: /Mika Marrow/ }).first()
    await found.click()
    await page.keyboard.press('Escape')
    await page.getByText(/^3 laps/).waitFor()
    step('sent, it is a collection')
    // Nobody but its owner sees it as it was made: sent so, it was nothing to whoever got it.
    await on('button', 'Send').click()
    await on('dialog', 'Who may see it?').getByRole('button', { name: 'Everybody' }).click()
    const sheet = on('dialog', 'Send')
    await sheet.getByText('Hairpins to learn from').waitFor()
    await sheet.getByText('Collection · 3 laps').waitFor()
  } },
  // A name typed left everybody in the list, so whoever was meant was far below; and an address of a page here was words (SRV-101).
  'found-by-name-and-written-to': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/messages')
    await on('button', 'New message').click()
    const sheet = on('dialog', 'New message'), rows = sheet.getByRole('group', { name: 'Drivers' }).getByRole('button'), find = sheet.getByRole('searchbox', { name: 'Search drivers' })
    await rows.nth(5).waitFor()
    await find.fill('kerb her')
    expect((await rows.count()) === 1 && /Kerb Heron/.test(await rows.first().innerText()), `searched for, there are ${await rows.count()}`)
    await rows.first().click()
    expect(!(await find.inputValue()) && (await rows.count()) > 5, 'the name stays in the way of the next one')
    await sheet.getByRole('button', { name: 'Chat', exact: true }).click()
    step('an address')
    const chat = page.getByRole('region', { name: 'Kerb Heron' }), href = new URL('#/lap/s3', page.url()).href
    await chat.getByRole('textbox').fill(`This one: ${href}.`)
    await chat.getByRole('button', { name: 'Send', exact: true }).click()
    await chat.getByRole('link', { name: href }).click()
    await page.waitForURL(/#\/lap\/s3$/)
  } },
  // "Nobody by that name." was said to the name of a group one is in: a lap went to it only from its own conversation (SRV-101).
  'a-lap-goes-to-a-group': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/lap/s3')
    await on('button', 'Send').click()
    await on('dialog', 'Send').getByRole('button', { name: 'Send to Sunday crew' }).waitFor()
    await on('button', 'Write a message with it').click()
    const sheet = on('dialog', 'Send to'), rows = sheet.getByRole('group', { name: 'Drivers and groups' }).getByRole('button'), find = sheet.getByRole('searchbox', { name: 'Search drivers and groups' })
    await rows.nth(5).waitFor()
    const crew = rows.filter({ hasText: 'Sunday crew' }), within = (await crew.locator('.k-meta').innerText()).split(/[ ,]/)[0]
    await find.fill(within)
    expect(await crew.count() === 1 && !/Sunday crew/.test(await rows.first().innerText()), `"${within}" finds ${await crew.count()} groups, and first ${await rows.first().innerText()}`)
    await find.fill('sunday')
    expect(await rows.count() === 1, `by its name there are ${await rows.count()}`)
    await rows.first().click()
    await sheet.getByRole('button', { name: 'Leave out Sunday crew' }).waitFor()
    await sheet.getByRole('textbox', { name: 'Write a message' }).fill('The quickest of us')
    await sheet.getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByText('Sent to Sunday crew').waitFor()
    await sheet.waitFor({ state: 'detached' })
    step('in New message too')
    await go('#/messages')
    await on('button', 'New message').click()
    await on('searchbox', 'Search drivers and groups').fill('sunday')
    await on('dialog', 'New message').getByRole('button', { name: /^Sunday crew/ }).click()
    const said = page.getByRole('region', { name: 'Sunday crew' }).getByRole('listitem').filter({ hasText: 'The quickest of us' })
    await said.waitFor()
    expect(await said.locator('.cc').count() === 1, 'the lap is not with the words')
  } },
  // A comment was written, and corrected, in a slit of one line; what a field had no room for went without a word; and Save was below every track (SRV-101).
  'words-that-can-be-read': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const long = 'Geschwindigkeitsbegrenzung hin oder her, hier bremst du viel zu früh, und am Ausgang fehlt der Schwung.'
    const whole = async (box, what) => { const [seen, all] = await box.evaluate((e) => [e.clientHeight, e.scrollHeight]); expect(seen >= all - 1 && seen > 60, `${what}: ${seen} px of ${all} are seen`) }
    await go('?social-as=apex_otter#/lap/s3')
    await on('button', /comments?$/).or(page.getByRole('main').getByRole('button', { name: /[Cc]omment/ })).first().click()
    const box = page.getByRole('combobox', { name: 'Add a comment' }).filter({ visible: true }).last()
    await box.click()
    await box.pressSequentially(long)
    await whole(box, 'a comment being written')
    await box.press('Enter')
    const said = page.getByRole('listitem').filter({ hasText: long }).filter({ visible: true }).last()
    await said.waitFor()
    step('two at once are two')
    await box.fill('Kurz danach')
    await box.press('Enter')
    await until(page, () => ![...document.querySelectorAll('dialog textarea')].at(-1).value, 'a comment sent at once after another stays in the field')
    await box.fill('Und noch eins')
    await box.press('Enter')
    for (const t of ['Kurz danach', 'Und noch eins']) await page.getByRole('listitem').filter({ hasText: t }).filter({ visible: true }).first().waitFor()
    step('an answer is seen where it went')
    const first = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Reply' }) }).filter({ visible: true }).nth(1)
    await first.getByRole('button', { name: 'Reply' }).first().click()
    const to = page.getByRole('combobox', { name: /^Reply to/ }).filter({ visible: true }).last()
    await to.pressSequentially('Eine Antwort, die man sehen will')
    await to.press('Enter')
    const answer = page.getByText('Eine Antwort, die man sehen will').filter({ visible: true }).last()
    await answer.waitFor()
    // It is brought there smoothly, and slowly on a busy machine.
    await until(page, () => { const e = [...document.querySelectorAll('dialog .cm-list li')].filter((x) => x.innerText.includes('Eine Antwort')).at(-1), r = e?.getBoundingClientRect(), h = r && document.elementFromPoint(r.left + 60, r.bottom - 6); return !!h && e.contains(h) }, 'the answer lies under the field, or out of sight', undefined, 5000)
    step('corrected')
    await said.getByRole('button', { name: /^More/ }).first().click()
    await on('button', 'Edit').click()
    const again = page.getByRole('combobox', { name: 'Your comment' })
    await whole(again, 'a comment being corrected')
    await page.keyboard.press('Escape')
    step('a profile')
    await go('?social-as=apex_otter#/me')
    await on('button', 'Edit profile').click()
    const sheet = on('dialog', 'Edit profile'), save = sheet.getByRole('button', { name: 'Save' }), bio = sheet.getByRole('textbox', { name: 'Bio' })
    await save.waitFor()
    await rest(sheet)
    const at = await save.boundingBox()
    expect(at.y + at.height <= 844, `Save is at ${at.y} of a window of 844`)
    await bio.fill('x'.repeat(158))
    await bio.press('End')
    await bio.pressSequentially('yz')
    // "Almost full: …" comes from the first of these letters on, and is right (SRV-101): word for word, or it is taken for the other.
    await page.getByText('Almost full: 160 letters at most', { exact: true }).waitFor()
    expect(!(await page.getByText('Full: 160 letters at most', { exact: true }).count()), 'a field that is not full says it is')
    await bio.pressSequentially('!')
    await page.getByText('Full: 160 letters at most', { exact: true }).waitFor()
    step('a helmet by the arrows')
    const helmets = sheet.getByRole('radiogroup', { name: 'Helmet' }).getByRole('radio')
    await helmets.first().focus()
    await page.keyboard.press('ArrowRight')
    expect(await helmets.nth(1).evaluate((e) => e === document.activeElement && e.getAttribute('aria-checked') === 'true' && e.tabIndex === 0), 'the arrow does not choose the next helmet')
    expect((await helmets.evaluateAll((l) => l.filter((e) => e.tabIndex === 0).length)) === 1, 'Tab comes to more than one helmet')
  } },
  // Another's lap: its link is at hand, its picture has its driver on it, and a story is looked at before it is up, and says who drove (SRV-101).
  'anothers-lap-passed-on': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/lap/s3')
    const who = (await page.getByRole('main').getByRole('link', { name: /@/ }).first().innerText()).split('\n')[0].trim(), send = on('dialog', 'Send')
    await on('button', 'Send').first().click()
    await send.getByText('Copy link').waitFor()
    const rows = await send.locator('.sd-acts').innerText(), at = (x) => rows.indexOf(x)
    expect(at('Copy link') < at('Add to story') && at('Copy link') < at('Challenge to a duel'), `the link is below: ${rows}`)
    step('a picture')
    await send.getByRole('button', { name: 'Picture', exact: true }).click()
    const picture = on('dialog', 'Picture')
    await picture.getByRole('button', { name: 'Save', exact: true }).waitFor()
    expect(!(await picture.getByText('Driver', { exact: true }).count()), "its driver's name can be left off another's lap")
    await page.keyboard.press('Escape')
    step('a story')
    await on('button', 'Send').first().click()
    await send.getByRole('button', { name: 'Add to story' }).click()
    const story = on('dialog', 'Add to your story')
    await story.getByRole('textbox', { name: 'Your words' }).fill('Look at that exit')
    await story.getByRole('button', { name: 'Add to story' }).click()
    await on('button', 'View').click()
    await page.getByText('Look at that exit').waitFor()
    expect((await page.locator('.st-place').first().innerText()).startsWith(who), `the story does not say ${who} drove: ${await page.locator('.st-place').first().innerText()}`)
  } },
  // One track was drawn turned and cropped anew in every tile, so that it was another track to four of six.
  'one-track-one-way-up': { as: PHONE, walk: async ({ page, go, step }) => {
    await go('?social-as=apex_otter#/me')
    step('the tiles of one driver')
    /** How wide the line lies for its height, by the track, in each drawing there is. */
    const shapes = () => page.locator('.pt').evaluateAll((l) => l.flatMap((tile) => {
      const c = tile.querySelector('.k-art canvas'), at = / at ([^,]+)/.exec((tile.querySelector('[aria-label]') ?? tile).getAttribute('aria-label') ?? '')?.[1]
      if (!c?.width || !c.height || !at) return []
      const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height), xs = [], ys = []
      for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (data[4 * (y * c.width + x)] > 210) { xs.push(x); ys.push(y) }
      if (xs.length < 40) return []
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys)
      return [{ at, is: w / h, cut: w > c.width - 6 || h > c.height - 6 }]
    }))
    let tiles = []
    for (let i = 0; i < 60 && tiles.length < 6; i++) { await page.waitForTimeout(250); tiles = await shapes() }
    expect(tiles.length >= 6 && new Set(tiles.map((t) => t.at)).size < tiles.length, `${tiles.length} drawings, none of one track`)
    expect(tiles.every((t) => !t.cut && Math.abs(t.is / tiles.find((o) => o.at === t.at).is - 1) < 0.12), `the same track, wide for high: ${tiles.map((t) => `${t.at} ${t.is.toFixed(2)}${t.cut ? ' cut' : ''}`).join(', ')}`)
  } },
  // "Edit, audience, delete" was a row that led to the lap's page, where its menu had to be found again.
  'own-lap-edited-where-it-is': { as: PHONE, walk: async ({ page, go, on, step }) => {
    // One's own, posted: what the sample's drivers have is written nowhere, and stays as it was.
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await on('group', 'Is this the start line?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor({ state: 'attached' })
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).first().click()
    await on('menuitem', /^Post lap/).click()
    await page.getByRole('dialog').filter({ hasText: 'Post a lap' }).getByRole('button', { name: 'Post', exact: true }).click()
    await on('group', 'Your new post').waitFor()
    await page.keyboard.press('Escape')
    const card = page.locator('article').filter({ hasText: 'Harbour Loop' }).first()
    await card.getByRole('button', { name: /^More about/ }).first().click()
    const menu = on('dialog', 'Your lap')
    step('its words')
    await menu.getByRole('button', { name: 'Edit', exact: true }).click()
    const form = on('dialog', /^Edit/)
    await form.getByRole('combobox', { name: 'Caption' }).fill('Later on the brakes')
    await form.getByRole('button', { name: 'Save', exact: true }).click()
    await card.getByText('Later on the brakes').waitFor()
    step('who sees it, and it is still so')
    await menu.getByRole('radio', { name: 'Only me' }).click()
    await page.getByText('Only you can see it').waitFor()
    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    await card.getByRole('button', { name: /^More about/ }).first().click()
    expect(await menu.getByRole('radio', { name: 'Only me' }).getAttribute('aria-checked') === 'true', 'opened again it says that everybody sees it')
    const inks = await Promise.all(['Edit', 'Delete'].map((n) => menu.getByRole('button', { name: n, exact: true }).evaluate((e) => getComputedStyle(e).color)))
    expect(inks[0] !== inks[1], 'Delete looks as Edit does: the menu came without its look')
    step('gone, and one is where one was')
    const was = page.url()
    await menu.getByRole('button', { name: 'Delete', exact: true }).click()
    await menu.getByRole('button', { name: /for good\?$/ }).click()
    await page.getByText('Post deleted').waitFor()
    await menu.waitFor({ state: 'hidden' })
    expect(!(await page.getByText('Later on the brakes').count()), 'the lap that is gone is still in sight')
    expect(page.url() === was, `after Delete one is at ${page.url()}`)
  } },
  // Once a film is in nothing said Post, and "Share" led to the analysis: all six of the second round were held up there, the dearest halt of all.
  'film-in-then-post': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    step('Post is there without a scroll, under what the page says first')
    const post = on('button', 'Post this lap')
    await post.waitFor({ timeout: 40_000 })
    const [at, said, high] = await Promise.all([post.evaluate((e) => e.getBoundingClientRect().bottom), page.locator('.db-find, .db-none').first().evaluate((e) => e.getBoundingClientRect().bottom), page.evaluate(() => innerHeight)])
    expect(at <= high && said < at, `Post ends at ${at} of ${high}, what is said first at ${said}`)
    step('and it is the sheet that posts')
    await post.click()
    const sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('button', { name: 'Post', exact: true }).waitFor({ timeout: 8000 })
    await sheet.getByText(/guessed the start line/).waitFor()
  } },
  // The film runs by itself, and where it was is no place one meant; where one drew the lap to is.
  'comment-where-one-went': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/lap/s3')
    const say = () => page.getByRole('main').getByRole('button', { name: /comments?$/ }).first().click(), lap = page.getByRole('radio', { name: 'Whole lap' })
    await page.waitForTimeout(1500)
    await say()
    await lap.waitFor()
    expect(await lap.getAttribute('aria-checked') === 'true', 'a place is meant that nobody went to')
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    step('drawn to a place')
    await page.getByRole('slider', { name: 'Place on the lap' }).first().fill('600')
    await say()
    await lap.waitFor()
    await page.waitForTimeout(400)
    expect(await lap.getAttribute('aria-checked') === 'false', 'drawn to a place, the whole lap is meant')
  } },
  // What one sends in a chat is one's own lap: theirs stood there, and one's own behind a tab.
  'own-laps-first-in-a-chat': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('?social-as=apex_otter#/u/kerb_heron')
    await page.getByRole('main').getByRole('button', { name: 'Message' }).or(page.getByRole('main').getByRole('link', { name: 'Message' })).first().click()
    await on('button', 'Attach a lap or a comparison').click()
    const sheet = on('dialog', 'Attach'), first = sheet.locator('.ap-list button').first()
    await first.waitFor()
    expect(!/Kerb Heron/.test(await sheet.locator('.ap-list').innerText()), 'theirs come first')
    step('and it goes')
    await first.click()
    await on('button', 'Attach lap').click()
    const chat = page.getByRole('region', { name: 'Kerb Heron' })
    await chat.getByRole('button', { name: 'Send', exact: true }).click()
    await chat.getByRole('link', { name: /^Open the lap/ }).last().waitFor()
  } },
  // A review's one button to send it stood in a column that scrolls by itself, under a page that looked finished.
  'review-sent-from-where-one-is': async ({ page, go, on }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await go('?social-as=apex_otter#/reviews')
    await page.getByRole('main').locator('a[href*="#/review/"]').first().click()
    const note = page.getByRole('textbox', { name: /^Note at/ })
    await note.fill('Brake a little later here')
    await on('button', /^Add note at/).click()
    const send = on('button', /^Send review, 1 note/)
    await send.waitFor()
    const { bottom, high } = await send.evaluate((e) => ({ bottom: e.getBoundingClientRect().bottom, high: innerHeight }))
    expect(bottom <= high, `Send ends at ${Math.round(bottom)} of ${high}`)
  },
}
