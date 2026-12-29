// Laps that go from one person to another as files and links. Loaded by ../smoke.mjs, which says how to run them.

import { dansFiles, demo, expect, RECORDING, savedFile, take, until, voice } from '../smoke-kit.mjs'

export default {
  // Four laps in one file (WEB-284): the friend, in another browser, sees four passes of a corner.
  'friend-several-laps': async ({ page, ctx, go, on, step }) => {
    // Without the demo's film: with it the sheet first makes two videos (9 s on a Mac, 27 s with no encoder in hardware), and which of its lines this
    // walk met was luck: "2 more" also stands there for a moment between the two presses (WEB-338). Laps with film: the walks on sending one.
    await page.addInitScript(() => { const can = HTMLMediaElement.prototype.canPlayType; HTMLMediaElement.prototype.canPlayType = function (t) { return /avc1\.64001f/.test(t) ? '' : can.call(this, t) } })
    await demo({ go, on })
    await page.evaluate(() => { location.hash = '#/compare/open-4/open-7' })
    step('the file')
    await on('button', 'Send to a friend').click()
    await on('dialog', 'About this lap').waitFor().catch(async () => { throw new Error(`no sheet after the press; the page: ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300)}`) })   // once in 28, under load (WEB-338)
    await on('dialog', 'About this lap').getByRole('button', { name: 'Next' }).click()
    await on('textbox', 'Your name').fill('Wanda')
    await on('button', 'Continue').click()
    const sheet = on('dialog', 'Send to a friend')
    for (const lap of ['0:45.420', '0:45.632']) await sheet.getByRole('button', { name: lap, exact: true }).click()
    await sheet.getByText('3 more of your laps, without video').waitFor()
    const save = sheet.getByRole('button', { name: /^Save file\s*\d+ [KM]B$/ })
    await save.click({ timeout: 40_000 })
    await sheet.getByText(/\.pacerlap, \d+/).waitFor()
    const file = await savedFile(page)
    step('at the friend')
    const other = await ctx.browser().newContext()
    try {
      const p = await other.newPage()
      const log = []   // where the page went, said when the laps do not come: seen twice in a full run, never alone (WEB-287)
      p.on('framenavigated', (f) => log.push(f.url().split('#')[1])); p.on('pageerror', (e) => log.push(String(e)))
      p.setDefaultTimeout(30_000)
      await p.goto(page.url().replace(/#.*/, '#/friends'))
      const pick = p.waitForEvent('filechooser')
      await p.getByRole('button', { name: /^Open a (friend's )?file$/ }).first().click()
      await (await pick).setFiles({ name: 'Wanda.pacerlap', mimeType: 'application/octet-stream', buffer: file })
      await p.waitForURL(/#\/compare\//)
      await p.goto(`${p.url().replace(/\?.*/, '')}?p=c3`)
      await p.getByRole('region', { name: "Wanda's laps in C3" }).getByText('4 laps here').waitFor().catch((e) => { throw new Error(`at ${p.url().split('#')[1]}, after ${log.join(' > ')}: ${e.message}`) })
    } finally { await other.close() }
    return `${Math.round(file.length / 1000)} KB`
  },
  // A friend's lap stays in sight (WEB-288): it waits on Home after a reload, one's own video goes to it, and their next lap meets their last.
  'friend-returns': async ({ page, ctx, go, on, step, url }) => {
    step("Dan's two files")
    const files = await dansFiles(ctx, url, [[1, 2], [2, 3]])
    step('it waits on Home')
    await page.addInitScript(() => { delete window.showOpenFilePicker })
    await go('#/')
    await page.waitForFunction(() => document.querySelector('main')?.textContent.trim())
    // Chosen where a video is: what somebody new presses with the file he was sent (SRV-79).
    await on('button', 'Add your video').click()
    const [sent] = await Promise.all([page.waitForEvent('filechooser'), on('button', 'I have such a file').click()])
    await sent.setFiles({ name: 'one.pacerlap', mimeType: 'application/octet-stream', buffer: Buffer.from(files[0]) })
    await on('heading', 'Dan sent you this lap').waitFor()
    await go('#/')
    await page.reload()
    await on('region', 'From a friend').getByText('Dan is waiting for your lap').waitFor()
    step('my video goes to it')
    const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('region', 'From a friend').getByRole('button', { name: 'Add my video' }).click()])
    await asked.setFiles(RECORDING)
    await page.waitForURL(/#\/compare\/f-[^/]+\/open-/, { timeout: 40_000 })
    await on('button', 'Answer with my lap').waitFor()
    step('my recording is at the track his file names')
    await on('link', 'Back to the recording').click()
    await until(page, () => document.querySelector('.track-name')?.textContent === 'Harbour Loop', 'my analysis does not know the track', undefined, 8000)
    await page.goBack()
    await on('button', 'Answer with my lap').waitFor()
    const beside = new URL(page.url()).hash
    step('the second lap')
    const taken = take(page, files[1], 'two.pacerlap')
    // While it is read Compare writes what it shows into its address, a while after it opened (?ch=…): that is no other page, and on a busy machine the lap
    // was then only offered in a line (SRV-36). Here it is written in that very moment.
    await page.evaluate(() => history.replaceState(history.state, '', `${location.hash.split('?')[0]}?ch=speed`))
    await taken
    await on('heading', /^Dan is back: −0\.\d\d s$/).waitFor()
    await page.waitForURL(/#\/compare\/f-[^/]+\/f-/)
    await page.waitForTimeout(1000)
    expect(/#\/compare\/f-[^/]+\/f-/.test(page.url()), `not against Dan's own lap: ${page.url()}`)
    await go('#/compare')
    for (const n of [/^My best before/, /^Send my lap/, /^Open a file/]) await on('button', n).first().waitFor()
    const ways = (await page.locator('.ways').innerText()).replace(/\n+/g, ', ')
    step('an answer that is saved is not with him yet')
    await page.evaluate((h) => { location.hash = h }, beside)
    await on('button', 'Answer with my lap').click()
    await on('dialog', 'About this lap').getByRole('button', { name: 'Next' }).click()
    const name = on('textbox', 'Your name')
    await page.getByRole('textbox', { name: /^(Your name|A note)$/ }).first().waitFor()
    if (await name.count()) { await name.fill('Mia'); await on('button', 'Continue').click() }
    await on('button', /^Save file/).click()
    await on('button', 'Done').click()
    await on('heading', 'Saved for Dan. Did you send it?').waitFor()
    await on('button', 'Yes, sent').click()
    await on('heading', 'You sent Dan your lap').waitFor()
    step('what he did stands before what is invented')
    await page.evaluate(() => { location.hash = '#/activity' })
    await on('heading', 'From friends').waitFor()
    await page.waitForTimeout(500)
    const rows = await page.locator('.ac section[aria-labelledby] li').evaluateAll((l) => l.filter((x) => x.querySelector('.ac-what')).map((x) => x.querySelector('.ac-what').innerText.replace(/\n/g, ' ')))
    expect(/^Dan /.test(rows[0]) && !/Sample/.test(rows[0]) && rows.slice(1).every((x) => /^(You|Dan) /.test(x) || /· Sample$/.test(x)), rows.join(' | '))
    return ways
  },
  /** Three people, each with a browser of their own (WEB-287): two laps go to a coach as files, and what the coach says of them comes back as one. */
  'three-people': async ({ person, step }) => {
    const [dan, mia, coach] = [await person(), await person(), await person()]
    const named = async ({ page, on }, name) => {
      const who = on('dialog', 'Your name and picture')
      await who.getByRole('textbox').first().fill(name)
      await who.locator('button[type=submit]').click()
    }
    const saved = async ({ page, on }) => {
      await page.evaluate(() => { window.__saved = null })
      await on('button', /^Save file/).click()
      await on('heading', /^File saved\. Send it to .* yourself$/).waitFor()
      const said = await on('heading', /^File saved/).innerText(), got = await page.evaluate(async () => { const f = await (await (await navigator.storage.getDirectory()).getFileHandle(window.__saved)).getFile(); return { name: window.__saved, bytes: [...new Uint8Array(await f.arrayBuffer())] } })
      await on('button', 'Done').click()
      return { said, name: got.name, mimeType: 'application/x-pacerlap', buffer: Buffer.from(got.bytes) }
    }
    const opened = async ({ page, go, on }, ...files) => {
      await go('#/friends')
      const [choose] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Open (a friend's file|files)$/).click()])
      await choose.setFiles(files)
    }
    const own = async (who, name, lap) => {
      step(`${name}'s lap`)
      await demo(who)
      await who.page.evaluate((lap) => { location.hash = `#/compare/${lap}` }, lap)
      await who.on('button', 'Send to a friend').click()
      await who.on('dialog', 'About this lap').getByRole('button', { name: 'Next' }).click()
      await named(who, name)
      const other = who.on('switch', /^My other lap/)
      if (await other.waitFor({ timeout: 5000 }).then(() => true, () => false) && await other.getAttribute('aria-checked') === 'true') await other.click()
      return saved(who)
    }
    // Of two own laps the quicker goes (WEB-345), and one recording is everybody's here: two people need two pairs with another best.
    const a = await own(dan, 'Dan', 'open-4/open-3'), b = await own(mia, 'Mia', 'open-2/open-5')
    step('the coach opens both')
    await opened(coach, a, b)
    await coach.on('link', 'Compare all').click()
    await coach.on('heading', /^(Dan and Mia|Mia and Dan) sent you their laps$/).waitFor()
    step('and reviews them')
    await coach.on('button', 'Review these laps').click()
    await coach.on('button', 'Note here').click()
    await coach.on('textbox', /^Note A/).fill('Brake later here, both of you')
    await coach.page.getByRole('main').getByRole('button', { name: 'Save', exact: true }).click()
    await coach.on('button', /^Send to (Dan and Mia|Mia and Dan)$/).click()
    await named(coach, 'Carla')
    const c = await saved(coach)
    expect(/Dan and Mia|Mia and Dan/.test(c.said), c.said)
    for (const [who, name, other] of [[dan, 'Dan', 'Mia'], [mia, 'Mia', 'Dan']]) {
      step(`${name} opens it`)
      await opened(who, c)
      await who.on('heading', 'Carla').waitFor()
      await who.page.getByText(new RegExp(`To .*${other}`)).first().waitFor()
      await who.page.getByText('Brake later here, both of you').first().waitFor()
      await who.page.getByText(new RegExp(`^(You, against ${other}|${other}, against you)$`)).first().waitFor()   // WEB-306: whose figures they are
    }
    step('Dan answers, and the talk goes along')
    await dan.page.getByRole('main').getByRole('button', { name: 'Your turn', exact: true }).click()
    await dan.on('heading', 'Your turn').waitFor()
    await dan.on('button', 'Send a few words').click()
    const sheet = dan.on('dialog', /^Send to /)
    await sheet.getByRole('textbox').fill('I will try that on Sunday')
    expect(await sheet.getByRole('switch', { name: /^The talk so far/ }).getAttribute('aria-checked') === 'true', 'the talk does not go along by itself to those who are in it')
    // They have the lap already: its film is left out, by itself (WEB-308).
    const film = sheet.getByRole('switch', { name: /^Video/ })
    await until(dan.page, () => !/Preparing/.test(document.querySelector('.save-rows')?.textContent ?? 'Preparing'), 'the film is not ready', undefined, 60_000)
    if (await film.count()) expect(await film.getAttribute('aria-checked') === 'false' && /[KM]B/.test(await film.innerText()), `a few words take the film along: ${await film.innerText()}`)
    await sheet.getByText(/^In it/).waitFor()
    expect(!/video/.test(await sheet.locator('.save-says p').first().innerText()), await sheet.locator('.save-says').innerText())
    const d = await saved(dan)
    expect(d.buffer.length < 2e6, `a few words are ${d.buffer.length} bytes`)
    step('saved is not sent')
    await dan.on('heading', /^Saved for .*\. Did you send it\?$/).waitFor()
    await dan.on('button', 'Yes, sent').click()
    await dan.on('heading', /^Waiting for /).waitFor()
    await dan.page.reload()
    await dan.on('heading', /^Waiting for /).waitFor()
    step('and Carla reads it as a story')
    await opened(coach, d)
    await coach.on('heading', 'Dan').waitFor()
    await coach.page.getByText('I will try that on Sunday').waitFor()
    await coach.on('button', /^1 of 3: You$/).click()
    await coach.page.getByText('Brake later here, both of you').first().waitFor()
    return c.said
  },
  /** Two friends, the whole way and back (WEB-345): a note at a corner out of a new recording, seen first where it opens; an answer that is known to be one;
   *  its corner on the card; and the first file once more. Their next lap: `friend-returns`. */
  'two-friends': async ({ person, step }) => {
    const wanda = await person(), mika = await person(), next = ({ page }) => page.getByRole('dialog').getByRole('button', { name: 'Next', exact: true })
    await wanda.page.setViewportSize({ width: 390, height: 844 })
    for (const { page } of [wanda, mika]) await page.addInitScript(() => { delete window.showOpenFilePicker })
    await voice(mika.page)
    const save = async ({ page, on }) => { await on('button', /^Save file/).click(); await on('button', 'Copy words to go with it').waitFor(); const buffer = await savedFile(page); await on('button', 'Done').click(); return { name: 'lap.pacerlap', mimeType: 'application/octet-stream', buffer } }
    const open = async ({ page, go, on }, file) => { await go('#/friends'); const [pick] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Open (a friend's file|a file|files)$/).first().click()]); await pick.setFiles(file) }
    step('Wanda writes at a corner')
    const { page, go, on } = wanda
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await on('group', 'Do laps begin there?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor({ state: 'attached' })
    await page.evaluate(() => { location.hash = '#/compare/open-2/open-1?p=c6' })
    await on('button', 'Record your voice').first().click()
    await on('button', 'Write').click()
    await on('textbox', 'Your name').fill('Wanda')
    await on('button', 'Continue').click()
    await next(wanda).click()
    await on('textbox', /^Note A/).fill('I brake too early here')
    await page.getByRole('main').getByRole('button', { name: 'Save', exact: true }).click()
    await on('button', /^Send to a friend/).first().click()
    const first = on('dialog', 'Send to a friend')
    await first.getByText('0:45.456').first().waitFor()   // the quicker of the two
    await first.getByText(/^In it/).waitFor()
    const one = await save(wanda)
    step('Mika sees what was said, and adds a video')
    await open(mika, one)
    await mika.page.waitForURL(/#\/talk\//)
    await mika.page.getByText(/^Sent you this · Harbour Loop/).waitFor()
    await mika.page.getByText('I brake too early here').first().waitFor()
    await mika.page.getByRole('main').getByRole('button', { name: 'Your turn', exact: true }).click()
    const [asked] = await Promise.all([mika.page.waitForEvent('filechooser'), mika.on('button', 'Add my video').click()])
    await asked.setFiles(RECORDING)
    await mika.page.waitForURL(/#\/compare\/f-[^/]+\/open-/, { timeout: 40_000 })
    step('Mika answers with a talk')
    await mika.on('button', 'Record your voice').first().click()
    await mika.on('button', 'Without sound').click()
    await mika.on('button', 'Stop').waitFor()
    await mika.page.waitForTimeout(1500)
    await mika.on('button', 'Stop').click()
    await mika.on('button', 'Send to Wanda').click()
    await mika.on('textbox', 'Your name').fill('Mika')
    await mika.on('button', 'Continue').click()
    await mika.on('dialog', 'About this lap').getByText('Only you see it here').waitFor()
    await next(mika).click()
    await mika.on('dialog', 'Answer Wanda').waitFor()
    const two = await save(mika)
    await mika.on('heading', 'Saved for Wanda. Did you send it?').waitFor()
    step('Wanda takes a corner')
    await open(wanda, two)
    await on('heading', 'Mika').waitFor()
    await on('button', 'Keep').first().click()
    await on('button', 'See it').click()
    await page.waitForURL(/#\/card/)
    step('the first file again')
    await open(mika, one)
    await mika.page.getByText('This lap was here already.').waitFor()
    await mika.on('heading', 'Saved for Wanda. Did you send it?').waitFor()
  },
  /** A copied link says where it opens, and a lap of mine is offered as a file instead (WEB-308). */
  'link-says-where': async ({ page, go, on, step, person }) => {
    await page.addInitScript(() => { navigator.clipboard.writeText = async (s) => { window.__copied = s } })
    const copy = async (said) => { await on('button', 'Copy a link to this view').click(); await page.getByText(said).waitFor(); return page.evaluate(() => window.__copied) }
    step('two laps of the sample')
    await go('#/compare/s156/s1')
    const link = await copy('Link copied. It opens on this computer only.'), other = await person()
    await other.page.goto(link)
    await other.on('button', 'Copy a link to this view').waitFor()
    step('a lap of mine')
    await demo({ go, on })
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
    await on('menuitem', /^Post lap/).click()
    const words = 'To be linked', sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
    await sheet.getByRole('button', { name: 'Post', exact: true }).click()
    await page.getByRole('article').filter({ hasText: words }).getByRole('button', { name: 'Send', exact: true }).first().click()
    await on('button', 'Copy link').click()
    await page.getByText('Link copied. It opens in this browser only.').waitFor()
    step('as a file instead')
    await on('button', 'Send a file').click()
    await on('textbox', 'Your name').fill('Mia')
    await on('button', 'Continue').click()
    await on('dialog', 'Send to a friend').getByText(/^In it/).waitFor()
  },
}
