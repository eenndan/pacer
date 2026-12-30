// Every page as it is read in the sun, and with large letters (SRV-105). Loaded by ../smoke.mjs, which says how to run them.

import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { otherKart } from '../../src/demux/otherKart.ts'
import { addresses, oneHour } from '../addresses.mjs'
import { demo, engine, expect, PHONE, RECORDING, until } from '../smoke-kit.mjs'

/** Watch and an open lap are a film with words on it, one screen and nothing under it: `readable` and scripts/phone/access.mjs have those. */
const FILMS = /^#\/(watch|stories|learn)/

/** In the page, whole and with no bar over it: each word that is there, where, in what ink. Which of them lie on each other, and which are cut to less than half. */
const words = () => {
  for (const e of document.querySelectorAll('main *')) if (getComputedStyle(e).position === 'sticky') e.toggleAttribute('data-sticks', true)
  const down = document.querySelector('dialog[open]') ? 0 : scrollY   // of a sheet the picture is of the window, wherever the page under it stands
  const c = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }), all = [], walk = document.createTreeWalker([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT), range = document.createRange(), wrong = [], NAME = 24   // letters: what is longer is a sentence, whose beginning is enough
  const what = (e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} in .${e.parentElement.getAttribute('class') ?? ''}`
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement
    if (!n.data.trim() || /^[\p{Extended_Pictographic}\ufe0f\u200d\s]+$/u.test(n.data) || e.closest('svg, script, style, :disabled, [aria-disabled=true], [aria-hidden=true]') || !e.checkVisibility({ visibilityProperty: true })) continue
    range.selectNodeContents(n)
    let alpha = 1, l = 0, t = 0, r = innerWidth, b = Infinity, cut = null
    // What a box round it leaves of it: a row that scrolls is no fault.
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p), q = p.getBoundingClientRect()
      alpha *= s.opacity
      if (s.clipPath !== 'none' || q.width < 2) alpha = 0
      if (/hidden|clip|auto|scroll/.test(s.overflowX)) { l = Math.max(l, q.left); r = Math.min(r, q.right - (s.maskImage !== 'none' && p.scrollWidth > p.clientWidth ? 36 : 0)) }   // it fades where it goes on (kit.css)
      if (/hidden|clip|auto|scroll/.test(s.overflowY) && p !== document.body && p !== document.documentElement) { t = Math.max(t, q.top); b = Math.min(b, q.bottom) }
      if (!cut && s.textOverflow === 'ellipsis' && s.overflowX === 'hidden') cut = p
    }
    const lines = [...range.getClientRects()].filter((q) => q.width > 2).map((q) => ({ x: Math.max(q.left, l), y: Math.max(q.top, t), r: Math.min(q.right, r), b: Math.min(q.bottom, b) })).filter((q) => q.r - q.x > 2 && q.b - q.y > 4)
    if (alpha < 0.1 || !lines.length) continue
    const said = n.data.trim().slice(0, 30), css = getComputedStyle(e), px = parseFloat(css.fontSize)
    const whole = range.getBoundingClientRect()
    if (cut && n.data.trim().length <= NAME && cut.textContent.trimStart().startsWith(n.data.trim()) && Math.min(whole.right, cut.getBoundingClientRect().right) - whole.left < whole.width * 0.5) wrong.push(`of "${said}" less than half can be read: ${what(e)}`)
    c.clearRect(0, 0, 1, 1); c.fillStyle = css.color; c.fillRect(0, 0, 1, 1)
    const [R, G, B, A] = c.getImageData(0, 0, 1, 1).data
    for (const box of lines) all.push({ e, lines: [box], said, what: what(e), box: [box.x, box.y + down, box.r - box.x, box.b - box.y].map(Math.round), ink: [R, G, B, (A / 255) * alpha], need: px >= 24 || (px >= 18.66 && css.fontWeight >= 700) ? 3 : 4.5 })
  }
  // On each other: the letters, not the room above and below them in their line.
  const ink = (q) => (q.b - q.y) * 0.2
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (all[i].e === all[j].e) continue
    const on = all[i].lines.some((p) => all[j].lines.some((q) => Math.min(p.r, q.r) - Math.max(p.x, q.x) > 4 && Math.min(p.b - ink(p), q.b - ink(q)) - Math.max(p.y + ink(p), q.y + ink(q)) > 0.05 * Math.min(p.b - p.y, q.b - q.y)))
    if (on) wrong.push(`"${all[i].said}" and "${all[j].said}" lie on each other: ${all[i].what}`)
  }
  return { wrong, all: all.map(({ e, lines, ...t }) => t) }
}
/** In the page: which of them do not stand out from the picture of the page without them. A quarter of a word's ground may be worse: a line that crosses it. */
const faint = async ({ shot, all }) => {
  const im = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true })
  c.drawImage(im, 0, 0)
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), light = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) + 0.05
  return all.flatMap(({ said, what, box, ink: [r, g, b, a], need }) => {
    if (box[0] < 0 || box[1] < 0 || box[0] + box[2] > im.width || box[1] + box[3] > im.height) return []
    const d = c.getImageData(...box).data, at = []
    for (let i = 0; i < d.length; i += 12) { const p = light(d[i], d[i + 1], d[i + 2]), q = light(d[i] * (1 - a) + r * a, d[i + 1] * (1 - a) + g * a, d[i + 2] * (1 - a) + b * a); at.push(Math.max(p, q) / Math.min(p, q)) }
    const has = at.sort((p, q) => p - q)[at.length >> 2]
    return has < need ? [`"${said}" ${has.toFixed(1)} to 1: ${what}`] : []
  })
}
/** In the page: what is come to by keys and says no name. The picture of who sent a review was one, and had the focus right after it was sent. */
const nameless = () => {
  const text = (e) => [...e.childNodes].map((n) => (n.nodeType === 3 ? n.data : n.nodeType !== 1 || n.getAttribute('aria-hidden') === 'true' || !n.checkVisibility() ? '' : n.getAttribute('aria-label') ?? n.getAttribute('alt') ?? n.getAttribute('title') ?? text(n))).join('').trim()
  const byWhat = (e) => (e.matches('a, summary, button:not([role=slider]), [role=button], [role=radio], [role=tab], [role=option], [role=switch], [role^=menuitem]') ? text(e) : '')   // what is in a field or a list to choose from is no name for it
  const of = (e) => e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join('') || [...e.labels ?? []].map((l) => l.textContent).join('') || e.getAttribute('title') || e.getAttribute('placeholder') || byWhat(e)
  return [...document.querySelectorAll('a[href], button, summary, input:not([type=hidden]), textarea, select, [role=button], [role=slider], [tabindex="0"]')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('[aria-hidden=true], [inert]') && !of(e))
    .map((e) => `no name: ${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} in .${e.parentElement.getAttribute('class') ?? ''}`)
}
/** What is wrong is looked at again: what a page still coming in shows for a moment is no fault, and one is there the third time too (a chip was measured before its ground was drawn). */
const look = async (page, r, theme, width, wrong, large) => {
  let { n, bad } = await once(page, theme, width)
  for (let i = 0; i < 2 && bad.length; i++) { await page.waitForTimeout(700); const more = await once(page, theme, width); bad = bad.filter((w) => more.bad.includes(w)) }
  for (const w of bad) wrong.set(`${r}: ${w}`, [...wrong.get(`${r}: ${w}`) ?? [], `${theme} ${width}${large > 16 ? ' large' : ''}`])
  return n
}
/** Drawn as it is to be: two frames on, and what moves has come to its end, but for what never does. Not longer than so many ms: a page that is drawn no more is somebody else's to say (../awake.mjs). For a change of theme:
 *  a fixed tenth of a second for each look was a quarter of the time that these walks took (SRV-94). */
const drawn = (page) => page.evaluate((most) => Promise.race([new Promise((ok) => setTimeout(ok, most)), (async () => {
  for (let i = 0; i < 2; i++) await new Promise((ok) => requestAnimationFrame(ok))
  await Promise.all(document.getAnimations().filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished.catch(() => {})))
})()]), 600)
const once = async (page, theme, width) => {
  if (page.viewportSize().width !== width) { await page.setViewportSize({ width, height: width < 768 ? 844 : 900 }); await page.waitForTimeout(150) }   // what is painted for a new width comes from a worker, or when the page has nothing to do: no frame tells of it
  await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
  await drawn(page)
  // A phone draws a page that is too wide smaller: nothing on it is then where it is measured, and this alone is said. Not innerWidth, which grows with the page.
  const wide = await page.evaluate((w) => { const body = document.querySelector('dialog[open] .k-sheet-body'), out = body ? body.scrollWidth - body.clientWidth : 0; if (out > 1) return `what is in the sheet is ${out} px wider than it`; const over = document.documentElement.scrollWidth - w, e = over > 1 && [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1 && e.checkVisibility()).at(-1); return over > 1 ? `the page is ${over} px wider than its window${e ? `: ${e.tagName.toLowerCase()}.${e.getAttribute('class')} "${e.textContent.trim().slice(0, 30)}"` : ''}` : '' }, width)
  if (wide) return { n: 0, bad: [wide] }
  // Words and picture are of two moments: what moved in between is measured again, and what never stands still is not (a clock).
  let laid, all, shot
  for (let tries = 0; tries < 4; tries++) {
    if (tries) await page.waitForTimeout(300)
    ;({ wrong: laid, all } = await page.evaluate(words))
    await page.evaluate(() => document.documentElement.toggleAttribute('data-wordless', true))
    shot = (await page.screenshot({ fullPage: !await page.evaluate(() => !!document.querySelector('dialog[open]')), scale: 'css' })).toString('base64')
    await page.evaluate(() => document.documentElement.removeAttribute('data-wordless'))
    const after = await page.evaluate(words), has = new Set(after.all.map((t) => JSON.stringify(t))), n = all.length
    all = all.filter((t) => has.has(JSON.stringify(t)))
    laid = laid.filter((w) => after.wrong.includes(w))
    if (all.length === n) break
  }
  return { n: all.length, bad: [...new Set([...await page.evaluate(nameless), ...laid, ...await page.evaluate(faint, { shot, all })])] }
}
const NOT_HERE = 'only Chrome lets a walk set the default size, and takes a whole page as one picture'
/** Before the page is opened: how it is drawn for a look, and the way to its size of letters and its notch. */
const eyes = async (page, ctx) => {
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const s = new CSSStyleSheet()
    // The bars stand where the window ends, and what sticks goes along: both would lie on a picture of the whole page. A picture is white: a film of snow, a yard in the sun.
    s.replaceSync(`:root:not([data-notch]) :is(#nav, #topbar, .k-toasts) { visibility: hidden !important } main *, dialog * { transition: none !important } main * { content-visibility: visible !important } [data-sticks] { position: relative !important; inset: auto !important }
      main .k-media:has(> .k-media-scrim) { background: #fff !important } main .k-media:has(> .k-media-scrim) > :is(img, video, canvas, .k-art) { visibility: hidden !important }
      main :is(.trk-pic, .sh:not(:has(.face))) { background: #fff !important } main :is(.trk-pic, .sh:not(:has(.face))) > :is(img, .k-art) { visibility: hidden !important }
      [data-wordless] :is(*, *::before, *::after) { color: transparent !important; -webkit-text-fill-color: transparent !important }`)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]
  }))
  // A picture of a whole page takes the window's size away for a moment (Chrome's, however it is asked for). A lap's page then laid itself out as a phone's and drew its side anew, and a
  // slow machine took it without its comments, which were there before and after: "Top" had 1.0 to 1. While the words are hidden the page is not told of any width; it has the old one again after.
  await page.addInitScript(() => {
    const held = () => document.documentElement?.hasAttribute('data-wordless'), { addEventListener: on, removeEventListener: off } = MediaQueryList.prototype, all = new WeakMap()
    addEventListener('resize', (e) => { if (held()) e.stopImmediatePropagation() }, true)
    MediaQueryList.prototype.addEventListener = function (type, f, ...o) { if (typeof f !== 'function') return on.call(this, type, f, ...o); const g = all.get(f) ?? function (e) { if (!held()) return f.call(this, e) }; all.set(f, g); return on.call(this, type, g, ...o) }
    MediaQueryList.prototype.removeEventListener = function (type, f, ...o) { return off.call(this, type, all.get(f) ?? f, ...o) }
  })
  return ctx.newCDPSession(page)
}
/** In the page: what of its words, fields and buttons lies under a notch or the home bar and cannot be scrolled out of it. A page scrolls up and down: under the clock and the home bar only
 *  what is fixed is asked for, and of a sheet its end; under a notch at the side everything. */
const under = ([top, right, bottom, left]) => {
  const out = [], W = innerWidth, H = innerHeight
  document.documentElement.toggleAttribute('data-notch', true)
  for (const q of document.querySelectorAll('dialog[open], dialog[open] *')) if (/auto|scroll/.test(getComputedStyle(q).overflowY)) q.scrollTop = q.scrollHeight
  for (const e of document.querySelectorAll('body *')) {
    const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())
    if (e.closest('svg') || !(words || e.matches('a[href], button, input, textarea, select')) || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    let fixed = false, slides = false, hidden = false, from = 0, to = H
    for (let q = e; q && q !== document.body; q = q.parentElement) {
      const s = getComputedStyle(q)
      fixed ||= s.position === 'fixed' || q.matches('dialog[open]')
      hidden ||= s.clipPath !== 'none' || (q.offsetWidth <= 1 && s.overflow === 'hidden')
      const r = q.getBoundingClientRect()
      if (/auto|scroll|hidden|clip/.test(s.overflowY)) { from = Math.max(from, r.top); to = Math.min(to, r.bottom) }
      if (/auto|scroll/.test(s.overflowX) && q.scrollWidth > q.clientWidth + 2) slides = true
    }
    if (slides || hidden) continue
    const range = document.createRange(), icon = !words && e.querySelector('svg')
    range.selectNodeContents(e)
    const b = (icon || (words ? range : e)).getBoundingClientRect()
    if (b.width < 3 || b.height < 3 || b.bottom <= 0 || b.right <= 0 || b.top >= H || b.left >= W || b.bottom < from + 4 || b.top > to - 4) continue   // scrolled away in its box
    const where = fixed && b.top < top - 2 && from < top - 2 ? 'the clock' : fixed && b.bottom > H - bottom + 2 && to > H - bottom + 2 ? 'the home bar' : b.left < left - 2 || b.right > W - right + 2 ? 'the notch' : ''
    if (where) out.push(`under ${where}: ${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} "${(e.textContent.trim() || e.getAttribute('aria-label') || '').slice(0, 24)}"`)
  }
  return [...new Set(out)]
}
/** What stood there as one could not come to a state: said at the end, this walk's last page was taken for it, twice. */
const stood = (page) => Promise.race([page.evaluate(() => {
  const main = document.querySelector('main'), files = performance.getEntriesByType('resource'), out = files.filter((e) => !e.responseEnd).map((e) => e.name.split('/').pop()), cut = (s) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
  return `${location.hash} (${document.readyState}${document.querySelector('dialog[open]') ? `, under "${cut(document.querySelector('dialog[open] h2')?.textContent)}"` : ''}${document.querySelector('[inert]') ? ', a part of it inert' : ''}${main ? (main.checkVisibility() ? '' : ', the page hidden') : ', no page'}${main?.querySelector('[aria-busy=true]') ? ', still loading' : ''}, ${files.length} files${out.length ? `, not here: ${out.slice(0, 4).join(' ')}` : ''}, ${navigator.serviceWorker?.controller ? 'by the worker' : 'by the line'}, ${Math.round(performance.now() / 1000)} s old): "${cut(main?.innerText)}"`
}), new Promise((ok) => setTimeout(ok, 5000, 'nothing: it gave no answer for 5 s'))]).catch((e) => `nothing: ${e.message.split('\n')[0]}`)
/** How each state is looked at: small, with large letters, in both themes; on its side with a notch at both ends, for it may lie either way. */
const WAYS = [[16, 320, 640, null], [32, 390, 844, null], [16, 390, 844, [59, 0, 34, 0]], [16, 844, 390, [0, 59, 21, 59]]]
/** What no address leads to: a sheet, a page that needs a recording or somebody else's post. `states`: [name, how one comes to it, whether it is a phone's alone], done anew for each way; all that is wrong is said at once. */
export const everyState = async ({ page, ctx }, states, ways = WAYS) => {
  if (engine !== 'chrome') return NOT_HERE
  page.setDefaultTimeout(15_000)
  page.setDefaultNavigationTimeout(30_000)
  const cdp = await eyes(page, ctx), wrong = new Map(), said = []
  // What the page and its files said since the last state began.
  page.on('requestfailed', (r) => said.push(`${r.failure()?.errorText} ${r.url().split('/').slice(3).join('/').slice(0, 60)}`))
  page.on('console', (m) => { if (/error|warning/.test(m.type())) said.push(m.text().slice(0, 120)) })
  let n = 0
  for (const [standard, width, height, notch] of ways) {
    const [top, right, bottom, left] = notch ?? [0, 0, 0, 0]
    await cdp.send('Page.setFontSizes', { fontSizes: { standard } })
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, right, rightMax: right, bottom, bottomMax: bottom, left, leftMax: left } })
    await page.setViewportSize({ width, height })
    for (const [name, come, phones] of states) {
      if (phones && width > 767) continue
      await page.goto('about:blank')
      said.length = 0
      // One that cannot be come to any more is a fault like another, and the rest is looked at all the same.
      try { await come() } catch (e) { const w = `${name}: ${e.message.split('\n').filter((l) => /Timeout|waiting for|intercepts/.test(l)).slice(0, 3).join(' ').slice(0, 260) || e.message}`; console.log(`        ${name}, ${width} wide, letters of ${standard}: there stood ${await stood(page)}${said.length ? `; and was said: ${[...new Set(said)].slice(0, 5).join(' · ')}` : ''}`); if (process.env.SMOKE_PICTURES) await page.screenshot({ path: `${process.env.SMOKE_PICTURES}/not-come-to-${name.replace(/\W+/g, '-')}-${width}-${standard}.png`, timeout: 5000 }).catch(() => {}); wrong.set(w, [...wrong.get(w) ?? [], `${width} wide, letters of ${standard}`]); continue }
      await page.waitForFunction((big) => (!big || 'big' in document.documentElement.dataset) && ![...document.querySelectorAll('main :is([aria-busy=true], .k-skel)')].some((e) => e.checkVisibility()), standard > 16, { timeout: 6000 }).catch(() => {})
      await page.waitForTimeout(500)
      // All of a sheet that scrolls, as far as a tall window shows it.
      const sheet = !notch && await page.evaluate(() => !!document.querySelector('dialog[open]'))
      if (sheet) { await page.setViewportSize({ width, height: 2400 }); await page.waitForTimeout(300) }
      if (notch) for (const w of await page.evaluate(under, notch)) wrong.set(`${name}: ${w}`, [...wrong.get(`${name}: ${w}`) ?? [], `${width}x${height}`])
      else for (const theme of ['light', 'dark']) n += await look(page, name, theme, width, wrong, standard)
      if (process.env.SIGHT_SHOTS) await page.screenshot({ path: `${process.env.SIGHT_SHOTS}/${name.replace(/\W+/g, '-')}-${width}-${standard}.png` })
      if (sheet) await page.setViewportSize({ width, height })
    }
  }
  const all = [...wrong].map(([w, t]) => `${w} (${[...new Set(t)].join(', ')})`)
  expect(!all.length, `${all.length}: ${all.slice(0, Number(process.env.SIGHT_MOST ?? 12)).join('\n        ')}`)
  return `${states.length} states, ${n} words`
}
/** `of`: the addresses to go to, where they are not the sample's; the clock is let be then, for a server has one too. */
export const everyPage = async ({ page, ctx, go }, standard, looks, as = '', of = null) => {
  if (engine !== 'chrome') return NOT_HERE
  if (!of) await oneHour(page)
  const cdp = await eyes(page, ctx), wrong = new Map()
  await cdp.send('Page.setFontSizes', { fontSizes: { standard } })
  let n = 0, pages = 0
  await page.goto('about:blank')   // the sheet above comes with a document: one that is there already has none
  await go('#/')
  await page.waitForLoadState('networkidle')   // the sheet for large letters comes after the page (main.ts)
  for await (const r of of ? of(page) : addresses(page)) {
    await go(as + r)
    if (FILMS.test(r)) continue
    // A phone that drew the page before smaller, for it was too wide, draws the next so too.
    if (await page.evaluate(() => innerWidth) > page.viewportSize().width + 1) { await page.goto('about:blank'); await go(as + r) }
    await page.waitForFunction((big) => document.querySelector('main, h1')?.textContent.trim() && (!big || 'big' in document.documentElement.dataset) && ![...document.querySelectorAll('main :is([aria-busy=true], .k-skel)')].some((e) => e.checkVisibility()), standard > 16, { timeout: 6000 }).catch(() => {})
    await page.waitForTimeout(250)
    pages++
    for (const [theme, width] of looks) n += await look(page, r, theme, width, wrong)
    await page.setViewportSize({ width: looks[0][1], height: 844 })
  }
  const all = [...wrong].map(([w, t]) => `${w} (${t.join(', ')})`)
  if (process.env.SIGHT_ALL) writeFileSync(`${process.env.SIGHT_ALL}-${standard}-${looks[0][1]}.txt`, all.join('\n'))
  expect(!all.length, `${all.length}: ${all.slice(0, 12).join('\n        ')}`)
  return `${pages} pages, ${n} words`
}
/** A comparison that `by` posts, and where it is. */
export const postFor = async (page, go, on, by, q) => {
  await go(`?social-as=${by}#/analysis/new?${q}`)
  await page.locator('.an-notes textarea').first().fill('Look how slow you are here.')
  await page.getByLabel('Title').fill('For Saturday')
  await on('button', 'Post').click()
  await page.getByRole('heading', { name: 'For Saturday' }).waitFor()
  return page.evaluate(() => location.hash)
}
/** Two runs of one day, kept, and where their day is. SIGHT_DAY: a folder of runs instead (scripts/faults/make_day.py --set day). */
export const aDay = async (page, go, on) => {
  const own = process.env.SIGHT_DAY, runs = own ? [1, 2, 3, 4].map((n) => [{ name: `GX01900${n}.MP4`, mimeType: 'video/mp4', buffer: readFileSync(`${own}/run${n}/GX019001.MP4`) }]) : [1, 2].map((n) => RECORDING.map((f) => ({ name: basename(f).replace('9001', `900${n}`), mimeType: 'video/mp4', buffer: Buffer.from(otherKart(new Uint8Array(readFileSync(f)), 7200 * (n - 1), 0)) })))
  for (const [i, run] of runs.entries()) {
    await page.goto('about:blank')
    await go('#/analyse')
    await page.locator('input[type=file]').first().setInputFiles(run)
    await on('button', 'Open analysis').waitFor({ timeout: 40_000 })
    await until(page, (k) => localStorage.getItem('pacer.recent') === `${k}`, `run ${i + 1} is not kept`, i + 1)
  }
  return page.getByRole('link', { name: 'Your day so far' }).getAttribute('href', { timeout: 20_000 })
}

/** What a canvas over a film writes: no text of the page, so each `fillText` is kept, where it stood and in what ink; and what stands still
 *  is written once on a canvas of its own, and put on the other for each picture. Before the page is opened. */
const drawnWords = () => {
  const P = CanvasRenderingContext2D.prototype, draw = P.fillText, put = P.drawImage
  P.drawImage = function (of, ...at) {
    if (of.__words && this.canvas.isConnected) for (const [k, w] of of.__words) (this.canvas.__words ??= new Map()).set(`under ${k}`, { ...w, at: performance.now() })
    return put.call(this, of, ...at)
  }
  P.fillText = function (text, x, y, ...most) {
    const c = this.canvas, m = this.getTransform(), is = this.measureText(text), a = m.transformPoint({ x: x - is.actualBoundingBoxLeft, y: y - is.actualBoundingBoxAscent }), b = m.transformPoint({ x: x + is.actualBoundingBoxRight, y: y + is.actualBoundingBoxDescent })
    if (typeof this.fillStyle === 'string') (c.__words ??= new Map()).set(`${Math.round(a.x / 9)} ${Math.round(a.y / 9)}`, { text, box: [a.x, a.y, b.x - a.x, b.y - a.y], ink: this.fillStyle, alpha: this.globalAlpha, px: parseFloat(/([\d.]+)px/.exec(this.font)?.[1]) * m.d, bold: /[789]\d\d|bold/.test(this.font), at: performance.now() })
    return draw.call(this, text, x, y, ...most)
  }
}
/** In the page: those of the last picture that stand over the film. */
const inCanvases = (sel) => [...document.querySelectorAll(sel)].filter((c) => c.__words && c.checkVisibility({ visibilityProperty: true, opacityProperty: true })).flatMap((c) => {
  const r = c.getBoundingClientRect(), k = c.width / r.width, all = [...c.__words.values()].map((w) => ({ ...w, px: w.px / k, box: w.box.map((x) => x / k) })), last = Math.max(...all.map((w) => w.at)), o = new OffscreenCanvas(1, 1).getContext('2d')
  return all.filter((w) => w.at > last - 60 && w.box[2] > 2 && w.box[3] > 2).map((w) => {
    o.clearRect(0, 0, 1, 1); o.fillStyle = w.ink; o.fillRect(0, 0, 1, 1)
    const [R, G, B, A] = o.getImageData(0, 0, 1, 1).data
    return { said: w.text, what: `canvas.${c.className}`, box: [r.x + w.box[0] - 2, r.y + w.box[1] - 2, w.box[2] + 4, w.box[3] + 4].map(Math.round), ink: [R, G, B, (A / 255) * w.alpha], need: w.px >= 24 || (w.px >= 18.66 && w.bold) ? 3 : 4.5 }
  })
})
/** In the page: as `faint`, of a picture with the words on it. Their own ink is in their box: the ground is what is furthest from it, and of a figure two fifths of the box are that. */
const faintDrawn = async ({ shot, all }) => {
  const im = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true })
  c.drawImage(im, 0, 0)
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), light = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) + 0.05
  return all.flatMap(({ said, what, box, ink: [r, g, b, a], need }) => {
    if (box[0] < 0 || box[1] < 0 || box[0] + box[2] > im.width || box[1] + box[3] > im.height) return []
    const d = c.getImageData(...box).data, at = []
    for (let i = 0; i < d.length; i += 4) { const p = light(d[i], d[i + 1], d[i + 2]), q = light(d[i] * (1 - a) + r * a, d[i + 1] * (1 - a) + g * a, d[i + 2] * (1 - a) + b * a); at.push(Math.max(p, q) / Math.min(p, q)) }
    const has = at.sort((p, q) => p - q)[Math.floor(at.length * 0.62)]
    return has < need ? [`"${said}" ${has.toFixed(1)} to 1: ${what}`] : []
  })
}
/** Every picture of a film is white, whatever is written on it. */
const SNOW = `main :is(video, img, .k-art, .w-blur):not(.k-av *, .k-av, .fs-ui *) { filter: brightness(0) invert(1) !important; background: #fff !important } main * { transition: none !important }
  [data-wordless] :is(*, *::before, *::after) { color: transparent !important; -webkit-text-fill-color: transparent !important }`
