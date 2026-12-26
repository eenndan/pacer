// `npm run smoke` (WEB-227): the walks a person takes, on the built page (dist/) in one Chrome, a few side by side. What is on a page is found as a
// person finds it, by role and visible name, never by how it is styled. Every page of the run is watched: an error in the console or a request
// beyond its own address fails the walk it came from.
//
//   npm run build && npm run smoke                 all of it
//   npm run smoke -- compare,share                 the walks with one of these in their name
//   npm run smoke -- --dist DIR --jobs 2 --show    another build · how many at once (3) · with a window
//   npm run smoke -- --plain                         Chrome with no 3D at all, for a machine without a graphics chip (CI): the lap films are drawn the app's plain way
//   npm run smoke -- --browser webkit home,route   in Playwright's WebKit or Firefox. Their Linux builds are not Safari's or a person's Firefox: no walk that
//                                                  needs a film to play is asked of them on CI
//   npm run smoke -- --throttle 6                  Chrome's processor so many times slower: what only CI's machine meets, here
//
// A walk that fails says at which step and leaves a picture in $SMOKE_PICTURES, if there is one.

import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { firefox, webkit } from './quiet.mjs'

const web = new URL('..', import.meta.url).pathname, args = process.argv.slice(2)
const after = (k, none) => { const i = args.indexOf(k); return i < 0 ? none : args.splice(i, 2)[1] }
const dist = after('--dist', join(web, 'dist')), jobs = Number(after('--jobs', 3)), [part, parts] = after('--shard', '1/1').split('/').map(Number), throttle = Number(after('--throttle', 1)), engine = after('--browser', 'chrome'), show = args.includes('--show'), only = args.filter((a) => !a.startsWith('--')).flatMap((a) => a.split(','))
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const RECORDING = ['GX019001.MP4', 'GX029001.MP4'].map((n) => join(web, 'src/demux/fixtures', n))   // two chapters of a made-up GoPro
const expect = (ok, why) => { if (!ok) throw new Error(why) }

/** A finger: `say(type, x, y)`, and `finger` from one place to another. Chrome's is one of its own, which scrolls and presses. No other browser lets a script
 *  put one on the glass: there the events alone are sent to what lies under it, so that only what the page itself makes of a finger is seen (SRV-76). */
const hand = async (page, ctx) => {
  const c = engine === 'chrome' ? await ctx.newCDPSession(page) : null
  const say = (type, x, y) => (c ? c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] }) : page.evaluate(({ type, x, y }) => {
    if (type === 'touchstart') window.__under = document.elementFromPoint(x, y)
    const e = new UIEvent(type, { bubbles: true, cancelable: true, composed: true }), at = window.__touch = type === 'touchend' ? window.__touch : { identifier: 1, target: window.__under, clientX: x, clientY: y, pageX: x + scrollX, pageY: y + scrollY }
    for (const [k, v] of [['touches', type === 'touchend' ? [] : [at]], ['targetTouches', type === 'touchend' ? [] : [at]], ['changedTouches', [at]]]) Object.defineProperty(e, k, { value: v })
    window.__under.dispatchEvent(e)
  }, { type: type.toLowerCase(), x, y }))
  const finger = async (x, y, x2, y2) => {
    await say('touchStart', x, y)
    for (let i = 1; i <= 12; i++) { await say('touchMove', x + ((x2 - x) * i) / 12, y + ((y2 - y) * i) / 12); await page.waitForTimeout(14) }
    await say('touchEnd')
  }
  return { say, finger }
}

// ---- the walks: ({ page, go, on, step }) ------------------------------------------------------------------
// `go`: to an address · `on(role, name)`: what is there by that name · `step`: names what follows, for the report

/** The colours in the first picture (canvas, img or video) in sight inside `sel`: one is a blank one. */
const colours = (page, sel) => page.evaluate((sel) => {
  let most = 0
  for (const e of document.querySelectorAll(sel)) {
    const r = e.getBoundingClientRect(), w = e.naturalWidth ?? e.videoWidth ?? e.width
    if (!w || r.width < 120 || r.height < 120 || r.top > innerHeight || r.bottom < 0) continue
    const c = new OffscreenCanvas(48, 48).getContext('2d')
    try { c.drawImage(e, 0, 0, 48, 48) } catch { continue }
    const d = c.getImageData(0, 0, 48, 48).data, seen = new Set()
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) seen.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4))
    most = Math.max(most, seen.size)
  }
  return most
}, sel)
/** What was saved last, a few MB at a time: a lap file has its video in it where that was made by then, and 26 MB as one list of numbers was more than
 *  the browser hands over ("Execution context was destroyed", WEB-321). */
const savedFile = async (page) => {
  const parts = []
  for (let at = 0; ; at += 4e6) {
    const part = await page.evaluate(async (at) => {
      const f = await (await (await navigator.storage.getDirectory()).getFileHandle(window.__saved)).getFile(), r = new FileReader()
      return at >= f.size ? null : new Promise((ok, no) => { r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(f.slice(at, at + 4e6)) })
    }, at)
    if (part === null) return Buffer.concat(parts)
    parts.push(Buffer.from(part, 'base64'))
  }
}
const PICTURES = 'article canvas, article img, article video'
const until = async (page, f, why, arg, ms = 20_000) => { await page.waitForFunction(f, arg, { timeout: ms, polling: 100 }).catch((e) => { throw new Error(`${why} (${e.message.split('\n')[0]})`) }) }
/** Where it comes to rest, not where it is after so many ms: with no graphics chip a sheet had not begun to move by then (SRV-77). */
const rest = (el) => el.evaluate((e) => Promise.all(document.getAnimations().filter((a) => a.effect.target.contains(e) && a.effect.getComputedTiming().iterations < 9).map((a) => a.finished.catch(() => {}))))
/** Down Home to where its own rows stand, once what is no lap has come: on a slow machine a scroll would be past them by then. */
const rowsOfHome = async (page) => {
  await page.getByRole('article').first().waitFor()
  await until(page, () => { const l = document.querySelector('.soc-list'); if (!l) return; scrollTo(0, 900); return [...l.querySelectorAll('a')].some((a) => a.textContent === 'See where') }, 'no comparison comes among the laps')
  await page.evaluate(() => scrollTo(0, innerWidth < 768 ? 1100 : 2000))
  await page.waitForTimeout(500)
}
const lapPicture = async (page) => {
  const end = Date.now() + 15_000
  let n = 0
  while ((n = await colours(page, PICTURES)) < 6) { expect(Date.now() < end, `no lap picture on Home: ${n} colours`); await new Promise((ok) => setTimeout(ok, 150)) }
  return `${n} colours`
}
const demo = async ({ go, on }) => {
  await go('#/analyse')
  await on('button', 'Try the demo').click()
  await on('button', 'Open analysis').click()
  await on('group', 'Session summary').waitFor()
}
/** A friend's files: Dan's laps of the recording, each as he sends it from a browser of his own. `take`: one dropped on a page. */
const take = (p, bytes, name) => p.evaluate(({ bytes, name }) => { const t = new DataTransfer(); t.items.add(new File([new Uint8Array(bytes)], name)); dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true })) }, { bytes, name })
const dansFiles = async (ctx, url, pairs) => {
  const recording = async (p) => { await p.locator('input[type=file]').first().setInputFiles(RECORDING); await p.getByRole('button', { name: 'Open analysis' }).click({ timeout: 40_000 }); await p.getByRole('grid', { name: 'Laps' }).waitFor() }
  const other = await ctx.browser().newContext(), files = []
  try {
    const p = await other.newPage()
    p.setDefaultTimeout(20_000)
    await p.addInitScript(() => { window.showSaveFilePicker = async (o) => (await navigator.storage.getDirectory()).getFileHandle(window.__saved = o.suggestedName, { create: true }) })
    await p.goto(new URL('#/analyse', url).href)
    await recording(p)
    await p.getByRole('group', { name: 'Is this the start line?' }).getByRole('button', { name: 'Yes' }).click()
    await p.getByRole('textbox', { name: 'Track name' }).fill('Harbour Loop')
    await p.getByRole('button', { name: 'Save', exact: true }).click()
    await p.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
    for (const [a, b] of pairs) {
      await p.evaluate((h) => { location.hash = h }, `#/compare/open-${a}/open-${b}`)
      await p.getByRole('button', { name: 'Send to a friend' }).click()
      const box = p.getByRole('dialog'), name = p.getByRole('textbox', { name: 'Your name' })
      await box.getByRole('button', { name: 'Next' }).click()
      await p.getByRole('textbox', { name: /^(Your name|A note)$/ }).first().waitFor()
      if (await name.count()) { await name.fill('Dan'); await p.getByRole('button', { name: 'Continue' }).click() }
      await box.getByRole('button', { name: /^Save file/ }).click()
      await box.getByRole('button', { name: 'Done' }).click()
      files.push(await p.evaluate(async () => [...new Uint8Array(await (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__saved)).getFile()).arrayBuffer())]))
    }
  } finally { await other.close() }
  return files
}
/** The film in `video` moves by itself. */
const plays = (page, n = 1) => until(page, (n) => [...document.querySelectorAll('video')].filter((v) => { const was = v.__was; v.__was = v.currentTime; return !v.paused && was !== undefined && v.currentTime !== was }).length >= n, `${n} video(s) do not play`, n)

/** The corners' names on the recording's map stand clear of its lap's line, of one another and of the edges (SRV-36); how many. */
const mapNames = async (page) => {
  await until(page, () => document.querySelector('.slot-map canvas')?.__map?.names.size, 'the map names no corner')
  const said = await page.evaluate(() => {
    const v = document.querySelector('.slot-map canvas').__map, s = v.session, l = v.primary, wrong = [], all = [...v.names].map(([n, [x, y]]) => [n, x - 9, y - 6, x + 9, y + 6])
    for (const [i, [n, a, b, c, d]] of all.entries()) {
      if (a < 0 || b < 0 || c > v.size.w || d > v.size.h) wrong.push(`C${n} over the edge`)
      if (all.slice(i + 1).some((q) => a < q[3] && c > q[1] && b < q[4] && d > q[2])) wrong.push(`C${n} over another`)
      for (let k = l.startIdx; k <= l.endIdx; k++) { const [x, y] = v.toPx(s.x[k], s.y[k]); if (x > a - 5 && x < c + 5 && y > b - 5 && y < d + 5) { wrong.push(`C${n} on the line`); break } }
    }
    return { wrong, n: all.length }
  })
  expect(!said.wrong.length && said.n > 4, `${said.n} names on the map: ${said.wrong}`)
  return said.n
}
const SHOWN = 12   // how many faults a walk names
const ROUTES = ['#/', '#/following', '#/?show=compared', '#/watch', '#/watch/s20', '#/compare', '#/compare/s156/s1', '#/explore', '#/tracks', '#/track/quillmere', '#/track/quillmere?tab=corners', '#/records', '#/clubs', '#/club/c-six-speed', '#/challenges',
  '#/search?q=otter', '#/activity', '#/messages', '#/messages/th-rival', '#/reviews', '#/review/rq-s8', '#/duels', '#/friends', '#/analysis', '#/analysis/an-s171-s4', '#/puzzle', '#/lap/s1', '#/lap/s1/analysis', '#/learn/s1', '#/session/s1', '#/u/apex_otter',
  '#/u/apex_otter?progress', '#/vs/apex_otter/mika_marrow', '#/me', '#/me?progress', '#/me?goals', '#/me?saved', '#/me?privacy', '#/library', '#/card', '#/stories/sideways_sable', '#/analyse', '#/about', '#/no/such/page']

// A made-up voice: no walk asks for a microphone. It is held on to, or it falls silent when the browser clears up. __no: refused, by its name; __full:
// there is no room for a sound.
const voice = (page) => page.addInitScript(() => {
  // On the prototype: WebKit makes `navigator.mediaDevices` anew, and what was put on it is gone.
  if (typeof MediaDevices !== 'undefined') MediaDevices.prototype.getUserMedia = async () => { if (window.__no) throw new DOMException('', window.__no); const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); window.__voice = [c, o, d]; return d.stream }
  const { warn } = console
  console.warn = (...a) => { if (a[0] === '[talk] its sound:') window.__why = a[1]; warn(...a) }
  const { put } = IDBObjectStore.prototype
  IDBObjectStore.prototype.put = function (v, ...r) { if (window.__full && v?.v?.bytes) throw new DOMException('', 'QuotaExceededError'); return put.call(this, v, ...r) }
})
/** Two seconds of it, by the button that begins it. */
const spoken = async (page, on, begin) => {
  await on('button', begin).click()
  await on('button', 'Stop').waitFor()
  await page.getByRole('region', { name: 'Talk over it' }).getByText(/^0:5[0-8]$/).waitFor()
  await on('button', 'Stop').click()
  await on('button', 'Listen').waitFor()
}
/** Whether this browser plays any sound at all: Firefox does not on a machine without a sound device, as CI's. It begins by the system's clock and fails
 *  only then: the sound is to come to its end. Asked after a press; null: it does, else its reason. */
