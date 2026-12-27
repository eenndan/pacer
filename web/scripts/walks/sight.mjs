// Every page as it is read in the sun, and with large letters (SRV-105). Loaded by ../smoke.mjs, which says how to run them.

import { writeFileSync } from 'node:fs'
import { addresses, oneHour } from '../addresses.mjs'
import { engine, expect, PHONE } from '../smoke-kit.mjs'

/** Watch and an open lap are a film with words on it, one screen and nothing under it: `readable` and scripts/phone/access.mjs have those. */
const FILMS = /^#\/(watch|stories|learn)/

/** In the page, whole and with no bar over it: each word that is there, where, in what ink. Which of them lie on each other, and which are cut to less than half. */
const words = () => {
  for (const e of document.querySelectorAll('main *')) if (getComputedStyle(e).position === 'sticky') e.toggleAttribute('data-sticks', true)
  const c = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }), all = [], walk = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT), range = document.createRange(), wrong = [], NAME = 24   // letters: what is longer is a sentence, whose beginning is enough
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
    for (const box of lines) all.push({ e, lines: [box], said, what: what(e), box: [box.x, box.y + scrollY, box.r - box.x, box.b - box.y].map(Math.round), ink: [R, G, B, (A / 255) * alpha], need: px >= 24 || (px >= 18.66 && css.fontWeight >= 700) ? 3 : 4.5 })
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
/** What is wrong is looked at again: what a page still coming in shows for a moment is no fault, and one is there the third time too (a chip was measured before its ground was drawn). */
const look = async (page, r, theme, width, wrong) => {
  let { n, bad } = await once(page, theme, width)
  for (let i = 0; i < 2 && bad.length; i++) { await page.waitForTimeout(700); const more = await once(page, theme, width); bad = bad.filter((w) => more.bad.includes(w)) }
  for (const w of bad) wrong.set(`${r}: ${w}`, [...wrong.get(`${r}: ${w}`) ?? [], `${theme} ${width}`])
  return n
}
const once = async (page, theme, width) => {
  if (page.viewportSize().width !== width) { await page.setViewportSize({ width, height: width < 768 ? 844 : 900 }); await page.waitForTimeout(150) }
  await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
  await page.waitForTimeout(120)
  // A phone draws a page that is too wide smaller: nothing on it is then where it is measured, and this alone is said. Not innerWidth, which grows with the page.
  const wide = await page.evaluate((w) => { const over = document.documentElement.scrollWidth - w, e = over > 1 && [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1 && e.checkVisibility()).at(-1); return over > 1 ? `the page is ${over} px wider than its window${e ? `: ${e.tagName.toLowerCase()}.${e.getAttribute('class')} "${e.textContent.trim().slice(0, 30)}"` : ''}` : '' }, width)
  if (wide) return { n: 0, bad: [wide] }
  // Words and picture are of two moments: what moved in between is measured again, and what never stands still is not (a clock).
  let laid, all, shot
  for (let tries = 0; tries < 4; tries++) {
    if (tries) await page.waitForTimeout(300)
    ;({ wrong: laid, all } = await page.evaluate(words))
    await page.evaluate(() => document.documentElement.toggleAttribute('data-wordless', true))
    shot = (await page.screenshot({ fullPage: true, scale: 'css' })).toString('base64')
    await page.evaluate(() => document.documentElement.removeAttribute('data-wordless'))
    const after = await page.evaluate(words), has = new Set(after.all.map((t) => JSON.stringify(t))), n = all.length
    all = all.filter((t) => has.has(JSON.stringify(t)))
    laid = laid.filter((w) => after.wrong.includes(w))
    if (all.length === n) break
  }
  return { n: all.length, bad: [...new Set([...laid, ...await page.evaluate(faint, { shot, all })])] }
}
/** `of`: the addresses to go to, where they are not the sample's; the clock is let be then, for a server has one too. */
export const everyPage = async ({ page, ctx, go }, standard, looks, as = '', of = null) => {
  if (engine !== 'chrome') return 'only Chrome lets a walk set the default size, and takes a whole page as one picture'
  if (!of) await oneHour(page)
  // Chrome makes the window 4 px wide for a moment to take a whole page: a lap took itself for a phone's, and back, and its comments were still to come in the picture (SRV-99). Of that it is not told.
  await page.addInitScript(() => { const on = MediaQueryList.prototype.addEventListener; MediaQueryList.prototype.addEventListener = function (type, f, ...more) { on.call(this, type, typeof f === 'function' ? (e) => { if (!document.documentElement.hasAttribute('data-wordless')) f(e) } : f, ...more) } })
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const s = new CSSStyleSheet()
    // The bars stand where the window ends, and what sticks goes along: both would lie on a picture of the whole page. A picture is white: a film of snow, a yard in the sun.
    s.replaceSync(`#nav, #topbar, .k-toasts { visibility: hidden !important } main * { transition: none !important; content-visibility: visible !important } [data-sticks] { position: relative !important; inset: auto !important }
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
  const cdp = await ctx.newCDPSession(page), wrong = new Map()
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
const still = { ...PHONE, deviceScaleFactor: 1, reducedMotion: 'reduce' }

export default {
  /** Whole pages, both themes: every word stands out from what is behind it as WCAG 2.2 AA asks (4.5 to 1, large ones 3), over a white picture too; none lies on another; and
   *  of a name that is cut at least half is there: "L.." on a leaderboard is nobody. */
  'every-page-in-the-sun': { as: still, walk: (w) => everyPage(w, 16, [['light', 390], ['dark', 390], ['light', 1440]]) },
  /** As one who has laps: their own row on a board. */
  'every-page-320': { as: { ...still, viewport: { width: 320, height: 640 } }, walk: (w) => everyPage(w, 16, [['light', 320]], '?social-as=apex_otter') },
  'every-page-large': { as: still, walk: (w) => everyPage(w, 32, [['light', 390], ['dark', 768]]) },
}
