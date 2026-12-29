// Home and Watch: the first film, the puzzle, stories, what the days bring. Loaded by ../smoke.mjs, which says how to run them.

import { join } from 'node:path'
import { demo, expect, PHONE, RECORDING, savedFile, until } from '../smoke-kit.mjs'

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
const PICTURES = 'article canvas, article img, article video'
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

export default {
  /** What comes between the laps a moment after them does not take a card away from under the keyboard (SRV-94): a comparison above the one with the focus put that
   *  787 px down and out of sight, in one page of twenty. Here the comparisons are held back until the focus is there. */
  'home-focus-stays': { as: { viewport: { width: 1440, height: 1300 }, serviceWorkers: 'block' }, walk: async ({ page, ctx, go, step }) => {
   for (const by of ['the keyboard', 'the mouse']) {
    step(by)
    await page.goto('about:blank')
    let release
    const held = new Promise((ok) => { release = ok })
    await ctx.route(/\/assets\/home-[\w-]+\.js/, async (r) => { await held; await r.continue() })
    const there = go('#/')
    there.catch(() => {})
    const card = page.locator('.soc-slot').nth(1), is = await card.getAttribute('data-id')
    if (by === 'the mouse') { const b = await card.locator('.fd-card').boundingBox(); await page.mouse.click(b.x + 5, b.y + 5) }   // no link is there, and nothing scrolls
    else { await card.locator('a[href^="#/u/"]').first().focus(); await page.keyboard.press('Tab') }
    await page.waitForTimeout(400)
    const where = () => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { id: e.closest('.soc-slot')?.dataset.id, y: Math.round(r.y), seen: r.top >= 0 && r.bottom <= innerHeight } }), was = await where()
    expect(was.id === is && (was.seen || by === 'the mouse'), `the focus is not on the second lap to begin with: ${JSON.stringify(was)}`)
    release()
    await there
    await until(page, (id) => { const top = (e) => parseFloat(e.style.top), mine = document.querySelector(`.soc-slot[data-id="${id}"]`); return [...document.querySelectorAll('.soc-slot[data-id^="an-"]')].some((e) => top(e) < top(mine)) }, 'no comparison comes above it', is)
    await page.waitForTimeout(300)
    const now = await where()
    // Who pressed there with the mouse is at the page's top still, and that stays.
    if (by === 'the mouse') expect(await page.evaluate(() => scrollY) === 0, 'the page went down by itself after a click')
    else expect(now.id === is && Math.abs(now.y - was.y) < 3, `the card with the focus went from ${was.y} to ${now.y} px`)
    await ctx.unrouteAll({ behavior: 'ignoreErrors' })
   }
  } },
  'home-picture': async ({ page, go }) => { await go('#/'); return lapPicture(page) },
  // A card is gone, and its film says only then that it plays: the corner's name was hung into nothing ('home-puzzle' in Safari's engine, SRV-94).
  'film-of-a-card-that-is-gone': { as: PHONE, walk: async ({ page, go }) => {
    await page.addInitScript(() => { addEventListener('playing', (e) => { if (!window.told && e.target.closest?.('.k-media')) { e.stopImmediatePropagation(); window.film = e.target } }, true) })
    await go('#/')
    await until(page, () => window.film, 'no film on Home plays', null, 20_000)
    await page.evaluate(() => { location.hash = '#/explore' })
    await until(page, () => !window.film.isConnected, 'the card does not go')
    await page.evaluate(() => { window.told = true; window.film.dispatchEvent(new Event('playing')) })
    await page.waitForTimeout(300)   // an error in it is one of the page's, and seen by the runner
  } },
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
    // In words while there is nothing yet, and then it is the way to the video alone; once the card below is waved away it is a sign, with a sheet of all there is to make (SRV-79).
    // It says first what kind of video it takes: five of five had none, and saw their files (SRV-101).
    const files = async (press) => { await press(); await Promise.all([page.waitForEvent('filechooser'), on('dialog', 'A lap of your own').getByRole('button', { name: 'I have such a file' }).tap()]); await on('dialog', 'A lap of your own').waitFor({ state: 'detached' }) }
    await files(() => page.locator('#topbar').getByRole('button', { name: 'Add video' }).tap())
    step('what Pacer is, after two posts')
    const card = page.getByRole('article', { name: 'What Pacer does' })
    await rowsOfHome(page)
    const at = await card.getAttribute('aria-posinset')
    expect(at === '3', `it is row ${at}`)
    await card.locator('.taste.on').waitFor()   // the list has come to rest under it
    await files(() => card.getByRole('button', { name: 'Add your video' }).click())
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
      // The pictures glide to their places: until they are there, and not for so long (0.4 s was too short on GitHub's machine). A glide that is broken off by the next is no fault.
      await page.evaluate(async () => { await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); await Promise.all([...document.querySelectorAll('.cmp-pic')].flatMap((e) => e.getAnimations()).map((a) => a.finished.catch(() => {}))) })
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
    // Where nothing is drawn the films stand too, until something is again. Chrome stops drawing now and then (awake.mjs), and a film's clock runs on meanwhile: once the page was woken it was
    // past the corner, where the page rightly names nothing, and the walk was red for it (SRV-94). By a timer, which stands itself where it is the page's code that is busy.
    await page.addInitScript(() => {
      let drawn = performance.now()
      const held = new Map(), frame = () => { drawn = performance.now(); for (const [v, rate] of held) v.playbackRate = rate; held.clear(); requestAnimationFrame(frame) }
      requestAnimationFrame(frame)
      setInterval(() => { if (performance.now() - drawn > 500) for (const v of document.querySelectorAll('video')) if (!v.paused && !held.has(v)) { held.set(v, v.playbackRate); v.playbackRate = 0 } }, 100)
    })
    await go('#/watch')
    const seen = [], now = () => page.evaluate(() => { const a = document.querySelector('.w-item:not([inert])'), v = a?.querySelector('video.seen'); return { id: a?.dataset.id, says: a?.querySelector('.w-at')?.textContent ?? '', t: v?.currentTime ?? 0, on: !!v && !v.paused } })
    for (let i = 0; i < 4; i++) {
      step(`lap ${i + 1}`)
      if (i) await page.keyboard.press('ArrowDown')
      await until(page, (ids) => { const a = document.querySelector('.w-item:not([inert])'), v = a?.querySelector('video.seen'); return a && !ids.includes(a.dataset.id) && v && !v.paused && v.currentTime > 0.5 }, 'its film does not play', seen.map((x) => x.id), 100_000)
        // Which kind of standing still it was: the wrong lap, no film, one that is paused, or one with nothing at its place (WEB-350); or a browser that draws no frames any more, for which the page waits. That is Chrome's (SRV-94, taped): tiles asked for just as the painting of those before ends are never painted, and nothing the page does wakes it; the runner does (awake.mjs).
        .catch(async (e) => { throw new Error(`${e.message}; ${await page.evaluate(() => new Promise((ok) => { let n = 0; const f = () => { n++; requestAnimationFrame(f) }; requestAnimationFrame(f); setTimeout(() => ok(n), 1000) }))} frames in a second; ${JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.w-item')].map((a) => ({ id: a.dataset.id, here: !a.inert, films: [...a.querySelectorAll('video')].map((v) => ({ shown: v.className, t: v.currentTime, paused: v.paused, seeking: v.seeking, ready: v.readyState, there: Array.from({ length: v.buffered.length }, (_, i) => [v.buffered.start(i), v.buffered.end(i)]) })) }))))}`) })
      // The film is in sight a moment before its first frame is told of, and where it took over from a drawn lap that was past the corner the name comes with that (SRV-87).
      // From when it draws: a film's clock runs on in a page that gets no frame, until that is woken (awake.mjs), and the name comes with one.
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))))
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
      // Comparisons come after the laps they stand between: they are there once the first is, and all of a stretch the second time through. (Looked for as a card of two, which no
      // longer stands up there, this waited its whole 6 s, ten times a run: SRV-94.)
      for (let i = 0; i < 100 && !document.querySelector('[data-id^="an-"]'); i++) await new Promise((ok) => setTimeout(ok, 60))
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
      // The first so many: whether a card after the last of them is drawn too by the time it is found is chance (SRV-94).
      const were = laps(known), are = laps(await order(p, known))
      expect(are.slice(0, were.length).join() === were.join(), `the restored browser has other days:\n${were}\n${are}`)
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
}
