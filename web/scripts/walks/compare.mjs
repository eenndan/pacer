// Compare: two laps and more side by side, on a wide page and on a phone. Loaded by ../smoke.mjs, which says how to run them.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { demo, dist, expect, PHONE, plays, RECORDING, until, web } from '../smoke-kit.mjs'

export default {
  /** Compare's start is there before the player's files, and stays where it is when they come (SRV-94): its own width was said in one of those (Compare.css), so on a phone every
   *  card went 16 px aside a second or two after it could be pressed, and grew. Here those files are held back until the cards have been measured. */
  'compare-start-stays': { as: { ...PHONE, serviceWorkers: 'block' }, walk: async ({ page, ctx, go, on }) => {
    let release
    const held = new Promise((ok) => { release = ok }), files = []
    await ctx.route(/\/assets\/Compare(Page)?-[\w-]+\.(js|css)/, async (r) => { files.push(r.request().url()); await held; await r.continue() })
    const where = () => page.locator('.cv h2, .cv-card').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}` }).join(' · '))
    const there = go('#/compare')
    there.catch(() => {})
    await page.locator('.cv-strip a.cv-card').first().waitFor()
    await until(page, () => ![...document.querySelectorAll('.cv img')].some((e) => !e.complete), 'a picture does not come')
    const before = await where()
    release()
    await there
    await until(page, () => [...document.styleSheets].some((s) => /\/Compare-/.test(s.href)), 'the player’s styles do not come')
    expect(files.length, 'the player’s files were not held back: they have another name now')
    await page.waitForTimeout(300)
    const after = await where()
    expect(before === after, `the page moves as the player comes: ${before} -> ${after}`)
  } },
  // Two shared laps have none of one's own recordings in them, and nothing out of a file: what reads those came before the films all the same, 9 of the 83 KB (SRV-94).
  'compare-first-things-first': { as: { ...PHONE, serviceWorkers: 'block' }, walk: async ({ page, go, step }) => {
    const late = ['ownLaps', 'letters', 'fromSession'], files = readdirSync(join(dist, 'assets')), held = []
    // Under another name none of them would be missed here.
    for (const n of late) expect(files.some((f) => f.startsWith(`${n}-`) && f.endsWith('.js')), `the build has no ${n}`)
    await page.route((u) => new RegExp(`/assets/(${late.join('|')})-[\\w-]+\\.js$`).test(u.pathname), (r) => void held.push(r))
    await go('#/compare/s49/s70')
    step('films, what is lost and where, without them')
    await page.locator('.cmp-stage .cmp-pic').nth(1).waitFor()
    await page.locator('.cs-most').getByText(/ loses? .* in C\d+| quicker /).first().waitFor()
    await page.locator('.cs-row').first().waitFor()
    // Friends' letters are looked at once the page stands; the other two not at all.
    const own = held.map((r) => r.request().url().split('/').pop()).filter((f) => !f.startsWith('letters'))
    expect(!own.length, `asked for: ${own.join(' ')}`)
    for (const r of held.splice(0)) await r.continue()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  } },
  // WEB-329, SRV-104.33: a comparison that is come to plays the lap from the line, muted, and says where the most is lost, with the way there; an address that names a corner is obeyed.
  'compare-plays-on-arrival': { as: PHONE, walk: async ({ page, ctx, go, on, step, url }) => {
    const films = (p) => p.evaluate(() => [...document.querySelectorAll('.cmp-stage video')].map((v) => ({ on: !v.paused, t: v.currentTime, loud: !v.muted })))
    await go('#/')
    await page.getByRole('article').first().getByRole('link', { name: 'Compare', exact: true }).click()
    const line = page.locator('.cs-most')
    await line.getByText(/ loses? most in C\d+/).first().waitFor()
    await plays(page, 2)
    step('from the line')
    const first = await films(page)
    expect(first.every((f) => f.t < 6), `it begins at ${first[0].t}`)
    expect(first.every((f) => !f.loud), 'it sounds by itself')
    expect(!/[?&](p|at|w)=/.test(page.url()), `the address names a place nobody chose: ${page.url()}`)
    step('the fold')
    const kit = on('button', 'Kart, tyres, weight')
    expect(!(await page.locator('.cs-with').first().isVisible()), 'what they drove is not folded')
    await kit.click()
    await page.locator('.cs-with').first().waitFor()
    step('a pause, and on')
    const other = await ctx.newPage()
    await other.goto(`${url}#/compare/s156/s1`)
    await other.locator('.cs-most').waitFor()
    await plays(other, 2)
    await other.getByRole('button', { name: 'Pause', exact: true }).click()
    await until(other, () => [...document.querySelectorAll('.cmp-stage video')].every((v) => v.paused), 'it plays on')
    await other.getByRole('button', { name: 'Play', exact: true }).click()
    await plays(other, 2)
    expect(await other.locator('.cs-most').count() === 1, 'a pause takes the line away')
    step('the place it names, over and over; then the lap, from the line')
    await other.locator('.cs-most b').click()   // the words are the way there too: pressed, the films only stopped (SRV-104.33)
    await other.locator('.cs-most').waitFor({ state: 'detached' })
    await plays(other, 2)
    const [lo, hi] = await other.evaluate(async () => { const v = document.querySelector('.cmp-stage video'); let was = v.currentTime, hi = was; for (const end = performance.now() + 40_000; performance.now() < end;) { await new Promise((ok) => setTimeout(ok, 40)); const t = v.currentTime; if (t < was - 0.5) return [t, hi]; was = t; hi = Math.max(hi, t) } return [0, 0] })
    expect(lo > 1 && hi > lo + 0.5, `it does not go round: ${lo}, ${hi}`)
    await other.getByRole('button', { name: 'Pause', exact: true }).click()
    await other.getByRole('button', { name: /; back to the whole lap$/ }).click()
    await plays(other, 2)
    const from = await films(other)
    expect(from[0].t < 6, `"Lap" goes on at ${from[0].t}, not from the line`)
    await other.close()
    step('a named corner, and less motion')
    for (const [to, calm] of [['#/compare/s156/s1?p=c5', false], ['#/compare/s156/s1', true]]) {
      const p = await ctx.newPage()
      if (calm) await p.emulateMedia({ reducedMotion: 'reduce' })
      await p.goto(url + to)
      await until(p, () => { const v = [...document.querySelectorAll('.cmp-stage video')]; return v.length === 2 && v.every((x) => x.readyState >= 2) }, 'no two films', null, 100_000)
      await new Promise((ok) => setTimeout(ok, 1500))
      expect((await films(p)).every((f) => !f.on) && !(await p.locator('.cs-most').count()), `${to}${calm ? ', less motion' : ''}: it plays by itself`)
      await p.close()
    }
  } },
  // SRV-104.33: at the line both stand for two seconds and it says who was first; it had gone on into the next round before one could read it (six of six). "Pause" then stays there.
  'compare-finish': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const won = page.locator('.cmp-finish'), paused = () => page.evaluate(() => [...document.querySelectorAll('.cmp-stage video')].every((v) => v.paused))
    const near = async (at) => { await page.goto('about:blank'); await go(`?social-as=tuck_n_roll#/compare/${at}?at=0.93`); await page.locator('.cmp-stage video').nth(1).waitFor(); await on('button', 'Play').first().click(); await won.waitFor({ timeout: 40_000 }) }
    await near('s141/s23')
    const since = Date.now(), says = (await won.innerText()).replace(/\s+/g, ' ')
    expect(/^Finish Captain Understeer 0\.28\d s quicker$/.test(says) && await paused(), `at the line: ${says}, ${await paused() ? '' : 'they play on'}`)
    expect(await on('button', 'Pause').first().isVisible(), 'the button says that they stand')
    await won.waitFor({ state: 'detached' })
    expect(Date.now() - since > 1300, `gone after ${Date.now() - since} ms`)
    await plays(page, 2)
    expect((await page.locator('.cmp-stage video').first().evaluate((v) => v.currentTime)) < 6, 'it does not go round')
    step('stopped at the line')
    await near('s141/s23')
    await on('button', 'Pause').first().click()
    await on('button', 'Play').first().waitFor({ timeout: 2000 })
    await page.waitForTimeout(3000)
    expect(await won.count() === 1 && await paused(), 'stopped there it goes on, or no longer says who was first')
    await page.locator('.cmp-scrub input').evaluate((e) => { e.value = '500'; e.dispatchEvent(new Event('input', { bubbles: true })) })
    await won.waitFor({ state: 'detached' })
    step('sent elsewhere while they stand, they play on; the loop off, they stay')
    await near('s141/s23')
    await page.locator('.cmp-scrub input').evaluate((e) => { e.value = '300'; e.dispatchEvent(new Event('input', { bubbles: true })) })
    await plays(page, 2)
    await page.goto('about:blank')
    await go('?social-as=tuck_n_roll#/compare/s141/s23?at=0.93&loop=0')
    await on('button', 'Play').first().click()
    await won.waitFor({ timeout: 40_000 })
    await page.waitForTimeout(3000)
    expect(await won.count() === 1 && await paused(), 'with the loop off it goes round')
  } },
  // SRV-74: on a slow machine the films are long on their way and few of their pictures are told of. A corner still goes round, and the button says what a press does.
  'compare-slow-machine': async ({ page, go, on, step }) => {
    await page.addInitScript(() => {
      const P = HTMLMediaElement.prototype, d = Object.getOwnPropertyDescriptor(P, 'readyState')
      window.__late = true
      Object.defineProperty(P, 'readyState', { ...d, get() { const r = d.get.call(this); return window.__late && this.closest('.cmp-stage') ? Math.min(r, 2) : r } })
    })
    const films = () => page.evaluate(() => [...document.querySelectorAll('.cmp-stage video')].map((v) => ({ on: !v.paused, t: v.currentTime }))), line = page.locator('.cs-most'), late = (is) => page.evaluate((is) => { window.__late = is }, is)
    step('long on their way')
    await go('#/compare/s156/s1')
    await line.waitFor()
    await on('button', 'Pause').waitFor()
    await page.waitForTimeout(2500)
    expect((await films()).every((f) => !f.on), 'they play before they are ready')
    expect(await line.count(), 'the corner is let go of before they play')
    await late(false)
    await plays(page, 2)
    await line.locator('button').click()
    await until(page, () => { const v = document.querySelector('.cmp-stage video'); return !v.paused && !v.seeking && v.currentTime > 1.5 }, 'it does not go to the corner')
    const from = (await films())[0].t
    step('no picture told of as the corner ends')
    for (let i = 0; i < 2; i++) {
      const [end, back] = await page.evaluate(async () => {
        const v = document.querySelector('.cmp-stage video'), next = () => new Promise((ok) => setTimeout(ok, 20))
        let end = v.currentTime
        for (const to = performance.now() + 20_000; performance.now() < to; end = v.currentTime) { await next(); if (v.currentTime < end - 0.5) break }
        window.__end ??= end   // where it goes back, the first time round
        while (v.currentTime < window.__end - 0.3) await next()
        const told = new Promise((ok) => v.requestVideoFrameCallback((_, m) => ok(m.mediaTime)))
        await next()
        const seen = new Promise((ok) => v.requestVideoFrameCallback((_, m) => ok(m.mediaTime)))
        for (const to = performance.now() + 2800; performance.now() < to;);   // at half speed
        const far = Math.max(await told, await seen)
        await new Promise((ok) => setTimeout(ok, 1500))
        return [far - window.__end, v.currentTime]
      })
      expect(end > 0.7, `the page did not stand: ${end}`)
      expect(back < from + 3, `past the end by ${end.toFixed(2)} s it does not go round: ${back}`)
    }
    step('a press while they are on their way')
    await late(true)
    await page.goto('about:blank')
    await go('#/compare/s156/s1')
    await line.waitFor()
    await on('button', 'Pause').waitFor()
    await page.waitForTimeout(600)   // sooner, it is a press of the "Play" that stood there
    await on('button', 'Pause').click()
    await on('button', 'Play').waitFor()
    await late(false)
    await page.waitForTimeout(800)
    expect((await films()).every((f) => !f.on), 'stopped, they start')
    await on('button', 'Play').click()
    await plays(page, 2)
    expect(await line.count(), 'the corner is let go of by a pause')
  },
  'compare-loss-loops-both': async ({ page, go, on, step }) => {
    await go('#/')
    await page.getByRole('article').first().getByRole('link', { name: 'Compare', exact: true }).click()   // the first click
    step('the two films')
    await until(page, () => { const v = [...document.querySelectorAll('video')]; return v.length === 2 && v.every((x) => x.readyState >= 3) }, 'no two films to compare', null, 100_000)   // drawn and encoded here first: minutes of a processor without a graphics chip
    step('a corner')   // lost, won or level
    const lost = on('button', /^C\d+( with the way out)?: .*Play it$/).first(), name = await lost.getAttribute('aria-label')
    await lost.click()
    // Space means the films, though the row that was clicked has the focus (SRV-69).
    await plays(page, 2)
    await page.keyboard.press('Space')
    await until(page, () => [...document.querySelectorAll('video')].every((v) => v.paused), 'Space does not stop them')
    await page.keyboard.press('Space')
    await plays(page, 2)
    // Both play a part of the lap and start it again: seen by their clocks going back.
    const seen = await page.evaluate(async () => {
      const v = [...document.querySelectorAll('video')], runs = v.map(() => ({ back: [], lo: Infinity, hi: 0, was: null }))
      for (const end = performance.now() + 25_000; performance.now() < end && runs.some((r) => !r.back.length);) {
        await new Promise((ok) => setTimeout(ok, 40))
        v.forEach((x, i) => { const r = runs[i], t = x.currentTime; if (r.was !== null && t < r.was - 0.5) r.back.push(performance.now()); r.was = t; if (t > 0.6) { r.lo = Math.min(r.lo, t); r.hi = Math.max(r.hi, t) } })
      }
      return runs.map((r, i) => ({ loops: r.back.length, part: r.hi - r.lo, of: v[i].duration, back: r.back.at(-1) }))
    })
    expect(seen.length === 2 && seen.every((r) => r.loops && r.part > 0.3 && r.part < r.of / 2), `${name}: the films do not loop there: ${JSON.stringify(seen)}`)
    expect(Math.abs(seen[0].back - seen[1].back) < 500, `the films start again ${Math.abs(seen[0].back - seen[1].back).toFixed(0)} ms apart`)
    return `${name}: ${seen.map((r) => r.part.toFixed(1)).join(' and ')} s, over and over`
  },
  // WEB-290: laps without a film are driven on the track: it fills the stage, runs, is drawn on, and in a race nothing lies over it.
  'compare-no-film': async ({ page, ctx, go, on, step }) => {
    await ctx.addInitScript(() => { delete window.VideoEncoder })   // the sample then has no films
    await page.reload()
    const share = () => page.evaluate(() => { const c = document.querySelector('.dm canvas').getBoundingClientRect(), s = document.querySelector('.cmp').getBoundingClientRect(); return [c.width / s.width, c.height] })
    /** What the moving layer shows, as a number. */
    const sum = () => page.evaluate(() => { const c = document.querySelectorAll('.dm canvas')[1], d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 97) n = (n * 31 + d[i]) % 1e9; return n })
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      step(`${w} px`)
      await page.setViewportSize({ width: w, height: h })
      await go('#/compare/s10/s44')
      await page.locator('.dm canvas').first().waitFor()
      const [wide, high] = await share()
      expect(wide > 0.98 && high > 250, `the track has ${(100 * wide).toFixed(0)}% of the width and ${high.toFixed(0)} px`)
      const was = await sum()
      await page.locator('.cmp-play').click()
      await page.waitForTimeout(1500)
      expect(await sum() !== was, 'nothing moves')
      await on('heading', /loses time$/).waitFor()   // the list stays the list when the page is laid out anew (WEB-333)
      await on('button', 'Map view').first().click()
      expect((await on('button', /^Race/).count()) === 1, 'Race is there twice, or not at all')
      await on('button', /^Race/).click()
      await page.locator('.cs-ladder').waitFor()
      const over = await page.evaluate(() => { const d = document.querySelector('.dm').getBoundingClientRect(); return [...document.querySelectorAll('.cs-ladder, .cs-race-rate')].some((e) => { const r = e.getBoundingClientRect(); return r.top < d.bottom - 1 && r.bottom > d.top + 1 && r.left < d.right - 1 && r.right > d.left + 1 }) })   // at a computer it stands beside it
      expect(!over && await page.locator('.cs-ladder').count() === 1, 'the ranking lies over the map, or is there twice')
      await on('button', 'End race').first().click()
    }
    step('drawn on')
    await page.setViewportSize({ width: 1440, height: 900 })
    await go('#/compare/s44/s10')
    await on('button', 'Draw on the picture').click()
    const b = await page.locator('.cmp-frame').boundingBox()
    await page.mouse.move(b.x + 0.4 * b.width, b.y + 0.6 * b.height)
    await page.mouse.down()
    await page.mouse.move(b.x + 0.6 * b.width, b.y + 0.4 * b.height, { steps: 5 })
    await page.mouse.up()
    expect(await page.locator('.cmp-frame canvas').count(), 'the line is not on the map')
    return 'driven, raced and drawn on'
  },
  // WEB-271: three laps on video at one place, and a clip that stands still at the apex and says so before it is saved.
  'compare-three-and-freeze': async ({ page, go, on, step }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await go('#/compare/s156/s1/s50')
    // SRV-64: the way to all of them stands over the pictures, in the row of the views, not on a line of its own under the controls.
    const [all, film] = await Promise.all([on('button', /^All 3/).boundingBox(), page.locator('.cmp-view').boundingBox()])
    expect(all.y + all.height <= film.y, `All 3 is at ${all.y}, the pictures from ${film.y}`)
    await on('button', /^All 3/).click()
    step('three films')
    await until(page, () => { const v = [...document.querySelectorAll('.cmp-stage video')]; return v.length === 3 && v.every((x) => x.readyState >= 3) }, 'no three films', null, 150_000)
    // They play by themselves (WEB-329); a press of "Play" as they began stopped them for good (SRV-74).
    await until(page, () => { const v = [...document.querySelectorAll('.cmp-stage video')]; return v.length === 3 && v.every((x) => !x.paused && x.currentTime > 1.5) }, 'not all three play', null, 60_000)
    // Where one film stalls (three to decode, no graphics chip) it comes back to the others: together again within 20 s, not at whatever moment is looked at.
    const now = () => page.evaluate(() => [...document.querySelectorAll('.cmp-stage video')].map((x) => x.currentTime)), apart = (at) => Math.max(...at) - Math.min(...at)
    let at = await now()
    for (let i = 0; i < 100 && apart(at) >= 0.6; i++) { await page.waitForTimeout(200); at = await now() }
    expect(apart(at) < 0.6, `the three are at ${at.map((t) => t.toFixed(2))} s`)
    step('a clip')
    await page.locator('.cmp-play').click()
    await on('button', 'Save a clip').click()
    const save = page.locator('.card-go')
    await save.waitFor({ timeout: 100_000 })
    await page.locator('.card-set').getByRole('button', { name: 'Corner 1', exact: true }).click()
    const long = async () => Number(/([\d.]+) s/.exec(await save.innerText())[1]), was = await long()
    await page.locator('.card-set').getByRole('button', { name: 'Freeze', exact: true }).click()
    await page.getByRole('group', { name: 'Freeze at' }).waitFor()
    expect(Math.abs(await long() - was - 2) < 0.11, `held for 2 s, ${was} s are ${await long()} s`)
    expect(/^About \d+ MB/.test(await page.locator('.card-said').innerText()), 'the size is not told')
    return `${at.map((t) => t.toFixed(2)).join(', ')} s; a clip of ${was} s is ${await long()} s with a stop`
  },
  // WEB-284: every lap of the other driver through a corner, and the quicker drivers', one lap each; one who is blocked is not counted.
  'compare-several-passes': async ({ page, go, on, step }) => {
    await go('#/compare/s88/s77?p=c3')
    const theirs = on('region', "Velvet Vole's laps in C3"), quicker = on('region', 'Quicker laps in C3')
    await theirs.getByText('5 laps here').waitFor()
    await theirs.getByRole('img', { name: 'Speed through C3 on each lap' }).waitFor()
    const said = await theirs.getByText(/^\d of 5/).first().innerText(), of = await quicker.getByText(/^\d of 3/).first().innerText()
    step('to a pass')
    await quicker.getByRole('link', { name: 'Watch both in C3: Gravel Gecko' }).click()
    await on('region', /^Gravel Gecko's laps? in C3$/).waitFor()
    step('without a blocked one')
    await go('#/u/gravel_gecko')
    await on('button', 'More about Gravel Gecko').click()
    await page.getByRole('button', { name: /^Mute, block or report/ }).click()
    await on('button', 'Block Gravel Gecko').click()
    await on('button', 'Block Gravel Gecko for sure?').click()
    await page.getByText(/blocked/i).first().waitFor()
    await go('#/compare/s88/s77?p=c3')
    await theirs.getByText('5 laps here').waitFor()
    await page.waitForTimeout(1500)
    expect(!(await quicker.count()), 'two drivers are said to agree')
    return `${said.replace(/\s+/g, ' ')}; ${of.replace(/\s+/g, ' ')}`
  },
  // WEB-315: a link followed while the page is about to write its state in the address, on a slow machine: the new laps come, not the old address back.
  'compare-link-on-a-slow-machine': async ({ page, go, on, step }) => {
    await go('#/compare/s156/s1')
    await page.waitForURL((u) => u.hash.startsWith('#/compare/s156/s1?'))
    // It answers a press and writes it down: from here on the next press is written too, however long the page took to get here.
    await on('button', 'C2').first().click()
    await page.waitForURL(/[?&]p=c2(&|$)/)
    step('the write is due before the page hears of the link')
    // Seen at a fifteenth of the speed; here the page's own write is held, and let go between the two.
    const [writes, heard] = await on('button', 'C1').first().evaluate((c1) => new Promise((done) => {
      const later = window.setTimeout, held = []
      window.setTimeout = (f, ms, ...more) => (ms === 300 ? (held.push(f), 0) : later(f, ms, ...more))
      c1.click()
      window.setTimeout = later
      addEventListener('hashchange', () => done([held.length, location.hash]), { once: true })
      location.hash = '#/compare/s156/s50'
      for (const f of held) f()
    }))
    expect(writes > 0, 'the page had nothing to write: this walk shows nothing')
    expect(heard === '#/compare/s156/s50', `the link is lost: ${heard}`)
    await page.waitForURL((u) => u.hash.startsWith('#/compare/s156/s50?'))
  },
  // WEB-321: an address that brings the laps already on the table brings them without their telemetry: the page waited for it for good, with no corner
  // and no loss. A link to a corner that comes while the laps load does the same: that is how `friend-several-laps` failed, one time in many.
  'compare-same-laps-again': async ({ page, go, on }) => {
    await go('#/compare/s1')
    await page.waitForURL((u) => /^#\/compare\/[^/]+\/[^/?]+\?/.test(u.hash))
    await on('button', 'C2').first().waitFor()
    await go('#/compare/s1?p=c3')
    await on('region', 'C3 in full').waitFor()
  },
  // WEB-306: two friends' laps, level in C5, where Dan's was unlike six of his seven others: said in the headline, the list and at the corner, whichever
  // is the reference; every lap of both; and what each of them wrote, in the studio and where the review is written.
  'compare-one-off': async ({ page, go, on, step }) => {
    const dir = mkdtempSync(join(tmpdir(), 'pacer-habit-')), files = ['mia', 'dan2', 'dan1'].map((n) => join(dir, `${n}.pacerlap`)), ids = []
    try {
      execFileSync(join(web, 'node_modules/.bin/tsx'), [join(web, 'scripts/contract/habitLaps.ts'), dir], { stdio: 'pipe' })
      await page.addInitScript(() => { delete window.showOpenFilePicker })
      for (const f of files) {
        await go('#/friends')
        const [pick] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Open (a friend's file|a file|files)$/).first().click()])
        await pick.setFiles(f)
        await page.waitForURL(/#\/compare\//)
        ids.push(/#\/compare\/([^?]*)/.exec(page.url())[1].split('/').filter((x) => x.startsWith('f-') && !ids.includes(x))[0])
      }
    } finally { rmSync(dir, { recursive: true, force: true }) }
    const [mia, , dan] = ids, says = "Dan's pass is unusual: usually 0.60 s slower, on 6 of 7 other laps"
    for (const [a, b] of [[mia, dan], [dan, mia]]) {
      step(`${a === mia ? 'Mia' : 'Dan'} is the reference`)
      await go(`#/compare/${a}/${b}`)
      // Both orders say the same, and the page before is there for a frame: the new one has settled when its address tells what it shows (WEB-315).
      await page.waitForURL((u) => u.hash.startsWith(`#/compare/${a}/${b}?`))
      // Dan has eight laps here, so what he usually loses can be asked for, and that is C5; Mia's four are all alike. The list opens on this lap (SRV-104.30).
      if (b === dan) {
        await on('radio', 'Usual').click()
        await on('button', /^C5( with the way out)?: 0\.\d\d s lost\. on 6 of 8 laps/).waitFor()
        await on('radio', 'This lap').click()
      }
      await page.getByText(`C5 ${says}.`).waitFor()
      await on('heading', 'Level here, not usually').waitFor()
      await on('button', /^C5: .*too close to tell/).getByText(says).waitFor()
      expect(await page.getByText(/ pass is /).count() === 2, 'more than C5 is said to be unusual')
      for (const n of ['Mia wrote', 'Dan wrote']) await on('group', n).waitFor()
    }
    step('every lap')
    await go(`#/compare/${mia}/${dan}?p=c5`)
    // On a wide page they stand under the open corner, and nothing opens them once more (SRV-73).
    const sheet = on('region', 'C5 in full')
    await sheet.getByRole('region', { name: "Dan's laps in C5" }).getByText('8 laps here').waitFor()
    await sheet.getByRole('region', { name: "Mia's laps in C5" }).getByText('4 laps here').waitFor()
    // Files of laps, with no film in them: each says so (WEB-333).
    await sheet.getByRole('region', { name: "Dan's laps in C5" }).getByText('No film here').first().waitFor()
    expect(!(await on('button', 'Every lap through C5').count()), 'the open corner is offered in a sheet as well')
    step("two of Dan's, by the day they were driven")
    await go(`#/compare/${ids[1]}/${dan}`)
    await page.getByText(/^Dan \((19 Dec|Dec 19)\) was \S+\s+s quicker$/).waitFor()
    step('the review')
    await go(`#/analysis/new?a=${dan}&b=${mia}`)
    await on('group', 'Dan wrote').getByText('Where do I lose it?').waitFor()
    await on('group', 'Mia wrote').waitFor()
    return says
  },
  // WEB-333: the demo's laps 7 and 4 are level in C1, where six of the eight lose time: the list opens with that, the headline goes with it, a corner and the
  // way out of it open to both, and a pass is played beside the reference; its lap has a place on the table until the next one is played.
  'compare-usual': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await demo({ go, on })
    await page.evaluate(() => { location.hash = '#/compare/open-4/open-7' })
    // Two laps of one driver: what this one lost comes first, by its own name; what is usual is the driver's (SRV-104.29).
    await page.getByText(/^Lap 7 loses most in C5$/).waitFor()
    await on('button', /^C1: .*Both laps were quick here: 6 of 7 other laps took about 0\.\d\d s longer/).or(page.getByText(/^Both laps were quick here: 6 of 7 other laps took about 0\.\d\d s longer$/)).first().waitFor()
    await on('radio', 'Usual').click()
    const usual = on('button', /^C1 with the way out: 0\.\d\d s lost\. on 6 of 8 laps/)
    await usual.waitFor()
    const said = await usual.getAttribute('aria-label')
    await page.getByText(/^Usually you lose 0\.\d\d.s in C1 with the way out on 6 of 8 laps\.$/).waitFor()
    await page.getByText(/^Lap 4 was \d+\.\d{3}\s+s quicker$/).waitFor()   // the gap is that of the two laps, by either list (SRV-69)
    step('it opens to both')
    await usual.click()
    for (const name of [/^C1: 0\.\d\d s lost/, /^C1 to C2: 0\.\d\d s lost/]) await on('button', name).waitFor()
    step('this lap')
    await on('radio', 'This lap').click()
    await on('button', /^C5: 0\.\d\d s lost/).waitFor()
    await page.getByText(/^Lap 4 was \d+\.\d{3}\s+s quicker$/).waitFor()
    expect(!(await usual.count()), 'the usual list is still there')
    await page.waitForURL(/[?&]by=lap(&|$)/)
    step('a pass')
    await on('button', /^C5: 0\.\d\d s lost/).click()
    const every = () => on('button', 'Every lap through C5').click()
    await every()
    const sheet = on('dialog', 'Every lap through C5'), plays = sheet.getByRole('button', { name: /^Play the pass of the / })
    await plays.first().waitFor()
    const third = async (not) => { await plays.nth(2).waitFor(); for (const b of await plays.all()) { const t = (await b.getAttribute('aria-label')).match(/\d:\d\d\.\d{3}/)[0]; if (!not.includes(t)) return [b, t] } }, [first, t1] = await third(['0:45.405'])
    await first.click()
    await page.waitForURL(/#\/compare\/open-4\/open-7\/open-\d+\?/)
    const one = page.url().match(/open-7\/(open-\d+)/)[1]
    await on('group', 'The laps compared').getByText(t1.slice(0, 5)).first().waitFor()
    await until(page, () => { const v = [...document.querySelectorAll('video')]; return v.length >= 2 && v.some((x) => !x.paused) }, 'the pass does not play')
    await on('button', new RegExp(`^C5, Lap ${Number(one.slice(5))}: .*Open the corners$`)).waitFor()   // the line under the film is of the lap that plays
    step('the next pass')
    await every()
    const [next] = await third(['0:45.405', t1])
    await next.click()
    await page.waitForURL((u) => new RegExp(`#/compare/open-4/open-7/open-\\d+\\?`).test(u.href) && !u.href.includes(`${one}?`))
    step('the best')
    await every()
    await sheet.getByRole('button', { name: 'Your best here' }).click()
    await sheet.waitFor({ state: 'hidden' })
    return said
  } },
  // WEB-333: on arrival the film, the row under it, the headline and the first of the list speak of one part, be it a straight; its time is said once.
  'compare-one-answer': { as: PHONE, walk: async ({ page, go, step }) => {
    const out = []
    for (const at of ['s1/s3', 's156/s1', 's10/s44']) {
      step(at)
      await go('#/')
      await go(`${at === 's156/s1' ? '?social-as=apex_otter' : ''}#/compare/${at}`)
      await page.locator('.cs-most').waitFor({ timeout: 60_000 })
      // What to try, on a lap of the reader's own: the figure of what plays is on the film, and the corner's alone was taken for the same (SRV-73).
      if (at === 's156/s1') {
        await page.getByRole('region', { name: 'To try in C2' }).waitFor()
        expect(!(await page.locator('.ti header .k-delta').count()), 'a second figure under what plays by itself')
      }
      const told = await page.evaluate(() => { const t = (q) => document.querySelector(q)?.textContent.replace(/\u00a0/g, ' ') ?? ''; return { film: t('.cs-most b').replace(/^.+? most in /, ''), ms: t('.cs-most .tnum'), row: t('.wy-n'), cells: t('.wy'), head: t('.cs-head .cs-say'), list: t('.cs-loss li .what b'), first: t('.cs-loss li .ls-ms') } })
      const num = (t) => Number(/\d+\.\d+/.exec(t)?.[0]), corner = told.film.match(/C\d+/)?.[0], all = JSON.stringify(told)
      expect(corner && told.list === told.film, `the list begins with another: ${all}`)
      expect(told.head.match(/C\d+/)?.[0] === corner, `the headline begins with another: ${all}`)
      expect(Math.abs(Math.abs(num(told.first)) - num(told.ms)) < 0.0051, `the time is another: ${all}`)
      out.push(`${told.film} ${told.ms}`)
    }
    return out.join('; ')
  } },
  // WEB-281: each lap at its own brake point, not at the first one's, with the pictures either side of it; one that has none says so; and the picture of it.
  'compare-own-brake-points': async ({ page, go, on, step }) => {
    await go('#/compare/s1/s3/s28?p=c1')
    await on('group', 'Stop in C1').getByRole('button', { name: 'Brake' }).click()
    await on('button', 'See each at their own brake point').click()
    const sheet = on('dialog', 'C1: where each one brakes'), says = async () => (await sheet.locator('.own-says').allInnerTexts()).map((t) => Number(/~(\d+) m before the apex/.exec(t)?.[1]))
    step('the pictures')
    await until(page, () => document.querySelectorAll('.own-strip canvas').length >= 10, 'no pictures round the brake points', null, 150_000)
    const [first, second] = await says()
    expect(first - second > 6, `two brake points 15 m apart are told as ${first} and ${second} m`)
    await sheet.getByRole('button', { name: 'Apex Otter: 3 m before the brake point' }).click()
    expect((await says())[0] === first + 3, 'the picture 3 m before is told as another place')
    expect(!/later|earlier/i.test(await sheet.innerText()), 'it gives advice')
    step('another corner, on a phone')
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    await page.setViewportSize({ width: 390, height: 844 })
    await go('#/compare/s1/s28?p=c8')
    await on('group', 'Stop in C8').waitFor()   // the page before it has the same button (SRV-68)
    await on('button', 'See each at their own brake point').click()
    const none = on('dialog', 'C8: where each one brakes')
    await none.getByText(/^(No braking found|Slows only )/).waitFor()
    await until(page, () => document.querySelectorAll('.own-strip canvas').length === 5, 'no pictures of the one that brakes', null, 100_000)
    await none.getByRole('button', { name: 'Save a picture' }).click()
    await on('dialog', 'Picture').getByRole('button', { name: 'Save', exact: true }).click()
    await until(page, () => /c8-braking\.png$/.test(window.__saved ?? ''), 'the picture is not saved')
    return `${first} and ${second} m before the apex`
  },
  // Where in a corner the time goes, and who brakes longer (WEB-335): the thirds add up to the corner's figure, and what GPS can't tell is grey.
  'compare-inside-corner': async ({ page, go, on, step }) => {
    const panel = (n) => on('region', `C${n} in full`), bar = (n) => page.getByRole('region', { name: new RegExp(`^C${n} in f`) }).getByRole('img', { name: /^By thirds of the corner/ })   // beside the films in a wide window, in the panel elsewhere, and once in both
    const adds = async (n) => {
      const [said, was, is] = [await bar(n).getAttribute('aria-label'), await panel(n).locator('header .k-delta').innerText(), await bar(n).locator('span').evaluateAll((v) => v.map((x) => x.dataset.is))]
      const v = [...said.matchAll(/(−|\+)?(\d\.\d\d) s/g)].map((m) => Math.round(100 * Number(m[2])) * (m[1] === '−' ? -1 : 1)), sum = v.reduce((a, b) => a + b, 0), all = /(−|\+)?(\d\.\d+)/.exec(was)
      expect(v.length === 3 && (!all || Math.abs(sum - (all[1] === '−' ? -100 : 100) * Number(all[2])) < 0.6), `C${n}: ${said}; the corner is ${was}`)
      return is.join(' ')
    }
    await go('#/compare/s156/s1?p=c2')
    await panel(2).getByText(/Mika Marrow is done with the brakes ~11 m sooner/).waitFor()
    expect(await adds(2) === 'level loss loss', 'the thirds of C2 are other ones')
    step('a level corner')
    await panel(2).getByRole('button', { name: 'Next corner' }).click()
    await bar(3).waitFor()
    expect(await adds(3) === 'level level level', 'a level corner has a third that is not')
    expect(!(await panel(3).getByText(/longer|done with the brakes/).count()), 'somebody is said to brake longer where nobody does')
    step('the other way round, on a phone')
    await page.setViewportSize({ width: 390, height: 844 })
    await go('#/compare/s1/s156?p=c2')
    await on('radio', 'Corners').click()
    await panel(2).getByText(/Mika Marrow is done with the brakes ~11 m sooner/).waitFor()
    expect(await adds(2) === 'level gain gain', 'the other way round C2 has other thirds')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the phone')
    return 'C2: +0.03, +0.16, +0.16 s; ~11 m longer'
  },
  // What a view is made of is in its address: opened by somebody else, it is the same view.
  'compare-link-same-view': async ({ page, ctx, go, on, step }) => {
    await go('#/compare/s156/s1/s50')
    await on('button', 'C6, right 110 degrees').click()
    await on('region', 'C6 in full').waitFor()
    step('rows, axis, whose losses, reference')
    await on('button', 'Speed difference').click()
    await on('radio', 'Time').click()
    await on('button', /^Make .* the reference$/).last().click()
    await on('region', 'C6 in full').waitFor()   // the corner stays through a change of reference
    // The address follows a third of a second after the last thing that changed: the laps that still come in are among them (WEB-280).
    const says = () => /^#\/compare\/s50\/s1\/s156\?/.test(location.hash) && ['p=c6', 'x=s', 'diff'].every((x) => location.hash.includes(x))
    await page.waitForFunction(says, null, { timeout: 10_000 }).catch(async () => expect(false, `the address says ${await page.evaluate(() => location.hash)}`))
    step('opened anew')
    const other = await ctx.newPage()
    await other.addInitScript(() => localStorage.setItem('pacer.compare.channels', '["speed"]'))
    await other.goto(page.url())
    await other.getByRole('region', { name: 'C6 in full' }).waitFor()
    expect(await other.getByRole('radio', { name: 'Time', exact: true }).getAttribute('aria-checked') === 'true', 'the axis is another')
    expect(await other.getByRole('button', { name: 'Speed difference', exact: true }).getAttribute('aria-pressed') === 'true', 'the rows are others')
    expect(await other.evaluate(() => localStorage.getItem('pacer.compare.channels')) === '["speed"]', "the reader's own rows are written over")
  },
  // WEB-334: under a phone's film stands what differs in the corner that is shown, by the table's own figures; and a tab shows what it holds.
  'compare-phone-line': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await go('#/compare/s156/s1?p=c2')
    const line = on('button', /Open the corners$/)
    await line.waitFor()
    const told = (await line.innerText()).replace(/\s+/g, ' ')
    expect((await line.boundingBox()).y + 44 < 844 - 56, 'the line is not in sight')
    await line.click()
    step('the table')
    const row = async (name) => (await page.getByRole('region', { name: 'C2 in full' }).getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) }).locator('td').nth(1).locator('small').innerText()).trim()
    await page.getByRole('region', { name: 'C2 in full' }).waitFor()
    for (const [here, there] of [['Lost in C2', 'Time, s'], ['Slowest', 'Slowest'], ['Exit', 'Exit']]) { const v = (await row(there)).replace(/^\+(?=0\.)/, '') /* a word says that it is lost */; expect(told.includes(`${here} ${v}`), `${there}: ${v} in the table, "${told}" under the film`) }
    for (const t of ['Losses', 'Charts', 'Corners', 'Map']) {
      step(t)
      await on('tab', t).or(on('radio', t)).first().click()
      await until(page, () => { const a = document.querySelector('.k-tabs').getBoundingClientRect(), b = document.querySelector('.cs-pin').getBoundingClientRect(); return Math.abs(a.top - b.bottom) < 16 }, `${t} is chosen and stays out of sight`, null, 5000)
    }
    return told
  } },
  // WEB-334: one of each on a wide page, and nothing out of reach: the corner that is open is not a card as well, a duel is with the lap it is for.
  'compare-one-of-each': async ({ page, go, on, step }) => {
    await go('#/compare/s156/s1?p=c4')
    await on('region', 'C4 in full').waitFor()
    expect((await on('button', 'Whole lap').count()) === 1, `${await on('button', 'Whole lap').count()} buttons for the whole lap`)
    expect((await page.getByRole('radio', { name: 'Race', exact: true }).or(on('button', 'Race')).count()) === 1, 'Race is there twice, or not at all')
    const card = (n) => page.locator('.cs-cards').getByRole('button', { name: new RegExp(`^C${n}\\b`) })
    expect(!(await card(4).count()) && await card(5).count(), 'the open corner is a card as well')
    step('by keys to another corner')
    await card(5).focus()
    await page.keyboard.press('Enter')
    await until(page, () => document.activeElement?.getAttribute('aria-label') === 'C5 in full', 'the keys are lost with the card that was pressed', null, 5000)
    expect((await card(4).count()) === 1, 'the corner that was open is no card again')
    step('a race')
    await on('button', 'Whole lap').click()
    await page.getByRole('radio', { name: 'Race', exact: true }).or(on('button', 'Race')).click()
    await page.locator('.cs-ladder').waitFor()
    await page.getByRole('radio', { name: 'Same place', exact: true }).or(on('button', 'Same place')).click()
    await page.locator('.cs-ladder').waitFor({ state: 'detached' })
    step('a duel')
    await page.getByRole('group', { name: 'The laps compared' }).getByRole('button', { name: /^2 ?Apex Otter|Apex Otter/ }).first().click()
    await on('button', 'Challenge to a duel').click()
    await page.getByRole('dialog', { name: /duel/i }).waitFor()
  },
  // A tablet, upright and on its side (WEB-272): one line of controls, a loss under the pictures plays in them, nothing hangs over the edge.
  'compare-tablet': { as: { viewport: { width: 768, height: 1024 }, hasTouch: true }, walk: async ({ page, go, on, step }) => {
    for (const [width, height] of [[768, 1024], [1024, 768]]) {
      step(`${width} wide`)
      await page.setViewportSize({ width, height })
      // The second time the address is the same: nothing is loaded, the page is turned, and on a slow computer it is still drawn anew (WEB-280).
      await go('#/compare/s156/s1/s50?ch=delta.speed')
      const lost = on('button', /^C\d+: .* lost.*Play it$/).first()
      if (width > 768) await page.keyboard.press('Escape')   // the corner that plays still is no button to play it
      await page.locator(width < 960 ? '.cs-tall' : '.cs-wide').waitFor().catch(() => { throw new Error(`the page is not drawn for ${width} px`) })
      await lost.scrollIntoViewIfNeeded()
      await lost.tap()
      await on('group', /^Stop in C\d/).getByRole('button', { name: 'Apex' }).waitFor()
      const seen = await page.evaluate(() => { const at = (n) => document.querySelector(`.cmp [aria-label="${n}"]`).getBoundingClientRect(); return { over: document.documentElement.scrollWidth - innerWidth, tops: ['One frame back', 'Loop', 'Full screen', 'More controls'].map((n) => Math.round(at(n).top + at(n).height / 2)), right: at('More controls').right, film: document.querySelector('.cmp-view').getBoundingClientRect().bottom } })
      expect(seen.over <= 0 && seen.right <= width && new Set(seen.tops).size === 1 && seen.film > 120, `the bar is not one line in sight: ${JSON.stringify(seen)}`)
      await on('button', 'More controls').tap()
      await on('dialog', 'More controls').getByRole('button', { name: 'Zoom in' }).tap()
      await page.keyboard.press('Escape')
    }
  } },
  // SRV-31: alone in the address, my best lap had itself put beside it, out of the same recording in the library.
  'compare-no-lap-with-itself': async ({ page, go, on, step }) => {
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await on('group', 'Do laps begin there?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).first().click()
    await on('menuitem', /^Post lap/).click()
    const sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('button', { name: 'Post', exact: true }).click()
    await on('group', 'Your new post').waitFor()   // what stays; the moment over it is gone in two seconds, and on a slow machine before it is looked for
    step('the best lap, alone')
    const best = await page.evaluate(() => { location.hash = '#/analyse'; return new Promise((ok) => setTimeout(() => ok(/lap (\d+) of/i.exec(document.querySelector('main').innerText)[1]), 1500)) })
    await go(`#/compare/open-${best}`)
    await page.waitForURL((u) => /^#\/compare\/[^/]+\/[^/?]+/.test(u.hash))
    const [a, b] = decodeURIComponent(new URL(page.url()).hash).split('?')[0].split('/').slice(2).map((k) => /(?:^open-|\.)(\d+)$/.exec(k)?.[1])
    expect(a !== b, `lap ${a} beside itself`)
    return `lap ${a} and lap ${b}`
  },
  'corner-by-its-name': async ({ page, go, on }) => {
    await demo({ go, on })
    const map = on('img', /^Track map/)
    await until(page, () => document.querySelector('.slot-map > canvas')?.__map?.comet, 'the map has no hands')
    const [x, y] = await map.evaluate((c) => c.__map.names.get(5))
    await map.click({ position: { x, y } })
    await page.getByText(/^Playing lap 4 through C5/).waitFor()
    // The player's clock, not a <video>: on a busy computer the corner is over on the drawn view before the demo's film is there (WEB-263)
    await until(page, () => { const t = document.querySelector('.slot-video .player-clock')?.textContent, was = window.__clock; window.__clock = t; return was && t !== was }, 'the clock stands still')
  },
}
