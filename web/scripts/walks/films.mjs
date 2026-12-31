// Films from other cameras, and laps from other loggers, beside a lap. Loaded by ../smoke.mjs, which says how to run them.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dansFiles, demo, expect, PHONE, plays, take, until, web } from '../smoke-kit.mjs'
import { answers } from '../wait-guard.mjs'

/** Until the film's length is known nobody can drag its slider. Set by hand all the same it was thrown back to the start, and that was marked. */
const drags = (page) => until(page, () => document.querySelector('dialog input[aria-label="Place in the video"]')?.disabled === false, 'the film cannot be gone through')
export default {
  // The demo's film as a video that has no telemetry (WEB-286). Its index plays one lap's frames over and over, so which of them is on the screen says where on
  // the lap it is: lined up by the line alone, the two are to show the same place.
  'compare-plain-video': async ({ page, go, on, step }) => {
    const path = join(web, 'src/demo/demo.mp4'), b = readFileSync(path), at = []
    let o = b.indexOf('stts') + 8, t = 0, n = 500
    for (let i = 0, runs = b.readUInt32BE(o); i < runs; i++) for (let c = b.readUInt32BE(o + 4 + 8 * i); c > 0; c--) { at.push(t / 30000); t += b.readUInt32BE(o + 8 + 8 * i) }
    o = b.indexOf('stsz') + 16
    const size = (i) => b.readUInt32BE(o + 4 * i), same = (n) => { for (let i = 3000; i < 3300; i++) if (size(i) !== size(i + n)) return false; return true }
    while (!same(n)) n++
    const frame = (s) => at.findLastIndex((x) => x <= s + 1e-6), sheet = on('dialog', 'Line up a video'), press = (name) => sheet.getByRole('button', { name, exact: true }).click()
    const times = () => sheet.locator('video').evaluateAll((all) => all.map((v) => v.currentTime)), still = () => until(page, () => { const v = [...document.querySelectorAll('dialog video')]; return v.length === 2 && v.every((x) => x.readyState >= 2 && !x.seeking) }, 'the two pictures do not come').catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('dialog video')].map((v) => ({ ready: v.readyState, net: v.networkState, seeking: v.seeking, at: v.currentTime, of: v.duration, error: v.error?.message, src: v.currentSrc.slice(0, 5) }))))} ${(await sheet.innerText()).slice(0, 200)}`) })
    const aim = async (s) => { await still(); await sheet.getByRole('slider').evaluate((r, s) => { r.value = String(s); r.dispatchEvent(new Event('input', { bubbles: true })) }, s); await page.waitForTimeout(150); await still() }
    const add = async (file) => { await on('button', 'Add a lap').click(); const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Your film, from any camera/).click()]); await asked.setFiles(file); await sheet.waitFor() }
    await demo({ go, on })
    await page.evaluate(() => { location.hash = '#/compare/open-4/open-7' })
    step('a file that is no video')
    await add({ name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video at all') })
    await sheet.getByRole('alert').filter({ hasText: 'can’t play this file' }).waitFor()
    await press('Close')
    step('mark the line')
    await sheet.waitFor({ state: 'detached' })
    await add(path)
    for (const name of ['Start is here', 'Finish is here']) {
      await sheet.getByRole('button', { name }).waitFor()
      await still()
      // The film stands where the other lap would be by then: marked like that, their time came back as one's own (SRV-101, docs/walks/2026-12-29-by-a-link.md).
      if (/^Finish/.test(name)) { await press(name); await sheet.getByRole('alert').filter({ hasText: /This is only where .* would be by now/ }).waitFor(); expect(!(await sheet.getByRole('table').count()), 'a time nobody drove'); await press(name); expect(!(await sheet.getByRole('table').count()), 'a double press marks it all the same') }
      await aim(at[frame((await times())[0]) - 3 * n] + 0.002)   // lap 4, beside my lap 7
      await press(name)
    }
    step('play both')
    await press('Play both')
    await sheet.getByText('Lined up by you').waitFor()
    let most = 0
    for (let i = 1; i < 20; i++) { await aim(i / 20); const [x, y] = await times(); most = Math.max(most, Math.abs(frame(y) - frame(x) + 3 * n)) }
    expect(most <= 8, `the two are ${most} of ${n} frames of the lap apart`)
    await press('Play')
    await plays(page, 2)
    await press('Pause')
    const said = await sheet.getByRole('table').innerText()
    expect(/Start to Finish\s+45\.\d\d s ± 0\.1\d/.test(said) && !/km\/h|mph/.test(said), `the time between the marks says: ${said}`)
    step('the file is asked for again')
    await press('Close')
    await sheet.waitFor({ state: 'detached' })
    await on('button', 'Add a lap').click()
    await on('button', /demo\.mp4 has your marks: choose it again/).waitFor()
    expect(/^#\/compare\/open-4\/open-7(\?|$)/.test(await page.evaluate(() => location.hash)), 'the video has become a lap')
    return `the same place to ${most} of ${n} frames of a lap`
  },
  // An old film beside a friend's lap (SRV-104.44): asked for at once of who has no lap here, the difference said, a film of both to send that says how it was measured, and found again with its film
  // once the page was shut. Four of four before: nothing to send, and the way back through the drivers' list.
  'old-film-to-send': async ({ page, go, on, step }) => {
    const path = join(web, 'src/demo/demo.mp4'), sheet = on('dialog', 'Line up a video')
    await page.addInitScript(() => { delete window.showSaveFilePicker })
    await go('#/lap/s156')
    await page.locator('main h1').waitFor({ state: 'attached' })
    await go('#/compare/s50/s156')
    step('of the lap one came from, not the first on the table')
    // A long name makes no phone's page wider than the phone (WebKit's letters: 4 px).
    const was = page.viewportSize()
    await page.setViewportSize({ width: 300, height: 844 })
    await until(page, () => { const r = document.querySelector('.cs-film')?.getBoundingClientRect(); return r && r.width > 200 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth }, 'the button for one’s own film sticks out')
    await page.setViewportSize(was)
    const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Your own film beside Mika Marrow/).click()])
    await asked.setFiles(path)
    const mark = async (name, s) => {
      await sheet.getByRole('button', { name: `${name} is here` }).waitFor()
      await drags(page)
      await sheet.getByRole('slider').evaluate((r, s) => { r.value = String(s); r.dispatchEvent(new Event('input', { bubbles: true })) }, s)
      await until(page, () => [...document.querySelectorAll('dialog video')].every((v) => v.readyState >= 2 && !v.seeking), 'the pictures do not come')
      await sheet.getByRole('button', { name: `${name} is here` }).click()
    }
    await mark('Start', 5)
    expect(!(await sheet.getByRole('button', { name: /film of both/ }).count()), 'there is something to send of half a lap')
    await mark('Finish', 37.5)
    const said = (await sheet.locator('.plain-took').innerText()).replace(/\s+/g, ' '), [, s, d] = /^(3\d\.\d\d) s (0\.\d\d) s slower than Mika Marrow’s 31\.75 s$/.exec(said) ?? []
    expect(s && Math.abs(Number(s) - 31.749 - Number(d)) < 0.0101, `what came out: ${said}`)
    step('a film of both')
    await sheet.getByRole('button', { name: 'Send Mika Marrow a film of both' }).click()
    await on('textbox', 'Your name').fill('Theo')
    await on('button', 'Go on').click()
    const clip = on('dialog', 'A film of both')
    await clip.locator('.card-go').waitFor({ timeout: 40_000 })
    expect(await clip.getByRole('img', { name: new RegExp(`Mika Marrow and Theo, over the lap, by hand: Mika Marrow quicker, \\+${d}`) }).count() === 1, `what it says: ${await clip.getByRole('img').first().getAttribute('aria-label')}`)
    expect(!(await clip.getByRole('group', { name: 'Part of the lap' }).count()), 'a corner can be chosen, of which nothing is known')
    step('kept, and gone on with')
    await answers(page, async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('films').catch(() => null); if (!d) return false; for await (const _ of d.keys()) return true; return false }, 'the film is not kept')
    await page.goto('about:blank')
    await go('#/compare')
    await on('region', 'Lined up by you').getByRole('button', { name: /^demo\.mp4 beside Mika Marrow’s 31\.75 s/ }).click()
    await sheet.getByText('Lined up by you').waitFor()
    await sheet.getByRole('button', { name: 'Close' }).click()
    step('and forgotten')
    await on('button', 'Forget demo.mp4').click()
    await on('region', 'Lined up by you').waitFor({ state: 'detached' })
    return said
  },
  // Beside a lap that has no film the track is drawn, and on it the first kart alone: the second one's place between two marks is nobody's to know, and stood there with a gap at each corner (SRV-104.44).
  'old-film-beside-a-lap-without-one': async ({ page, ctx, go, on, step, url }) => {
    const sheet = on('dialog', 'Line up a video'), [file] = await dansFiles(ctx, url, [[1, 2]])
    await page.addInitScript(() => { window.__at = { 1: new Set(), 2: new Set() }; for (const { prototype: P } of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) { const draw = P.fillText; P.fillText = function (t, x, y, ...a) { if (document.querySelector('.duo-film')?.currentTime > 1) window.__at[t]?.add(`${Math.round(x)} ${Math.round(y)}`); return draw.call(this, t, x, y, ...a) } } })
    await go('#/compare')
    await take(page, file, 'one.pacerlap')
    await page.waitForURL(/#\/compare\/f-/)
    const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Your own film beside Dan/).click()])
    await asked.setFiles(join(web, 'src/demo/demo.mp4'))
    for (const [name, s] of [['Start', 5], ['Finish', 54]]) {
      await sheet.getByRole('button', { name: `${name} is here` }).waitFor()
      await drags(page)
      await sheet.getByRole('slider').evaluate((r, s) => { r.value = String(s); r.dispatchEvent(new Event('input', { bubbles: true })) }, s)
      await until(page, () => [...document.querySelectorAll('dialog video')].every((v) => v.readyState >= 2 && !v.seeking), 'the picture does not come')
      await sheet.getByRole('button', { name: `${name} is here` }).click()
    }
    step('the clip')
    await sheet.getByRole('button', { name: /film of both/ }).click()
    await on('textbox', 'Your name').fill('Theo')
    await on('button', 'Go on').click()
    const clip = on('dialog', 'A film of both')
    await clip.locator('.card-go').waitFor({ timeout: 40_000 })
    await until(page, () => { const c = document.querySelector('dialog .card-view canvas'), v = document.querySelector('.duo-film'); return c && v && v.currentTime > 5.5 }, 'the clip does not play')
    // The drawing is asked, not the picture: pixels of a kart's colour were 222 and 3 on one machine and 190 on another. A kart has its number on it and moves; the numbers beside the names stand still.
    const seen = await page.evaluate(() => Object.fromEntries(Object.entries(window.__at).map(([n, at]) => [n, at.size])))
    expect(seen[1] > 2, `the first kart is not driven on the track: ${JSON.stringify(seen)}`)
    expect(seen[2] <= 1, `the second kart is, with a place that nobody knows: ${JSON.stringify(seen)}`)
    return `the first at ${seen[1]} places, the second at none`
  },
  // WEB-313: what a phone and a helmet camera write (scripts/make_plain_films.py): each picture says its number, so the one on the screen is held to the one
  // that was due at that time, by picture. FILMS=DIR: other such films, all their pictures (HEVC, HDR and more, which no CI machine need play).
  'compare-phone-films': async ({ page, go, on, step }) => {
    const dir = process.env.FILMS ?? join(web, 'scripts/films'), films = JSON.parse(readFileSync(join(dir, 'films.json'), 'utf8')), sheet = on('dialog', 'Line up a video'), said = []
    const add = async (names) => { await on('button', 'Add a lap').click(); const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Your film, from any camera/).click()]); await asked.setFiles(names.map((n) => join(dir, n))); await sheet.waitFor() }
    const close = async () => { await sheet.getByRole('button', { name: 'Close', exact: true }).click(); await sheet.waitFor({ state: 'detached' }) }
    // The number in the bars, the time the sheet says, and how many of `at` are wrong. The sheet is told where to go by its slider, as a finger does.
    const look = (at, numbers, turned = 0) => page.evaluate(async ({ at, numbers, turned }) => {
      const d = document.querySelector('dialog.plain-sheet'), r = d.querySelector('input[type=range]'), c = new OffscreenCanvas(48, 48).getContext('2d', { willReadFrequently: true }), nap = (ms) => new Promise((ok) => setTimeout(ok, ms))
      const read = () => {
        const v = d.querySelector('figure[data-turn] video:not(.off)')
        if (!v || v.readyState < 2 || v.seeking || !v.paused) return -1
        c.drawImage(v, 0, 0, 48, 48)
        let n = 0
        for (let i = 0; i < 12; i++) { const q = 4 * i + 2, [x, y] = turned === 90 ? [24, q] : turned === 270 ? [24, 47 - q] : [q, 24]; if (c.getImageData(x, y, 1, 1).data[0] > 128) n |= 1 << i }
        return n
      }
      const wrong = []
      for (const [i, s] of at.entries()) {
        r.value = String(s); r.dispatchEvent(new Event('input', { bubbles: true }))
        let n = -1
        for (const end = performance.now() + 4000; performance.now() < end && (n = read()) !== numbers[i];) await nap(15)
        await nap(at.length < 40 ? 60 : 0)   // and it stays
        n = read()
        if (n !== numbers[i]) wrong.push([Number(s.toFixed(3)), n, numbers[i]])
      }
      return wrong
    }, { at, numbers, turned })
    const middle = (f, i) => (f.at[i] + (f.at[i + 1] ?? f.at[i] + 1 / 30)) / 2
    await demo({ go, on })
    await page.evaluate(() => { location.hash = '#/compare/open-4/open-7' })
    for (const [name, f] of Object.entries(films)) {
      if (/^HELM/.test(name)) continue
      step(name)
      await add([name])
      if (name === 'prores.mov') { await sheet.getByRole('alert').filter({ hasText: 'can’t show ProRes video' }).waitFor(); await close(); continue }
      await sheet.getByText('Stop at the first picture where the line is gone under the kart, as the lap begins').waitFor()
      await until(page, () => { const v = document.querySelector('dialog figure[data-turn] video'); return v?.readyState >= 2 && !v.seeking }, 'no picture')
      const near = new Set(), key = (i) => { for (let k = i - 3; k <= i + 1; k++) near.add(k) }
      for (let i = 0; i < f.n.length; i++) if (process.env.FILMS) near.add(i); else if (f.n[i] % 60 === 0) key(i)   // round each whole picture, where Chrome goes wrong
      const on_ = [...near, 7, 50, f.n.length - 1].filter((i) => i >= 0 && i < f.n.length), wrong = await look(on_.map((i) => middle(f, i)), on_.map((i) => f.n[i]), f.turned)
      said.push(`${name} ${on_.length - wrong.length}/${on_.length}`)
      expect(!wrong.length || (process.env.FILMS && name === 'joined.mov'), `${name}: [at, shown, due] ${JSON.stringify(wrong.slice(0, 8))}`)
      if (f.turned) { const [w, h] = await sheet.locator('figure[data-turn] video').first().evaluate((v) => [v.videoWidth, v.videoHeight]); expect(h > w, `an upright film lies on its side: ${w} by ${h}`) }
      if (name === 'uneven.mov') await sheet.getByText('Its frame rate varies').waitFor()
      await close()
    }
    step('three parts, one film')
    const parts = Object.keys(films).filter((n) => /^HELM/.test(n)), all = parts.flatMap((n) => films[n].n)
    await add([parts[2], parts[0], parts[1]])
    await sheet.getByText('HELM0041.MP4 +2').waitFor()
    await sheet.getByText('3 files, taken as one film').waitFor()
    await until(page, () => { const v = document.querySelector('dialog figure[data-turn] video'); return v?.readyState >= 2 && !v.seeking }, 'no picture')
    const places = [0, 149, 150, 151, 299, 300, 359, 10, 301, 148, 155], wrong = await look(places.map((i) => (i + 0.5) / 30), places.map((i) => all[i]))
    expect(!wrong.length, `over the seams: [at, shown, due] ${JSON.stringify(wrong)}`)
    step('played over a seam')
    await look([4.8], [144])
    await sheet.getByRole('button', { name: 'Play', exact: true }).click()
    await until(page, () => { const t = document.querySelector('.plain-now').textContent; return /^0:0[5-9]|^0:1/.test(t) && Number(t.slice(2)) > 10.3 }, 'it does not go on into the third file')
    await sheet.getByRole('button', { name: 'Pause', exact: true }).click()
    step('marks in two files, and both played')
    await look([4.55], [136])
    await sheet.getByRole('button', { name: 'Start is here' }).click()
    await sheet.getByRole('button', { name: 'C1', exact: true }).click()
    await look([6.25], [187])
    await sheet.getByRole('button', { name: 'C1 is here' }).click()
    const said_ = await sheet.getByRole('table').innerText()
    expect(/Start to C1\s+1\.70 s ±/.test(said_), `the time over the seam: ${said_}`)
    await sheet.getByRole('button', { name: 'Play both' }).click()
    await sheet.getByText('Lined up by you').waitFor()
    await sheet.getByRole('button', { name: 'Play', exact: true }).click()
    await until(page, () => document.querySelector('figure[data-turn] video:nth-of-type(2):not(.off)'), 'the second file never comes on')
    await close()
    step('two that may be two films are asked for')
    await add([parts[1], parts[2]].map((n) => n))
    if (await sheet.getByText('Which comes first?').count()) throw new Error('two that go on by the clock are asked for')
    await sheet.getByText('HELM0042.MP4 +1').waitFor()
    await close()
    await add(['upright.mov', 'trimmed.mov'])
    await sheet.getByText('Which comes first?').waitFor()
    await sheet.getByRole('button', { name: /^upright\.mov/ }).click()
    await sheet.getByRole('button', { name: 'Only this file' }).click()
    await sheet.getByRole('button', { name: 'Start is here' }).waitFor()
    return said.join(', ')
  },
  // WEB-313: no lap of the reader's own yet, only a friend's: a phone's film beside that one, from where it was opened, on a phone and by touch.
  'compare-film-of-a-newcomer': { as: PHONE, walk: async ({ page, ctx, go, on, step, url }) => {
    const [file] = await dansFiles(ctx, url, [[1, 2]]), film = join(web, 'scripts/films/trimmed.mov'), box = page.getByRole('dialog'), sheet = on('dialog', 'Line up a video')
    await page.addInitScript(() => { delete window.showOpenFilePicker })
    await go('#/')
    await page.waitForFunction(() => document.querySelector('main')?.textContent.trim())
    await take(page, file, 'one.pacerlap')
    await on('heading', 'Dan sent you this lap').waitFor()
    step('the film')
    await go('#/')
    await page.reload()
    const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('region', 'From a friend').getByRole('button', { name: 'Add my video' }).tap()])
    await asked.setFiles(film)
    await page.getByText('trimmed.mov: this video does not know where the kart was').waitFor()
    expect(!(await page.locator('.fs-read:visible').count()), 'a speed over a film that has none')
    step("Dan's lap")
    await on('link', 'Line it up with a lap').tap()
    await box.getByText("Friends' laps").first().tap()
    await box.getByRole('button', { name: /^Dan/ }).first().tap()
    await sheet.getByRole('button', { name: 'Start is here' }).tap()
    await sheet.getByRole('button', { name: 'One second on' }).tap()
    await sheet.getByRole('button', { name: 'C1', exact: true }).tap()
    for (let i = 0; i < 3; i++) await sheet.getByRole('button', { name: 'One second on' }).tap()
    await page.waitForTimeout(500)
    await sheet.getByRole('button', { name: 'C1 is here' }).tap()
    const said = await sheet.innerText()
    expect(/\bDan\b/.test(said) && !/\byour (own )?(lap|time|picture)|km\/h|mph/i.test(said), `the sheet says: ${said}`)
    await sheet.getByRole('button', { name: 'Play both' }).tap()
    await sheet.getByText('Lined up by you').waitFor()
    return said.match(/Start to C1.*/)?.[0]
  } },
  // SRV-41: a film from a camera without GPS beside it: by the clocks, by hand, kept, and only for the laps it has.
  'logger-film': async ({ page, go, on, step }) => {
    const dir = mkdtempSync(join(tmpdir(), 'pacer-film-')), log = join(dir, 'friday.vbo'), film = join(dir, 'helmet.mp4'), blank = join(dir, 'blank.mp4')
    const make = (...a) => execFileSync(join(web, 'node_modules/.bin/tsx'), [join(web, 'src/demux/logger_synth.ts'), ...a], { stdio: 'pipe' })
    const open = async (...files) => { await go('#/analyse'); await page.reload(); await page.locator('#file').setInputFiles(files) }
    const row = (n) => page.locator('.laps tbody tr[id]').nth(n - 1).click({ position: { x: 20, y: 20 } })
    const shows = (want, why) => until(page, (w) => (document.querySelector('.slot-video video') ? 'film' : document.querySelector('.slot-video [data-novideo]') ? 'drawn' : '') === w, why, want)
    try {
      make(log); make(film); make(blank, 'no')
      step('by the clocks')
      await open(log, film)
      await on('button', 'Open analysis').click({ timeout: 40_000 })
      await page.getByText('Lined up by the clocks, which may be seconds apart').waitFor()
      await shows('film', 'no film beside the laps')
      await row(3)
      await plays(page)
      step('by hand, 150 seconds off')
      await on('button', 'Check the line-up').click()
      const sheet = on('dialog', 'Line up the video'), bar = sheet.getByRole('slider', { name: 'Moment in the video' })
      await sheet.getByText('All laps are in the video.').waitFor()
      await bar.fill(String(Math.round(Number(await bar.inputValue())) - 100))
      await sheet.getByText(/^Laps? \d( to \d)? (is|are) in the video\.$/).waitFor()
      await sheet.getByRole('button', { name: 'This is the moment' }).click()
      await row(8)
      await shows('film', 'the last lap is not in the film')
      await row(1)
      await shows('drawn', 'a lap the film has not')
      await page.getByText('The video does not have this lap').waitFor()
      await row(8)
      await plays(page)
      step('kept')
      await page.waitForTimeout(1500)
      await open(log, film)
      await on('button', 'Line up').click({ timeout: 40_000 })
      await sheet.getByRole('button', { name: 'Remove video' }).click()
      await on('button', 'Add video').waitFor()
      await page.waitForTimeout(1500)
      await answers(page, async () => { const db = await new Promise((ok, no) => { const r = indexedDB.open('pacer'); r.onsuccess = () => ok(r.result); r.onerror = no }); return await new Promise((ok) => { const q = db.transaction('sessions').objectStore('sessions').getAll(); q.onsuccess = () => ok(q.result.some((r) => r.name === 'friday.vbo' && r.chapters.length === 1 && !r.film)) }) }, undefined, { timeout: 20_000, what: 'the film taken off is out of the record' })
      step('no stamp: asked')
      await open(log, blank)
      await sheet.waitFor({ timeout: 40_000 })
      await sheet.getByText('No whole lap is in the video there.').or(sheet.getByText(/in the video\.$/)).waitFor()
      // The film says once more where it is when the sheet has just gone (SRV-91): seen now and then, and brought about here.
      const film_ = await sheet.locator('video').elementHandle()
      await sheet.getByRole('button', { name: 'Close' }).click()
      await sheet.waitFor({ state: 'detached' })
      await film_.evaluate((v) => v.dispatchEvent(new Event('timeupdate')))
      await on('button', 'Add video').waitFor()
      await shows('drawn', 'a film that lies nowhere yet')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  },
  // Another logger's file (WEB-285): laps with no video, one of them beside a sample driver's of the same track, and shared.
  'logger-file': async ({ page, go, on, step }) => {
    const dir = mkdtempSync(join(tmpdir(), 'pacer-logger-')), file = join(dir, 'friday.vbo')
    try {
      execFileSync(join(web, 'node_modules/.bin/tsx'), [join(web, 'src/demux/logger_synth.ts'), file, 'sample', 's2'], { stdio: 'pipe' })
      await go('#/analyse')
      await page.locator('input[type=file]').first().setInputFiles(file)
      await on('button', 'Open analysis').click({ timeout: 40_000 })   // it opens on its debrief too (WEB-307)
      await on('grid', 'Laps').waitFor()
    } finally { rmSync(dir, { recursive: true, force: true }) }
    step('no video, and it goes')
    await page.getByText("No video: another logger's VBO, 10 Hz").waitFor()
    await page.locator('.slot-video').getByRole('button', { name: 'Play', exact: true }).click()
    await until(page, () => { const t = document.querySelector('.slot-video .player-clock')?.textContent, was = window.__clock; window.__clock = t; return was && t !== was }, 'the clock stands still')
    step('shared')
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
    await on('menuitem', /^Post lap/).click()
    const words = 'Friday, by another logger', sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('button', { name: 'Cover', exact: true }).click()
    expect(!(await sheet.getByRole('button', { name: 'Video', exact: true }).count()), 'a cover out of a video it has not')
    await sheet.getByRole('button', { name: 'Next' }).click()
    await sheet.getByText('Dustbowl Nine').first().waitFor()   // known by the line of the lap
    await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
    await sheet.getByRole('button', { name: 'Post', exact: true }).click()
    const post = page.getByRole('article').filter({ hasText: words })
    await post.waitFor()
    step('beside a sample driver')
    const id = await page.evaluate(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open('pacer'); r.onsuccess = () => ok(r.result); r.onerror = no })
      const all = await new Promise((ok) => { const q = db.transaction('social').objectStore('social').getAll(); q.onsuccess = () => ok(q.result) })
      db.close()
      return all.find((r) => r.post?.caption === 'Friday, by another logger').post.id
    })
    await go(`#/lap/${id}`)
    await page.getByText('Another logger', { exact: true }).first().waitFor()
    await go(`#/compare/${id}/s2`)
    await page.getByText('Kerb Heron').first().waitFor()
    await page.getByText(/C1/).first().waitFor()
    await page.getByText(/its error was never measured/).first().waitFor({ state: 'attached' })
    const at = await page.evaluate(() => document.querySelector('main.soc').innerText)
    expect(!/NaN|undefined/.test(at), 'a figure that is none')
  },
}