const hears = (page) => page.evaluate(async () => {
  const n = 16000, b = new DataView(new ArrayBuffer(44 + n)), put = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)))
  put(0, 'RIFF'); b.setUint32(4, 36 + n, true); put(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); put(36, 'data'); b.setUint32(40, n, true)
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128)
  const url = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' })), a = new Audio(url)
  let no = ''
  void a.play().catch((e) => { no = `${e.name} ${e.message}` })
  for (let i = 0; i < 80 && !a.error && !no && !a.ended; i++) await new Promise((ok) => setTimeout(ok, 100))
  URL.revokeObjectURL(url)
  return a.ended && !a.error ? null : a.error?.message || no || `stood at ${a.currentTime} s`
})
/** The talk runs; its sound with it, or the page says that this browser plays none. */
const given = async (page) => {
  await until(page, () => Number(document.querySelector('input[aria-label^="Place in the talk"]')?.value) > 500, 'the talk does not run')
  const deaf = await hears(page), said = deaf === null ? null : await page.locator('.tk-no').textContent({ timeout: 6000 }).catch(() => '')
  if (said === null) { expect(!(await page.locator('.tk-no').count()), `a sound plays here, and the talk's does not: ${await page.locator('.tk-no').allInnerTexts()} ${await page.evaluate(() => window.__why)}`); return '' }
  expect(/^(This browser can’t play its sound|Its sound didn’t start)/.test(said), `this browser plays no sound, and the page says "${said}": ${deaf}`)
  return `no sound can be played here (${deaf}), and it says so`
}
/** A browser that has no recorder (Playwright's WebKit for Linux): it says so, offers no recording, and the same talk goes without a sound. */
const recorder = (page) => page.evaluate(() => typeof MediaRecorder !== 'undefined')
const unspoken = async (page, on, send) => {
  await page.getByText('This browser can’t record sound. Go on without sound, or write.').waitFor()
  expect(!(await on('button', 'Record').count()) && await on('button', 'Write').count(), 'a recording is offered, or writing is not')
  await on('button', 'Without sound').click()
  await on('button', 'Stop').waitFor()
  await page.getByRole('region', { name: 'Talk over it' }).getByText(/^0:5[0-8]$/).waitFor()
  await on('button', 'Stop').click()
  await on('button', 'Watch').waitFor()
  await on('button', /^To the (message|review)$/).click()
  await on('textbox', 'What is said').fill('Later on the brakes')
  await on('button', send).click()
  await on('button', /^Play the talk, /).filter({ hasText: 'No sound' }).click()
  await until(page, () => Number(document.querySelector('input[aria-label^="Place in the talk"]')?.value) > 500, 'the talk does not run')
  await page.getByText('Later on the brakes').first().waitFor()
  expect(!(await page.locator('.tk-no').count()), 'a talk without a sound is said to have lost it')
  return 'no recorder here: it says so, and the talk went without sound'
}
const toMessage = (page) => page.evaluate(() => { location.hash = '#/compare/s156/s1?talk&thread=th-rival' })
/** Up to the recorder, from the request. */
const toReview = async ({ page, go, on }) => {
  await go('#/reviews')
  await on('link', /What am I doing wrong here/).click()
  await on('textbox', /^Note at C/).fill('Brake later')
  await on('button', 'Answer by voice').click()
  await on('region', 'Talk over it').or(on('button', /^Against/).first()).first().waitFor()
  if (await on('button', /^Against/).count()) await on('button', /^Against/).first().click()
}
/** How many sounds the community's store has; `n`: whether it is so many. */
const sounds = (n) => new Promise((ok) => { const q = indexedDB.open('pacer-community'); q.onsuccess = () => { const db = q.result, all = db.transaction('records').objectStore('records').getAll(); all.onsuccess = () => { db.close(); const k = all.result.filter((r) => r.c === '~talk-sounds').length; ok(n === undefined ? k : k === n) } } })
const WALKS = {
  'home-picture': async ({ page, go }) => { await go('#/'); return lapPicture(page) },
  'home-picture-no-frames': async ({ page, go }) => {
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0 })
    await go('#/')
    return lapPicture(page)
  },
  // Home begins with laps, not with what Pacer is (WEB-330): the first film runs without a scroll, and what to do for somebody new is in the bar.
  'home-film-first': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await page.addInitScript(() => { delete window.showOpenFilePicker })
    await go('#/')
    await until(page, () => [...document.querySelectorAll('article video')].some((v) => !v.paused && v.currentTime > 0.05), 'the first film stands still', null, 15_000)
    expect(await page.evaluate(() => scrollY) === 0, 'Home was scrolled')
    // In words while there is nothing yet, and then it asks for the video at once; once the card below is waved away it is a sign, with a sheet of all there is to make (SRV-79).
    await Promise.all([page.waitForEvent('filechooser'), page.locator('#topbar').getByRole('button', { name: 'Add video' }).tap()])
    step('what Pacer is, after two posts')
    const card = page.getByRole('article', { name: 'What Pacer does' })
    await rowsOfHome(page)
    const at = await card.getAttribute('aria-posinset')
    expect(at === '3', `it is row ${at}`)
    await card.locator('.taste.on').waitFor()   // the list has come to rest under it
    const pick = page.waitForEvent('filechooser')
    await card.getByRole('button', { name: 'Add your video' }).click()
    await pick
    await card.getByRole('button', { name: 'Hide this' }).click()
    await card.waitFor({ state: 'detached' })
    await page.reload()
    await rowsOfHome(page)
    expect(!(await card.count()), 'waved away, it is back')
    // Its text comes late on a slow machine: the card grew over the next one, which went from under the finger at a press (SRV-77).
    step('a card that grows takes the next ones along')
    // All stand alike under one another, before and after: not as they stood at one moment, which can be one a card has just grown in.
    const apart = await page.evaluate(async () => {
      const all = () => [...document.querySelectorAll('.soc-slot')].map((e) => ({ e, r: e.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top)
      const gaps = () => all().map(({ r }, i, l) => (i ? Math.round(10 * (r.top - l[i - 1].r.bottom)) / 10 : null)).slice(1), alike = (g) => g.length > 1 && Math.max(...g) - Math.min(...g) < 1
      const rest = async () => { let g, n = 0; for (let i = 0; i < 60 && n < 4; i++) { await new Promise((ok) => setTimeout(ok, 60)); n = alike(g = gaps()) ? n + 1 : 0 } return g }
      const before = await rest(), slot = all().find(({ r }) => r.bottom > 100).e, more = Object.assign(document.createElement('p'), { style: 'height: 42px; margin: 0; flex: none' }), was = slot.getBoundingClientRect().height
      slot.querySelector('article').append(more)
      const grew = slot.getBoundingClientRect().height - was, after = await rest()
      return { ok: alike(before) && alike(after) && Math.abs(before[0] - after[0]) < 1 && grew > 41, before, after, grew }
    })
    expect(apart.ok, `the cards do not stand alike: ${JSON.stringify(apart)}`)
    step('a video, from the bar')
    await page.evaluate(() => scrollTo(0, 0))
    await page.locator('#topbar').getByRole('button', { name: 'Add video' }).tap()
    const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('dialog', 'Create').getByRole('button', { name: /^Add video/ }).tap()])
    await asked.setFiles(RECORDING)
    await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
  } },
  // Two laps to guess about, on Home: one tap, the answer in the same room, and not asked again (WEB-330).
  'home-puzzle': async ({ page, go, on, step }) => {
    const card = page.getByRole('article', { name: /^Where is the time/ })
    await go('#/')
    await rowsOfHome(page)
    await until(page, () => document.querySelector('.pzc-laps button:not(:disabled)'), 'there is nothing to guess about')
    const tall = (await card.boundingBox()).height
    await card.getByRole('button', { name: 'Lap 1' }).click()
    const says = await card.getByRole('heading', { name: /^(Right|Not this time): lap [12], by \d/ }).innerText()
    expect(Math.abs((await card.boundingBox()).height - tall) < 1, 'the answer moves what is below it')
    step('sent')
    await card.getByRole('button', { name: 'Send' }).click()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    step('where')
    await card.getByRole('link', { name: 'See where' }).click()
    await until(page, () => /^#\/compare\/.+p=c\d/.test(location.hash), 'See where leads elsewhere')
    step('not asked again')
    await go('#/explore')
    await on('link', /^Where is the time/).or(page.getByRole('link', { name: /Where is the time/ })).first().click()
    await page.getByRole('status').filter({ hasText: /^(Right|Not this time)/ }).waitFor()
    await page.reload()
    await go('#/')
    await page.reload()
    await rowsOfHome(page)
    expect(!(await card.count()), 'it is asked again')
    return says
  },
  // The day's puzzle as the sample's days go on (WEB-331): the same two laps from the day's first minutes to its last, others the next day, and an answer
  // given over midnight stays. The page's clock is moved, the machine's is not.
  'puzzle-by-day': async ({ page, ctx, step, url }) => {
    const HOUR = 36e5, midnight = Math.ceil(Date.now() / 864e5) * 864e5 - Date.now()
    const moved = (first) => { const D = Date, by = () => Number(sessionStorage.getItem('walk.by') ?? first); window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + by()])) } static now() { return D.now() + by() } } }
    /** The third row or so: scrolled to, wherever the day's posts put it. */
    const ready = (p, why) => until(p, () => {
      if (document.querySelector('.pzc-laps button:not(:disabled)')) return true
      if (document.querySelector('.pzc')) return false
      scrollTo(0, scrollY > 3500 ? 0 : scrollY + 400)
      return false
    }, why)
    const at = (d, h) => midnight + (d * 24 + h) * HOUR
    const open = async (by, storageState, run) => {
      const c = await ctx.browser().newContext({ locale: 'en-GB', ...(storageState ? { storageState } : {}) })
      try { const p = await c.newPage(); p.setDefaultTimeout(30_000); await p.addInitScript(moved, by); return await run(p, c) } finally { await c.close() }
    }
    const begun = await open(at(0, 0.1), null, async (p, c) => { await p.goto(`${url}#/`); await p.locator('.soc-slot').first().waitFor(); return c.storageState() })
    const pairAt = (d, h) => open(at(d, h), begun, async (p) => {
      await p.goto(`${url}#/`)
      const card = p.getByRole('article', { name: /^Where is the time/ })
      await ready(p, `day ${d}, ${h} h: there is nothing to guess about`)
      await card.getByRole('button', { name: 'Lap 1' }).click()
      const href = await card.getByRole('link', { name: 'See where' }).getAttribute('href')
      return href.match(/s\d+/g).slice(0, 2).sort().join(' ')
    })
    const pairs = []
    for (const d of [0, 1, 6, 20]) {
      step(`day ${d}`)
      const early = await pairAt(d, 0.2), late = await pairAt(d, 23.7)
      expect(early === late, `day ${d} begins with ${early} and ends with ${late}`)
      pairs.push(early)
    }
    expect(new Set(pairs).size > 1, `the same puzzle every day: ${pairs[0]}`)
    step('over midnight')
    await open(at(2, 23.9), begun, async (p) => {
      await p.goto(`${url}#/`)
      const card = p.getByRole('article', { name: /^Where is the time/ }), told = card.getByRole('heading', { name: /^(Right|Not this time)/ })
      await ready(p, 'there is nothing to guess about')
      await p.evaluate((by) => sessionStorage.setItem('walk.by', by), at(3, 0.3))
      await card.getByRole('button', { name: 'Lap 1' }).click()
      await told.waitFor()
      await p.waitForTimeout(1500)
      expect(await told.count() === 1, "the next day's question took the answer away")
      await p.reload()
      await ready(p, 'the new day has no puzzle of its own')
    })
    return pairs.join(', ')
  },
  // One comment of a post on its card: a tap opens the thread at it, and nobody blocked speaks there (WEB-330).
  'home-comment': async ({ page, go, on, step }) => {
    await go('#/')
    const post = page.getByRole('article').first(), line = post.locator('.fd-said').getByRole('button')
    const tall = await post.locator('.fd-said').evaluate((e) => e.getBoundingClientRect().height)
    await line.waitFor()
    expect(await post.locator('.fd-said').evaluate((e) => e.getBoundingClientRect().height) === tall, 'the comment moves the page')
    const [, who, said] = /^(.+?)(?: about corner \d+)?: (.+)$/s.exec(await line.getAttribute('aria-label'))
    await line.click()
    await page.getByRole('dialog').locator('li.lit').getByText(said.slice(0, 30)).first().waitFor()
    await page.keyboard.press('Escape')
    await post.getByRole('button', { name: /^View all \d+ comments$/ }).waitFor()
    step(`without ${who}`)
    await go(`#/search?q=${encodeURIComponent(who)}`)
    await page.getByRole('link', { name: who }).first().click()
    await on('button', `More about ${who}`).click()
    await page.getByRole('button', { name: /^Mute, block or report/ }).click()
    await on('button', `Block ${who}`).click()
    await on('button', `Block ${who} for sure?`).click()
    await page.getByText(/blocked/i).first().waitFor()
    await go('#/')
    await page.reload()
    await line.waitFor()
    expect(!(await line.getAttribute('aria-label')).startsWith(who), 'a blocked one speaks on Home')
    return who
  },
  stories: async ({ page, go, on }) => {
    await go('#/')
    await on('list', 'Hot laps').getByRole('link').first().click()
    const story = on('dialog', /'s story$/)
    await story.getByRole('img', { name: /^1 of/ }).waitFor()
    await story.getByRole('button', { name: 'Next' }).click()
    await story.getByRole('button', { name: 'Close' }).click()
    await story.waitFor({ state: 'detached' })
    expect(!page.url().includes('/stories/'), 'the story stays in the address')
  },
  'watch-next-like-comment': async ({ page, go, on }) => {
    await go('#/watch')
    const first = page.getByRole('article').first(), like = first.getByRole('button', { name: /^Like, / })
    const was = Number(await like.innerText())
    await like.click()
    await first.getByRole('button', { name: `Like, ${was + 1} likes`, pressed: true }).waitFor()
    await first.getByRole('button', { name: /comments?$/ }).click()
    const said = `Seen from the kerb ${was}`
    await page.getByRole('combobox', { name: 'Add a comment' }).fill(said)
    await page.keyboard.press('Enter')
    await page.getByRole('listitem').filter({ hasText: said }).first().waitFor()
    await on('button', 'Close the comments').click()
    const at = page.url()
    await on('button', 'Next lap').click()
    await until(page, (at) => location.href !== at, 'Next lap leads nowhere', at)
  },
  // WEB-329: each lap of the feed begins 2 s before its corner, which is named on it; the line is one tap away; nothing plays in a tab nobody looks at.
  // SRV-36: what a long name, many notes and a corner's name did to what stands beside them.
  'names-in-place': { as: PHONE, walk: async (w) => {
    const { page, go, on, step } = w
    step("the map's names")
    await demo(w)
    await on('tab', 'Track').click()
    const n = await mapNames(page)
    step('long names in the picture')
    await go('#/compare/s156/s1')
    await page.locator('.cmp-delta').waitFor()
    const cut = []
    for (const [key, view] of [['5', 'pip'], ['1', 'side'], ['4', 'ghost'], ['3', 'wipe']]) {
      await page.keyboard.press(`Shift+Digit${key}`)
      await page.locator(`.cmp-stage[data-view=${view}]`).waitFor()
      await page.waitForTimeout(400)   // the pictures glide to their places
      cut.push(...await page.evaluate((view) => {
        const wrong = [], all = [...document.querySelectorAll('.cmp-chip')].filter((e) => e.offsetWidth), box = (e) => e.getBoundingClientRect(), gap = box(document.querySelector('.cmp-delta'))
        const over = (p, q) => p.left < q.right - 1 && p.right > q.left + 1 && p.top < q.bottom - 1 && p.bottom > q.top + 1
        if (all.length !== 2) wrong.push(`${view}: ${all.length} names`)
        for (const e of all) {
          const name = e.querySelector('b > span'), s = getComputedStyle(name)
          name.textContent = 'Maximiliana Featherstonehaugh-Cholmondeley of Quillmere'
          if (s.textOverflow !== 'ellipsis' || (name.scrollWidth <= name.clientWidth && name.scrollHeight <= name.clientHeight)) wrong.push(`${view}: a name is not cut with an ellipsis`)
          if (over(box(name.parentElement), gap)) wrong.push(`${view}: a name under the gap`)
        }
        if (over(box(all[0]), box(all.at(-1)))) wrong.push(`${view}: one name under the other`)
        return wrong
      }, view))
      if (process.env.SMOKE_PICTURES) await page.screenshot({ path: join(process.env.SMOKE_PICTURES, `names-${view}.png`) })
    }
    expect(!cut.length, cut.join(', '))
    return `${n} corners named beside the line; long names end in an ellipsis`
  } },
  'debrief-foot': async (w) => {
    const { page, go, step } = w
    step('many notes')
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    const laps = page.locator('dialog.debrief .db-laps')
    await laps.waitFor({ timeout: 40_000 })
    const at = await page.evaluate(() => {
      const from = document.querySelector('.db-stood')
      for (let i = 0; i < 12; i++) { const p = document.createElement('p'); p.className = 'db-why'; p.textContent = 'A note about this recording, long enough for a line and a half of what is said here beside the track.'; from.after(p) }
      const d = document.querySelector('dialog.debrief'), foot = document.querySelector('.db-laps').getBoundingClientRect().bottom, longer = d.scrollHeight - d.clientHeight
      d.scrollTop = 1e6
      return { longer, foot, h: innerHeight, last: document.querySelector('.db-acts').getBoundingClientRect().bottom, laps: document.querySelector('.db-laps li').getBoundingClientRect().top }
    })
    expect(at.longer > 50 && at.foot <= at.h && at.last <= at.laps, `the laps are not at the foot of what is longer than the window: ${JSON.stringify(at)}`)
    step('the first line of Coaching')
    const other = await w.person()
    await demo(other)
    const n = await mapNames(other.page)
    await other.on('tab', 'Coaching').click()
    await other.page.locator('.where-body > *').first().waitFor()
    const gap = await other.page.evaluate(() => document.querySelector('.where-body > *').getBoundingClientRect().top - document.querySelector('.side-head').getBoundingClientRect().bottom)
    expect(gap >= 12, `${gap} px under the tabs`)
    return `the laps in sight under ${at.longer} px more than the window; ${n} corners named beside the line`
  },
  'watch-at-the-action': { as: PHONE, walk: async ({ page, go, step }) => {
    await go('#/watch')
    const seen = [], now = () => page.evaluate(() => { const a = document.querySelector('.w-item:not([inert])'), v = a?.querySelector('video.seen'); return { id: a?.dataset.id, says: a?.querySelector('.w-at')?.textContent ?? '', t: v?.currentTime ?? 0, on: !!v && !v.paused } })
    for (let i = 0; i < 4; i++) {
      step(`lap ${i + 1}`)
      if (i) await page.keyboard.press('ArrowDown')
      await until(page, (ids) => { const a = document.querySelector('.w-item:not([inert])'), v = a?.querySelector('video.seen'); return a && !ids.includes(a.dataset.id) && v && !v.paused && v.currentTime > 0.5 }, 'its film does not play', seen.map((x) => x.id), 100_000)
        // Which kind of standing still it was: the wrong lap, no film, one that is paused, or one with nothing at its place (WEB-350).
        .catch(async (e) => { throw new Error(`${e.message}; ${JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.w-item')].map((a) => ({ id: a.dataset.id, here: !a.inert, films: [...a.querySelectorAll('video')].map((v) => ({ shown: v.className, t: v.currentTime, paused: v.paused, seeking: v.seeking, ready: v.readyState, there: Array.from({ length: v.buffered.length }, (_, i) => [v.buffered.start(i), v.buffered.end(i)]) })) }))))}`) })
      // The film is in sight a moment before its first frame is told of, and where it took over from a drawn lap that was past the corner the name comes with that (SRV-87).
      await until(page, () => document.querySelector('.w-item:not([inert]) .w-at'), 'no name', null, 1000).catch(() => {})
      seen.push(await now())
      await new Promise((ok) => setTimeout(ok, 700))
    }
    expect(seen.every((x) => /^C\d+ · ([+−]\d\.\d{3} to (the record|your best)|slowest corner)$/.test(x.says)), `not named: ${JSON.stringify(seen)}`)
    expect(new Set(seen.map((x) => `${x.says} ${x.t.toFixed(0)}`)).size === 4, `the same place again: ${JSON.stringify(seen)}`)
    step('a hidden tab')
    const hide = (on) => page.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')) }, on)
    await hide(true)
    await until(page, () => [...document.querySelectorAll('video')].every((v) => v.paused), 'a film plays in a hidden tab')
    await hide(false)
    step('from the start')
    await page.locator('.w-item:not([inert])').getByRole('button', { name: 'From the start' }).click()
    await until(page, () => { const v = document.querySelector('.w-item:not([inert]) video.seen'); return v && !v.paused && v.currentTime > 0 && v.currentTime < 3 }, 'it does not begin at the line', null, 60_000)
    step('a link to a lap')
    await page.goto('about:blank')
    await go('#/watch/s20')
    await page.locator('.w-item[data-id=s20] video.seen').waitFor()
    await new Promise((ok) => setTimeout(ok, 800))
    expect((await now()).id === 's20', `the link shows ${(await now()).id}`)
    return seen.map((x) => x.says).join(', ')
  } },
  // SRV-87: on a slow machine the drawn lap has driven on, past the corner, when the film is there at last, and that begins some seconds back: at the corner, which has its name again.
  'watch-slow-film': { as: PHONE, walk: async ({ page, go }) => {
    await page.addInitScript(() => {
      const P = HTMLMediaElement.prototype, play = P.play, state = Object.getOwnPropertyDescriptor(P, 'readyState').get, from = new WeakMap()
      const wait = (v) => (v.closest('.w-item') ? (from.has(v) || from.set(v, performance.now()), from.get(v) + 6000 - performance.now()) : 0)
      P.play = function () { const ms = wait(this); return ms > 0 ? new Promise((ok) => setTimeout(() => ok(this.isConnected && play.call(this)), ms)) : play.call(this) }
      Object.defineProperty(P, 'readyState', { configurable: true, get() { return wait(this) > 0 ? Math.min(1, state.call(this)) : state.call(this) } })
    })
    await go('#/watch')
    await page.reload()
    const named = () => page.evaluate(() => { const a = document.querySelector('.w-item:not([inert])'), v = a?.querySelector('video.seen'); return { says: a?.querySelector('.w-at')?.textContent ?? '', back: !!a?.querySelector('.w-begun button'), t: v && !v.paused ? v.currentTime : null } })
    await page.locator('.w-item:not([inert]) .w-at').waitFor()
    await until(page, () => { const a = document.querySelector('.w-item:not([inert])'); return a.querySelector('.w-begun button') && !a.querySelector('.w-at') }, 'the drawn lap does not leave the corner', null, 60_000)
    expect((await named()).t === null, 'the film was there before the drawn lap had left the corner')
    await until(page, () => { const v = document.querySelector('.w-item:not([inert]) video.seen'); return v && !v.paused }, 'no film plays', null, 60_000)
    await page.waitForTimeout(150)
    const at = await named()
    expect(/^C\d+ · /.test(at.says) && at.back, `the film is at the corner, and it has no name: ${JSON.stringify(at)}`)
    return `${at.says}, with the film at ${at.t.toFixed(1)} s`
  } },
  // WEB-329: a comparison that is come to plays its biggest loss over and over and says which; a touch lets go; an address that names a corner is obeyed.
  'compare-plays-on-arrival': { as: PHONE, walk: async ({ page, ctx, go, on, step, url }) => {
    const films = (p) => p.evaluate(() => [...document.querySelectorAll('.cmp-stage video')].map((v) => ({ on: !v.paused, t: v.currentTime, loud: !v.muted })))
    await go('#/')
    await page.getByRole('article').first().getByRole('link', { name: 'Compare', exact: true }).click()
    const line = page.locator('.cs-most')
    await line.getByText(/^C\d+/).first().waitFor()
    await plays(page, 2)
    step('over and over')
    const [lo, hi] = await page.evaluate(async () => { const v = document.querySelector('.cmp-stage video'); let was = v.currentTime, lo = was, hi = was; for (const end = performance.now() + 40_000; performance.now() < end;) { await new Promise((ok) => setTimeout(ok, 40)); const t = v.currentTime; if (t < was - 0.5) return [t, hi]; was = t; hi = Math.max(hi, t) } return [0, 0] })
    expect(lo > 1 && hi > lo + 0.5, `it does not go round: ${lo}, ${hi}`)
    expect((await films(page)).every((f) => !f.loud), 'it sounds by itself')
    expect(!/[?&](p|at|w)=/.test(page.url()), `the address names a place nobody chose: ${page.url()}`)
    step('the fold')
    const kit = on('button', 'Kart, tyres, weight')
    expect(!(await page.locator('.cs-with').first().isVisible()), 'what they drove is not folded')
    await kit.click()
    await page.locator('.cs-with').first().waitFor()
    step('the whole lap')
    await line.getByRole('button', { name: 'Whole lap' }).click()
    await line.waitFor({ state: 'detached' })
    await plays(page, 2)
    step('a pause keeps the corner')   // SRV-69: it let go of it, and the films ran on through the lap
    const other = await ctx.newPage()
    await other.goto(`${url}#/compare/s156/s1`)
    await other.locator('.cs-most').waitFor()
    await plays(other, 2)
    await new Promise((ok) => setTimeout(ok, 9000))   // twice round, and nobody has touched it
    expect(await other.locator('.cs-most').count() === 1 && (await films(other)).every((f) => f.on && f.t < 13), `it lets go by itself: ${JSON.stringify(await films(other))}`)
    await other.getByRole('button', { name: 'Pause', exact: true }).click()
    await until(other, () => [...document.querySelectorAll('.cmp-stage video')].every((v) => v.paused), 'it plays on')
    const nav = other.getByRole('group', { name: 'Corner', exact: true }).getByRole('button', { name: /^C\d+; back to the whole lap$/ })
    await nav.waitFor()
    await other.getByRole('button', { name: 'Play', exact: true }).click()
    await plays(other, 2)
    await new Promise((ok) => setTimeout(ok, 9000))
    expect(await other.locator('.cs-most').count() === 1 && (await films(other)).every((f) => f.on && f.t < 13), `after a pause it leaves the corner: ${JSON.stringify(await films(other))}`)
    step('the whole lap, by its button')
    await nav.click()
    await other.locator('.cs-most').waitFor({ state: 'detached' })
    await plays(other, 2)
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
  // SRV-74: on a slow machine the films are long on their way and few of their pictures are told of. The corner still goes round, and the button says what a press does.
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
    const from = (await films())[0].t
    expect(from > 1, `it starts at ${from} s, not at the corner`)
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
        for (const to = performance.now() + 1500; performance.now() < to;);
        const far = Math.max(await told, await seen)
        await new Promise((ok) => setTimeout(ok, 1500))
        return [far - window.__end, v.currentTime]
      })
      expect(end > 0.7, `the page did not stand: ${end}`)
      expect(await line.count() && back < from + 3, `past the end by ${end.toFixed(2)} s it does not go round: ${back}`)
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
    const lost = on('button', /^C\d+( and out of it)?: .*Play it$/).first(), name = await lost.getAttribute('aria-label')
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
      expect((await on('button', 'Race').count()) === 1, 'Race is there twice, or not at all')
      await on('button', 'Race').click()
      await page.locator('.cs-ladder').waitFor()
      const over = await page.evaluate(() => { const d = document.querySelector('.dm').getBoundingClientRect(); return [...document.querySelectorAll('.cs-ladder, .cs-race-rate')].some((e) => { const r = e.getBoundingClientRect(); return r.top < d.bottom - 1 && r.bottom > d.top + 1 }) })
      expect(!over, 'the ranking lies over the map')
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
      // Dan has eight laps here, so his list opens with what he usually loses, and that is C5; Mia's four are all alike.
      if (b === dan) {
        await on('button', /^C5( and out of it)?: 0\.\d\d s lost\. on 6 of 8 laps/).waitFor()
        await on('radio', 'This lap').click()
      }
      await page.getByText(`C5 ${says}.`).waitFor()
      await on('heading', 'Level here, not usually').waitFor()
      await on('button', /^C5: level/).getByText(says).waitFor()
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
    await page.getByText(/^Dan \((19 Dec|Dec 19)\) ahead of Dan \((18 Dec|Dec 18)\)$/).waitFor()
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
    const usual = on('button', /^C1 and out of it: 0\.\d\d s lost\. on 6 of 8 laps/)
    await usual.waitFor()
    const said = await usual.getAttribute('aria-label')
    await page.getByText(/^Usually you lose 0\.\d\d.s in C1 with the way out on 6 of 8 laps\.$/).waitFor()
    await page.getByText('Lap 7 behind Lap 4').waitFor()   // the gap is that of the two laps, by either list (SRV-69)
    step('it opens to both')
    await usual.click()
    for (const name of [/^C1: 0\.\d\d s lost/, /^C1 to C2: 0\.\d\d s lost/]) await on('button', name).waitFor()
    step('this lap')
    await on('radio', 'This lap').click()
    await on('button', /^C5: 0\.\d\d s lost/).waitFor()
    await page.getByText('Lap 7 behind Lap 4').waitFor()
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
      const told = await page.evaluate(() => { const t = (q) => document.querySelector(q)?.textContent.replace(/\u00a0/g, ' ') ?? ''; return { film: t('.cs-most b'), ms: t('.cs-most .tnum'), row: t('.wy-n'), cells: t('.wy'), head: t('.cs-head .cs-say'), list: t('.cs-loss li .what b'), first: t('.cs-loss li .ls-ms') } })
      const corner = told.film.match(/C\d+/)?.[0], all = JSON.stringify(told)
      expect(corner && told.list === told.film, `the list begins with another: ${all}`)
      expect(told.row === told.film || (/out of it$/.test(told.film) && told.row === corner), `the row is of another: ${all}`)
      expect(told.head.match(/C\d+/)?.[0] === corner, `the headline begins with another: ${all}`)
      expect(!/Lost|Won/.test(told.cells) && told.first.includes(told.ms.replace('usually ', '')), `the time is said twice, or is another: ${all}`)
      out.push(`${told.film} ${told.ms}`)
    }
    return out.join('; ')
  } },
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
    await none.getByText('No braking found here').waitFor()
    await until(page, () => document.querySelectorAll('.own-strip canvas').length === 5, 'no pictures of the one that brakes', null, 100_000)
    await none.getByRole('button', { name: 'Save a picture' }).click()
    await on('dialog', 'Picture').getByRole('button', { name: 'Save', exact: true }).click()
    await until(page, () => /c8-braking\.png$/.test(window.__saved ?? ''), 'the picture is not saved')
    return `${first} and ${second} m before the apex`
  },
  // Where in a corner the time goes, and who brakes longer (WEB-335): the thirds add up to the corner's figure, and what GPS can't tell is grey.
  'compare-inside-corner': async ({ page, go, on, step }) => {
    const panel = (n) => on('region', `C${n} in full`), bar = (n) => panel(n).getByRole('img', { name: /^By thirds of the corner/ })
    const adds = async (n) => {
      const [said, was, is] = [await bar(n).getAttribute('aria-label'), await panel(n).locator('header .k-delta').innerText(), await bar(n).locator('span').evaluateAll((v) => v.map((x) => x.dataset.is))]
      const v = [...said.matchAll(/(−|\+)?(\d\.\d\d) s/g)].map((m) => Math.round(100 * Number(m[2])) * (m[1] === '−' ? -1 : 1)), sum = v.reduce((a, b) => a + b, 0), all = /(−|\+)?(\d\.\d+)/.exec(was)
      expect(v.length === 3 && (!all || Math.abs(sum - (all[1] === '−' ? -100 : 100) * Number(all[2])) < 0.6), `C${n}: ${said}; the corner is ${was}`)
      return is.join(' ')
    }
    await go('#/compare/s156/s1?p=c2')
    await panel(2).getByText('Apex Otter brakes ~12 m longer.').waitFor()
    expect(await adds(2) === 'level loss loss', 'the thirds of C2 are other ones')
    step('a level corner')
    await on('button', 'Next corner').click()
    await bar(3).waitFor()
    expect(await adds(3) === 'level level level', 'a level corner has a third that is not')
    expect(!(await panel(3).getByText('longer').count()), 'somebody is said to brake longer where nobody does')
    step('the other way round, on a phone')
    await page.setViewportSize({ width: 390, height: 844 })
    await go('#/compare/s1/s156?p=c2')
    await on('radio', 'Corners').click()
    await panel(2).getByText('Apex Otter brakes ~12 m longer.').waitFor()
    expect(await adds(2) === 'level gain gain', 'the other way round C2 has other thirds')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the phone')
    return 'C2: +0.03, +0.16, +0.16 s; ~12 m longer'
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
    for (const [here, there] of [['Lost', 'Time, s'], ['Slowest', 'Slowest'], ['Exit', 'Exit']]) { const v = await row(there); expect(told.includes(`${here} ${v}`), `${there}: ${v} in the table, "${told}" under the film`) }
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
  // WEB-282: corners out of a comparison onto the card, in one's own words, on one sheet; and of a later lap those corners alone.
  'card-next-session': { as: PHONE, walk: async ({ page, go, on, step }) => {
    // The pinned film holds the top half of a phone, a toast and the bar its foot: a button is brought between them, as a thumb would, then pressed.
    // The link to the card too (SRV-86): where it lay under the film, Playwright's own scrolling did not bring it out in 20 s.
    const press = async (name, role = 'button') => { const b = on(role, name).first(); await b.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - innerHeight * 0.65, behavior: 'instant' })); await b.click() }
    await go('?social-as=apex_otter#/compare/s156/s91?p=c2')
    await on('tab', 'Corners').or(on('radio', 'Corners')).first().click()
    await press('Keep for next session')
    await on('button', 'Kept for next session').waitFor()
    await press('Next corner')
    await press('Keep for next session')
    await press('Next session, 2 of 3', 'link')
    step('the card')
    const words = page.getByRole('textbox', { name: 'C2 in your own words' })
    // Typed, and the page is left before it is drawn again: on a slow machine the words were lost so.
    const again = page.waitForEvent('load')
    await words.evaluate((el) => {
      el.value = 'Wait for the kart to turn'
      el.dispatchEvent(new Event('input', { bubbles: true }))
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
      location.reload()
    })
    await again
    await words.waitFor()
    expect((await words.inputValue()) === 'Wait for the kart to turn', `the words after a reload: "${await words.inputValue()}"`)
    await page.getByRole('img', { name: 'Mika Marrow at the apex of C2' }).waitFor({ timeout: 40_000 })
    if (engine === 'chrome' && !show) { const n = (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page\b/g)?.length; expect(n === 1, `it prints on ${n} pages`) }
    step('a later lap')   // driven after the one the corners were picked from, whenever that was (WEB-307)
    await on('link', /^Your lap since/).first().waitFor()
    expect((await on('link', /^Your lap since/).count()) === 2, 'not the two corners that were picked')
    // WEB-334: what the driver changed, then how far the other one is still: "Level" alone read as level with them. A figure needs one behind it.
    for (const t of await on('link', /^Your lap since/).allInnerTexts()) expect(/You: (no change|\d\.\d\d s (quicker|slower))\s+(Still \d\.\d\d s to Mika|\d\.\d\d s (to|ahead of) Mika|Level with Mika)/.test(t) || /You: not measured/.test(t), `the later lap is told as "${t}"`)
    await on('button', 'Take C2 off').click()
    await words.waitFor({ state: 'detached' })
    await on('button', 'Undo').click()
    await words.waitFor()
    step('deleted with everything else')
    await go('?social-as=apex_otter#/me?privacy')
    await on('button', 'Delete…').click()
    await on('button', 'Delete for good?').click()
    await page.getByText(/^(Deleted: |There was nothing to delete)/).waitFor()
    await go('?social-as=apex_otter#/card')
    await on('link', 'Compare laps').waitFor()
  } },
  // SRV-86: what comes of itself does not take the place of the line with Undo. A sample opponent's lap in a duel is worked out some seconds after every load, and on a
  // busy machine it came between "Take C2 off" and Undo: the corner could not be brought back, and `card-next-session` failed there now and then. Here it comes then always:
  // its code is held back until Undo is up. No service worker, which would have it from its cache.
  'undo-outlasts-news': { as: { ...PHONE, serviceWorkers: 'block' }, walk: async ({ page, go, on, step }) => {
    let free
    const held = new Promise((ok) => { free = ok })
    await page.route(/\/assets\/drive-[^/]*\.js$/, async (r) => { await held; await r.continue() })
    await go('?social-as=apex_otter#/compare/s156/s91?p=c2')
    await on('tab', 'Corners').or(on('radio', 'Corners')).first().click()
    // Clear of the pinned film first, as in `card-next-session`.
    for (const b of [on('button', 'Keep for next session').first(), on('link', 'Next session, 1 of 3')]) {
      await b.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - innerHeight * 0.65, behavior: 'instant' }))
      await b.click()
    }
    const words = page.getByRole('textbox', { name: 'C2 in your own words' }), undo = on('button', 'Undo'), news = page.getByRole('status').getByText(/ in your duel$/)
    const asked = page.waitForRequest(/\/assets\/drive-[^/]*\.js$/, { timeout: 40_000 })
    await page.reload()
    await words.waitFor()
    await asked
    await on('button', 'Take C2 off').click()
    await undo.focus()   // it stays while it is in the hand
    step('the opponent drives')
    free()
    await until(page, () => new Promise((ok, no) => { const q = indexedDB.open('pacer'); q.onerror = no; q.onsuccess = () => { const db = q.result, all = db.transaction('social').objectStore('social').getAll(); all.onsuccess = () => { db.close(); ok(all.result.some((r) => JSON.stringify(r).includes(' for the duel.'))) } } }), 'the opponent drives no lap')
    await page.waitForTimeout(1000)   // it was said some ms after the lap was kept
    expect(await undo.count() === 1, `Undo is gone: "${await page.getByRole('status').allInnerTexts()}"`)
    await undo.click()
    await words.waitFor()
    step('and is told of afterwards')
    await news.waitFor()
  } },
  'card-takes-over-focus': async ({ page, go, on }) => {
    await go('#/card')
    await on('link', 'Compare laps').waitFor()
    const social = (put) => page.evaluate((put) => new Promise((ok, no) => { const q = indexedDB.open('pacer'); q.onerror = no; q.onsuccess = () => { const t = q.result.transaction('social', 'readwrite'), s = t.objectStore('social'), g = put ? s.put(put) : s.get('focus:Our field'); t.oncomplete = () => { q.result.close(); ok(g.result ?? null) } } }), put)
    await social({ id: 'focus:Our field', track: 'Our field', items: [{ cid: 3, direction: -1, enter: 0.2, exit: 0.3, median: 4.2, iqr: 0.1, n: 9, of: 10, fp: 'GX010001:9:5', date: '2026-06-01', startMs: 5, lapTotal: 900, rotation: 1, verified: true, degraded: false }] })
    await page.reload()
    await on('heading', 'C3').waitFor()
    await page.getByText('4.20 s').waitFor()
    expect((await social()) === null, 'the old list is still there')
    await page.reload()
    await on('heading', 'C3').waitFor()
  },
  // WEB-320: the corners of a card on a later recording are timed between the edges they were picked with: the same laps a week later have not changed. With
  // the first recording not kept whole there is no figure, and the card says why.
  'card-later-recording': async ({ page, go, on, step }) => {
    await page.addInitScript(() => { delete window.showOpenFilePicker })
    await go('#/analyse')
    const pick = page.waitForEvent('filechooser')
    await page.evaluate(() => dispatchEvent(new Event('pacer:add')))
    await (await pick).setFiles(RECORDING)
    await page.locator('dialog.debrief').getByRole('button', { name: 'Check it' }).click({ timeout: 40_000 })
    await on('group', 'Is this the start line?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
    await on('tab', 'Coaching').click()
    await on('button', /^Add C\d+ to your focus corners/).first().click()
    await on('button', /it is a focus corner|is a focus corner/).first().waitFor()
    const store = (gone) => page.evaluate((gone) => new Promise((ok, no) => { const q = indexedDB.open('pacer'); q.onerror = no; q.onsuccess = () => {
      const t = q.result.transaction(['sessions', 'cache'], 'readwrite'), rs = t.objectStore('sessions'), cs = t.objectStore('cache'), week = 7 * 864e5, all = rs.getAll()
      all.onsuccess = () => { const r = all.result.find((x) => x.id !== 'later'), c = cs.get(r.id); c.onsuccess = () => {
        if (gone) { cs.delete(r.id); rs.put({ ...r, cached: false }); return }
        const s = c.result.session, wall = s.stats.report.wall + week, diary = { conditions: 'dry' }
        rs.put({ ...r, diary })
        s.stats.report.wall = wall
        rs.put({ ...r, id: 'later', wall, date: r.date + week, lib: undefined, diary }); cs.put({ ...c.result, id: 'later', session: s })
      } }
      t.oncomplete = () => { q.result.close(); ok() }; t.onerror = no
    } }), gone)
    step('a week later')
    await store(false)
    await go('#/card')
    await page.reload()
    await page.getByText(/^Your usual pass since, /).waitFor()
    await page.getByText('Usually: no change', { exact: true }).waitFor()
    step('the first one is not kept whole')
    await store(true)
    await page.reload()
    await page.getByText(/isn't kept whole in this browser any more/).waitFor()
  },
  // A tablet, upright and on its side (WEB-272): one line of controls, a loss under the pictures plays in them, nothing hangs over the edge.
  'compare-tablet': { as: { viewport: { width: 768, height: 1024 }, hasTouch: true }, walk: async ({ page, go, on, step }) => {
    for (const [width, height] of [[768, 1024], [1024, 768]]) {
      step(`${width} wide`)
      await page.setViewportSize({ width, height })
      // The second time the address is the same: nothing is loaded, the page is turned, and on a slow computer it is still drawn anew (WEB-280).
      await go('#/compare/s156/s1/s50?ch=delta.speed')
      const lost = on('button', /^C\d+: .* lost.*Play it$/).first()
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
    const add = async (file) => { await on('button', 'Add a lap').click(); const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^A video without telemetry/).click()]); await asked.setFiles(file); await sheet.waitFor() }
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
    expect(/Start to Finish\s+45\.\d\d s ± 0\.1\d/.test(said) && !/km\/h|mph|[+−]\d/.test(said), `the time between the marks says: ${said}`)
    step('the file is asked for again')
    await press('Close')
    await sheet.waitFor({ state: 'detached' })
    await on('button', 'Add a lap').click()
    await on('button', /demo\.mp4 has your marks: choose it again/).waitFor()
    expect(/^#\/compare\/open-4\/open-7(\?|$)/.test(await page.evaluate(() => location.hash)), 'the video has become a lap')
    return `the same place to ${most} of ${n} frames of a lap`
  },
  // WEB-313: what a phone and a helmet camera write (scripts/make_plain_films.py): each picture says its number, so the one on the screen is held to the one
  // that was due at that time, by picture. FILMS=DIR: other such films, all their pictures (HEVC, HDR and more, which no CI machine need play).
  'compare-phone-films': async ({ page, go, on, step }) => {
    const dir = process.env.FILMS ?? join(web, 'scripts/films'), films = JSON.parse(readFileSync(join(dir, 'films.json'), 'utf8')), sheet = on('dialog', 'Line up a video'), said = []
    const add = async (names) => { await on('button', 'Add a lap').click(); const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^A video without telemetry/).click()]); await asked.setFiles(names.map((n) => join(dir, n))); await sheet.waitFor() }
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
      await sheet.getByText('Stop where the kart crosses the line and the lap begins').waitFor()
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
    await page.getByText('trimmed.mov: a video without telemetry').waitFor()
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
  // SRV-31: alone in the address, my best lap had itself put beside it, out of the same recording in the library.
  'compare-no-lap-with-itself': async ({ page, go, on, step }) => {
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await on('group', 'Is this the start line?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).first().click()
    await on('menuitem', /^Post lap/).click()
    const sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('button', { name: 'Post', exact: true }).click()
    await page.locator('.won').waitFor()
    step('the best lap, alone')
    const best = await page.evaluate(() => { location.hash = '#/analyse'; return new Promise((ok) => setTimeout(() => ok(/Lap (\d+)/.exec(document.querySelector('main').innerText)[1]), 1500)) })
    await go(`#/compare/open-${best}`)
    await page.waitForURL((u) => /^#\/compare\/[^/]+\/[^/?]+/.test(u.hash))
    const [a, b] = decodeURIComponent(new URL(page.url()).hash).split('?')[0].split('/').slice(2).map((k) => /(?:^open-|\.)(\d+)$/.exec(k)?.[1])
    expect(a !== b, `lap ${a} beside itself`)
    return `lap ${a} and lap ${b}`
  },
  'post-a-win': { as: PHONE, walk: async ({ page, go, on, step }) => {
    // What is said of a lap as it is posted (WEB-332): the first, a quicker, a slower one; once, under two seconds, over at a touch, its time hidden by nothing.
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await on('button', 'Open analysis').click({ timeout: 40_000 })
    await on('group', 'Is this the start line?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor({ state: 'attached' })
    await page.evaluate(() => {
      window.__said = []
      new MutationObserver(() => {
        const s = document.querySelector('.won-bar [role=status]')?.textContent ?? '', over = document.querySelector('.won:not(.end)')
        if (s && window.__said.at(-1) !== s) window.__said.push(s)
        if (over) window.__from ??= performance.now()
        else if (window.__from && !window.__took) window.__took = performance.now() - window.__from
      }).observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true })
    })
    const bar = on('group', 'Your new post')
    const post = async (i) => {
      await page.evaluate(() => { location.hash = '#/analyse' })
      await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).first().click()
      await on('menuitem', /^Post lap/).click()
      const sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
      await sheet.getByRole('button', { name: 'Lap', exact: true }).click()
      await sheet.getByRole('radiogroup', { name: 'Lap', exact: true }).getByRole('radio').nth(i).click()
      await page.evaluate(() => { window.__said.length = 0; delete window.__from; delete window.__took })
      await sheet.getByRole('button', { name: 'Post', exact: true }).click()
      await page.locator('.won').waitFor()
      expect(await bar.count() === 1, 'an earlier post is still told of')
    }
    const says = async (line, praise) => {
      await until(page, () => window.__took && window.__said.length, 'the moment does not end, or says nothing')
      const { said, took, hid } = await page.evaluate(() => {
        const t = document.querySelector('article:has(.won-bar) .k-time').getBoundingClientRect(), at = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2)
        return { said: window.__said, took: window.__took, hid: !!at?.closest('.k-toasts, #nav') || t.top < 0 || t.bottom > innerHeight }
      })
      expect(said.length === 1 && said[0] === `Posted. ${line}`, `said: ${said.join(' | ')}`)
      expect(!hid, 'the time is covered')
      expect(praise === undefined || await page.locator('.mk-sparks').count() === 0, 'sparks for a lap that won nothing')
      return Math.round(took)
    }
    step('the first')
    await post(1)
    const took = await says('Your first Rental lap at Harbour Loop')
    step('a quicker one, cut short')
    await post(2)
    await page.touchscreen.tap(200, 300)
    const cut = await says('0.188 s quicker than your best here')
    expect(cut < took, `a touch does not end it: ${cut} of ${took} ms`)
    expect((await page.evaluate(() => location.hash)) === '#/', 'the touch that ended it opened the lap')
    step('a slower one')
    await post(0)
    await says('One more lap to learn from, 0.176 s off your best here', false)
    step('one tap')
    await bar.getByRole('button', { name: 'Story' }).click()
    await bar.getByRole('button', { name: 'In your story' }).waitFor()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => { const t = document.querySelector('article:has(.won-bar) .k-time').getBoundingClientRect(), b = document.querySelector('.k-toast')?.getBoundingClientRect(); return !!b && (b.top >= t.bottom || b.bottom <= t.top) }), 'the line in passing is not there, or on the time')
    await bar.getByRole('button', { name: 'Send' }).click()
    await on('dialog', 'Send').waitFor()
    return `${took} ms, cut short ${cut} ms`
  } },
  'lap-page-phone': { as: PHONE, walk: async ({ page, go, on, step }) => {
    // The lap's page in one screen (WEB-332), and all that was folded, by the keyboard.
    await go('#/lap/s1')
    const main = page.getByRole('main'), press = async (b) => { await b.focus(); await page.keyboard.press('Enter') }
    await main.getByRole('button', { name: 'React', exact: true }).waitFor()
    const at = await page.evaluate(() => { const b = (q) => document.querySelector(q).getBoundingClientRect(); return { acts: b('.lp-acts').bottom, dock: b('#nav').top, drivers: [...document.querySelectorAll('.lp-main a[href^="#/u/"]')].filter((a) => a.getClientRects().length && /Apex Otter/.test(a.textContent)).length } })
    expect(at.acts <= at.dock, `the actions end at ${at.acts}, the navigation begins at ${at.dock}`)
    expect(at.drivers === 1, `the driver ${at.drivers} times`)
    step('the emoji')
    const react = main.getByRole('button', { name: 'React', exact: true })
    expect(!(await page.locator('#lp-react').isVisible()), 'the emoji are not folded')
    await press(react)
    await page.locator('#lp-react').waitFor()
    expect(await react.getAttribute('aria-expanded') === 'true', 'not said to be open')
    step('the menu')
    await press(main.getByRole('button', { name: 'More', exact: true }))
    const menu = on('dialog', 'More')
    await menu.getByRole('link', { name: 'Learn this lap' }).waitFor()
    await press(menu.getByRole('button', { name: /^Beat this lap/ }))
    await menu.getByRole('button', { name: 'Goal set' }).waitFor()
    await press(menu.getByRole('button', { name: 'Mute, block or report' }))
    await page.getByRole('dialog').getByText(/Report/).first().waitFor()
    await page.keyboard.press('Escape')
    await until(page, () => !document.querySelector('dialog:modal'), 'the sheet stays')
    step('the telemetry')
    await press(main.getByRole('button', { name: 'Open the telemetry' }))
    await main.getByRole('button', { name: 'Brake', exact: true }).waitFor()
    await until(page, () => document.activeElement?.textContent === 'Show less', 'the focus is lost')
    await page.keyboard.press('Enter')
    await until(page, () => document.activeElement?.getAttribute('aria-label') === 'Open the telemetry', 'the focus is lost on the way back')
  } },
  'share-demo-to-feed': async ({ page, go, on, step }) => {
    await demo({ go, on })
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
    await on('menuitem', /^Post lap/).click()
    const words = 'A smoke lap, in no hurry', sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
    await sheet.getByRole('button', { name: 'Post', exact: true }).click()
    step('on Home')
    await page.getByRole('article').filter({ hasText: words }).waitFor()
    await page.reload()
    await page.getByRole('article').filter({ hasText: words }).waitFor()
  },
  'fair-reference': async ({ page, go, on, step }) => {
    // What a lap was driven with (WEB-283): typed on the sheet, on its page, the weight taken away again; and beside a rival's in the studio.
    await demo({ go, on })
    await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
    await on('menuitem', /^Post lap/).click()
    const words = 'Weighed in', sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
    await sheet.getByRole('combobox', { name: 'Caption' }).fill(words)
    step('its setup')
    await sheet.getByRole('button', { name: 'More details' }).click()
    await sheet.getByRole('button', { name: /^Kart and weight Add/ }).click()
    const panel = page.locator('.mk-panel')
    await panel.getByRole('button', { name: 'Two-stroke' }).click()
    await panel.getByRole('textbox', { name: 'Tyre age' }).fill('3')
    expect(!(await panel.getByRole('radiogroup', { name: 'Who sees your weight' }).count()), 'it is asked who sees a weight nobody typed')
    await panel.getByRole('textbox', { name: /^Weight/ }).fill('9')
    await panel.getByText('40 to 3000 kg').waitFor()
    await panel.getByRole('textbox', { name: /^Weight/ }).fill('162,5')
    expect(await panel.getByRole('radio', { name: 'Only me' }).getAttribute('aria-checked') === 'true', 'a weight does not start as mine alone')
    await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click()
    await page.getByText('Two-stroke · tyres 3 sessions · 162.5 kg (only me)').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Post', exact: true }).click()
    step('its page')
    await on('button', 'See it').click({ delay: 90 })   // as soon as it is there, with a finger's length of a press (WEB-292)
    await page.getByText('Two-stroke · tyres 3 sessions · 162.5 kg').waitFor()
    await page.getByText('only you see the weight').waitFor()
    // In a file to a friend with one more lap of the recording: the weight in neither, then in both.
    step('in a file')
    const texts = async () => page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__saved)).getFile()).text())
    for (const weight of [false, true]) {
      await page.getByRole('main').getByRole('button', { name: 'More', exact: true }).click()
      await page.getByRole('dialog').getByText('Send to a friend').click()
      if (!weight) {
        await page.getByRole('dialog').getByRole('textbox', { name: /name/i }).fill('Weighed')
        await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click()
      }
      const form = page.locator('form.save'), mine = form.getByRole('switch', { name: /My weight/ })
      await form.locator('.k-chips button').first().click()
      expect(await mine.getAttribute('aria-checked') === 'false', 'the weight goes in a file unasked')
      if (weight) await mine.click()
      await form.getByText(weight ? /your weight with the kart/ : /your other lap/).waitFor()
      await page.waitForTimeout(500)
      await form.getByRole('button', { name: /^Save file/ }).click()
      await page.getByRole('button', { name: 'Done' }).click()
      await page.getByRole('dialog', { name: 'Send to a friend' }).waitFor({ state: 'detached' })
      const text = await texts(), n = text.split('"weightKg":162.5').length - 1, laps = text.split('"kartType":"Two-stroke"').length - 1
      expect(laps === 2 && n === (weight ? 2 : 0) && !text.includes('weightFor'), `a file of ${laps} laps has ${n} weights, asked for: ${weight}`)
      await page.getByRole('dialog', { name: 'Send to a friend' }).waitFor({ state: 'detached' })   // on its way out it still takes the Escape
      await page.keyboard.press('Escape')
      await page.getByRole('dialog', { name: 'Your lap' }).waitFor({ state: 'detached' })
    }
    step('the weight taken away')
    await page.getByRole('main').getByRole('button', { name: 'More', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^Edit/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Leave it out' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByText('only you see the weight').waitFor({ state: 'detached' })
    await page.getByText('Two-stroke · tyres 3 sessions', { exact: true }).waitFor()
    // Typed once more, and off every lap at once, from Settings (WEB-292): it is nowhere in this browser then.
    step('off every lap')
    const edit = on('dialog', 'Edit lap')
    await edit.waitFor({ state: 'detached' })   // the lap's own sheet is still there under it
    await page.getByRole('dialog').getByRole('button', { name: /^Edit/ }).click()
    await edit.getByRole('textbox', { name: /^Weight/ }).fill('2999,3')   // no figure along a lap is the same
    await edit.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByText('Two-stroke · tyres 3 sessions · 2999.3 kg').waitFor()
    await edit.waitFor({ state: 'detached' })
    const kept = () => page.evaluate(async () => {
      const out = []
      for (const { name } of await indexedDB.databases()) {
        const db = await new Promise((ok) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result) })
        for (const s of db.objectStoreNames) out.push(...await new Promise((ok) => {
          const r = db.transaction(s).objectStore(s).getAll()
          r.onsuccess = () => ok(r.result.flatMap((x) => { const t = JSON.stringify(x), at = t.search(/2999\.3(?!\d)/); return at < 0 ? [] : [`${name} ${s} ${x.id}: ${t.slice(Math.max(0, at - 24), at + 8)}`] }))
        }))
        db.close()
      }
      return [...out, ...Object.keys(localStorage).filter((k) => localStorage[k].includes('2999.3'))]
    })
    expect((await kept()).length === 1, `the weight is kept in ${await kept()}`)
    await go('#/me?privacy')
    await page.getByText('On 1 lap I shared').waitFor()
    await on('button', 'Remove my weight').click()
    await page.getByRole('dialog').getByText(/already saved or sent still hold it/).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove my weight' }).click()
    await page.getByText('On no lap I shared').waitFor()
    expect(!(await kept()).length, `the weight is still kept in ${await kept()}`)
    step('in the studio')
    await go('#/compare/s156/s1')
    const both = on('group', 'What they were driven with')
    await both.waitFor()
    return (await both.innerText()).replace(/\s+/g, ' ')
  },
  'comment-at-a-place': async ({ page, go, on }) => {
    await go('#/lap/s1')
    await on('button', 'Comment on C3').click()
    const said = 'Later on the brakes here'
    await page.getByRole('combobox', { name: 'Add a comment' }).fill(said)
    await page.keyboard.press('Enter')
    const mine = page.getByRole('listitem').filter({ hasText: said }).last()
    await mine.getByRole('button', { name: /^Go to C3 · / }).click()
    await page.waitForTimeout(500)   // it is shown before it is written
    await page.reload()
    await page.getByRole('listitem').filter({ hasText: said }).first().waitFor()
  },
  'message-a-comparison': async ({ page, go, on, step }) => {
    await go('#/compare/s156/s1')
    await on('button', 'Send').click()
    const sheet = on('dialog', 'Send')
    await sheet.getByRole('button', { name: 'Send to Kerb Heron' }).click()
    await sheet.getByRole('button', { name: /^Send/ }).last().click()
    await sheet.getByText('Sent').first().waitFor()
    await page.keyboard.press('Escape')   // it stays open, for another driver
    await sheet.waitFor({ state: 'detached' })
    step('in the conversation')
    await go('#/messages/th-rival')
    await page.getByRole('region', { name: 'Kerb Heron' }).getByRole('link', { name: /Mika Marrow.*Apex Otter|Apex Otter.*Mika Marrow/ }).waitFor()
    await page.getByRole('textbox', { name: 'Message to Kerb Heron' }).fill('Look at C6')
    await page.getByRole('region', { name: 'Kerb Heron' }).getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByRole('listitem').filter({ hasText: 'Look at C6' }).waitFor()
  },
  /** Send and Post do not go away under a finger while the page is still coming in (SRV-77). */
  'compare-send-stays': async ({ page, ctx, step }) => {
    const late = (n) => async (r) => { await new Promise((ok) => setTimeout(ok, n)); await r.continue().catch(() => {}) }
    let n = 0
    await ctx.route(/\/assets\/.*\.js/, (r) => late((n++ * 7919) % 900)(r))   // its parts one after another, as over a slow line
    await page.addInitScript(() => { const seen = (window.__stood = []), look = () => { const b = document.querySelector('.cs-share .primary'); if (b) seen.push(b.offsetTop); requestAnimationFrame(look) }; requestAnimationFrame(look) })
    for (const [width, height] of [[1440, 900], [1100, 800], [390, 844]]) {
      step(`${width} wide`)
      await page.setViewportSize({ width, height })
      await page.goto('about:blank')
      await page.goto(`${url}#/compare/s156/s1`)
      await page.locator('.cs-loss li').first().waitFor()
      await page.waitForTimeout(500)
      const at = await page.evaluate(() => window.__stood)
      expect(at.length > 5 && Math.max(...at) - Math.min(...at) <= 22, `"Post comparison" stood at ${[...new Set(at)]}`)   // half its height: a press on its middle is one on it still
    }
    // Two recordings: once their lines are laid on each other the gap can turn from "behind" to "Level", which says more (SRV-83). And without films there are the map's own buttons over it.
    await ctx.addInitScript(() => { delete window.VideoEncoder })
    for (const [width, height] of [[390, 844], [800, 1000], [1440, 900]]) {
      step(`${width} wide, no film`)
      await page.setViewportSize({ width, height })
      await page.goto('about:blank')
      await page.goto(`${url}#/compare/s156/s1`)
      await page.locator('.cs-loss li').first().waitFor()
      await page.waitForTimeout(500)
      const at = await page.evaluate(async () => {
        document.querySelector('.cs-gap > span').innerHTML = 'Level<small>GPS can’t tell under 0.92\u00a0s</small>'
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
        return window.__stood
      })
      expect(at.length > 5 && Math.max(...at) - Math.min(...at) <= 2, `"Post comparison" stood at ${[...new Set(at)]}`)
    }
  },
  duel: async ({ page, go, on }) => {
    await go('#/duels')
    await on('button', 'New duel').click()
    const sheet = on('dialog', 'New duel')
    await sheet.getByRole('button', { name: /^Velvet Vole/ }).click()
    await sheet.getByRole('button', { name: 'Challenge Velvet Vole' }).click()
    await sheet.waitFor({ state: 'detached' })
    await go('#/duels')
    await on('radio', /^Asked/).click()
    await page.getByRole('listitem').filter({ hasText: 'Gantry Harbour' }).first().waitFor()
    await page.getByRole('listitem').filter({ hasText: 'Gravel Gecko challenges you' }).getByRole('button', { name: 'Accept' }).click()
    await on('button', 'Add my lap').waitFor()   // it is on, and its page is open
    await go('#/duels')
    await on('radio', /^Running/).click()
    await page.getByRole('listitem').filter({ hasText: 'Gravel Gecko' }).first().waitFor()
  },
  'duel-other-terms': async ({ page, go, on }) => {
    await go('#/duels')
    await on('radio', /^Asked/).click()
    await page.getByRole('listitem').filter({ hasText: 'Gravel Gecko challenges you' }).getByRole('link').first().click()
    await on('button', 'Suggest other terms').click()
    const sheet = on('dialog', 'New duel')
    await sheet.getByRole('button', { name: /^Challenge / }).click()
    await sheet.waitFor({ state: 'detached' })
    await go('#/duels')
    await on('radio', /^Asked/).click()
    await page.getByText('Waiting for Gravel Gecko').first().waitFor()
    if (await page.getByText('Gravel Gecko challenges you').count()) throw new Error('the first terms still wait for an answer')
  },
  club: async ({ page, go, on }) => {
    await go('#/club/c-six-speed')
    await on('button', 'Join the club').click()
    await on('button', 'Pin a note').click()
    const said = 'Wait for the kart to turn'
    await page.getByRole('textbox', { name: /^Note at C/ }).fill(said)
    await on('button', /^Pin at C/).click()
    await page.getByText(said).waitFor()
    await page.reload()
    await page.getByText(said).waitFor()
    await on('button', 'New day').click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Winter test')
    await on('button', 'Make the day').click()
    await on('heading', 'Winter test').waitFor()
    await go('#/club/c-six-speed')
    await page.getByRole('link', { name: /^Telemetry day: (?!Winter)/ }).first().click()
    await on('button', /^C2: everybody/).click()
    await on('link', 'Watch C2 in Compare').click()
    await page.waitForURL(/#\/compare\/.+p=c2/)
  },
  review: async ({ page, go, on }) => {
    await go('#/reviews')
    await on('link', /What am I doing wrong here/).click()
    const note = page.getByRole('textbox', { name: /^Note at C/ }), said = 'Get on the throttle sooner on the way out.'   // a starter until WEB-334: what was saved with it is shown as it was
    await note.fill(said)
    await on('button', /^Add note at C/).click()
    await page.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio').first().click()
    // Reloaded at once, a note is still there, to be sent (WEB-280).
    await page.reload()
    const send = on('button', 'Send review, 1 note')
    await send.waitFor().catch(() => { throw new Error('a note is lost by a reload right after it was added') })
    await send.click()
    const sent = () => page.getByRole('article').filter({ hasText: said }).getByRole('button', { name: 'Delete your review' }).waitFor()
    await sent().catch(() => { throw new Error('the review is not shown as sent') })
    await page.reload()
    await sent().catch(() => { throw new Error('a sent review is not there after a reload') })
  },
  'analysis-post': async ({ page, go, on, step }) => {
    await go('#/compare/s156/s1')
    await on('button', 'Post comparison').first().click()
    step('the composer')
    const title = 'Where the smoke went', main = page.getByRole('main')
    await main.getByRole('textbox', { name: 'Title' }).fill(title)
    await main.getByRole('button', { name: 'Post', exact: true }).click()
    step('posted')
    await on('heading', title).first().waitFor()
    await page.reload()
    await on('heading', title).first().waitFor()
  },
  'talk-over': async ({ page, go, on, step }) => {
    await voice(page)
    await go('#/compare/s156/s1')
    await on('button', 'Talk over it').first().click()
    await on('button', 'Record').click()
    step('recording')
    await on('button', 'Stop').waitFor()
    await on('button', 'C2').first().click()
    await page.getByRole('region', { name: 'Talk over it' }).getByText(/^0:5[0-7]$/).waitFor()
    await on('button', 'Stop').click()
    await on('button', 'Listen').waitFor()
    await on('button', 'Post it').click()
    step('the composer')
    await on('textbox', 'What is said').fill('Later on the brakes')
    await page.getByRole('main').getByRole('button', { name: 'Post', exact: true }).click()
    step('played again')
    await page.getByText('Later on the brakes').waitFor()
    await page.reload()
    const bar = on('slider', /^Place in the talk/)
    await bar.waitFor()
    await on('button', 'Play the talk').last().click()
    await until(page, () => Number(document.querySelector('input[aria-label^="Place in the talk"]').value) > 1500, 'the talk does not run')
    expect(!(await page.getByText('isn’t in this browser').count()), 'the sound is not there')
    // WEB-306: one figure for one corner, in the talk and in the table under it.
    const said = page.locator('.tk .cmp-won')
    await said.waitFor()
    const [, inTalk] = /([\d.]+) s\s*quicker in C2/.exec(await said.innerText()) ?? [], [, inTable] = /([\d.]+) s/.exec(await page.getByRole('row').filter({ has: page.getByRole('button', { name: 'C2', exact: true }) }).locator('td small').first().innerText()) ?? []
    expect(inTalk && Math.abs(inTalk - inTable) < 0.006, `C2 is ${inTalk} s in the talk and ${inTable} s in the table`)
    return `C2: ${inTalk} and ${inTable} s`
  },
  // WEB-334: the pencil is on the recorder; the lap runs until the pen touches; what was drawn comes back when it was drawn; and it is sent with one press.
  'talk-draw': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await voice(page)
    await go('#/compare/s156/s1?p=c2')
    await on('button', 'Talk over it').first().click()
    // By the page's own clock: from when it says that it records to when the pen is lifted.
    await page.evaluate(() => {
      window.__drew = []
      let from = 0
      new MutationObserver(() => { if (!from && document.querySelector('.tk-rec[data-is=on]')) from = performance.now() }).observe(document.body, { subtree: true, childList: true, attributes: true })
      addEventListener('pointerup', (e) => { if (e.target.closest?.('.cmp-glass')) window.__drew.push(Math.round(performance.now() - from)) }, true)
    })
    await on('button', /^(Record|Without sound)$/).first().click()
    await on('button', 'Stop').waitFor()
    if (await page.locator('.cmp-play[aria-label="Play"]').count()) await page.locator('.cmp-play').click()
    await page.locator('.cmp-play[aria-label="Pause"]').waitFor()
    step('the pen')
    await on('button', 'Draw').click()
    await on('group', 'Tool').waitFor()
    const place = () => page.evaluate(() => document.querySelector('.cmp-bar .soc-scrub').value), p0 = await place()
    await page.waitForTimeout(700)
    expect(await place() !== p0 && await on('button', 'Pause').count(), 'the lap stops before the pen touches')
    const drawn = page.getByRole('img', { name: /'s picture: / }).first(), b = await drawn.boundingBox(), at = (x, y) => [b.x + x * b.width, b.y + y * b.height]
    const stroke = async () => { await page.mouse.move(...at(0.3, 0.6)); await page.mouse.down(); await page.mouse.move(...at(0.5, 0.45)); await page.mouse.move(...at(0.6, 0.6)); await page.mouse.up() }
    await stroke()
    await page.waitForTimeout(600)
    expect(await page.locator('.cmp-draw').getByRole('button', { name: 'Undo' }).isEnabled(), 'a quick stroke is gone as the lap comes to a stop')
    step('on, and another')
    await page.locator('.cmp-draw').getByRole('button', { name: 'Play' }).click()
    await page.waitForTimeout(900)
    expect(await page.locator('.cmp-draw').getByRole('button', { name: 'Undo' }).isDisabled(), 'the line stays as the lap goes on')
    await stroke()
    await page.waitForTimeout(500)
    await on('button', 'Stop').click()
    await on('button', 'Listen').or(on('button', 'Watch')).waitFor()
    expect(!(await page.locator('.cmp-draw').count()), 'the pen is still out')
    step('one press')
    await on('button', 'Send').last().click()
    await on('dialog', /Send/).waitFor()
    await page.keyboard.press('Escape')
    await on('button', 'Keep it').click()
    const [first, second] = await page.evaluate(() => window.__drew)
    await on('button', 'Open').click()
    step('kept')
    const bar = on('slider', /^Place in the talk/)
    await bar.waitFor()
    const all = await page.evaluate(async () => {
      const out = [], look = (x, d) => { if (!x || typeof x !== 'object' || d > 9 || x instanceof Blob || ArrayBuffer.isView(x)) return; if (Array.isArray(x.events) && x.ink) out.push(x.events.filter((e) => e.ink?.length).map((e) => e.at)); else for (const v of Object.values(x)) look(v, d + 1) }
      const ask = (q) => new Promise((ok, no) => { q.onerror = no; q.onsuccess = () => ok(q.result) })
      for (const { name } of await indexedDB.databases()) { const db = await ask(indexedDB.open(name)); for (const s of db.objectStoreNames) look(await ask(db.transaction(s).objectStore(s).getAll()), 0); db.close() }
      return out
    })
    const got = all[0] ?? []
    expect(got.length === 2 && Math.abs(got[0] - first) < 150 && Math.abs(got[1] - second) < 150, `drawn at ${first} and ${second} ms, comes back at ${JSON.stringify(all)}`)
    return `drawn at ${first} and ${second} ms, back at ${got.join(' and ')}`
  } },
  'talk-message': async ({ page, go, on, step }) => {
    await voice(page)
    await go('#/messages/th-rival')
    const field = on('textbox', /^Message to/)
    await field.fill('Look here')
    await toMessage(page)
    if (!(await recorder(page))) return unspoken(page, on, 'Send')
    step('refused')
    await on('button', 'Record').waitFor()
    await page.evaluate(() => { window.__no = 'NotAllowedError' })
    await on('button', 'Record').click()
    await page.getByText(/^The microphone is blocked/).waitFor()
    await page.evaluate(() => { window.__no = '' })
    await spoken(page, on, 'Try again')
    step('no room')
    await page.evaluate(() => { window.__full = true })
    await on('button', 'To the message').click()
    await page.getByText(/^This browser has no room/).waitFor()
    await page.evaluate(() => { window.__full = false })
    await on('button', 'Try again').click()
    step('sent')
    await on('textbox', 'What is said').fill('Later on the brakes')
    expect((await field.inputValue()) === 'Look here', 'what was typed is gone')
    await on('button', 'Send').click()
    const play = on('button', /^Play the talk, /)
    await play.click()
    const told = await given(page)
    await on('button', 'Close the talk').click()
    step('deleted')
    await page.locator('.ms-m.mine').last().hover()
    await page.locator('.ms-m.mine').last().getByRole('button', { name: 'React' }).click()
    await on('button', 'Delete').click()
    await until(page, sounds, 'its sound is still there', 0)
    await on('button', 'Undo').click()
    await play.waitFor()
    await until(page, sounds, 'its sound did not come back', 1)
    return told
  },
  'talk-no-recorder': async (at) => {
    await at.page.addInitScript(() => { delete window.MediaRecorder })
    await at.go('#/messages/th-rival')
    await toMessage(at.page)
    await unspoken(at.page, at.on, 'Send')
    at.step('a review')
    await toReview(at)
    return unspoken(at.page, at.on, /^Send review/)
  },
  'talk-review': async ({ page, go, on, step }) => {
    await voice(page)
    await toReview({ page, go, on })
    if (!(await recorder(page))) return unspoken(page, on, /^Send review/)
    await spoken(page, on, 'Record')
    await on('button', 'To the review').click()
    step('waits')
    await on('textbox', 'What is said').fill('Two corners')
    await on('button', 'Remove the talk').click()
    await on('button', 'Undo').click()
    await on('textbox', 'What is said').waitFor()
    expect((await on('textbox', /^Note at C/).inputValue()) === 'Brake later', 'the note is gone')
    await on('button', /^Send review/).click()
    step('sent')
    await on('button', /^Play the talk, /).waitFor()
    await on('button', 'Delete your review').click()
    await until(page, sounds, 'its sound is still there', 0)
    await on('button', 'Undo').click()
    await on('button', /^Play the talk, /).click()
    return given(page)
  },
  'talk-own-laps': async ({ page, go, on, step }) => {
    await voice(page)
    await go('#/analyse')
    await on('button', 'Try the demo').click()
    await on('button', 'Open analysis').click()
    await on('group', 'Session summary').waitFor()
    await page.evaluate(() => { location.hash = '#/compare/open-4/open-7' })
    await on('button', 'Talk over it').click()
    await spoken(page, on, 'Record')
    await on('button', 'Keep it').click()
    step('whose')
    await on('textbox', 'Your name').fill('Dana')
    await on('button', 'Continue').click()
    await on('button', 'Next').click()
    await on('button', 'Open').click()
    step('kept')
    await on('slider', /^Place in the talk/).waitFor()
    await page.getByText(/Only me/).first().waitFor()
    expect((await page.evaluate(sounds)) === 1, 'its sound is not there')
  },
  'analysis-play': async ({ page, go, on }) => {
    await go('#/analysis/an-s171-s4')
    await on('button', /^2 C\d/).click()   // its second corner, whichever the figures name
    await on('link', 'Open in Compare').click()
    await on('heading', /loses time$/).waitFor()
  },
  'profile-follow': async ({ page, go, on, step }) => {
    const driver = page.locator('main.soc').getByRole('button', { name: /^Follow(ing)?$/ })
    step('the page opened before the follow is kept')
    await go('#/u/apex_otter')   // the page's code is there: nothing holds it up
    await driver.waitFor()
    await go('#/explore')
    await on('link', 'Drivers').click()
    await on('button', 'Follow Kerb Heron').evaluate((b) => { b.click(); location.hash = '#/u/kerb_heron' })
    await driver.waitFor()
    expect(await driver.textContent() === 'Following', 'it does not know of the follow')
    step('and after')
    await go('#/explore')
    await on('link', 'Drivers').click()
    await on('button', 'Follow Lift N. Coast').click()
    await go('#/u/lift_n_coast')
    await on('button', /^Following/).waitFor()
    await go('#/u/apex_otter')
    await on('button', 'Follow').click()
    await on('button', /^Following/).waitFor()
    await go('#/following')
    await page.getByRole('article', { name: /^Apex Otter/ }).first().waitFor()
  },
  'track-corner-kings': async ({ page, go, on }) => {
    await go('#/explore')
    await on('link', 'Tracks').click()
    await on('link', /^Quillmere Park, /).first().press('Enter')   // the link lies over its whole row, and has no box of its own
    await on('radio', 'Corners').click()
    await on('button', 'C3: the board').click()
    await on('heading', 'C3').waitFor()
    await on('link', /^Watch both in C3/).first().click()
    await on('group', 'The laps compared').waitFor()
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
  // SRV-73: two laps of one's own from the analysis page: one press, and it is Compare as with anybody else: the picker gone, the answer, both films moving on
  // the part that costs the most; another lap is one press away, and Back is the recording.
  ...Object.fromEntries([['own-laps'], ['own-laps-phone', PHONE]].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
    await demo({ go, on })
    const picker = on('dialog', 'Compare laps')
    await page.getByRole('main').getByRole('button', { name: 'Compare', exact: true }).first().click()
    await picker.getByRole('button', { name: /^Lap 7/ }).click()
    await page.waitForURL(/#\/compare\/open-4\/open-7/)
    expect(!(await picker.count()), 'the picker stays over the page')
    await page.getByText('Lap 7 behind Lap 4').waitFor()
    await plays(page, 2)
    const said = await page.locator('.cs-most').innerText()
    step('another lap')
    await on('group', 'The laps compared').getByRole('button', { name: /Lap 7/ }).first().click()
    const sheet = on('dialog', 'Another lap instead')
    await sheet.getByRole('button', { name: /Lap 5/ }).first().click()
    await sheet.waitFor({ state: 'hidden' })
    await page.waitForURL(/#\/compare\/open-4\/open-5/)
    await page.getByText('Lap 5 behind Lap 4').waitFor()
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
    await on('heading', 'Where you usually lose time').waitFor()
    await page.waitForTimeout(1500)
    expect(!(await on('button', /quicker in C\d+ than/).count()), 'a second thing to do')
    step('one line')
    await go('#/compare/open-3/open-8')
    const line = on('button', /^Lap \d+ was 0\.\d\ss quicker in C\d+ than Lap 8$/)
    await line.waitFor()
    expect((await line.count()) === 1 && (await page.getByText('Spread over the lap, each part within GPS error.').count()), 'not one line, or not beside level laps')
    const said = await line.innerText(), [, lap, s, corner] = /Lap (\d+) was ([\d.]+)\ss quicker in C(\d+)/.exec(said)
    step('one tap')
    await line.click()
    await page.waitForURL(new RegExp(`#/compare/open-${lap}/open-8`))
    await page.getByText(`Lap 8 behind Lap ${lap}`).waitFor()
    await plays(page, 2)
    const what = page.locator('.ti').filter({ hasText: `Try in C${corner}` })
    await what.getByRole('button', { name: 'Keep for next session' }).waitFor()
    const there = Number(/\+(\d+\.\d+)/.exec(await what.innerText())?.[1])
    expect(Math.abs(there - Number(s)) < 0.1, `the line says ${s}, the page ${there}`)
    expect(!(await line.count()), 'the line stays where a part is told')
    return `${said.replace(/\s+/g, ' ')}; there +${there}`
  } }])),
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
      await until(page, async () => { const db = await new Promise((ok, no) => { const r = indexedDB.open('pacer'); r.onsuccess = () => ok(r.result); r.onerror = no }); return await new Promise((ok) => { const q = db.transaction('sessions').objectStore('sessions').getAll(); q.onsuccess = () => ok(q.result.some((r) => r.name === 'friday.vbo' && r.chapters.length === 1 && !r.film)) }) }, 'the film taken off is still in the record')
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
    await db.getByRole('button', { name: /^(Compare with|Send my lap)/ }).waitFor()
    expect(await db.locator('.go').count() === 1, 'one main action')
    await db.getByRole('button', { name: 'More', exact: true }).click()
    await db.getByRole('switch', { name: 'New recordings open here' }).waitFor()
    step('another address closes it')
    await page.evaluate(() => { location.hash = '#/library' })
    await db.waitFor({ state: 'detached' })
    await page.evaluate(() => { location.hash = '#/analyse' })
    await on('button', 'Debrief').first().click()
    step('is this the line')
    await db.getByRole('button', { name: 'Check it' }).click()
    const asks = on('group', 'Is this the start line?')
    await asks.waitFor()
    step('the gaps are there while it is a guess')
    const gaps = await page.locator('section.laps tbody tr').evaluateAll((r) => r.map((x) => x.querySelector('.gap')?.textContent ?? ''))
    expect(gaps.filter((g) => /\d/.test(g)).length === gaps.length - 1 && gaps.length > 1, gaps.join('|'))
    step('yes, and its name')
    await asks.getByRole('button', { name: 'Yes' }).click()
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
    await db.getByRole('button', { name: 'Check it' }).click({ timeout: 40_000 })
    await on('group', 'Is this the start line?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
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
    await page.locator('.cv h1 .tag').waitFor()   // with it the heading has the least room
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
    expect(!(await db.getByText('Pacer guessed the start line').count()), 'the track is not known')
    await db.getByRole('button', { name: 'Close' }).click()
    step('a plain video')
    await add(page, { name: 'helmet.mp4', mimeType: 'video/mp4', buffer: readFileSync(join(web, 'src/demo', readdirSync(join(web, 'src/demo')).find((f) => /\.mp4$/.test(f)))) })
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
    const [asked] = await Promise.all([page.waitForEvent('filechooser'), on('button', /^Open /).first().click()])
    await asked.setFiles(RECORDING)
    await on('grid', 'Laps').waitFor()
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
    await on('button', 'Undo').waitFor()
    const now = await kept()
    expect(was.recordings && was.laps && !now.recordings && !now.laps, `not cleared: ${now.recordings}`)
    expect(was.rest.length > 10 && now.rest === was.rest, 'something else went with the recordings')
    step('undo')
    await on('button', 'Undo').click()
    await on('button', /^Open /).first().waitFor()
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
  // Tomorrow has something new (WEB-331): the sample's held laps come out day by day; what was seen stays, in its order; every page speaks of the same laps;
  // then they are all out, and Home says so. The page's clock is moved, the machine's is not.
  'days-go-by': async ({ page, ctx, go, on, step }) => {
    // Its first day is one Sunday noon, whatever today is (SRV-71): the sample's duels end from Monday to Friday, and one that did overnight is rightly new.
    const ahead = Date.UTC(2027, 0, 3, 12) - Date.now()
    const moved = (ahead) => { const D = Date, by = () => ahead + Number(sessionStorage.getItem('walk.days') ?? 0) * 864e5; window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + by()])) } static now() { return D.now() + by() } } }
    await page.addInitScript(moved, ahead)
    const day = async (p, n) => { await p.evaluate((n) => { sessionStorage.setItem('walk.days', n) }, n); await p.evaluate(() => { location.hash = '#/' }); await p.reload(); await p.locator('.soc-slot').first().waitFor() }
    const LATER = /s9\d{3}/g, lines = (p) => p.locator('.fd-line').allTextContents()
    /** Home from its top, laps and comparisons, until it has shown all of `known`, or so many. */
    const order = (p, known = [], most = 14) => p.evaluate(async ({ known, most }) => {
      let seen = [], left = new Set(known)
      // Up there, and drawn: on a slow machine what was drawn further down is still there for a moment, and was read as the first of the page (batch 38).
      const top = async () => { scrollTo(0, 0); for (let i = 0; i < 100 && ![...document.querySelectorAll('.soc-slot')].some((e) => parseFloat(e.style.top) < 1); i++) await new Promise((ok) => setTimeout(ok, 60)) }
      // The cards in the window are drawn, one under another with no hole. Without this the walk went on 900 px every 60 ms whatever was there: where a picture
      // takes longer than that (no graphics chip) whole cards were gone past unseen, and the list was said to lack them (SRV-77).
      const drawn = async () => {
        for (let i = 0; i < 200; i++) {
          const l = document.querySelector('.soc-list').getBoundingClientRect(), end = Math.min(innerHeight, l.bottom) - 40
          let y = Math.max(0, l.top)
          for (const r of [...document.querySelectorAll('.soc-slot')].map((e) => e.getBoundingClientRect()).sort((a, b) => a.top - b.top)) if (r.top <= y + 40) y = Math.max(y, r.bottom)
          if (y >= end) return
          await new Promise((ok) => setTimeout(ok, 60))
        }
        throw new Error(`Home has a hole at ${scrollY}`)
      }
      await top()
      // Comparisons come after the laps they stand between: they are there once the first pair is, and all of a stretch the second time through.
      for (let i = 0; i < 100 && !document.querySelector('[data-id^="pair "]'); i++) await new Promise((ok) => setTimeout(ok, 60))
      for (let i = 0, again = false; i < 900; i++) {
        await new Promise((ok) => setTimeout(ok, 60))
        await drawn()
        for (const e of [...document.querySelectorAll('.soc-slot')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top))) if (/^(s\d+|an-\S+)$/.test(e.dataset.id) && !seen.includes(e.dataset.id)) { seen.push(e.dataset.id); left.delete(e.dataset.id) }
        if (known.length ? !left.size : seen.length >= most) { if (again) break; again = true; seen = []; left = new Set(known); await top() }
        // On a slow machine a stretch is gone through before its comparisons are there: from the top again, until it has them.
        else if (known.length && known.every((id) => !/^s\d/.test(id) || !left.has(id)) && seen.length > 12 + Math.max(...known.map((id) => seen.indexOf(id)))) { seen = []; left = new Set(known); await top() } else scrollBy(0, 900)
      }
      scrollTo(0, 0)
      return seen
    }, { known, most })
    const laps = (all) => all.filter((id) => /^s\d+$/.test(id)), out = (all) => all.filter((id) => /^s9\d{3}$/.test(id))
    /** No page has a lap that is not out, and those that should have the newest one do. */
    const agree = async (top, n) => {
      const who = await page.locator(`[data-id="${top}"] a[href^="#/u/"]`).first().getAttribute('href')
      for (const at of [who, '#/explore', '#/records', '#/duels', '#/collections', '#/clubs']) {
        await page.evaluate((h) => { location.hash = h }, at)
        await page.locator('main.soc h1').first().waitFor({ state: 'attached' })
        await page.waitForTimeout(500)
        const ids = (await page.locator('main.soc').innerHTML()).match(LATER) ?? [], far = ids.filter((id) => Number(id.slice(1)) > 9000 + n)
        expect(!far.length, `${at} speaks of ${far[0]} on a day with ${n} out`)
        if (at === who) expect(ids.includes(top), `${who} has no ${top}, the lap Home begins with`)
      }
      await page.evaluate(() => { location.hash = '#/' })
    }
    await go('#/')
    step('the first day')
    let known = await order(page), n = 0
    expect(!out(known).length && !(await lines(page)).length, `held laps or a line on the first day: ${known.slice(0, 3)} ${await lines(page)}`)
    const unread = async () => { await page.waitForTimeout(3500); return page.locator('#nav .activity').getAttribute('data-n') }, had = await unread()
    for (const d of [1, 2, 7]) {
      step(`day ${d}`)
      await day(page, d)
      expect((await lines(page))[0] === (d < 7 ? 'New since yesterday' : 'New since your last visit'), `the line on day ${d}: ${await lines(page)}`)
      const now = await order(page, known), was = new Set(known)
      expect(!was.has(now[0]) && now[0] === `s${9000 + Math.max(...out(now).map((id) => id.slice(1) - 9000))}`, `day ${d} begins with ${now[0]}`)
      expect(now.filter((id) => was.has(id)).join() === known.join(), `day ${d} has what was known in another order, or not all of it:\n${known}\n${now}`)
      const fresh = out(now).length - n
      expect(fresh >= 2 * (d === 7 ? 5 : 1) - 1 && fresh <= 3 * (d === 7 ? 5 : 1) + 1, `${fresh} new laps by day ${d}`)
      n = out(now).length
      await agree(now[0], n)
      if (d === 1) expect(await unread() === had, `the count at Activity went from ${had} to ${await unread()}`)
      known = now.slice(0, 20)
      if (d === 1) {
        step('a lap of my own')
        await demo({ go: async (h) => page.evaluate((h) => { location.hash = h }, h), on })
        await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
        await on('menuitem', /^Post lap/).click()
        const sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
        await sheet.getByRole('button', { name: 'Post', exact: true }).click()
        await sheet.waitFor({ state: 'detached' })
      }
    }
    step('its backup, in a browser that has just begun')
    await page.evaluate(() => { location.hash = '#/library' })
    await on('button', 'Back up, restore and your data').click()
    await page.getByRole('dialog').getByRole('button', { name: /^Back up/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Back up', exact: true }).click()
    await on('heading', 'Backed up').waitFor()
    const file = await savedFile(page), other = await ctx.browser().newContext()
    try {
      const p = await other.newPage()
      p.setDefaultTimeout(20_000)
      // Day 7 is its first: a page already up by a reload had begun on day 0, and seven days of held laps were rightly out.
      await p.addInitScript(() => { if (sessionStorage.getItem('walk.days') === null) sessionStorage.setItem('walk.days', '7') })
      await p.addInitScript(moved, ahead)
      await p.goto(page.url().replace(/#.*/, '#/'))
      await p.locator('.soc-slot').first().waitFor()
      expect(!out(await order(p, [], 8)).length, 'a new browser begins with held laps')
      await p.evaluate(() => { location.hash = '#/library' })
      const pick = p.waitForEvent('filechooser')
      await p.getByRole('button', { name: 'Back up, restore and your data' }).click()
      await p.getByRole('dialog').getByRole('button', { name: /^Restore/ }).click()
      await (await pick).setFiles({ name: 'Pacer backup.pacerbackup', mimeType: 'application/octet-stream', buffer: file })
      await p.getByRole('dialog').getByRole('button', { name: 'Restore', exact: true }).click()
      await p.getByRole('heading', { name: 'Restored' }).waitFor()
      await day(p, 7)
      expect(laps(await order(p, known)).join() === laps(known).join(), 'the restored browser has other days')
    } finally { await other.close() }
    step('day 40: all are out')
    await day(page, 40)
    const last = await order(page, known), first = last[0]
    expect(first === 's9073' && last.filter((id) => known.includes(id)).join() === known.join(), `day 40 begins with ${first}`)
    await agree(first, 73)
    await day(page, 41)
    const rest = (await order(page, [], 6))[0]
    await page.locator('.fd-line').first().waitFor()   // drawn again at the top
    expect(rest === first && (await lines(page)).join() === "You're all caught up", `at rest: ${rest}, ${await lines(page)}`)
    step('day 45: a duel has ended')
    await day(page, 45)
    const top = (await order(page, [], 6))[0], line = page.locator('.soc-slot').filter({ has: page.locator('.fd-line', { hasText: 'New since your last visit' }) })   // there once the duels are
    await line.waitFor()
    expect(top === first && /^ds-/.test(await line.getAttribute('data-id')), `with a duel that ended: ${top} first, and new is ${await line.getAttribute('data-id')}`)
    step('the clock put back')
    await day(page, 0)
    const back = await order(page, last.slice(0, 40))
    expect(back.slice(0, 40).join() === last.slice(0, 40).join(), `put back, Home is another: ${back.slice(0, 5)}`)
    return `what was known in its order, ${n} new laps by day 7, 73 by day 40`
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
    const [sent] = await Promise.all([page.waitForEvent('filechooser'), on('button', 'Add your video').click()])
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
  'every-route-phone': { as: PHONE, walk: async ({ page, go }) => {
    const wide = []
    for (const r of ROUTES) {
      await go(r)
      await page.waitForFunction(() => document.querySelector('main, h1')?.textContent.trim(), null, { timeout: 10_000 }).catch(() => { throw new Error(`${r}: an empty page`) })
      await page.waitForTimeout(350)
      // One that lasts, not one of a page still being laid out, and by the innermost thing that sticks out.
      let w
      for (let i = 0; i < 8 && (w = await page.evaluate(() => {
        const over = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth
        const out = over > 0 && [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).at(-1)
        return over > 0 ? `by ${over} px${out ? `: ${out.tagName.toLowerCase()}.${out.getAttribute('class')} "${out.textContent.slice(0, 30)}"` : ''}` : ''
      })); i++) await page.waitForTimeout(250)
      if (w) wide.push(`${r} ${w}`)
    }
    expect(!wide.length, `scrolls sideways: ${wide.join(', ')}`)
    return `${ROUTES.length} routes`
  } },
  'every-route-computer': async ({ page, go }) => {
    for (const r of ROUTES) { await go(r); await page.waitForFunction(() => document.querySelector('main, h1')?.textContent.trim(), null, { timeout: 10_000 }).catch(() => { throw new Error(`${r}: an empty page`) }); await page.waitForTimeout(250) }
    return `${ROUTES.length} routes`
  },
  /** Every page with the keys alone, and as a screen reader has it (SRV-93): what answers a press has a name, no heading leaves a level out, what is pressed is 24 px or
   *  stands clear, and what Tab comes to is in sight, under no bar, and shows it, in a high contrast too, where no shadow is drawn. */
  'every-route-keys': { as: { reducedMotion: 'reduce', forcedColors: 'active' }, walk: async ({ page, ctx, go }) => {
    if (engine !== 'chrome') return 'only Chrome says what a screen reader has'
    const cdp = await ctx.newCDPSession(page), wrong = new Set()
    let stops = 0
    for (const r of ROUTES) {
      await go(r)
      await page.waitForFunction(() => document.querySelector('main, h1')?.textContent.trim() && !document.querySelector('main [aria-busy=true]'), null, { timeout: 10_000 }).catch(() => {})
      await page.waitForTimeout(300)
      const { nodes } = await cdp.send('Accessibility.getFullAXTree'), by = new Map(nodes.map((n) => [n.nodeId, n]))
      let level = 0
      const read = (n) => {
        if (!n) return
        const role = n.role?.value, name = n.name?.value?.trim()
        if (!n.ignored) {
          if (/^(button|link|checkbox|radio|switch|slider|textbox|searchbox|combobox|tab|image|dialog|menuitem)$/.test(role) && !name) wrong.add(`${r}: a ${role} without a name`)
          if (role === 'heading') { const l = n.properties?.find((p) => p.name === 'level')?.value.value; if (l > level + 1) wrong.add(`${r}: heading ${l} after ${level}: "${name}"`); level = l }
        }
        for (const c of n.childIds ?? []) read(by.get(c))
      }
      read(nodes[0])
      for (const w of await page.evaluate(() => {
        const all = [...document.querySelectorAll('a[href], button, input, select, textarea, [role=button], [role=slider]')].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('p, [inert], [aria-hidden=true]')).map((e) => {
          // What an ::after spreads over counts: it is pressed as well.
          const b = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'), wide = a.content !== 'none' && a.position === 'absolute', x = b.x + b.width / 2, y = b.y + b.height / 2
          return { e, x, y, w: Math.max(b.width, wide ? parseFloat(a.width) || 0 : 0), h: Math.max(b.height, wide ? parseFloat(a.height) || 0 : 0) }
        }).filter((t) => t.w > 1 && t.h > 1), out = []
        // WCAG 2.2, 2.5.8: a smaller one is right where a circle of 24 px about its middle meets no other.
        for (const t of all) if (Math.min(t.w, t.h) < 23.5 && all.some((o) => o !== t && !o.e.contains(t.e) && !t.e.contains(o.e) && Math.max(Math.abs(o.x - t.x) - (Math.min(o.w, o.h) < 23.5 ? 12 : o.w / 2), 0) ** 2 + Math.max(Math.abs(o.y - t.y) - (Math.min(o.w, o.h) < 23.5 ? 12 : o.h / 2), 0) ** 2 < 143)) out.push(`${Math.round(t.w)} by ${Math.round(t.h)} px, close to another: ${t.e.tagName}.${t.e.className} "${(t.e.ariaLabel ?? t.e.textContent).trim().slice(0, 30)}"`)
        // In a high contrast a ground is given to what is drawn, but not to what lies over a picture.
        const drawn = [...document.querySelectorAll('canvas, video')].filter((e) => e.checkVisibility() && e.clientWidth > 40)
        for (const [i, e] of drawn.entries()) {
          const q = e.getBoundingClientRect(), under = e.matches('canvas') && getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)' && drawn.slice(0, i).find((u) => { const p = u.getBoundingClientRect(); return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 8 && Math.abs(p.width - q.width) < 8 })
          if (under) out.push(`a picture is covered in a high contrast: ${under.parentElement.tagName}.${under.parentElement.className} by ${e.tagName}.${e.className}`)
        }
        return out
      })) wrong.add(`${r}: ${w}`)
      await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); window.__tabbed = new Set() })
      for (let i = 0; i < (r === '#/lap/s1' ? 120 : 60); i++) {   // on past the lap's comments, whose field stays at the foot
        await page.keyboard.press('Tab')
        const at = await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => {
          const e = document.activeElement
          if (!e || e === document.body || window.__tabbed.has(e)) return done(null)
          window.__tabbed.add(e)
          // A link laid over its row by its ::after has no box of its own: the row's then.
          const own = e.getBoundingClientRect(), q = own.width && own.height ? own : e.offsetParent.getBoundingClientRect(), css = getComputedStyle(e), after = getComputedStyle(e, '::after'), said = `${e.tagName}.${e.className} "${(e.ariaLabel ?? e.textContent).trim().slice(0, 30)}"`
          const line = (c) => c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 1.5
          if (![css, after].some(line) && ![...document.querySelectorAll(':focus-within')].some((p) => line(getComputedStyle(p)))) return done(`nothing shows that it has the focus: ${said}`)
          // Some of it is in sight: WCAG 2.2, 2.4.11.
          const l = Math.max(q.left, 0), t = Math.max(q.top, 0), w = Math.min(q.right, innerWidth) - l, h = Math.min(q.bottom, innerHeight) - t
          const seen = w > 0 && h > 0 && [0.1, 0.5, 0.9].some((x) => [0.1, 0.5, 0.9].some((y) => { const o = document.elementFromPoint(l + w * x, t + h * y); return o && (e.contains(o) || o.contains(e) || e.labels && [...e.labels].some((b) => b.contains(o))) }))
          done(seen || e.matches('input[type=file]') ? '' : `the focus is out of sight: ${said} at ${[q.x, q.y, q.width, q.height].map(Math.round)}`)
        })))
        if (at === null) break
        stops++
        if (at) wrong.add(`${r}: ${at}`)
      }
    }
    expect(!wrong.size, `${wrong.size}: ${[...wrong].slice(0, SHOWN).join('\n        ')}`)
    return `${ROUTES.length} routes, ${stops} stops`
  } },
  /** Keys that are letters can be turned off (WCAG 2.1.4), never take one from somebody who types, and a slider that moves by itself is not read out at each frame (SRV-93). */
  'letters-and-sliders': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go, on }) => {
    await go('#/lap/s1')
    const field = page.getByLabel('Add a comment').first(), has = () => field.evaluate((e) => e === document.activeElement)
    await field.waitFor()
    await page.waitForTimeout(800)
    await page.keyboard.press('c')
    await page.waitForTimeout(200)
    expect(await has(), 'C does not go to the comment')
    await page.keyboard.type('c m f j k l b n')
    expect((await field.inputValue()) === 'c m f j k l b n' && page.url().endsWith('#/lap/s1'), `of what was typed there is "${await field.inputValue()}"`)
    await go('#/me?privacy')
    await on('checkbox', /^Letter keys/).uncheck()
    await go('#/lap/s1')
    await field.waitFor()
    await page.waitForTimeout(800)
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('c')
    await page.waitForTimeout(200)
    expect(!(await has()), 'C is still a key where letters are turned off')
    await go('#/watch')
    const slider = page.getByRole('slider', { name: 'Position on the lap' }).filter({ visible: true }).first()
    await slider.focus()
    const said = await slider.evaluate(async (e) => {
      let n = 0
      const from = e.value
      new MutationObserver(() => n++).observe(e, { attributeFilter: ['aria-valuetext'] })
      await new Promise((r) => setTimeout(r, 2000))
      return { n, moved: e.value !== from }
    })
    expect(said.n < 3, `the slider is read out ${said.n} times in 2 s`)
    const was = await slider.getAttribute('aria-valuetext')
    await page.keyboard.press('PageUp')
    await until(page, (was) => document.activeElement.getAttribute('aria-valuetext') !== was, 'a key on the slider says nothing', was)
    return said.moved ? 'moving' : 'at rest'
  } },
  /** Every page at 400 % (320 by 256) and with a text of 200 % (SRV-93): nothing scrolls sideways, and no word is broken in two for want of room. */
  'every-route-large': { as: PHONE, walk: async ({ page, ctx, go }) => {
    if (engine !== 'chrome') return 'only Chrome lets a walk set the default size'
    const cdp = await ctx.newCDPSession(page), wrong = []
    for (const [how, size, standard] of [['400 %', { width: 320, height: 256 }, 16], ['text of 200 %', { width: 390, height: 844 }, 32]]) {
      await cdp.send('Page.setFontSizes', { fontSizes: { standard } })
      await page.setViewportSize(size)
      await page.goto('about:blank')
      for (const r of ROUTES) {
        await go(r)
        await page.waitForFunction((big) => document.querySelector('main, h1')?.textContent.trim() && (!big || 'big' in document.documentElement.dataset), standard > 16, { timeout: 10_000 }).catch(() => {})
        let bad
        for (let i = 0; i < 8; i++) {
          await page.waitForTimeout(i ? 250 : 400)
          bad = await page.evaluate(() => {
            const out = [], over = document.documentElement.scrollWidth - innerWidth, walk = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT), range = document.createRange()
            if (over > 1) out.push(`scrolls sideways by ${over} px: ${(() => { const e = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).at(-1); return e && `${e.tagName}.${e.className}` })()}`)
            for (let n; (n = walk.nextNode());) {
              if (!n.data.trim() || !n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || n.parentElement.getBoundingClientRect().width < 2) continue
              for (const m of n.data.matchAll(/[\p{L}\d]{3,14}/gu)) {
                range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length)
                if (new Set([...range.getClientRects()].filter((q) => q.width > 1).map((q) => Math.round(q.top))).size > 1) { out.push(`"${m[0]}" is broken in two: ${n.parentElement.tagName}.${n.parentElement.className}`); break }
              }
            }
            return [...new Set(out)]
          })
          if (!bad.length) break
        }
        wrong.push(...bad.map((b) => `${r} at ${how}: ${b}`))
      }
    }
    expect(!wrong.length, `${wrong.length}: ${wrong.slice(0, SHOWN).join('\n        ')}`)
    return `${ROUTES.length} routes, twice`
  } },
  /** A stylesheet stays once a page has brought it: with those of all the other pages after its own, each page is laid out as it is on its first visit (WEB-276). */
  'styles-of-other-pages': async ({ page, go }) => {
    const sheets = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.css')), wrong = []
    let n = 0
    for (const r of ['#/', '#/watch', '#/compare/s156/s1', '#/tracks', '#/records', '#/club/c-six-speed', '#/messages/th-rival', '#/analysis', '#/lap/s1', '#/me?goals', '#/analyse']) {
      await page.goto('about:blank')
      await go(r)
      await until(page, () => document.querySelector('main, h1')?.textContent.trim(), `${r}: an empty page`)
      // Not as links: the page asks for no sheet of its own that it finds linked already.
      await page.evaluate(async (sheets) => {
        const made = (text) => { const c = new CSSStyleSheet(); c.replaceSync(text); return c }
        window.__sheets = await Promise.all(sheets.map(async (f) => { const c = made(await (await fetch(`assets/${f}`)).text()); c.disabled = true; return [f, c] }))
        document.adoptedStyleSheets = [...window.__sheets.map(([, c]) => c), made('*, ::before, ::after { transition: none !important; animation: none !important }')]
      }, sheets)
      for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size)
        await page.waitForTimeout(100)
        // In one breath: without them, with them, and without them again. What differs by itself is no fault of theirs.
        const look = () => page.evaluate(() => {
          const all = [...document.body.querySelectorAll('*')].filter((e) => e.getClientRects().length), own = new Set([...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.href.split('/').pop())), only = (on) => { for (const [f, c] of window.__sheets) c.disabled = !on || own.has(f) }
          const LOOK = ['display', 'position', 'font-size', 'font-weight', 'line-height', 'color', 'background-color', 'padding', 'margin', 'gap', 'border', 'border-radius', 'overflow', 'opacity', 'grid-template-columns']
          const look = () => all.map((e) => { const s = getComputedStyle(e), q = e.getBoundingClientRect(); return [...LOOK.map((k) => s.getPropertyValue(k)), [q.x, q.y, q.width, q.height].map(Math.round).join()] })
          const was = look()
          only(true)
          const now = look()
          only(false)
          const again = look(), first = was.flatMap((w, i) => w.flatMap((v, k) => (v === again[i][k] && v !== now[i][k] ? [[i, k, v, now[i][k]]] : []))).sort((a, b) => (a[1] === LOOK.length) - (b[1] === LOOK.length))[0]
          return { n: all.length, first: first && `${all[first[0]].tagName.toLowerCase()}.${all[first[0]].getAttribute('class')} ${LOOK[first[1]] ?? 'its place'}: ${first[2]}, then ${first[3]}` }
        })
        // A sheet of its own may still be on its way: what lasts is another page's.
        let seen = await look()
        for (let i = 0; i < 12 && seen.first; i++) { await page.waitForTimeout(400); seen = await look() }
        n += seen.n
        if (seen.first) wrong.push(`${r} at ${size.width}: ${seen.first}`)
      }
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    expect(!wrong.length, `another page's stylesheet changes ${wrong.join('\n        ')}`)
    return `${n} elements`
  },
  /** The main pages can be read and worked without a mouse (WEB-249): each word stands out from the very pixels behind it (4.5 to 1, 3 to 1 a large one, over
   *  half of its box), what answers a press can be reached with Tab, has a name, and Tab goes on from it. Both themes; one screen of each page.
   *  For each picture Playwright puts a style into the page in WebKit, which the page's own policy refuses and says so: here alone it does not apply. */
  readable: { as: { reducedMotion: 'reduce', bypassCSP: engine === 'webkit' }, walk: async ({ page, go }) => {
    await page.addInitScript(() => {
      const was = EventTarget.prototype.addEventListener, pressed = window.__pressed = new Set()
      EventTarget.prototype.addEventListener = function (type, ...more) { if (type === 'click' && this instanceof Element) pressed.add(this); return was.call(this, type, ...more) }
    })
    const wrong = new Set()
    let words = 0, controls = 0
    for (const theme of ['dark', 'light']) for (const r of ['#/', '#/explore', '#/compare/s156/s1', '#/lap/s1', '#/analysis', '#/track/quillmere']) {
      await page.goto('about:blank')
      await go(r)
      await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
      await page.waitForFunction(() => document.querySelector('main')?.textContent.trim() && [...document.images].every((i) => i.complete), null, { timeout: 10_000 })
      await page.waitForTimeout(350)
      // Words and picture are of two moments: something that came in between them would have a word measured where it no longer is. So both
      // are taken again until every word is still there, the same, after the picture (WEB-251).
      const read = () => page.evaluate(() => {
        const c = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }), out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        for (let n; (n = walk.nextNode());) {
          const e = n.parentElement, range = document.createRange()
          // A face has colours of its own, and WebKit shows it however see-through its words are made below (SRV-76).
          if (!n.data.trim() || /^[\p{Extended_Pictographic}\ufe0f\u200d\s]+$/u.test(n.data) || e.closest('svg, script, style, :disabled, [aria-disabled=true]') || !e.checkVisibility({ visibilityProperty: true })) continue
          range.selectNodeContents(n)
          const r = range.getClientRects()[0], x = r && r.x + r.width / 2, y = r && r.y + r.height / 2
          // Its middle in sight, under nothing but links laid over it.
          if (!r || r.width < 3 || r.top < 0 || r.bottom > innerHeight || !(document.elementsFromPoint(x, y).slice(0, 2).some((a) => a.contains(e) || e.contains(a)))) continue
          let alpha = 1
          for (let p = e; p; p = p.parentElement) alpha *= getComputedStyle(p).opacity
          const css = getComputedStyle(e), px = parseFloat(css.fontSize)
          c.clearRect(0, 0, 1, 1); c.fillStyle = css.color; c.fillRect(0, 0, 1, 1)
          const [R, G, B, A] = c.getImageData(0, 0, 1, 1).data
          if (A * alpha > 25) out.push({ said: n.data.trim().slice(0, 30), box: [r.x, r.y, r.width, r.height].map(Math.round), ink: [R, G, B, (A / 255) * alpha], need: px >= 24 || (px >= 18.66 && css.fontWeight >= 700) ? 3 : 4.5 })
        }
        return out
      })
      let texts, shot
      for (let tries = 0; ; tries++) {
        texts = await read()
        await page.evaluate(() => {
          const s = window.__none = new CSSStyleSheet()
          s.replaceSync('*, *::before, *::after { color: transparent !important; transition: none !important }')
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]
        })
        shot = (await page.screenshot()).toString('base64')
        await page.evaluate(() => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== window.__none) })
        const after = new Set((await read()).map((t) => JSON.stringify(t))), gone = texts.filter((t) => !after.has(JSON.stringify(t)))
        if (!gone.length) break
        expect(tries < 20, `${r} ${theme}: never stands still: ${gone.slice(0, 3).map((t) => `"${t.said}"`).join(', ')}`)
        await page.waitForTimeout(250)
      }
      const { faint, stuck, n } = await page.evaluate(async ({ shot, texts }) => {
        const im = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true })
        c.drawImage(im, 0, 0)
        const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), light = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) + 0.05
        const faint = texts.flatMap(({ said, box, ink: [r, g, b, a], need }) => {
          const d = c.getImageData(...box).data, all = []
          for (let i = 0; i < d.length; i += 28) { const p = light(d[i], d[i + 1], d[i + 2]), q = light(d[i] * (1 - a) + r * a, d[i + 1] * (1 - a) + g * a, d[i + 2] * (1 - a) + b * a); all.push(Math.max(p, q) / Math.min(p, q)) }
          const mid = all.sort((p, q) => p - q)[all.length >> 1]
          return mid < need ? [`"${said}" ${mid.toFixed(1)} to 1`] : []
        })
        const own = 'a[href], button, input, select, textarea, summary, [role=button], [role=link], [role=slider]', seen = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 3 && !e.closest('[aria-hidden=true], [inert], :disabled')
        const says = (e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} "${(e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 30)}"`
        const real = [...document.querySelectorAll(own)].filter(seen), named = (e) => e.ariaLabel || e.getAttribute('aria-labelledby') || e.innerText?.trim() || e.textContent.trim() || e.labels?.length || e.title || e.querySelector('img[alt]:not([alt=""]), svg[aria-label]')
        return { faint, n: real.length, stuck: [
          ...real.filter((e) => e.tabIndex < 0 && !e.closest('[role=radiogroup], [role=tablist], [role=toolbar], [role=menu]')).map((e) => `Tab does not reach ${says(e)}`),
          ...real.filter((e) => !named(e)).map((e) => `no name: ${says(e)}`),
          ...[...window.__pressed].filter((e) => e.isConnected && seen(e) && e.tabIndex < 0 && !e.closest(`${own}, label, dialog`) && !e.querySelector(own)).map((e) => `only a mouse can press ${says(e)}`)] }
      }, { shot, texts })
      words += texts.length
      controls += n
      for (const f of [...faint, ...stuck]) wrong.add(`${r} ${theme}: ${f}`)
      if (theme === 'light') continue
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press('Tab')
        if (await page.evaluate(() => { const e = document.activeElement, was = window.__at; window.__at = e; return e !== document.body && e === was })) { wrong.add(`${r}: Tab stays on ${await page.evaluate(() => document.activeElement.outerHTML.slice(0, 80))}`); break }
      }
    }
    expect(!wrong.size, `${wrong.size}: ${[...wrong].slice(0, 6).join('\n        ')}`)
    return `${words} words, ${controls} controls`
  } },
  /** The pages round and round (WEB-242): what is left of them once the browser has cleared up is no more after five rounds than after two. */
  'long-use': async ({ page, ctx, go }) => {
    const c = await ctx.newCDPSession(page), nodes = []
    await c.send('Performance.enable')
    for (let round = 1; round <= 5; round++) {
      for (const r of ['#/', '#/watch', '#/compare/s156/s1', '#/lap/s20', '#/u/apex_otter', '#/library']) { await go(r); await page.waitForTimeout(350) }
      await go('#/about')
      await page.waitForTimeout(300)
      if (round !== 2 && round !== 5) continue
      for (let i = 0; i < 3; i++) { await c.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(100) }
      nodes.push((await c.send('Performance.getMetrics')).metrics.find((m) => m.name === 'Nodes').value)
    }
    expect(nodes[1] < nodes[0] + 1500, `the page keeps what it left: ${nodes.join(' nodes, then ')}`)
    return `${nodes.join(' nodes, then ')}`
  },
  /** A phone by its fingers (WEB-258): a sheet dragged closed by what is in it, Back to the same place, laps swiped, and the bar's Watch back to the first. */
  'phone-hands': { as: PHONE, walk: async ({ page, ctx, go, on }) => {
    const { finger } = await hand(page, ctx)
    await go('#/me')
    await page.locator('#topbar').getByRole('button', { name: 'Add video' }).tap()
    await on('dialog', 'Create').waitFor()
    await page.waitForTimeout(400)
    const y = (await on('dialog', 'Create').boundingBox()).y + 120
    await finger(190, y, 190, 800)
    await on('dialog', 'Create').waitFor({ state: 'detached' })
    await go('#/explore')
    await page.locator('main a.pt').nth(9).waitFor()
    await page.evaluate(() => scrollTo(0, 700))
    await page.waitForTimeout(300)
    const was = await page.evaluate(() => scrollY)
    await page.evaluate(() => { location.hash = '#/lap/s1' })
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent && scrollY === 0)
    await page.goBack()
    await until(page, (y) => Math.abs(scrollY - y) < 3, 'Back does not return to the place on Explore', was, 5000)
    if (engine !== 'chrome') return 'laps are not swiped: only Chrome lets a walk scroll by a finger'
    await go('#/watch')
    const at = (n) => page.locator(`.w-item:not([inert])[aria-posinset="${n}"]`).waitFor({ timeout: 5000 }).catch(() => { throw new Error(`Watch is not at lap ${n}`) })
    await at(1)
    await finger(190, 700, 190, 180)   // past the half: that is the next one, thrown or not
    await at(2)
    await page.locator('#nav').getByRole('link', { name: 'Watch' }).tap()
    await at(1)
  } },
  /** What a computer never shows of a phone (SRV-76): no :hover is left by a tap, the page under a sheet stays where it is, and fields stand on the keyboard. */
  'phone-sheets': { as: PHONE, walk: async ({ page, ctx, go, on, step }) => {
    const { finger } = await hand(page, ctx), y = () => page.evaluate(() => scrollY)
    step('no :hover for a finger')
    await go('#/')
    await page.getByRole('article').first().waitFor()
    const lit = () => page.evaluate(() => {
      const out = [], look = (rules, on) => { for (const r of rules) { if (r.selectorText?.includes(':hover') && !on) out.push(r.selectorText); if (r.cssRules?.length) look(r.cssRules, on || /hover: ?hover/.test(r.conditionText ?? r.media?.mediaText ?? '')) } }
      for (const s of document.styleSheets) look(s.cssRules, false)
      return { out, none: matchMedia('(hover: none)').matches }
    })
    // As in Safari on a phone, where `overflow: hidden` holds no page: what is left is what the sheet does with the finger.
    await page.evaluate(() => {
      const s = new CSSStyleSheet()
      s.replaceSync('html:has(dialog:modal) { overflow: visible !important; }')
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]
      window.__let = 0
      addEventListener('touchmove', (e) => { if (!e.defaultPrevented) window.__let++ })
    })
    step('the page under a sheet')
    await page.evaluate(() => scrollTo(0, 700))
    await page.waitForTimeout(400)
    const card = await page.evaluate(() => { const all = [...document.querySelectorAll('article.fd-post button[aria-haspopup=dialog]')], b = all.find((e) => { const r = e.getBoundingClientRect(); return r.top > 80 && r.bottom < innerHeight - 80 }); b?.setAttribute('data-mine', ''); return b?.ariaLabel ?? b?.textContent })
    expect(card, 'no sheet to open in sight')
    const was = await y()
    await page.locator('[data-mine]').tap()
    const sheet = page.locator('dialog[open]')
    await sheet.waitFor()
    await page.waitForTimeout(500)
    expect(await y() === was, `the page jumps from ${was} to ${await y()} as "${card}" opens`)
    await rest(sheet)
    const b = await sheet.boundingBox()
    await finger(190, 200, 190, 60)                    // on the ground behind it
    await finger(190, b.y + 24, 190, b.y - 120)        // up, by its top
    expect(await page.evaluate(() => window.__let) === 0, `${await page.evaluate(() => window.__let)} moves of a finger go on to the page`)
    await page.waitForTimeout(300)
    expect(await y() === was, `the page under the sheet goes along, from ${was} to ${await y()}`)
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    await page.waitForTimeout(300)
    expect(await y() === was, `the page jumps from ${was} to ${await y()} as the sheet closes`)
    step('over the keyboard')
    // 336 px of it, as an iPhone's: the window stays as high as it was, what is seen of it does not. `off`: the browser has moved what is seen down.
    const keys = (h, off = 0) => page.evaluate(([h, off]) => { const v = visualViewport; for (const [k, n] of [['height', innerHeight - h], ['offsetTop', off]]) Object.defineProperty(v, k, { value: n, configurable: true }); v.dispatchEvent(new Event('resize')); v.dispatchEvent(new Event('scroll')) }, [h, off])
    const stands = async (what, el, off = 0) => {
      await page.waitForTimeout(350)
      await rest(el)
      const r = await el.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom] })
      expect(r[0] >= off - 1 && r[1] <= off + 844 - 336 + 1, `${what} is at ${r.map(Math.round)}, and ${off} to ${off + 844 - 336} is seen over the keyboard`)
    }
    const field = page.getByRole('combobox', { name: 'Add a comment' }).or(page.getByRole('textbox', { name: 'Add a comment' })).filter({ visible: true }).first()
    for (const off of [0, 120]) {
      await go('#/')
      await page.getByRole('article').first().getByRole('button', { name: /comment/i }).first().tap()
      await field.waitFor()
      await keys(336, off)
      await stands('the comments sheet', sheet, off)
      await stands('its field', field, off)
      await keys(0)
      await page.waitForTimeout(350)
      const end = await sheet.boundingBox()
      expect(Math.abs(end.y + end.height - 844) < 2, `the keyboard gone, the sheet ends at ${end.y + end.height}`)
      await go('#/messages/th-rival')
      await page.locator('.ms-bar textarea').waitFor()
      await keys(336, off)
      await stands('the message', page.locator('.ms-bar'), off)
      await stands('who it is to', page.locator('.ms-top'), off)
      await go('#/')
      await on('list', 'Hot laps').getByRole('link').first().tap()
      const reply = page.getByRole('textbox', { name: /^Reply to/ })
      await reply.waitFor()
      await keys(336, off)
      await stands('the reply to a story', reply, off)
    }
    step('on a tablet')
    await page.setViewportSize({ width: 1180, height: 844 })
    await go('#/lap/s1')
    await field.waitFor()
    await keys(336)
    await stands('a comment on the page', field)
    await keys(0)
    await go('#/')
    await page.getByRole('article').first().getByRole('button', { name: /comment/i }).first().tap()
    await sheet.waitFor()
    await keys(336, 60)
    await stands('the comments at the side', sheet, 60)
    const { out, none } = await lit()
    expect(none && !out.length, `${none ? '' : 'this phone has a mouse; '}lit after a tap: ${out.slice(0, 3)}`)
  } },
  /** The other hands of a phone (SRV-45): back by a swipe, a list pulled down, a picture held, two taps. */
  'phone-gestures': { as: PHONE, walk: async ({ page, ctx, go, step }) => {
    const { say, finger } = await hand(page, ctx)
    const touches = () => until(page, () => performance.getEntriesByType('resource').some((e) => /\/touch-/.test(e.name)), 'the gestures are not there')
    step('back by a swipe')
    await go('#/explore')
    await page.locator('main a.pt').nth(4).waitFor()
    await page.evaluate(() => { location.hash = '#/lap/s1' })
    await page.waitForFunction(() => document.querySelector('main h1')?.textContent && scrollY === 0 && document.querySelector('[data-lap-media]'))
    await touches()
    // Whose lap it is, and nothing that goes sideways by itself: the page's h1 is there for readers aloud only, one dot at the top edge.
    const words = await page.locator('main .lp-driver').first().boundingBox()
    expect(words && words.width > 100 && words.height > 20 && words.y > 60, `no line to swipe on: ${JSON.stringify(words)}`)
    await finger(60, words.y + words.height / 2, 90, words.y + words.height / 2)   // too short: nothing
    await page.waitForTimeout(400)
    expect(await page.evaluate(() => location.hash) === '#/lap/s1', 'a short swipe went back')
    // What came of the finger, should it not go back: on Linux Chrome went back by itself as well, and the page was gone.
    await page.evaluate(() => { const log = (window.swiped = []); for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointercancel', 'popstate']) addEventListener(t, (e) => log.push([t, Math.round(e.timeStamp), Math.round(e.touches?.[0]?.clientX ?? -1), e.target?.className ?? '']), true) })
    await finger(60, words.y + words.height / 2, 330, words.y + words.height / 2)
    await until(page, () => location.hash === '#/explore', 'a swipe does not go back').catch(async (e) => {
      const seen = await page.evaluate(([x, y]) => ({ log: window.swiped, at: [location.hash, window.navigation?.currentEntry?.index, history.length, scrollY], under: (() => { const o = []; for (let e = document.elementFromPoint(x, y); e; e = e.parentElement) { const c = getComputedStyle(e); o.push([e.tagName, String(e.className), c.touchAction, e.scrollWidth, e.clientWidth, c.overflowX]) } return o })(), chip: document.querySelector('.fngr')?.className, dialog: !!document.querySelector('dialog[open]') }), [60, words.y + words.height / 2])
      throw new Error(`${e.message} ${JSON.stringify({ words, ...seen })}`)
    })
    step('a list pulled down')
    await page.locator('main a.pt').nth(4).waitFor()
    await until(page, () => scrollY === 0 && !document.documentElement.classList.contains('to-lap'), 'Explore is not at its top')   // while a picture flies back no finger is heard
    await page.evaluate(() => { document.querySelector('main h1').dataset.was = '1' })
    await finger(190, 180, 190, 520)
    await until(page, () => document.querySelector('main h1') && !document.querySelector('main h1[data-was]'), 'pulled down, Explore is not asked for again')
    await until(page, () => !document.querySelector('.fngr.on'), 'the ring stays')
    step('what is written stays')
    await page.evaluate(() => { location.hash = '#/club/new' })
    const name = page.locator('main form input[name=name]'), clear = async () => { await name.evaluate((e) => e.blur()); return page.locator('main h1').filter({ visible: true }).last().boundingBox() }
    await name.fill('Half a word')
    const top = await clear()
    await finger(190, top.y + 10, 190, top.y + 400)
    await finger(60, top.y + 10, 330, top.y + 10)
    await page.waitForTimeout(700)
    expect(await page.evaluate(() => location.hash) === '#/club/new' && await name.inputValue() === 'Half a word', 'a finger that slipped took what was written with it')
    step('two taps like, one opens')
    await go('#/')
    await touches()
    const card = page.locator('article.fd-post').first(), pic = card.locator('.fd-media .k-media-hit').first()
    await pic.waitFor()
    await page.waitForTimeout(800)
    const b = await pic.boundingBox(), x = b.x + b.width / 2, y = b.y + Math.min(b.height / 2, 200)
    // Sent together: one that waits for the other to be answered comes over 200 ms later on a slow machine, and is no pair.
    const twice = () => Promise.all([page.touchscreen.tap(x, y), page.touchscreen.tap(x, y)])
    const liked = (is) => until(page, (is) => document.querySelector('article.fd-post .fd-like')?.getAttribute('aria-pressed') === String(is), 'two taps do not like', is)
    await twice()
    await liked(true)
    expect(await page.evaluate(() => !location.hash || location.hash === '#/'), 'two taps opened the lap')
    step('two taps on a page that is busy')
    await card.locator('.fd-like').tap()
    await liked(false)
    await page.waitForTimeout(400)
    await page.evaluate(() => { setTimeout(() => { for (const to = performance.now() + 700; performance.now() < to;); }, 60) })
    await twice()
    await liked(true)
    expect(await page.evaluate(() => !location.hash || location.hash === '#/'), 'two taps on a busy page opened the lap')
    step('a picture held')
    await say('touchStart', x, y)
    const sheet = page.locator('dialog[open]')
    await sheet.waitFor()
    await say('touchEnd')
    await page.waitForTimeout(700)
    expect(await sheet.count() === 1 && await page.evaluate(() => !location.hash || location.hash === '#/'), 'let go of, the menu closed or the lap opened')
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    await page.touchscreen.tap(x, y)
    await until(page, () => location.hash.startsWith('#/lap/'), 'one tap does not open the lap')
  } },
  /** Three people, each with a browser of their own (WEB-287): two laps go to a coach as files, and what the coach says of them comes back as one. */
  'three-people': async ({ person, step }) => {
    const [dan, mia, coach] = [await person(), await person(), await person()]
    const named = async ({ page, on }, name) => {
      const who = on('dialog', 'Who is driving?')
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
    await coach.on('textbox', /^Note 1/).fill('Brake later here, both of you')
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
    await on('group', 'Is this the start line?').getByRole('button', { name: 'Yes' }).click()
    await on('textbox', 'Track name').fill('Harbour Loop')
    await on('button', 'Save').click()
    await page.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor({ state: 'attached' })
    await page.evaluate(() => { location.hash = '#/compare/open-2/open-1?p=c6' })
    await on('button', 'Talk over it').first().click()
    await on('button', 'Write').click()
    await on('textbox', 'Your name').fill('Wanda')
    await on('button', 'Continue').click()
    await next(wanda).click()
    await on('textbox', /^Note 1/).fill('I brake too early here')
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
    await mika.on('button', 'Talk over it').first().click()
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
  /** A person's default text of 24 px (WEB-278): no word is cut, and no page scrolls sideways. */
  'big-text': { as: PHONE, walk: async ({ page, ctx, go }) => {
    if (engine !== 'chrome') return 'only Chrome lets a walk set the default size'
    await (await ctx.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 24 } })
    for (const [to, there] of [['#/', 'article'], ['#/compare/s156/s1', '.cs-share'], ['#/track/quillmere', '.bd-podium'], ['#/messages/th-rival', '.ms-bar'], ['#/u/apex_otter', '.pf-stats'], ['#/challenges', '.bd-art']]) {
      await go(to)
      await page.locator(there).first().waitFor()
      await until(page, () => 'big' in document.documentElement.dataset && [...document.styleSheets].some((s) => [...s.cssRules].some((r) => r.selectorText?.startsWith(':root[data-big]'))), `${to}: the rules for large text do not come`)
      await page.waitForTimeout(400)
      const wrong = await page.evaluate(() => {
        const out = [], over = document.documentElement.scrollWidth - innerWidth, words = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT)
        if (over > 0) out.push(`the page scrolls sideways by ${over} px`)
        for (let n; (n = words.nextNode());) {
          const e = n.parentElement
          if (!n.data.trim() || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
          const range = document.createRange(); range.selectNodeContents(n)
          const t = range.getBoundingClientRect()
          if (t.width < 2) continue
          for (let x = e; x; x = x.parentElement) {
            if (x === document.body) { if (t.right > innerWidth + 2 || t.left < -2) out.push(`"${n.data.trim().slice(0, 30)}" lies beyond the edge of the screen`); break }
            const c = getComputedStyle(x), b = x.getBoundingClientRect()
            if (c.position === 'fixed' || b.width < 2 || /auto|scroll/.test(c.overflowX + c.overflowY)) break   // it scrolls, or it is for a screen reader
            if (/hidden|clip/.test(c.overflowX) && (t.right > b.right + 2 || t.left < b.left - 2)) { out.push(`"${n.data.trim().slice(0, 30)}" is cut by ${x.className}`); break }
          }
        }
        return out
      })
      expect(!wrong.length, `${to}: ${wrong.slice(0, 3).join('; ')}`)
    }
  } },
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

const NAMES = Object.keys(WALKS).filter((n) => !only.length || only.some((o) => n.includes(o))).filter((_, i) => i % parts === part - 1)   // --shard 1/2: every other one

// ---- the run ----------------------------------------------------------------------------------------------

const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
async function preview() {
  const port = await freePort(), server = spawn(process.execPath, [join(web, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--outDir', dist], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((ok, no) => { server.stdout.on('data', (d) => String(d).includes(String(port)) && ok()); server.on('exit', (c) => no(new Error(`vite preview exited ${c}: is there a build in ${dist}?`))) })
  return { url: `http://127.0.0.1:${port}/`, server }
}

