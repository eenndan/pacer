// A recording of one's own: the demo, the analysis, the library, a backup. Loaded by ../smoke.mjs, which says how to run them.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { demo, expect, PHONE, plays, RECORDING, savedFile, until, web } from '../smoke-kit.mjs'

export default {
  'analysis-play': async ({ page, go, on }) => {
    await go('#/analysis/an-s171-s4')
    await on('button', /^B C\d/).click()   // its second corner, whichever the figures name
    await on('link', 'Open in Compare').click()
    await on('heading', /loses time$/).waitFor()
  },
  'demo-tabs': async ({ page, go, on }) => {
    await demo({ go, on })
    for (const [tab, there] of [['Corners', 'columnheader'], ['Coaching', 'heading'], ['Stats', 'heading'], ['Marks', 'button']]) {
      await on('tab', tab).click()
      await page.getByRole('tabpanel', { name: tab, exact: true }).getByRole(there).first().waitFor()
    }
    await on('tab', 'Laps').click()
    await page.getByRole('row').filter({ hasText: '0:45.632' }).click()
    await page.getByRole('row', { selected: true }).filter({ hasText: '0:45.632' }).waitFor()
    await plays(page)   // a lap chosen starts by itself
    // Tab goes as the eye does (WEB-251): the video, the map, the chart, then the laps at their right.
    const names = ['Play', 'Track map', 'Speed and gap', 'Laps'], at = await page.evaluate(() => [...document.querySelectorAll('main :is(button, h2, [role=tab])')].map((e) => (e.ariaLabel || e.textContent).trim()))
    const order = names.map((n) => at.findIndex((x) => x === n || (n === 'Play' && x === 'Pause')))
    expect(order.every((n, i) => n >= 0 && (!i || n > order[i - 1])), `the panels do not follow what is seen: ${names.map((n, i) => `${n} ${order[i]}`).join(', ')}`)
  },
  // Half a window, or 200 % on a computer (WEB-263).
  'demo-half-window': async ({ page, go, on }) => {
    await demo({ go, on })
    // Once more in a font a tenth wider than the Mac's, as Linux has them (WEB-280).
    for (const font of ['its own font', 'a wide font']) for (const width of [720, 861, 1001]) {
      if (font === 'a wide font') await page.evaluate(() => document.documentElement.style.setProperty('--font', 'Verdana, "DejaVu Sans"'))
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(400)
      const cut = await page.evaluate(() => ['.laps', '.track-name', '.side-tabs'].flatMap((q) => { const e = document.querySelector(q); return e.scrollWidth > e.clientWidth ? `${q} ${e.scrollWidth} in ${e.clientWidth} px` : [] }))
      expect(!cut.length, `wider than its room at ${width}, ${font}: ${cut.join(', ')}`)
    }
  },
  // SRV-73: two laps of one's own from the analysis page: one press, and it is Compare as with anybody else: the picker gone, the answer, both films moving on
  // the part that costs the most; another lap is one press away, and Back is the recording.
  ...Object.fromEntries([['own-laps'], ['own-laps-phone', PHONE]].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
    await demo({ go, on })
    const picker = on('dialog', 'Compare laps')
    await page.getByRole('main').getByRole('button', { name: 'Compare', exact: true }).first().click()
    await picker.getByRole('button', { name: /^Lap 7/ }).click()
    await page.waitForURL(/#\/compare\/open-4\/open-7/)
    expect(!(await picker.count()), 'the picker stays over the page')
    await page.getByText(/^Lap 4 was \d+\.\d{3}\s+s quicker$/).waitFor()
    await plays(page, 2)
    const said = await page.locator('.cs-most').innerText()
    step('another lap')
    await on('group', 'The laps compared').getByRole('button', { name: /Lap 7/ }).first().click()
    const sheet = on('dialog', 'Another lap instead')
    await sheet.getByRole('button', { name: /Lap 5/ }).first().click()
    await sheet.waitFor({ state: 'hidden' })
    await page.waitForURL(/#\/compare\/open-4\/open-5/)
    await page.getByText(/^Lap 4 was \d+\.\d{3}\s+s quicker$/).waitFor()
    await plays(page, 2)
    step('back, and by C')
    if (as) await on('link', 'Back to the recording').click()   // SRV-74: a phone's bar has no way there
    else await page.goBack()
    await on('group', 'Session summary').waitFor()
    await page.keyboard.press('c')
    await page.waitForURL(/#\/compare\/open-4\/open-\d/)
    if (as) {
      step('on its side: what plays is named clear of the small picture, and under no control')
      await page.setViewportSize({ width: 844, height: 390 })
      const lies = () => page.evaluate(() => { const l = document.querySelector('.cs-most')?.getBoundingClientRect(), s = document.querySelector('.cmp-stage'), v = s?.querySelector(s.dataset.big === '1' ? '.a' : '.b')?.getBoundingClientRect(), b = document.querySelector('.cs-most button')?.getBoundingClientRect(); return l && v && document.querySelector('.cmp[data-full]') ? { over: l.right > v.left && l.left < v.right && l.bottom > v.top && l.top < v.bottom, top: !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.cs-most') } : null })
      await page.locator('.cmp[data-full] .cs-most').waitFor()
      for (const tap of [false, true]) {
        if (tap) await page.touchscreen.tap(420, 150)
        await page.waitForTimeout(600)
        const at = await lies()
        expect(at && !at.over && at.top, `${tap ? 'with' : 'without'} the controls: ${JSON.stringify(at)}`)
      }
      return said.replace(/\s+/g, ' ')
    }
    step('one pass beside the best, on the page itself')
    await page.goBack()
    await on('tab', 'Coaching').click()
    await page.locator('button[aria-label^="Compare at C"][aria-disabled=false]').first().click()
    await page.locator('.cmp-seam').waitFor()
    await plays(page, 2)   // SRV-74: by themselves, and over and over
    const round = async () => { const v = [...document.querySelectorAll('video')].filter((x) => x.getClientRects().length), was = v.map((x) => x.currentTime), n = v.map(() => 0); for (const end = performance.now() + 15_000; performance.now() < end && n.some((k) => k < 1);) { await new Promise((ok) => setTimeout(ok, 40)); v.forEach((x, i) => { if (x.currentTime < was[i] - 0.5) n[i]++; was[i] = x.currentTime }) } return Object.assign({ n }, { films: v.map((x) => ({ t: x.currentTime, on: !x.paused, ready: x.readyState, seeking: x.seeking, rate: x.playbackRate, there: x.isConnected })) }) }
    const goesRound = async (of) => { const turns = await page.evaluate(round); expect(turns.n.length === 2 && turns.n.every(Boolean), `${of}the corner does not go round in both: ${JSON.stringify(turns)}`) }
    await goesRound('')
    expect(await page.locator('.cmp-seam').count(), 'the pair closed by itself')
    await page.keyboard.press('c')
    await page.locator('.cmp-seam').waitFor({ state: 'detached' })
    // SRV-77: a busy page hears late of the first film's pictures, and later still that its seek is over: what waited to play was taken for what had stopped, played on past the corner
    // and closed the pair.
    step('the same where the page hears late that a film is there')
    await page.locator('video').first().evaluate((v) => {
      const real = v.requestVideoFrameCallback.bind(v), seen = []
      let want = null
      const tell = () => { if (want && seen.length) { const f = want; want = null; f(...seen.shift()) } }, each = (...of) => { setTimeout(() => { seen.push(of); tell() }, 300); real(each) }
      real(each)
      v.requestVideoFrameCallback = (f) => { want = f; setTimeout(tell); return 1 }
      v.parentElement.addEventListener('seeked', (e) => { if (e.target !== v || !e.isTrusted || !v.seeks++) return; e.stopImmediatePropagation(); setTimeout(() => v.dispatchEvent(new Event('seeked')), 600) }, true)
    })
    const corners = page.locator('button[aria-label^="Compare at C"][aria-disabled=false]'), many = await corners.count()
    for (let i = 1; i <= 2; i++) {      // another corner each time, so that the film has a way to go
      await page.locator('video').first().evaluate((v) => { v.seeks = 0 })      // the first goes to the corner, the second to where the two start: of that one it hears late
      await corners.nth(i % many).click()
      await page.locator('.cmp-seam').waitFor()
      await goesRound(`heard late, ${i}: `)
      expect(await page.locator('.cmp-seam').count(), `heard late, ${i}: the pair closed by itself`)
      await page.keyboard.press('c')
      await page.locator('.cmp-seam').waitFor({ state: 'detached' })
    }
    return said.replace(/\s+/g, ' ')
  } }])),
  // SRV-74: two laps of one's own that GPS cannot tell apart: one line leads to a lap that was quicker than both in a corner, both films in it, and the page finds that much there too.
  ...Object.fromEntries([['own-laps-level'], ['own-laps-level-phone', PHONE]].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
    await demo({ go, on })
    step('nothing of it where something is told already')
    await go('#/compare/open-4/open-7')
    await on('heading', 'Where Lap 7 loses time').waitFor()
    await page.waitForTimeout(1500)
    expect(!(await on('button', /quicker in C\d+ than/).count()), 'a second thing to do')
    step('one line')
    await go('#/compare/open-3/open-8')
    const line = on('button', /^Lap \d+ was 0\.\d\ss quicker in C\d+ than Lap 8$/)
    await line.waitFor()
    // What stands beside it comes from another file: read in the moment the first was there, it was missing 7 times of 16.
    await page.getByText(/^(Spread over the lap, each part within GPS error|0\.\d\d s shows .+, too little for GPS to be sure there)\.$/).waitFor()
    expect((await line.count()) === 1, 'not one line')
    await on('heading', /^(No one corner stands out|No corner GPS is sure of)$/).waitFor()
    expect(!(await on('heading', /loses time$/).count()), 'a list of what is lost, of laps that lose nowhere')
    const said = await line.innerText(), [, lap, s, corner] = /Lap (\d+) was ([\d.]+)\ss quicker in C(\d+)/.exec(said)
    step('one tap')
    await line.click()
    await page.waitForURL(new RegExp(`#/compare/open-${lap}/open-8`))
    await page.getByText(new RegExp(`^Lap ${lap} was \\S+\\s+s quicker$`)).waitFor()
    await plays(page, 2)
    const what = page.locator('.ti').filter({ hasText: `Try in C${corner}` })
    await what.getByRole('button', { name: 'Keep for next session' }).waitFor()
    // On a phone the line over the box has the figure, and it is said once (SRV-95).
    const there = Number(/(?:\+|Lost in C\d+\s*)(\d+\.\d+)/.exec(await (as ? page.locator('.wy') : what).innerText())?.[1])
    expect(Math.abs(there - Number(s)) < 0.1, `the line says ${s}, the page ${there}`)
    expect(!(await line.count()), 'the line stays where a part is told')
    return `${said.replace(/\s+/g, ' ')}; there +${there}`
  } }])),
  'demo-export-plays': async ({ page, go, on, step }) => {
    await demo({ go, on })
    await on('button', 'Export').click()
    const box = on('dialog', 'Export')
    await box.getByRole('button', { name: 'Corner', exact: true }).click()
    await box.getByRole('button', { name: 'Export', exact: true }).click()
    step('the file')
    await box.getByRole('status').waitFor({ timeout: 60_000 })
    const got = await page.evaluate(async () => {
      const f = await (await (await navigator.storage.getDirectory()).getFileHandle(window.__saved)).getFile(), v = document.createElement('video')
      v.muted = true
      v.src = URL.createObjectURL(new Blob([f], { type: 'video/mp4' }))
      await v.play()
      await new Promise((ok) => setTimeout(ok, 600))
      return { name: window.__saved, bytes: f.size, w: v.videoWidth, h: v.videoHeight, s: v.duration, at: v.currentTime, error: v.error?.message }
    })
    expect(got.bytes > 1e5 && got.w >= 640 && got.s > 1 && got.at > 0.2 && !got.error, `the export does not play: ${JSON.stringify(got)}`)
    return `${got.name}, ${got.w} × ${got.h}, ${got.s.toFixed(1)} s`
  },
  // A first recording, at a track that Pacer does not know: what it says of the driver, then its line, its name, and where my page and Home have it (WEB-289).
  'first-recording': async ({ page, go, on, step }) => {
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    step('the debrief')
    const db = page.locator('dialog.debrief')
    await db.waitFor({ timeout: 40_000 })
    await db.getByRole('button', { name: /^(Compare|Send to a friend)/ }).waitFor()
    expect(await db.locator('.go').count() === 1, 'one main action')
    await db.getByRole('button', { name: 'More', exact: true }).click()
    await db.getByRole('switch', { name: 'New recordings open here' }).waitFor()
    step('another address closes it')
    await page.evaluate(() => { location.hash = '#/library' })
    await db.waitFor({ state: 'detached' })
    await page.evaluate(() => { location.hash = '#/analyse' })
    await on('button', 'Debrief').first().click()
    step('is this the line')
    await db.getByRole('button', { name: 'Close' }).click()
    await on('group', 'Do laps begin there?').waitFor()
    step('the gaps are there while it is a guess')
    const gaps = await page.locator('section.laps tbody tr').evaluateAll((r) => r.map((x) => x.querySelector('.gap')?.textContent ?? ''))
    expect(gaps.filter((g) => /\d/.test(g)).length === gaps.length - 1 && gaps.length > 1, gaps.join('|'))
    // SRV-100: "Pacer guessed the start line. Check it" was answered by none of eight. The straight is said now, and each other one with the best lap from there, on the drawing.
    step('laps begin on another straight, and back')
    await on('group', 'Do laps begin there?').getByRole('button', { name: 'No' }).click()
    const flags = db.locator('.db-flag'), big = async () => (await db.locator('.db-time').innerText()).replace(/\s/g, '')
    await flags.first().waitFor()
    const now = await db.locator('.db-flag[aria-pressed=true]').innerText(), other = db.locator('.db-flag[aria-pressed=false]').first(), there = await other.innerText()
    expect((await big()).startsWith(now), `the flag of now says ${now}, the page ${await big()}`)
    await other.click()
    await db.getByText(/^Laps begin where you said/).waitFor()
    expect(Math.abs(parseFloat((await big()).split(':')[1]) - parseFloat(there.split(':')[1])) < 0.05, `the flag said ${there}, the page ${await big()}`)
    step('a wrong flag is changed where it was pressed')
    await db.getByRole('button', { name: 'Change it' }).click()
    await flags.nth(1).click()
    await db.getByRole('button', { name: 'Change it' }).waitFor()
    step('and its name')
    await db.getByRole('button', { name: 'Name it' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
    expect(!(await page.getByText('Provisional timing').isVisible()), 'the warning is still there')
    step('on Home')
    await page.evaluate(() => { location.hash = '#/' })
    const last = page.locator('.own-last')
    await last.getByText(/Harbour Loop/).waitFor()
    await last.getByText('Only you').waitFor()
    step('on my page')
    await page.evaluate(() => { location.hash = '#/me' })
    await on('heading', /^Your recordings/).waitFor()
    await page.evaluate(() => { location.hash = '#/me?progress' })
    await on('heading', 'Harbour Loop').waitFor()
    step('one press to compare')
    await page.evaluate(() => { location.hash = '#/' })
    await last.getByRole('button', { name: 'Compare' }).click()
    await page.waitForURL(/#\/compare\/[^/]+\/[^/]+/)
  },
  // WEB-307: a recording at a known track with no corner to name opens on its debrief too; its focus corners, and words, go through a backup into another
  // browser; and a video without telemetry is lined up from where it was opened.
  'recordings-open-there': async ({ page, ctx, go, on, step }) => {
    await page.addInitScript(() => { delete window.showOpenFilePicker })
    const db = page.locator('dialog.debrief'), add = async (p, files) => { const pick = p.waitForEvent('filechooser'); await p.evaluate(() => dispatchEvent(new Event('pacer:add'))); await (await pick).setFiles(files) }
    await go('#/analyse')
    await add(page, RECORDING)
    await db.getByRole('button', { name: 'Close' }).click({ timeout: 40_000 })
    await on('group', 'Do laps begin there?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
    // By its place alone another layout there would have its name and its bests (SRV-100).
    const shape = await page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const r = o.result.transaction('social').objectStore('social').getAll(); r.onsuccess = () => { o.result.close(); ok(r.result.find((x) => x.circuit?.name === 'Harbour Loop')?.circuit.shape?.outline.length ?? 0) } } }))
    expect(shape === 64, `the track is saved with ${shape} points of its shape`)
    await on('tab', 'Coaching').click()
    await on('button', /^Add C\d+ to your focus corners/).first().click()
    await on('button', /it is a focus corner|is a focus corner/).first().waitFor()
    step('another lap in its place: each once, though the library has the best of them too')
    await page.keyboard.press('c')
    await page.waitForURL(/#\/compare\/open-\d\/open-\d/)
    await on('group', 'The laps compared').getByRole('button', { name: /Lap \d/ }).first().click()
    const rows = on('dialog', 'Another lap instead').locator('.cp-row')
    await rows.first().waitFor()
    const times = await rows.locator('.k-time').allInnerTexts()
    expect(times.length > 1 && new Set(times).size === times.length, `a lap is listed twice: ${times}`)
    await page.keyboard.press('Escape')
    await page.locator('dialog.k-sheet').waitFor({ state: 'detached' })   // it is modal to its last frame: what is typed until then goes nowhere
    step('the card')
    await page.evaluate(() => { location.hash = '#/card' })
    await page.getByText(/^Your usual \d+\.\d\d s, best \d+\.\d\d s$/).waitFor()
    await page.getByRole('textbox', { name: /in your own words/ }).fill('Wait for the kart')
    await page.waitForTimeout(800)
    const seen = page.viewportSize()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => { location.hash = '#/compare' })
    await on('link', 'Next session').first().waitFor()
    await page.locator('.cv h1').waitFor()
    const tall = (await page.locator('.cv h1').boundingBox()).height
    expect(tall < 50, `the phone's heading breaks: ${tall} px tall`)
    await page.setViewportSize(seen)
    step('back up')
    await page.evaluate(() => { location.hash = '#/library' })
    await on('button', 'Back up, restore and your data').click()
    await page.getByRole('dialog').getByRole('button', { name: /^Back up/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Back up', exact: true }).click()
    await on('heading', 'Backed up').waitFor()
    const file = await savedFile(page)
    const other = await ctx.browser().newContext()
    try {
      const p = await other.newPage(), box = p.getByRole('dialog')
      p.setDefaultTimeout(20_000)
      await p.addInitScript(() => { delete window.showOpenFilePicker })
      await p.goto(page.url())
      const pick = p.waitForEvent('filechooser')
      await p.getByRole('button', { name: 'Back up, restore and your data' }).click()
      await box.getByRole('button', { name: /^Restore/ }).click()
      await (await pick).setFiles({ name: 'Pacer backup.pacerbackup', mimeType: 'application/octet-stream', buffer: file })
      await box.getByRole('button', { name: 'Restore', exact: true }).click()
      await p.getByRole('heading', { name: 'Restored' }).waitFor()
      await p.goto(page.url().replace(/#.*/, '#/card'))
      await p.reload()
      await p.getByText(/^Your usual \d+\.\d\d s, best \d+\.\d\d s$/).waitFor()
      const said = await p.getByRole('textbox', { name: /in your own words/ }).inputValue()
      expect(said === 'Wait for the kart', `the words after a restore: "${said}"`)
    } finally { await other.close() }
    step('the track is known now')
    await page.keyboard.press('Escape')
    await page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('pacer'); q.onsuccess = () => { const t = q.result.transaction(['sessions', 'cache'], 'readwrite'); t.objectStore('sessions').clear(); t.objectStore('cache').clear(); t.oncomplete = () => { q.result.close(); ok() } } }))
    await add(page, RECORDING)
    await db.waitFor({ timeout: 40_000 })
    expect(!(await db.getByText(/^Laps begin/).count()), 'the track is not known')
    await db.getByRole('button', { name: 'Close' }).click()
    step('a plain video')
    await add(page, { name: 'helmet.mp4', mimeType: 'video/mp4', buffer: readFileSync(join(web, 'src/demo', readdirSync(join(web, 'src/demo')).find((f) => /\.mp4$/.test(f)))) })
    await on('button', 'What does it take?').click({ timeout: 40_000 })
    await page.getByRole('dialog', { name: 'A lap of your own' }).getByText('Hero 5 to 11, or 13.').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog', { name: 'A lap of your own' }).waitFor({ state: 'detached' })
    await on('link', 'Line it up with a lap').click({ timeout: 40_000 })
    await page.getByRole('dialog').getByRole('button', { name: /^My recordings/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Lap \d/ }).first().click()
    await on('button', 'Start is here').waitFor()
  },
  'library-reopen': async ({ page, go, on, step }) => {
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    step('its laps')
    await on('button', 'Open analysis').click({ timeout: 40_000 })   // a new recording opens on its debrief (WEB-289)
    await on('grid', 'Laps').waitFor()
    step('in the library')
    await go('#/library')
    await page.addInitScript(() => { delete window.showOpenFilePicker })   // as in Safari and Firefox, which keep no link to a file
    await on('button', /^Open /).first().waitFor()
    await page.reload()
    // Its laps are kept here, so no file is asked for (SRV-100); once they are not, it is.
    await on('button', /^Open /).first().click()
    await on('grid', 'Laps').waitFor()
    step('its laps are no longer kept')
    await page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('pacer'); q.onsuccess = () => { const t = q.result.transaction('cache', 'readwrite'); t.objectStore('cache').clear(); t.oncomplete = () => { q.result.close(); ok() } } }))
    await go('#/library')
    await page.reload()
    const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Open /).first().click()])
    await asked.setFiles(RECORDING)
    await on('grid', 'Laps').waitFor()
  },
  // A season: a day is found as it is spoken of, several go at once, one's best at the track stays unless that is said again, and Undo brings them back (SRV-100).
  'library-season': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await page.locator('dialog.debrief').getByRole('button', { name: /^Post this lap/ }).waitFor({ timeout: 40_000 })
    // Fourteen of it on two days: the first day's laps are there no more but for those of the best, as it is once newer ones took their room.
    await page.evaluate(async () => {
      const db = await new Promise((ok) => { const q = indexedDB.open('pacer'); q.onsuccess = () => ok(q.result) }), of = (q) => new Promise((ok) => { q.onsuccess = () => ok(q.result) })
      let rec
      while (([rec] = await of(db.transaction('sessions').objectStore('sessions').getAll()), !rec)) await new Promise((ok) => setTimeout(ok, 50))
      const c = await of(db.transaction('cache').objectStore('cache').get(rec.id)), tx = db.transaction(['sessions', 'cache'], 'readwrite')
      tx.objectStore('sessions').clear(); tx.objectStore('cache').clear()
      for (let i = 0; i < 14; i++) {
        const at = new Date(2026, 7, i < 7 ? 9 : 30, 10, 10 * i).getTime(), id = `S${i}`, best = i === 3, cached = i > 6 || best
        tx.objectStore('sessions').put({ ...rec, id, key: `GX0101${10 + i}`, name: `GX0101${10 + i}`, title: undefined, lib: undefined, wall: at, date: at, savedAt: at, cached, track: 'Made Up', provisional: false, sum: { idealS: null, trust: '', way: 1 }, lapCount: i === 9 ? 2 : 12, lapTimes: [best ? 40 : 41 + i / 10], fastestS: best ? 40 : 41 + i / 10, ...(i === 5 ? { driver: 'Tom', fastestS: 39 } : {}) })
        if (cached) tx.objectStore('cache').put({ ...c, id })
      }
      await new Promise((ok) => { tx.oncomplete = ok })
      db.close()
    })
    await go('#/library')
    await page.reload()
    const cards = page.locator('.lib-grid > li'), find = on('searchbox', 'Search recordings'), n = async (k, what) => until(page, (k) => document.querySelectorAll('.lib-grid > li').length === k, what, k)
    step('found as it is spoken of')
    for (const [typed, k] of [['9 august', 7], ['Aug 9', 7], ['30 aug.', 7], ['August', 14], ['2 laps', 1], ['tom 9 aug', 1]]) { await find.fill(typed); await n(k, `${typed}: not ${k} of them`) }
    step('one of a day, and then all of it')
    await on('button', 'All 7 of the day').click()
    await n(7, 'not the whole day')
    await page.getByText('7 runs, your best 0:40.000').waitFor()
    step('several go at once, the best stays')
    await on('button', 'Remove').click()
    await on('button', 'All 7').click()
    await page.getByRole('region', { name: 'Remove' }).getByText('7 picked').waitFor()
    await page.getByRole('region', { name: 'Remove' }).getByRole('button', { name: 'Remove' }).click()
    await page.getByRole('dialog').getByText('Your best at Made Up, 0:40.000').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove 6, keep the best' }).click()
    await n(1, 'not the best alone')
    await cards.getByRole('button', { name: /best lap 0:40\.000/ }).waitFor()
    await page.locator('.k-toast').filter({ hasText: /^Removed 6 recordings/ }).getByRole('button', { name: 'Undo' }).click()
    await n(7, 'they are not back')
    await until(page, () => document.activeElement?.closest('.lib-find'), 'the focus is lost after Undo')
    step('those out of sight are told of')
    await on('button', 'Remove').click()
    await on('button', 'All 7').click()
    await find.fill('30 august')
    await page.getByRole('region', { name: 'Remove' }).getByText(/7 not shown/).waitFor()
    await page.getByRole('region', { name: 'Remove' }).getByRole('button', { name: 'Remove' }).click()
    await page.getByRole('dialog').getByText(/^Goes6 recordings of 9 Aug 2026, with laps/).waitFor()
  } },
  // It rains from lap 8 on, and the circuit is driven the other way round after a stop (analysis/odd.ts): the first page says of which laps it is, and shows the others by one press (SRV-103).
  'a-day-that-changed': async ({ page, go, on, step }) => {
    const dir = mkdtempSync(join(tmpdir(), 'pacer-odd-')), sheet = page.locator('dialog.debrief'), day = sheet.locator('.db-day-line'), best = sheet.locator('.db-time')
    const open = async (what) => {
      const file = join(dir, `${what.replace(/\W+/g, '-')}.vbo`)
      execFileSync(join(web, 'node_modules/.bin/tsx'), [join(web, 'src/analysis/odd_file.ts'), file, 'club', '4', what], { stdio: 'pipe' })
      await go('#/analyse')
      await page.reload()
      await page.locator('#file').setInputFiles(file)
      await sheet.waitFor({ timeout: 40_000 })
    }
    try {
      step('rain')
      await open('rain from')
      await day.getByText(/^From lap 8 on you were about 6\.\d s slower a lap, as when it rains\. Corners and advice are from laps [12] to 7 alone\.$/).waitFor()
      await sheet.getByText('Corner 6').first().waitFor()
      const dry = await best.innerText()
      await day.getByRole('button', { name: 'Show laps 8 to 14 instead' }).click()
      await day.getByText('Without laps 1 to 7, as you wanted.').waitFor({ timeout: 20_000 })
      const wet = await best.innerText()
      expect(wet.replace(/\s/g, '') > dry.replace(/\s/g, ''), `the best in the rain is ${wet}, and was ${dry}`)
      expect(await page.evaluate(() => !!document.activeElement.closest('dialog')), 'the focus is lost')
      await day.getByRole('button', { name: 'Count them again' }).click()
      await day.getByText(/^From lap 8 on/).waitFor({ timeout: 20_000 })
      expect(await best.innerText() === dry, 'it is not as it was')
      step('the other way round')
      await open('both ways')
      await day.getByText(/^Laps 10 to 15 are not counted: you drove the other way round in them, and that is another track\.$/).waitFor()
      await day.getByRole('button', { name: 'Show laps 10 to 15 instead' }).click()
      await day.getByText(/^Without laps 1 to 8, as you wanted\.$/).waitFor({ timeout: 20_000 })
      await sheet.getByRole('button', { name: 'Open analysis' }).click()
      await on('grid', 'Laps').waitFor()
      await until(page, () => [...document.querySelectorAll('.laps tbody tr[id]')].map((r) => r.id.slice(3)).join() === '10,11,12,13,14,15', 'the laps are not those of that way')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  },
  // The track is named from Progress, which led to a list that names nothing; a lap is left out by the driver, stays out, and counts again (SRV-100).
  'named-and-left-out': async ({ page, go, on, step }) => {
    const head = page.locator('.head-time'), says = (t) => until(page, (t) => document.querySelector('.head-best')?.innerText.replace(/\s+/g, ' ').includes(t), `the head does not say ${t}`, t)
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await page.locator('dialog.debrief').getByRole('button', { name: 'Name it' }).waitFor({ timeout: 40_000 })
    await page.locator('dialog.debrief').getByRole('button', { name: 'Open analysis' }).click()
    step('the head is of the lap that is open')
    const best = Number(await page.locator('section.laps tr.fastest .n').innerText()), other = best === 1 ? 2 : 1
    await page.locator(`#lap${other}`).click()
    await says(`Lap ${other} of 3, +`)
    expect((await page.locator(`#lap${other}`).innerText()).replace(/\s/g, '').includes((await head.innerText()).replace(/\s/g, '')), 'its time is another')
    step('the best one does not count')
    await page.locator(`#lap${best}`).getByRole('button', { name: /^More|menu|Lap/ }).last().click()
    await page.getByRole('menuitem', { name: /leave it out/ }).click()
    await page.locator('.k-toast').filter({ hasText: `Lap ${best} doesn't count any more` }).waitFor({ timeout: 20_000 })
    await until(page, (n) => !document.getElementById(`lap${n}`), 'it is in the list still', best)
    expect(await page.evaluate(() => document.activeElement !== document.body), 'the focus is lost')
    step('⌘Z, and out again')
    await page.keyboard.press('ControlOrMeta+z')
    await page.locator(`#lap${best}`).waitFor({ timeout: 20_000 })
    await page.locator(`#lap${best}`).getByRole('button', { name: /more$/ }).click()
    await page.getByRole('menuitem', { name: /leave it out/ }).click()
    await until(page, (n) => !document.getElementById(`lap${n}`), 'it is in the list still', best)
    step('named from Progress')
    await page.evaluate(() => { location.hash = '#/me?progress' })
    await on('button', 'Name it').click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
    step('a press on Progress is of what is pressed')
    await page.evaluate(() => { location.hash = '#/me?progress' })
    await on('heading', 'Harbour Loop').waitFor()
    await on('button', 'Edit profile').click({ trial: true })
    step('nor on another day, its laps gone from here and read anew from the file')
    await page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('pacer'); q.onsuccess = () => { const t = q.result.transaction('cache', 'readwrite'); t.objectStore('cache').clear(); t.oncomplete = () => { q.result.close(); ok() } } }))
    await page.addInitScript(() => { delete window.showOpenFilePicker })
    await go('#/library')
    await page.reload()
    const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Open /).first().click()])
    await asked.setFiles(RECORDING)
    await on('grid', 'Laps').waitFor()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
    await page.getByRole('button', { name: /1 excluded of 3/ }).click({ timeout: 20_000 })
    expect(!(await page.locator(`#lap${best}`).count()), 'it counts again by itself')
    await on('button', 'Count it again').click()
    await page.locator(`#lap${best}.fastest`).waitFor({ timeout: 20_000 })
  },
  // Clear library takes the recordings and nothing else, and Undo brings all of them back (WEB-263).
  'library-clear': async ({ page, go, on, step }) => {
    await go('#/u/apex_otter')
    await on('button', 'Follow').click()
    await on('button', /^Following/).waitFor()
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })   // a new recording opens on its debrief (WEB-289)
    await on('grid', 'Laps').waitFor()
    await go('#/library')
    await on('button', /^Open /).first().waitFor()
    await page.waitForTimeout(500)
    const kept = () => page.evaluate(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open('pacer'); r.onsuccess = () => ok(r.result); r.onerror = no }), all = (n) => new Promise((ok) => { const q = db.transaction(n).objectStore(n).getAll(); q.onsuccess = () => ok(q.result) })
      const out = { recordings: (await all('sessions')).map((r) => r.id).join(), laps: (await all('cache')).map((c) => `${c.id} ${c.session.laps.length} ${c.session.x.length}`).join(), rest: JSON.stringify([await all('pbs'), await all('social')]) }
      db.close()
      return out
    })
    const was = await kept()
    // The marks put on somebody's video, and its name, are no recording: the sheet says that they stay (WEB-298).
    await page.evaluate(() => localStorage.setItem('pacer.compare.films', JSON.stringify([{ lap: '50.000 900', name: 'a.mp4', size: 9, turn: 0, marks: [{ id: 'line', at: 0, t: 1, frame: 30 }] }])))
    step('clear')
    await on('button', 'Back up, restore and your data').click()
    await page.getByRole('dialog').getByRole('button', { name: /^Clear library/ }).click()
    await page.getByRole('group', { name: 'Clear library?' }).getByText(/The video files themselves.* the names and marks of 1 video without telemetry/).waitFor()
    await on('button', 'Clear 1 recording').click()
    // Of this and nothing else: the one for "Following", from the start, may be up still, and was pressed then (SRV-94).
    const undo = page.locator('.k-toast').filter({ hasText: /^Cleared 1 recording/ }).getByRole('button', { name: 'Undo' })
    await undo.waitFor()
    const now = await kept()
    expect(was.recordings && was.laps && !now.recordings && !now.laps, `not cleared: ${now.recordings}`)
    expect(was.rest.length > 10 && now.rest === was.rest, 'something else went with the recordings')
    step('undo')
    await undo.click()
    await on('button', /^Open /).first().waitFor().catch(async (e) => { throw new Error(`${(await kept()).recordings ? 'it is back in the store, and the page does not show it' : 'it is not back'}: ${e.message}`) })
    expect(JSON.stringify(await kept()) === JSON.stringify(was), 'Undo did not bring all of it back')
  },
  'backup-restore': async ({ page, ctx, go, on, step }) => {
    await go('#/u/apex_otter')
    await on('button', 'Follow').click()
    await on('button', /^Following/).waitFor()
    await go('#/library')
    step('back up')
    await on('button', 'Back up, restore and your data').click()
    await page.getByRole('dialog').getByRole('button', { name: /^Back up/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Back up', exact: true }).click()
    await on('heading', 'Backed up').waitFor()
    const file = await savedFile(page)
    // Another browser: nothing is kept there.
    step('restore')
    const other = await ctx.browser().newContext()
    try {
      const p = await other.newPage()
      p.setDefaultTimeout(20_000)
      await p.goto(page.url())
      const pick = p.waitForEvent('filechooser')
      await p.getByRole('button', { name: 'Back up, restore and your data' }).click()
      await p.getByRole('dialog').getByRole('button', { name: /^Restore/ }).click()
      await (await pick).setFiles({ name: 'Pacer backup.pacerbackup', mimeType: 'application/octet-stream', buffer: file })
      await p.getByRole('dialog').getByRole('button', { name: 'Restore', exact: true }).click()
      await p.getByRole('heading', { name: 'Restored' }).waitFor()
      await p.goto(page.url().replace(/#.*/, '#/u/apex_otter'))
      await p.getByRole('button', { name: /^Following/ }).waitFor()
    } finally { await other.close() }
    return `${file.length} bytes`
  },
  'demo-phone': { as: PHONE, walk: async ({ page, go, on }) => {
    await demo({ go, on })
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 800 })
      await page.waitForTimeout(300)
      const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(w <= 0, `the analysis scrolls sideways by ${w} px at ${width}`)
      // The end of the page stands clear of the navigation under it (WEB-251).
      const under = await page.evaluate(() => {
        scrollTo(0, document.documentElement.scrollHeight)
        const top = document.querySelector('nav').getBoundingClientRect().top, last = Math.max(...[...document.querySelectorAll('main button')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect().bottom))
        return last - top
      })
      expect(under <= 0, `the last button lies ${under.toFixed(0)} px under the navigation at ${width}`)
    }
  } },
}
