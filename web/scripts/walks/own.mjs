// The page of one's own recording: how soon it is there, whether a press is answered, what the playing film costs it (SRV-100). Loaded by ../smoke.mjs.

import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { answers } from '../wait-guard.mjs'
import { otherKart } from '../../src/demux/otherKart.ts'
import { demo, expect, PHONE, RECORDING, until } from '../smoke-kit.mjs'

const button = (page, name) => page.locator(`.player-btn[aria-label="${name}"]`)

export default {
  // One that knows no import map can open no file of the app: it says so, once, and is not loaded over and over (map-plugin.mjs).
  'too-old-a-browser': async ({ page, ctx, go }) => {
    await go('#/duels')
    const own = await ctx.browser().newContext({ serviceWorkers: 'block', ...PHONE }), at = page.url()   // what such a browser says of the first script is meant here
    try {
      const p = await own.newPage()
      await p.addInitScript(() => {
        delete HTMLScriptElement.supports
        const { set } = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'type')
        Object.defineProperty(HTMLScriptElement.prototype, 'type', { set(v) { set.call(this, v === 'importmap' ? 'text/none' : v) }, get() { return this.getAttribute('type') } })
      })
      let loads = 0
      p.on('domcontentloaded', () => loads++)
      for (const to of [at, at.replace(/#.*/, '#/analyse'), at.replace(/#.*/, '')]) {
        loads = 0
        await p.goto('about:blank'); await p.goto(to)
        await p.getByRole('alert').getByText('This browser is too old for Pacer.').waitFor()
        await p.waitForTimeout(1000)   // nothing is to come: another load
        const says = (await p.locator('body').innerText()).trim(), wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
        expect(says === 'This browser is too old for Pacer. Update it, or open this page in another one.' && !wide, `it says "${says}"`)
        expect(loads === 2, `${loads - 1} loads of ${to}`)
      }
    } finally { await own.close() }
  },
  // The page's first script let go of by the browser (GitHub's machine, 28 December): it is asked for once more, and where it still does not come the page is not loaded over and over.
  'first-script-again': async ({ page, ctx, go }) => {
    await go('#/duels')
    // In a window of its own: what the browser says of a file that did not come is meant here, and is a fault everywhere else.
    const own = await ctx.browser().newContext({ serviceWorkers: 'block' }), at = page.url()
    try {
      const p = await own.newPage()
      let asked = 0, no = 1
      await p.route(/\/assets\/index-[\w-]+\.js/, (r) => (asked++ < no ? r.abort() : r.continue()))
      await p.goto(at)
      await p.getByRole('heading', { name: 'Duels', exact: true }).first().waitFor()
      const had = asked
      asked = 0; no = Infinity
      await p.goto('about:blank')
      await p.goto(at)
      await p.waitForTimeout(2500)
      expect(had === 2 && asked && asked < 3, `it was asked for ${had} times, and where it never came ${asked}`)
      return `${had}, then ${asked}`
    } finally { await own.close() }
  },
  // On a slow phone the page lost six frames of ten as it scrolled while its film played: at every picture the map and the chart were copied whole to move a dot, the page
  // was laid out anew to ask the film's size, and the clock's text was another one. Not the time it takes, which is the machine's: what is asked of the browser.
  'own-recording-light': { as: PHONE, walk: async (w) => {
    const { page, step } = w
    await page.addInitScript(() => {
      const seen = (window.__seen = { on: false, frames: 0, asked: 0, map: [], chart: [] }), P = CanvasRenderingContext2D.prototype, draw = P.drawImage, of = (c) => (c.closest?.('.slot-map') ? seen.map : c.closest?.('.slot-chart') ? seen.chart : null)
      P.drawImage = function (img, ...a) { const to = seen.on && img instanceof HTMLCanvasElement && of(this.canvas); if (to) to.push((a.length > 4 ? a[2] * a[3] : img.width * img.height) / (this.canvas.width * this.canvas.height)); return draw.call(this, img, ...a) }
      const { get } = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')
      Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get() { if (seen.on && this.matches('.player-pic')) seen.asked++; return get.call(this) } })
    })
    await demo(w)
    await until(page, () => document.querySelector('.fs-read') && document.querySelector('.slot-map canvas')?.__map?.comet && document.querySelector('video.player-pic')?.readyState > 1, 'the readout, the map and the film are not all there')
    await button(page, 'Play').click()
    await until(page, () => { const v = document.querySelector('video.player-pic'); return !v.paused && v.currentTime > (window.__from ??= v.currentTime) + 0.3 }, 'the film does not play')
    step('the film plays')
    const r = await page.evaluate(async () => {
      const s = window.__seen, clock = document.querySelector('.player-clock > span'), text = clock.firstChild, v = document.querySelector('video.player-pic'), count = () => { s.frames++; if (s.on) v.requestVideoFrameCallback(count) }
      s.on = true; v.requestVideoFrameCallback(count)
      await new Promise((ok) => setTimeout(ok, 2500))
      s.on = false
      const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
      return { frames: s.frames, asked: s.asked, map: mid(s.map), chart: mid(s.chart), n: s.map.length, same: clock.firstChild === text }
    })
    expect(r.frames > 8 && r.n > 8, `the marker hardly moved: ${JSON.stringify(r)}`)
    expect(r.map < 0.3 && r.chart < 0.6, `to move the marker the map is copied to ${Math.round(100 * r.map)} % and the chart to ${Math.round(100 * r.chart)} % at every picture`)
    expect(r.asked < r.frames / 2, `the film's size is asked for ${r.asked} times in ${r.frames} pictures`)
    expect(r.same, 'the clock is given another text at every picture')
    step('what is put back is what was there')
    await button(page, 'Pause').click()
    const off = await page.evaluate(() => {
      const views = [document.querySelector('.slot-map canvas').__map, document.querySelector('.slot-chart canvas').__view], out = []
      for (const v of views) {
        const g = v.canvas.getContext('2d'), look = () => g.getImageData(0, 0, v.canvas.width, v.canvas.height).data, a = v.primary.startIdx, b = v.primary.endIdx
        // A layer made anew is shown whole, whatever was drawn on it after.
        v.rebuild()
        // Then all round the lap and across it, then the same place drawn on a whole new copy.
        for (let i = a; i <= b; i += 7) v.setMarker(i)
        for (const i of [b, a, (a + b) >> 1, a + 3, null, a + 40]) v.setMarker(i)
        const was = look()
        ;(v.drawn ?? v.over).lose()
        v.setMarker(a + 40)
        const now = look()
        let n = 0
        for (let i = 0; i < now.length; i++) if (now[i] !== was[i]) n++
        out.push(n)
      }
      return out
    })
    expect(off.every((n) => n === 0), `the marker leaves something behind on the map or the chart: ${off} values differ`)
  } },
  // The button changed only once the film ran, a second or more after a recording was opened: the press looked lost, and a second one stopped it again.
  'own-recording-play': { as: PHONE, walk: async (w) => {
    const { page, step } = w
    // A file that is long in opening: its film has nothing to say yet.
    await page.addInitScript(() => {
      const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src'), play = HTMLMediaElement.prototype.play
      window.__late = 0
      Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...d, set(v) { if (this.matches('.player-pic')) { window.__held = () => d.set.call(this, v); if (!window.__late) return window.__held() } else d.set.call(this, v) } })
      HTMLMediaElement.prototype.play = function () { return window.__no ? Promise.reject(new DOMException('no', 'NotAllowedError')) : play.call(this) }
      window.__late = 1
    })
    await demo(w)
    await until(page, () => window.__held, 'the film is not asked for')
    await button(page, 'Play').click()
    await button(page, 'Pause').waitFor({ timeout: 1500 }).catch(() => { throw new Error('Play is pressed and the button does not change until the film has come') })
    step('another lap is shown meanwhile')
    await page.keyboard.press('ArrowDown')
    await button(page, 'Play').waitFor({ timeout: 1500 }).catch(() => { throw new Error('another lap is shown, standing, and the button says that it plays') })
    await button(page, 'Play').click()
    await button(page, 'Pause').waitFor()
    step('a second press takes it back, a third asks again')
    await button(page, 'Pause').click()
    await button(page, 'Play').click()
    await button(page, 'Pause').waitFor()
    await page.evaluate(() => window.__held())
    await until(page, () => { const v = document.querySelector('video.player-pic'); return !v.paused && v.currentTime > 0.1 }, 'the film came and does not play')
    step('a film that may not play')
    await button(page, 'Pause').click()
    await button(page, 'Play').waitFor()
    await page.evaluate(() => { window.__no = true })
    await button(page, 'Play').click()
    await page.waitForTimeout(300)
    expect(await button(page, 'Play').count() === 1, 'the browser did not let the film play, and the button says that it does')
  } },
  // On a slow line the sample recording and the app's other files came before what reads the driver's own.
  'own-recording-first': { as: PHONE, walk: async (w) => {
    const { page, go, on, step } = w; let stood = -1; const asked = [], at = (re) => asked.findIndex((u) => re.test(u))
    page.on('request', (r) => asked.push(new URL(r.url()).pathname.split('/').pop()))
    // Chosen at once: nothing of it is here yet. What starts the reading is held back a while, as a slow line does.
    await page.route(/\/assets\/boot-[\w-]+\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); await r.continue() })
    // How many files were asked for as the first page came to stand (its first frame): told by the page itself, not by when this looks.
    await page.exposeFunction('__stands', () => { stood = asked.length })
    await page.addInitScript(() => new MutationObserver((_, o) => { if (document.querySelector('dialog.debrief')) { o.disconnect(); requestAnimationFrame(() => window.__stands()) } }).observe(document, { childList: true, subtree: true }))
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
    step('the first page is there')
    // The page under it is built after it (SRV-96): its files are asked for once the first page stands, and none before.
    await until(page, () => document.querySelector('.debrief') && !document.querySelector('#ack'), 'the page under the first one is not built')
    const early = asked.slice(0, stood).filter((u) => /^(LapPlus|VideoPanel|TracePanel|MapPanel)-/.test(u))
    expect(stood > 0 && !early.length, `asked for before the first page stood: ${early.join(', ') || 'it is not known when it stood'}`)
    for (const end = Date.now() + 10_000; at(/^LapPlus-.*\.js$/) < 0 && Date.now() < end;) await page.waitForTimeout(100)
    const worker = at(/^scan\.worker-/), page1 = at(/^Debrief-.*\.js$/), view = at(/^VideoPanel-/)
    expect(worker >= 0 && worker < at(/^View-.*\.js$/), `what reads the recording is asked for as number ${worker}, after the page that shows it`)
    expect(page1 >= 0 && page1 < at(/^LapPlus-.*\.js$/), `the first page's files are asked for after those of the page under it (${page1}, ${view})`)
    expect(at(/^demo-.*\.bin$/) < 0, 'the sample recording is fetched while one of the driver’s own is opened')
  } },
  // Two karts' files chosen together from a phone's list, by the same names: chapter 1 of one went on with chapter 2 of the other, or one kart's were gone, and nothing was said (SRV-103).
  'own-two-karts': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const mine = RECORDING.map((f) => ({ name: basename(f), mimeType: 'video/mp4', buffer: readFileSync(f) })), theirs = mine.map((f) => ({ ...f, buffer: Buffer.from(otherKart(new Uint8Array(f.buffer), 70, 0.002)) }))
    const open = async (files) => {
      await page.goto('about:blank')
      await go('#/analyse')
      await page.locator('input[type=file]').first().setInputFiles(files)
      await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
    }
    const laps = () => page.getByRole('grid', { name: 'Laps' }).locator('tbody tr').count()
    step('one kart alone')
    await open(mine)
    expect(await page.getByRole('form', { name: 'What you put in' }).count() === 0, 'a recording alone is said to be one of several')
    await on('button', 'Open analysis').click()
    await on('tab', 'Laps').click()
    const alone = await laps()
    for (const [what, files, n] of [['four files by two names', [...mine, ...theirs], alone], ['a file of each', [mine[0], theirs[1]], null]]) {
      step(what)
      await open(files)
      await page.getByRole('dialog').getByRole('form', { name: 'What you put in' }).waitFor({ timeout: 5000 }).catch(() => { throw new Error('two karts\u2019 files, and not a word of it') })
      await on('button', 'Open analysis').click()
      await on('tab', 'Laps').click()
      const first = await laps()
      expect(n === null ? first < alone : first === n, `${first} laps, of one kart ${n ?? `fewer than ${alone}`}`)
      await page.getByText(/another recording by the same name/).waitFor()
      step(`${what}: the other`)
      const was = await page.evaluate(() => performance.now())
      await on('button', 'Both recordings').click()
      await page.getByRole('button', { name: /^Open: .*, started \d\d/ }).click()
      await until(page, () => document.querySelector('dialog.debrief'), 'the other does not open', was, 40_000)
      await page.getByRole('dialog').getByRole('form', { name: 'What you put in' }).waitFor()
    }
  } },
  // A browser with no room left kept nothing of a recording, or none of its laps, and said it in the console alone: the next day it was not there (SRV-103).
  'own-no-room': { as: PHONE, walk: async ({ person, step }) => {
    for (const [full, says] of [['cache', 'No room left in this browser'], ['cache sessions', 'This browser keeps nothing of this recording'], ['', '']]) {
      step(full || 'there is room')
      const { page, go, on } = await person()
      await page.addInitScript((full) => {
        const { put } = IDBObjectStore.prototype
        IDBObjectStore.prototype.put = function (v, ...r) { if (!window.__room && full.split(' ').includes(this.name)) throw new DOMException('', 'QuotaExceededError'); return put.call(this, v, ...r) }
      }, full)
      await go('#/analyse')
      await page.locator('input[type=file]').first().setInputFiles(RECORDING)
      await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
      const line = page.getByRole('dialog').getByText(says || 'this browser')
      if (says) {
        await line.waitFor({ timeout: 10_000 }).catch(() => { throw new Error('it is not kept, and nothing says so') })
        await on('button', 'Open analysis').click()
        await page.locator('.app-live').getByText(says).waitFor()
        await page.getByRole('link', { name: 'What takes room' }).click()
        await page.getByRole('heading', { name: 'Storage and backup' }).waitFor()
        await page.goBack()
        step(`${full}: there is room again`)
        await page.evaluate(() => { window.__room = true })
        await page.locator('.app-live').getByRole('button', { name: 'Try again' }).click()
        await page.locator('.app-live').getByText(says).waitFor({ state: 'detached' })
      } else {
        await until(page, () => localStorage.getItem('pacer.recent') > 0, 'the recording is not kept')
        expect(await line.count() === 0, 'it is kept, and said not to be')
      }
    }
  } },
  // A phone that locks while a recording opens (SRV-103). Its browser may refuse the file for a while, end the reader without a word, or throw the page away: the file was called broken,
  // "Reading GPS…" stood there for good, and the page came back empty.
  'own-phone-locks': { as: { ...PHONE, serviceWorkers: 'block' }, walk: async ({ ctx, page: first, url, step }) => {
    await first.close()
    const refused = 'new Promise((_, no) => setTimeout(() => no(new DOMException("", "NotReadableError")), 2500))', never = 'new Promise(() => {})'
    const at = async (stops) => {
      const page = await ctx.newPage()
      let readers = 0, bad = true   // told apart by the walk, not by how often the file was asked for: it is fetched ahead, too
      page.on('worker', (w) => { if (w.url().includes('scan.worker')) readers++ })
      await page.route(/\/assets\/scan\.worker-/, async (r) => {
        // One that is fetched ahead may be on its way still as the walk ends: with nobody to catch that, all of the run ended with it.
        const got = await r.fetch().then(async (is) => [is, await is.text()], (e) => { if (/disposed|has been closed/.test(e.message)) return null; throw e })
        if (!got) return
        const [is, js] = got
        await r.fulfill({ response: is, body: !bad ? js : `{ const own = Blob.prototype.arrayBuffer; let n = 0; Blob.prototype.arrayBuffer = function () { return ++n > 1 ? ${stops} : own.call(this) } }\n${js}` })
      })
      await page.goto(new URL('#/analyse', url).href)
      await page.locator('input[type=file]').first().setInputFiles(RECORDING)
      await page.getByText('Reading GPS…').first().waitFor()
      await page.waitForTimeout(800)
      const hide = (on) => page.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')) }, on)
      await hide(true)
      return { page, back: () => hide(false), mend: () => { bad = false }, readers: () => readers }
    }
    for (const [what, stops] of [['the file is refused for a while', refused], ['the reader is ended', never]]) {
      step(what)
      const { page, back, mend, readers } = await at(stops)
      await page.waitForTimeout(2500)
      expect(readers() === 1, 'it is read again while nobody looks')
      mend()
      await back()
      await page.getByRole('button', { name: 'Post this lap' }).or(page.getByRole('grid', { name: 'Laps' })).or(page.getByRole('group', { name: 'Session summary' })).first().waitFor({ timeout: 25_000 }).catch(() => { throw new Error('the laps do not come when somebody looks again') })
      expect(readers() === 2, `read ${readers()} times`)
      await page.close()
    }
    step('it is refused for good')
    const gone = await at(refused)
    await gone.back()
    await gone.page.getByText(/^The browser stopped reading the recording while this page was away/).waitFor({ timeout: 25_000 })
    await gone.page.getByRole('button', { name: 'Choose another file' }).waitFor()
    await gone.page.close()
    step('the page is thrown away')
    const { page } = await at(never)
    await page.reload()
    await page.getByText('GX019001.MP4 and 1 more: this page was closed before the laps were there. Choose it again.').waitFor()
    await page.reload()
    await page.getByRole('button', { name: /^(Add|Choose)/ }).first().waitFor()
    expect(await page.getByText('this page was closed').count() === 0, 'it is said a second time')
  } },
  // The second run of a day said nothing of the first (SRV-103): the same drive two hours later, which is as quick, and on another day, which is no run before.
  'own-second-run': { as: PHONE, walk: async ({ page, go, on, step }) => {
    const run = (n, s) => RECORDING.map((f) => ({ name: basename(f).replace('9001', `900${n}`), mimeType: 'video/mp4', buffer: Buffer.from(otherKart(new Uint8Array(readFileSync(f)), s, 0)) })), since = page.getByRole('region', { name: 'Beside the run before' })
    const open = async (files) => {
      await page.goto('about:blank')
      await go('#/analyse')
      await page.locator('input[type=file]').first().setInputFiles(files)
      await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
    }
    step('the first run')
    await open(run(1, 0))
    await until(page, () => localStorage.getItem('pacer.recent') === '1', 'the first run is not kept')
    expect(await since.count() === 0, 'the first run of the day is held against another')
    step('the second')
    await open(run(2, 7200))
    await since.getByText(/^Best lap as quick as in the run before \(\d\d:\d\d\)/).waitFor({ timeout: 20_000 }).catch(() => { throw new Error('nothing is said of the run before') })
    const box = await since.boundingBox()
    expect(box.y + box.height < 844, 'it is not in sight at once')
    await until(page, () => localStorage.getItem('pacer.recent') === '2', 'the second run is not kept')
    step('one of the morning, opened last')
    await open(run(3, -7200))
    await page.waitForTimeout(1500)
    expect(await since.count() === 0, 'a run is held against one that came after it')
  } },
  // A day of six files, of two cameras by the same names and two drivers, one of them cut off in the copy: one opened, and the three other good ones were gone with the page (SRV-100).
  'day-of-six-files': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => { for (const k of ['showOpenFilePicker', 'showDirectoryPicker']) delete window[k] })
    const made = (n, chapter, lateS, by = 0, part = 1) => { const b = otherKart(new Uint8Array(readFileSync(RECORDING[chapter - 1])), lateS, by); return { name: `GX0${chapter}${n}.MP4`, mimeType: 'video/mp4', buffer: Buffer.from(b.subarray(0, Math.floor(b.length * part))) } }
    // On the disk, for their dates: the newest is the one that opens.
    const dir = mkdtempSync(join(tmpdir(), 'pacer-day-')), dated = (files) => files.map((f, k) => { const p = join(dir, f.name); writeFileSync(p, f.buffer); utimesSync(p, 1_780_300_000 - k, 1_780_300_000 - k); return p })
    const day = dated([made('0103', 1, 7200, 2e-5), made('0104', 1, 9000, 2e-5, 0.6), made('0102', 1, 5400), made('0105', 1, 1800, 2e-5), made('0101', 2, 0), made('0101', 1, 0)]), sheet = page.locator('dialog.debrief')
    const rows = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const t = o.result.transaction(['sessions', 'cache']), r = t.objectStore('sessions').getAll(), c = t.objectStore('cache').getAll(); t.oncomplete = () => { o.result.close(); ok(r.result.map((x) => ({ key: x.key, files: x.chapters.length, laps: x.lapTimes, g: !!c.result.find((y) => y.id === x.id)?.session.g, driver: x.driver })).sort((x, y) => (x.key < y.key ? -1 : 1))) } } }))
    step('what is of no use is named, and what to do')
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(day)
    await sheet.getByText('Left out: GX010104.MP4 (incomplete copy). Copy it from the card again.').waitFor({ timeout: 40_000 })
    step('all of the day is there, each by its time')
    const put = sheet.getByRole('form', { name: 'What you put in' }), row = (t) => put.getByRole('button', { name: new RegExp(`^Open(?: now)?: .*${t}`) }), best = await sheet.locator('.db-time').innerText()
    await put.getByText(/^Did somebody else drive some of them/).waitFor({ timeout: 60_000 })
    const at = (await put.locator('li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '))
    expect(at.length === 4 && at.every((x) => /^\d\d:\d\d.* 0:4\d\.\d{3} \d laps?/.test(x)) && /open now/.test(at[3]), `the day reads ${JSON.stringify(at)}`)
    expect((await rows()).length <= 1, 'more is kept than the open one, and nobody pressed')
    step('who drove which, and all are kept')
    for (const n of [0, 2]) await put.getByRole('button', { name: /^Not me/ }).nth(n).click()
    await put.getByLabel(/^Who drove those/).fill('Pavel')
    // Not kept so yet, it is asked about all the same.
    await put.locator('li.on').getByRole('button', { name: /^Not me/ }).click()
    await sheet.getByRole('button', { name: 'Post this lap' }).click()
    await page.getByRole('dialog', { name: 'This was driven by Pavel. Post it as yours?' }).getByRole('button', { name: /post it$/ }).click()
    await on('button', 'All 4 recordings').click()
    await put.locator('li.on').getByRole('button', { name: /^Not me/, pressed: true }).click()
    // Another of them is looked at meanwhile: what was marked stays, and that one is kept as his.
    await row('11:30').click()
    await until(page, () => /11:30[^]*open now/.test(document.querySelectorAll('dialog.debrief .pi li')[2]?.textContent), 'the one that was pressed does not open', null, 40_000)
    await put.getByText(/· Pavel · open now/).waitFor({ timeout: 20_000 })
    expect(await put.getByRole('button', { name: /^Not me/, pressed: true }).count() === 1 && await put.getByLabel('Who drove it?').inputValue() === 'Pavel', 'what was marked is forgotten')
    await row('12:00').click()
    await until(page, () => /open now/.test(document.querySelectorAll('dialog.debrief .pi li')[3]?.textContent), 'the first one does not come back', null, 40_000)
    await put.getByRole('button', { name: 'Keep all 4 in the library' }).dblclick()
    await put.getByText('All are in your library: the laps, not the films.').waitFor({ timeout: 60_000 })
    const kept = await rows()
    expect(`${kept.map((k) => `${k.key}:${k.files}:${k.laps.length > 0}:${k.g}:${k.driver ?? ''}`)}` === 'GX0101:2:true:true:Pavel,GX0102:1:true:true:Pavel,GX0103:1:true:true:,GX0105:1:true:true:', `kept: ${JSON.stringify(kept)}`)
    expect(await sheet.locator('.db-time').innerText() === best, 'the open one is another now')
    await page.waitForTimeout(300)   // nothing is to come: a focus that goes astray
    expect(await page.evaluate(() => document.activeElement?.closest('.pi') !== null), 'the focus went with the button')
    step('as if each had been opened')
    await row('Pavel').first().click()
    await sheet.getByText(/^Best lap of the run at .*, driven by Pavel$/).waitFor({ timeout: 40_000 })
    await until(page, () => /open now/.test(document.querySelector('dialog.debrief .pi li')?.textContent), 'another is open than was pressed')
    expect(JSON.stringify(await rows()) === JSON.stringify(kept), `opened, it is ${JSON.stringify(await rows())}; it was kept as ${JSON.stringify(kept)}`)
    // His lap goes out under one's own name only when that is said (SRV-100).
    step('a lap that somebody else drove is asked about before it is posted')
    const post = page.getByRole('dialog').filter({ hasText: 'Post a lap' }), ask = page.getByRole('dialog', { name: 'This was driven by Pavel. Post it as yours?' })
    await sheet.getByRole('button', { name: 'Post this lap' }).click()
    await ask.getByRole('button', { name: /post it$/ }).click()
    await post.waitFor({ state: 'detached' })
    await on('button', 'All 4 recordings').click()
    await sheet.getByRole('button', { name: 'Post this lap' }).click()
    await ask.getByRole('button', { name: 'Post it as mine' }).click()
    await ask.waitFor({ state: 'detached' })
    await post.getByRole('button', { name: 'Post', exact: true }).click()
    await on('group', 'Your new post').waitFor({ timeout: 20_000 })
    await page.goto('about:blank')
    await go('#/library')
    await page.getByText('4 recordings').waitFor()
    step('another day is put in while the first is read; more than one page has room for')
    await page.goto('about:blank')
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(dated([made('0209', 1, 180000), made('0201', 1, 90000), made('0202', 1, 97200)]))
    await put.waitFor({ timeout: 40_000 })
    await page.evaluate(async (all) => { const t = new DataTransfer(); for (const [n, b] of all) t.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], n)); dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true })) }, [made('0401', 1, 270000), made('0402', 1, 277200), made('0403', 1, 279000), made('0403', 2, 279000, 0, 0.6)].map((f) => [f.name, f.buffer.toString('base64')]))
    await put.getByText(/^Did somebody else drive some of them/).waitFor({ timeout: 60_000 })
    expect(await put.locator('li').count() === 3 && await put.getByText(/a part is missing/).count() === 1, `of the second day: ${await put.innerText()}`)
    await put.getByRole('button', { name: 'Keep all 3 in the library' }).click()
    await put.getByText(/^All are in your library/).waitFor({ timeout: 60_000 })
    const keys = (await rows()).map((r) => r.key).join()
    expect(/GX0401,GX0402,GX0403/.test(keys) && !/GX020[12]/.test(keys), `kept: ${keys}`)
    rmSync(dir, { recursive: true, force: true })
  } },
  // Left before its g-meter was worked out, a recording was not kept at all, though its laps had been shown and its page had said "Kept for next time" (four of 81 runs on GitHub's machines).
  'left-before-the-g-meter': { as: PHONE, walk: async ({ page, ctx, go, on, step }) => {
    const kept = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const all = {}, t = o.result.transaction(['sessions', 'cache']); for (const s of ['sessions', 'cache']) t.objectStore(s).getAll().onsuccess = (e) => { all[s] = e.target.result }; t.oncomplete = () => { o.result.close(); ok(`${all.sessions.length} kept, ${all.sessions[0]?.lapCount} laps, ${all.cache[0]?.session.g ? 'with' : 'without'} its g-meter`) } } }))
    const is = async (what) => { let said; for (let i = 0; i < 100 && (said = await kept()) !== what; i++) await page.waitForTimeout(100); expect(said === what, `${said}, not ${what}`) }
    await page.addInitScript(() => { window.Worker = class extends Worker { constructor(...a) { super(...a); this.addEventListener('message', (e) => { if (e.data?.type === 'late') e.stopImmediatePropagation() }) } } })
    step('opened, and left with its g-meter still to come')
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING[0])
    await on('button', 'Post this lap').waitFor({ timeout: 60_000 })
    await is('1 kept, 1 laps, without its g-meter')
    await page.goto('about:blank')
    await go('#/library')
    await page.getByRole('button', { name: /^More for / }).waitFor()
    step('chosen again, it has all of it, and is there once')
    const two = await ctx.newPage()   // in it the g-meter comes
    await two.goto(page.url().replace(/#.*/, '#/analyse'))
    await two.locator('input[type=file]').first().setInputFiles(RECORDING[0])
    await is('1 kept, 1 laps, with its g-meter')
    await two.close()
  } },
  // The same day in two tabs (SRV-100): kept in both at once it is there once, and what one tab says of who drove holds in the other, also where that one is about to post.
  'one-day-in-two-tabs': { as: PHONE, walk: async ({ page, ctx, go, on, step }) => {
    const made = (n, lateS) => ({ name: `GX01${n}.MP4`, mimeType: 'video/mp4', buffer: Buffer.from(otherKart(new Uint8Array(readFileSync(RECORDING[0])), lateS, 0)) }), dir = mkdtempSync(join(tmpdir(), 'pacer-tabs-'))
    const day = [made('0103', 7200), made('0102', 3600), made('0101', 0)].map((f, k) => { const p = join(dir, f.name); writeFileSync(p, f.buffer); utimesSync(p, 1_780_300_000 - k, 1_780_300_000 - k); return p })
    const two = await ctx.newPage(), form = (p) => p.locator('dialog.debrief').getByRole('form', { name: 'What you put in' }), rows = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const r = o.result.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => { o.result.close(); ok(r.result.map((x) => `${x.key}:${x.driver ?? ''}`).sort().join()) } } }))
    // A tab that is looked at again, as the browser says it: a headless one never hides any.
    const again = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    try {
      step('put in in both')
      await go('#/analyse')
      await two.goto(page.url())
      for (const p of [page, two]) await p.locator('input[type=file]').first().setInputFiles(day)
      for (const p of [page, two]) await form(p).getByText(/^Did somebody else/).waitFor({ timeout: 60_000 })
      step('kept in both at once, and one of them says who drove')
      await form(two).getByRole('button', { name: /^Not me/ }).first().click()
      await form(two).getByLabel('Who drove it?').fill('Tom')
      await Promise.all([page, two].map((p) => form(p).getByRole('button', { name: 'Keep all 3 in the library' }).click()))
      for (const p of [page, two]) await form(p).getByText(/^All are in your library/).waitFor({ timeout: 60_000 })
      await again(page)
      await form(page).getByText(/· Tom/).waitFor()
      expect(await rows() === 'GX0101:Tom,GX0102:,GX0103:', `kept: ${await rows()}`)
      step('said in the other tab of the one that is open here, and then posted here')
      await two.evaluate(() => { location.hash = '#/library' })
      await two.getByRole('button', { name: /^More for GX010103/ }).click()
      await two.getByRole('button', { name: /^Who drove it/ }).click()
      await two.getByRole('textbox', { name: 'Who drove it? Empty: you' }).fill('tom')
      await two.getByRole('button', { name: 'Save', exact: true }).click()
      await two.getByText(/Tom · 1 lap/).nth(1).waitFor()
      await page.locator('dialog.debrief').getByRole('button', { name: 'Post this lap' }).click()
      await page.getByRole('dialog', { name: 'This was driven by Tom. Post it as yours?' }).getByRole('button', { name: /post it$/ }).click()
      step('the page of the day, open here meanwhile')
      await page.goto('about:blank')
      await go('#/library')
      await page.getByRole('link', { name: 'What the day brought' }).click()
      await page.getByRole('region', { name: 'Tom’s runs' }).waitFor({ timeout: 20_000 })
      await two.getByRole('button', { name: /^More for GX010103/ }).click()
      await two.getByRole('button', { name: /^Who drove it/ }).click()
      await two.getByRole('textbox', { name: 'Who drove it? Empty: you' }).fill('')
      await two.getByRole('button', { name: 'Save', exact: true }).click()
      for (let i = 0; i < 40 && await rows() !== 'GX0101:Tom,GX0102:,GX0103:'; i++) await page.waitForTimeout(100)
      expect(await page.locator('.md-runs li').count() === 1, 'the day has more runs of one’s own than one')
      await again(page)
      await until(page, () => document.querySelectorAll('.md-runs li').length === 2, 'what the other tab said does not come')
    } finally { await two.close(); rmSync(dir, { recursive: true, force: true }) }
  } },
  // Kept by an older build, whose best lap was several in one: what the rules of today would change is said, once, and a press does it. What the driver set and wrote stays, and what was posted keeps its time (SRV-100).
  'kept-laps-read-again': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => { for (const k of ['showOpenFilePicker', 'showDirectoryPicker']) delete window[k] })
    const grid = page.getByRole('grid', { name: 'Laps' }), laps = async () => (await grid.locator('tbody tr').allInnerTexts()).map((x) => /\d:\d\d\.\d{3}/.exec(x)?.[0]), asks = page.getByText(/^Pacer times laps better than when you kept this recording/)
    /** As the older build kept it: the first laps in one, no word of the rules, and what the driver wrote. */
    const old = () => page.evaluate(async () => {
      const db = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result) }), of = (q) => new Promise((ok) => { q.onsuccess = () => ok(q.result) }), tx = db.transaction(['sessions', 'cache'], 'readwrite')
      const [r] = await of(tx.objectStore('sessions').getAll()), c = await of(tx.objectStore('cache').get(r.id)), s = c.session, a = s.laps[0], z = s.laps[2]
      if (z) s.laps = [{ ...a, valid: true, endT: z.endT, endIdx: z.endIdx, endMediaT: z.endMediaT, timeS: z.endT - a.startT, distanceM: a.distanceM * 3 }]
      s.summary = { ...s.summary, lapCount: 1, fastestN: 1, fastestS: s.laps[0].timeS }
      delete s.rules; delete r.rules; delete r.asked; delete r.stale
      tx.objectStore('sessions').put({ ...r, title: 'The wet evening', lapCount: 1, lapTimes: [s.laps[0].timeS], fastestS: s.laps[0].timeS, fastestN: 1 }); tx.objectStore('cache').put(c)
      await new Promise((ok) => { tx.oncomplete = ok })
      db.close()
    })
    const row = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const r = o.result.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => { o.result.close(); ok(r.result.map(({ title, rules, stale, lapCount }) => ({ title, rules, stale, lapCount }))[0]) } } }))
    const again = async () => { await page.goto('about:blank'); await go('#/analyse'); await page.locator('#recent .recent-open').click(); await on('tab', 'Laps').click({ timeout: 15_000 }) }
    step('a recording of today is asked nothing')
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await on('tab', 'Laps').click()
    const right = await laps()
    await until(page, () => localStorage.getItem('pacer.recent') === '1', 'the recording is not kept')
    await again()
    await page.waitForTimeout(3000)   // nothing is to come: a line that must stay away
    expect(await asks.count() === 0 && (await row()).rules === 2, 'a recording of today is asked about')
    step('one of an older build is told what would change')
    await old()
    await again()
    await asks.waitFor()
    const wrong = await laps(), says = await asks.innerText(), best = [...right].sort()[0]
    expect(says.includes(`Your best lap, ${wrong[0]}, would be ${best}`) && wrong.length === 1, `it says "${says}"; its laps are ${wrong}, they were ${right}`)
    step('its lap is posted, and it is left as it is')
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).first().click()
    await on('menuitem', /^Post lap/).click()
    await page.getByRole('dialog').filter({ hasText: 'Post a lap' }).getByRole('button', { name: 'Post', exact: true }).click()
    await on('group', 'Your new post').waitFor({ timeout: 20_000 })
    await page.evaluate(() => { location.hash = '#/analyse' })
    await on('button', 'Leave it').click()
    await asks.waitFor({ state: 'detached' })
    await on('button', 'Undo').click()   // it was never asked again, and there was no way back to it (SRV-105)
    await asks.waitFor()
    await on('button', 'Leave it').click()
    await asks.waitFor({ state: 'detached' })
    await again()
    await page.waitForTimeout(3000)   // nothing is to come: a line that must stay away
    expect(await asks.count() === 0 && (await laps())[0] === wrong[0], 'left as it is, it is asked about again, or is another')
    step('and read again')
    await old()
    await again()
    await on('button', 'Read it again').focus()
    await page.keyboard.press('Enter')
    await page.getByText(`Read again: your best lap is ${best}`).waitFor()
    await until(page, () => !!document.activeElement?.closest('main.session'), 'the focus is nowhere on the page that was read again')
    const stands = page.getByText(new RegExp(`^You posted ${wrong[0].replace('.', '\\.')} from this recording, and it still stands there with that time`))
    await stands.waitFor({ timeout: 20_000 })
    await on('tab', 'Laps').click()
    const now = await laps(), kept = await row()
    expect(`${now}` === `${right}` && kept.title === 'The wet evening' && kept.lapCount === right.length, `its laps are ${now}, they were ${right}; kept: ${JSON.stringify(kept)}`)
    expect(await asks.count() === 0 && await on('button', `Post ${best}`).count() === 1, 'the lap that is right cannot be posted from there')
    step('the post has its old time')
    await on('link', 'See the post').click()
    await page.getByRole('main').getByText(wrong[0]).first().waitFor()
    await again()
    await stands.waitFor()
    await on('button', 'Leave it').click()
    await stands.waitFor({ state: 'detached' })
    await again()
    await page.waitForTimeout(2000)   // nothing is to come: a line that must stay away
    expect(await stands.count() === 0 && await asks.count() === 0, 'what was answered is said again')
  } },
  // The next day the app had the recording by name, all its laps with it, and asked for the film before it showed one of them: a phone's browser keeps no link to a file (SRV-100).
  'own-next-day': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => { for (const k of ['showOpenFilePicker', 'showDirectoryPicker']) delete window[k] })
    let asked = 0
    page.on('filechooser', () => asked++)
    const laps = async () => (await page.getByRole('grid', { name: 'Laps' }).locator('tbody tr').allInnerTexts()).map((x) => /\d:\d\d\.\d{3}/.exec(x)?.[0]), again = async () => { await page.goto('about:blank'); await go('#/analyse') }, chip = page.getByRole('button', { name: /^To see the film, choose / })
    step('the evening after')
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
    // What one means to do next time was looked for in three places; and the second best stood nowhere beside the best (SRV-100).
    step('a note for next time, and the second best')
    const note = on('button', 'Write a note for next time')
    if (!(await note.count())) await on('button', 'More').click()
    await note.click()
    await on('button', 'Corner 2').click()
    await page.getByLabel('What to do in corner 2').fill('Brake later here')
    await on('button', 'Keep it for next time').click()
    await page.getByText('Kept. Home shows it for your next session').waitFor()
    const cards = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer-community'); o.onsuccess = () => { const all = [...o.result.objectStoreNames], t = o.result.transaction(all), out = []; for (const n of all) t.objectStore(n).getAll().onsuccess = (e) => out.push(...e.target.result); t.oncomplete = () => { o.result.close(); ok(JSON.stringify(out, (k, v) => (ArrayBuffer.isView(v) ? 0 : v)).split('Brake later here').length - 1) } } }))
    expect(await cards() === 1, 'the note is not on the card')
    await on('button', 'Open analysis').click()
    await on('tab', 'Laps').click()
    const was = await laps()
    await until(page, () => localStorage.getItem('pacer.recent') === '1', 'the recording is not kept')
    expect(await chip.count() === 0, 'the film is there, and asked for')
    step('the next day')
    await again()
    await page.locator('#recent .recent-open').click()
    await on('tab', 'Laps').click({ timeout: 15_000 }).catch(() => { throw new Error(`its laps do not open${asked ? ': the files are asked for' : ''}`) })
    const now = await laps()
    expect(asked === 0 && now.length === was.length && now.every((l, i) => l === was[i]), `${asked} times asked for the file; laps ${now}, they were ${was}`)
    expect(await page.locator('video').count() === 0 && await page.getByText('Without its film').count() === 1, 'it does not say that the film is not there')
    // Home scrolled while the recording lay hidden, and it came back with its film small under an empty place (SRV-100: two of four).
    step('back from Home the film has its place')
    await page.evaluate(() => { location.hash = '#/' })
    await page.waitForFunction(() => document.documentElement.scrollHeight > innerHeight + 700)
    await page.mouse.wheel(0, 600)
    await page.waitForFunction(() => scrollY > 300)
    await page.mouse.wheel(0, -900)
    await page.waitForFunction(() => scrollY === 0)
    await page.evaluate(() => { location.hash = '#/analyse' })
    await page.locator('.pane-video').waitFor()
    await page.waitForTimeout(400)
    expect(await page.evaluate(() => scrollY < 50 && !document.querySelector('.main').hasAttribute('data-mini')), 'the film is small in the lower strip of its own empty place')
    await on('tab', 'Marks').click()
    await on('button', 'Write a note for next time').click()
    await on('button', 'Corner 2').click()
    await until(page, () => document.querySelector('.db-note textarea')?.value === 'Brake later here', 'the note that is there does not stand in the field, and would be written over')
    await page.keyboard.press('Escape')
    await on('tab', 'Laps').click()
    step('it is played on the track, and what is set on it is kept')
    await button(page, 'Play').click()
    await button(page, 'Pause').waitFor()
    await button(page, 'Pause').click()
    const saved = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const r = o.result.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => { o.result.close(); ok(r.result.map((x) => ({ marks: x.marks?.length ?? 0, files: x.chapters.length, cached: x.cached }))) } } }))
    await page.keyboard.press('b')
    await on('button', 'OK').click()
    for (let i = 0; i < 20 && (await saved())[0]?.marks !== 1; i++) await page.waitForTimeout(150)
    expect((await saved())[0]?.marks === 1, 'a mark on it is not kept')
    step('another file is not its film')
    const choose = async (files) => { const c = page.waitForEvent('filechooser'); await chip.click(); await (await c).setFiles(files) }
    await choose([RECORDING[0]])
    await page.getByText(/^Not the film of these laps/).waitFor()
    expect(await page.locator('video').count() === 0, 'a part of it is taken for the film')
    step('its film, by other names')
    await choose(RECORDING.map((f, i) => ({ name: `IMG_${7 - i}.MP4`, mimeType: 'video/mp4', buffer: readFileSync(f) })))
    // This recording's picture is no film a browser plays: that the player has its file is all there is to see.
    await until(page, () => document.querySelector('video.player-pic')?.src.startsWith('blob:'), 'the film does not come')
    expect(await chip.count() === 0, 'the film is there, and asked for')
    await page.waitForTimeout(800)
    const rows = await saved()
    expect(rows.length === 1 && rows[0].marks === 1 && rows[0].files === 2 && rows[0].cached, `it is kept as ${JSON.stringify(rows)}`)
    step('chosen again, the film is kept in Pacer, and is there the day after with nothing asked')
    const keep = on('button', /^Keep the film here for next time · \d+ (KB|MB)$/)
    await page.getByText(/^Kept in Pacer, so that you need not choose it again: \d+ (KB|MB)$/).waitFor()
    expect(await keep.count() === 0, 'it is kept, and offered')
    const before = asked
    await again()
    await page.locator('#recent .recent-open').click()
    await until(page, () => document.querySelector('video.player-pic')?.src.startsWith('blob:'), 'the kept film does not come')
    expect(asked === before && await chip.count() === 0 && await keep.count() === 0, 'the kept film is asked for')
    expect((await saved())[0]?.files === 2 && (await saved()).length === 1, 'the recording is another one with its kept film')
    step('taken out again, the laps stay')
    await page.evaluate(() => { location.hash = '#/me?privacy' })
    await on('button', 'Take out').click()
    await page.getByText('The films are out of this browser').waitFor()
    // "Videos made here" was the largest part, and had neither a button nor a word (SRV-100).
    step('what was made here goes with one press, and what was posted stays')
    await page.evaluate(async () => { const d = await navigator.storage.getDirectory(); for (const [at, n] of [[d, 'export-tmp-x.mp4'], [await (await d.getDirectoryHandle('proxy', { create: true })).getDirectoryHandle('rec', { create: true }), 'a.mp4'], [await d.getDirectoryHandle('clips', { create: true }), 'mine.mp4']]) { const w = await (await at.getFileHandle(n, { create: true })).createWritable(); await w.write(new Uint8Array(400_000)); await w.close() } })
    await page.reload()
    await page.getByText('800 KB are copies. The files you saved').waitFor()
    await on('button', 'Take out').click()
    await page.getByText('400 KB stay for now: made in the last minute').waitFor()   // a download of just now may still be read from it
    const there = await page.evaluate(async () => { const out = [], look = async (d, at) => { for await (const h of d.values()) if (h.kind === 'file') out.push(at + h.name); else await look(h, `${at}${h.name}/`) }; await look(await navigator.storage.getDirectory(), ''); return out.sort().join() })
    expect(there.replace(',proxy/index.json', '') === 'clips/mine.mp4,export-tmp-x.mp4', `there is: ${there}`)
    await again()
    await page.locator('#recent .recent-open').click()
    await chip.waitFor()
    expect((await saved())[0]?.cached, 'its laps went with the film')
    step('kept again by itself, and not wanted: one press')
    await choose(RECORDING.map((f, i) => ({ name: `IMG_${7 - i}.MP4`, mimeType: 'video/mp4', buffer: readFileSync(f) })))
    await page.locator('.app-live, .k-toast').getByRole('button', { name: 'Take out' }).first().click()
    await answers(page, async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('films').catch(() => null); if (!d) return true; for await (const _ of d.keys()) return false; return true }, null, { what: 'the film is out' })
    await keep.waitFor()
  } },
}