if (!NAMES.length) { console.error(`no walk is called that: ${Object.keys(WALKS).join(', ')}`); process.exit(2) }
const t0 = Date.now(), s = (ms) => `${(ms / 1000).toFixed(1)} s`
const { url, server } = await preview()
// No name leads anywhere but to this machine: what a page asked of another place would fail, and be seen, and not go out.
const browser = engine === 'chrome'
  ? await chromium.launch({ channel: 'chrome', headless: !show, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--autoplay-policy=no-user-gesture-required', ...(args.includes('--plain') ? ['--disable-gpu', '--disable-software-rasterizer'] : [])] })
  : engine === 'webkit' ? await ownProfiles() : await firefox.launch({ headless: !show })
/** Contexts of WebKit, each with a folder of its own: Playwright's usual ones are private windows, which keep no files (SRV-68). */
async function ownProfiles() {
  let plain   // what another has kept can be given to such a one alone
  const dirs = [], b = {
    newContext: async (o) => {
      if (o?.storageState) return (plain ??= await webkit.launch({ headless: !show })).newContext(o)
      const dir = mkdtempSync(join(tmpdir(), 'pacer-smoke-')), ctx = await webkit.launchPersistentContext(dir, { headless: !show, viewport: { width: 1280, height: 720 }, ...o })
      dirs.push(dir)
      ctx.browser = () => b
      return ctx
    },
    close: async () => { await plain?.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }) },
  }
  return b
}
let bad = 0, asked = 0
const abroad = new Set()