const still = { ...PHONE, deviceScaleFactor: 1, reducedMotion: 'reduce' }

export default {
  /** Whole pages, both themes: every word stands out from what is behind it as WCAG 2.2 AA asks (4.5 to 1, large ones 3), over a white picture too; none lies on another; and
   *  of a name that is cut at least half is there: "L.." on a leaderboard is nobody. */
  'every-page-in-the-sun': { as: still, walk: (w) => everyPage(w, 16, [['light', 390], ['dark', 390], ['light', 1440]]) },
  /** What is read at a glance, over the film and not over the page: a yard in full sun is white, and the g-meter's figure had 1.5 to 1 there (SRV-105). All that lies on a film, in the page's words or a canvas's. */
  'films-in-the-sun': { as: still, walk: async (w) => {
    const { page, go, on, step } = w
    if (engine !== 'chrome') return NOT_HERE
    await page.addInitScript(drawnWords)
    await page.addInitScript((css) => addEventListener('DOMContentLoaded', () => { const s = new CSSStyleSheet(); s.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s] }), SNOW)
    const wrong = []
    let n = 0
    /** `box`: the film with all that is on it; `figures`: the canvases on it that write. */
    const look = async (what, box, figures) => {
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
        await drawn(page)
        const { all, wrong: laid } = await page.evaluate(words), at = await page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom] }, box), down = await page.evaluate(() => scrollY), figured = figures ? await page.evaluate(inCanvases, figures) : []
        const shot = (await page.screenshot({ scale: 'css' })).toString('base64')
        await page.evaluate(() => document.documentElement.toggleAttribute('data-wordless', true))
        const bare = (await page.screenshot({ scale: 'css' })).toString('base64')
        await page.evaluate(() => document.documentElement.removeAttribute('data-wordless'))
        const on = all.map((x) => ({ ...x, box: [x.box[0], x.box[1] - down, x.box[2], x.box[3]] })).filter(({ box: b }) => b[0] >= at[0] && b[1] >= at[1] && b[0] + b[2] <= at[2] && b[1] + b[3] <= at[3])
        expect(on.length + figured.length && (!figures || figured.length), `${what}: nothing is written on the film`)
        n += on.length + figured.length
        for (const x of new Set([...laid.filter((l) => box.startsWith('.w-') && /lie on each other/.test(l)) /* Watch is all film; beside a recording another part of the page may still come in */, ...await page.evaluate(faint, { shot: bare, all: on }), ...await page.evaluate(faintDrawn, { shot, all: figured })])) wrong.push(`${what}, ${theme}: ${x}`)
      }
    }
    for (const [width, height] of [[390, 844], [320, 640], [844, 390], [1024, 768], [1440, 900]]) {
      step(`${width} wide`)
      await page.setViewportSize({ width, height })
      await page.goto('about:blank')
      await go('?social-as=apex_otter#/watch')
      await until(page, () => document.querySelector('.w-hud')?.__words?.size > 8 && document.querySelector('.w-name'), 'nothing is driven in Watch')
      await look(`Watch, ${width} wide`, '.w-stage', '.w-hud')
      for (let i = 0; i < 9 && !(await page.evaluate(() => !!document.querySelector('.w-item:not([inert]) .w-duo')?.__words?.size)); i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(900) }
      await until(page, () => document.querySelector('.w-item:not([inert]) .w-duo')?.__words?.size > 8, 'no two laps in Watch')
      expect(await page.locator('.w-item:not([inert]) .w-stage.films').count() || await page.locator('.w-item:not([inert]).films, .w-item:not([inert]) .films').count(), 'the two laps are drawn without their films')
      await look(`two laps in Watch, ${width} wide`, '.w-item:not([inert])', '.w-item:not([inert]) .w-duo')
      await go('?social-as=apex_otter#/lap/s1')
      await page.locator('.ls-foot .k-time').waitFor()
      await look(`a lap, ${width} wide`, '.ls')
    }
    step('the g-meter')
    await page.goto('about:blank')
    await demo(w)
    // The film is put up three times as the page opens, with a g-meter each, and once there is none between: the one that is there has to have been drawn, and to stand where it is for half a second.
    await until(page, () => {
      const c = document.querySelector('.fs-dial'), r = c?.getBoundingClientRect(), at = c?.__words?.size && document.querySelector('.fs-read')?.checkVisibility() ? `${r.x} ${r.y} ${r.width}` : '', was = window.__dial
      if (!at || was?.c !== c || was.at !== at) window.__dial = at ? { c, at, since: performance.now() } : null
      return !!at && performance.now() - window.__dial.since > 500
    }, 'no g-meter over the film')
    await look('a recording', '.player-pic', '.fs-dial')
    expect(!wrong.length, `${wrong.length}: ${wrong.slice(0, 12).join('\n        ')}`)
    return `${n} words`
  } },
  /** As one who has laps: their own row on a board. */
  'every-page-320': { as: { ...still, viewport: { width: 320, height: 640 } }, walk: (w) => everyPage(w, 16, [['light', 320]], '?social-as=apex_otter') },
  /** What came in with SRV-101, 103 and 104, and is behind no link of the sample. */
  'new-states-in-the-sun': { as: still, walk: async ({ page, ctx, go, on }) => {
    if (engine === 'chrome') await oneHour(page)
    const sent = await postFor(page, go, on, 'mika_marrow', 'a=s1&b=s156&atM=174&toM=232&standsM=200'), day = await aDay(page, go, on), short = async () => { await go(`?social-as=apex_otter${sent}`); await page.locator('.an-got h1').waitFor() }
    return everyState({ page, ctx }, [
      ['a comparison one was sent', short, true],
      // One of the two comes a moment after the words: asked at once, a slow machine had neither, and nothing was pressed.
      ['...kept, and asked', async () => { await short(); await on('button', /^Keep C2/).or(on('link', /^C2 is kept/)).waitFor(); if (await on('button', /^Keep C2/).count()) await on('button', /^Keep C2/).click(); await on('link', /^C2 is kept/).waitFor(); await page.getByLabel('Ask Mika about C2').fill('Before the kerb?') }, true],
      ['my day', async () => { await go(day); await page.locator('.md-runs').waitFor() }],
      ['the library', async () => { await go('#/library'); await page.locator('.lib-grid .lib-under b').nth(1).waitFor() }],
      ['what was open last', async () => { await go('#/analyse'); await page.locator('.recent-open .r-best').nth(1).waitFor() }],
      ['...with one left out', async () => { await go(day); await on('button', /Say who drove/).click(); await on('button', /^Not mine: the run at/).first().click(); await on('button', /put back$/).waitFor() }],
      ['what shows in Activity', async () => { await go('?social-as=apex_otter#/activity'); await on('button', 'What shows in Activity').click(); await on('switch', /Racing/).waitFor() }],
      ['a club', async () => { await go('?social-as=apex_otter#/club/c-six-speed'); await page.locator('.cb-res .bd-go').first().waitFor() }],
      ['its ranking', async () => { await go('?social-as=apex_otter#/club/c-six-speed?tab=ranking'); await page.locator('.soc-club-board .bd-go').first().waitFor() }],
      ['a running duel', async () => { await go('?social-as=apex_otter#/duels'); await on('radio', /^Running/).click(); await page.locator('main a[href^="#/duel/"]').first().click(); await page.getByRole('group', { name: 'Corner by corner' }).getByRole('button').first().click() }],
    ])
  } },
  /** And the rest of it: in one walk they were 16 states, and GitHub's machine was four minutes at them. */
  'more-states-in-the-sun': { as: still, walk: async ({ page, ctx, go, on }) => {
    if (engine === 'chrome') await oneHour(page)
    return everyState({ page, ctx }, [
      ['a review', async () => { await go('?social-as=apex_otter#/review/rq-s8'); await on('group', /compared$/).waitFor() }],
      ['a review being written', async () => {
        await go('?social-as=apex_otter#/review/rq-s8')
        await on('group', /compared$/).waitFor()
        const { width, height } = page.viewportSize()
        if (width > height) await on('button', 'Leave full screen').click()   // on its side the films fill a phone
        const note = page.getByRole('textbox', { name: /^Note at/ }), notes = on('button', /^Take the note out/)
        // What was kept from the look before comes a moment after the page, and in place of what is written by then.
        for (let i = 0; i < 9 && !await note.inputValue(); i++) { await note.fill('Brake later'); await page.waitForTimeout(400) }
        const had = await notes.count()
        await on('button', /^Add note/).click()
        await notes.nth(had).waitFor()
      }],
      ['...and sent', async () => { await go('?social-as=chicane_moth#/review/rq-s9'); await on('button', /^(Send review|Delete your review)/).last().waitFor(); if (!await on('button', 'Delete your review').count()) { await page.getByRole('textbox', { name: /^Note at/ }).fill('Brake later'); await page.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio').first().click(); await on('button', /^Send review/).click() } await on('button', 'Delete your review').waitFor() }],
      ['whom a lap can be shown to', async () => { await go('?social-as=apex_otter#/me?privacy'); await page.locator('main h2').first().waitFor() }],
      ['a corner of a lap that goes round', async () => { await go('?social-as=apex_otter#/lap/s156'); await page.locator('#corners .dr-go').first().click(); await page.locator('#corners .dr-fig').first().waitFor() }],
      ['my own page', async () => { await go('?social-as=apex_otter#/me'); await page.locator('.myt li').first().waitFor() }],
      ['...its laps', async () => { await go('?social-as=apex_otter#/me?laps'); await page.locator('.pt.told').first().waitFor() }],
      ['the season', async () => { await go('?social-as=apex_otter#/me?progress'); await page.locator('main h2').first().waitFor() }],
    ])
  } },
  'every-page-large': { as: still, walk: (w) => everyPage(w, 32, [['light', 390], ['dark', 768]]) },
}