async function run(name) {
  const { walk = WALKS[name], as, pending } = WALKS[name], from = Date.now(), wrong = [], waits = []
  let at = '', page
  const watched = (p) => {
    p.setDefaultTimeout(20_000)
    p.on('pageerror', (e) => (engine === 'webkit' && /^ResizeObserver loop completed/.test(e.message)) || wrong.push(`page error: ${e.message}`))
    // Firefox says this of every file a reload cut off. Said at any other time, the file did not come: that stays a fault.
    // WebKit says its own of the kept pictures (world/poster.ts) a reload cut off (WEB-341).
    let moved = -Infinity
    p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) moved = Date.now() })
    p.on('console', (m) => {
      if (m.type() !== 'error') return
      const said = `console: ${m.text()} (${p.url().split('#')[1] ?? ''})`, now = Date.now()
      // WebKit says so of a <video> let go while it was reading its file (SRV-68). A picture that is missing is a walk's to see.
      if (engine === 'webkit' && /WebKitBlobResource error 1\./.test(said)) return
      const cut = { firefox: /A ServiceWorker intercepted the request/, webkit: /Cache API operation failed: Context is stopped/ }[engine]
      if (!cut?.test(said)) return void wrong.push(said)
      waits.push(new Promise((ok) => setTimeout(() => { if (Math.abs(moved - now) > 1000) wrong.push(said); ok() }, 1000)))
    })
  }
  // A browser of somebody's own: nothing in one is in another.
  const all = [], open = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', acceptDownloads: true, ...as, ...(engine === 'firefox' ? { isMobile: undefined } : {}) })
    if (engine !== 'chrome') await ctx.route((u) => !u.href.startsWith(url) && /^http/.test(u.protocol), (r) => r.abort())
    all.push(ctx)
    ctx.on('page', watched)
    ctx.on('request', (r) => { const u = r.url(); asked++; if (!u.startsWith(url) && !/^(data|blob):/.test(u)) { abroad.add(u); wrong.push(`asked for ${u}`) } })
    await ctx.addInitScript(() => {
      addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`))
      // Where the dialog for a file would open: into the browser's own files, by its name.
      window.showSaveFilePicker = async (o) => { window.__saved = o?.suggestedName ?? 'file'; return (await navigator.storage.getDirectory()).getFileHandle(window.__saved, { create: true }) }
    })
    return ctx
  }
  const ctx = await open(), hands = (page) => ({ page, go: async (to) => { await page.goto(url + to); await page.waitForLoadState('load') }, on: (role, name) => page.getByRole(role, { name, ...(typeof name === 'string' ? { exact: true } : {}) }) })
  try {
    page = await ctx.newPage()
    if (throttle > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle })
    const said = await walk({
      ctx, url, ...hands(page), person: async () => hands(page = await (await open()).newPage()),
      step: (what) => { at = what },
    })
    await Promise.all(waits)
    if (wrong.length) throw new Error([...new Set(wrong)].slice(0, 5).join('\n        '))
    console.log(`ok    ${name}  ${s(Date.now() - from)}${said ? `  ${said}` : ''}`)
  } catch (e) {
    const known = pending
    if (!known) bad++
    // The end of a long log too: cut after "retrying click action", it hid that the button was taken away (SRV-86).
    const lines = String(e.message).replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim() && !/Call log/.test(l)), line = /smoke\.mjs:(\d+)/.exec(e.stack ?? '')?.[1]
    console.log(`${known ? 'later' : 'FAIL '} ${name}  ${s(Date.now() - from)}  ${known ? `(${known}) ` : ''}${at && `[${at}] `}${line ? `line ${line}: ` : ''}${[...lines.slice(0, 7), ...(lines.length > 13 ? ['…'] : []), ...lines.slice(Math.max(7, lines.length - 6))].join('\n        ')}${wrong.length ? `\n        and ${[...new Set(wrong)].slice(0, 3).join('; ')}` : ''}`)
    if (process.env.SMOKE_PICTURES) for (const [i, p] of all.flatMap((c) => c.pages()).filter((p) => p.url() !== 'about:blank').entries()) await p.screenshot({ path: join(process.env.SMOKE_PICTURES, `${name}${i ? `-${i}` : ''}.png`) }).catch(() => {})
  } finally { for (const c of all) await c.close() }
}
const end = async (code) => { await browser.close().catch(() => {}); server.removeAllListeners('exit'); server.kill(); process.exit(code) }
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => void end(130))
const left = [...NAMES]
await Promise.all(Array.from({ length: Math.min(jobs, left.length) }, async () => { for (let n; (n = left.shift());) await run(n) }))
console.log(`${NAMES.length} walks, ${bad ? `${bad} failed` : 'all well'}; ${asked} requests, ${abroad.size} beyond the page's own address; ${s(Date.now() - t0)}`)
await end(bad ? 1 : 0)
