// A pass over the most used pages as somebody meets them who does not see them, does not touch them, or needs large text (SRV-45): `node scripts/phone/access.mjs <url>
// [--as handle]`. Chrome as a phone. Says what is wrong, one line each; figures and suspicions to look at, not a gate.
//   a control without a name · a heading level left out · nothing under a bar or off the side · smaller than a finger ·
//   the Tab key: where it goes against the page's own order · a sheet: the focus in it, and back · live regions: how often they speak in 6 s ·
//   text at 200 %: what is cut or sticks out · less motion: what still moves · words over a film: the contrast of the pixels
import { chromium } from 'playwright'
const args = process.argv.slice(2), i = args.indexOf('--as'), as = i < 0 ? '' : args.splice(i, 2)[1], url = args[0]
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const browser = await chromium.launch({ channel: 'chrome' }), wrong = new Map()
const say = (page, line) => { const k = `${page}: ${line}`; if (!wrong.has(k)) { wrong.set(k, 1); console.log(k) } }
const ctx = await browser.newContext({ ...PHONE, bypassCSP: true })
if (as) await ctx.request.post(`${url}api/more/account/local`, { data: { 0: as }, headers: { Origin: new URL(url).origin } })
const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page)
page.setDefaultTimeout(20_000)
await page.goto(url); await page.waitForTimeout(6000)
const find = (sel) => page.evaluate((s) => document.querySelector(s)?.getAttribute('href'), sel)
const lap = await find('.fd-card a[href^="#/lap/"], a[href^="#/lap/"]') ?? '#/lap/s1', who = await find('.fd-who') ?? '#/me'
await page.goto(`${url}#/compare`); await page.waitForTimeout(3000)
const pair = await page.evaluate(() => [...document.querySelectorAll('main a[href^="#/compare/"]')].map((a) => a.getAttribute('href')).find((h) => h.split('/').length > 3))
await page.goto(`${url}#/messages`); await page.waitForTimeout(2000)
const talk = await find('main a[href^="#/messages/"]')
const PAGES = [['Home', '#/'], ['Watch', '#/watch'], ['Lap', lap], ['Compare', '#/compare'], ...(pair ? [['A comparison', pair]] : []), ['Explore', '#/explore'], ['Me', '#/me'], ['A driver', who], ['Messages', '#/messages'], ...(talk ? [['A talk', talk]] : []), ['Activity', '#/activity'], ['Records', '#/records'], ['Search', '#/search?q=ma'], ['Settings', '#/me?privacy']]

for (const [name, hash] of PAGES) {
  await page.goto(`${url}${hash}`); await page.waitForTimeout(3500)
  // ---- the tree
  const { nodes } = await cdp.send('Accessibility.getFullAXTree')
  // As it is read: the browser lists the tree level by level.
  const by = new Map(nodes.map((n) => [n.nodeId, n])), read = [], walk = (n) => { if (n) { read.push(n); for (const c of n.childIds ?? []) walk(by.get(c)) } }
  walk(nodes[0])
  let level = 0
  for (const n of read) {
    if (n.ignored) continue
    const role = n.role?.value, text = n.name?.value?.trim() ?? '', prop = (p) => n.properties?.find((x) => x.name === p)?.value.value
    if (/^(button|link|checkbox|radio|switch|slider|textbox|searchbox|combobox|tab|img|dialog|menuitem)$/.test(role) && !text) say(name, `${role} without a name (${await what(n)})`)
    if (role === 'heading') { const l = prop('level'); if (l > level + 1) say(name, `heading level ${l} after ${level}: "${text.slice(0, 40)}"`); level = l }
    if (/button|link/.test(role) && text.length > 140) say(name, `a ${role} whose name is ${text.length} long: "${text.slice(0, 60)}…"`)
  }
  // ---- under the bars, off the side, small
  for (const line of await page.evaluate(() => {
    const out = [], bar = document.querySelector('#nav.dock')?.getBoundingClientRect()
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`the page is ${document.documentElement.scrollWidth} wide`)
    scrollTo(0, document.documentElement.scrollHeight)
    for (const e of document.querySelectorAll('main a, main button, main input:not([type=range]), main select, main textarea, #topbar > *')) {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('[inert], [aria-hidden=true]')) continue
      const r = e.getBoundingClientRect(), n = (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 40)
      if (!r.width || r.bottom < 0) continue
      const mid = [r.left + r.width / 2, r.top + r.height / 2]
      if (mid[1] > 0 && mid[1] < innerHeight && mid[0] > 0 && mid[0] < innerWidth) {
        const at = document.elementFromPoint(...mid)
        if (at && at.closest('#nav') && bar) out.push(`"${n}" is under the bar when all is scrolled`)
        // What a finger has: the element, or what it spreads by ::after.
        const has = (dx, dy) => { const q = document.elementFromPoint(mid[0] + dx, mid[1] + dy); return q && (e.contains(q) || q.contains(e) && q.matches('a, button, label')) }
        const w = has(-15, 0) && has(15, 0), h = has(0, -15) && has(0, 15)
        if ((!w || !h) && (r.width < 32 || r.height < 32) && !e.closest('p')) out.push(`"${n}" is under 32 px to a finger (${Math.round(r.width)} × ${Math.round(r.height)})`)
      }
    }
    scrollTo(0, 0)
    return [...new Set(out)].slice(0, 12)
  })) say(name, line)
  // ---- live regions
  const said = await page.evaluate(async () => {
    const LIVE = '[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log], output', n = new Map()
    const mo = new MutationObserver((ms) => { for (const m of ms) { const e = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest(LIVE); if (e && !e.closest('[aria-live=off], [aria-hidden=true]') && e.textContent.trim()) n.set(e, [...(n.get(e) ?? []), e.textContent.trim().slice(0, 50)]) } })
    mo.observe(document.body, { subtree: true, childList: true, characterData: true })
    await new Promise((ok) => setTimeout(ok, 6000)); mo.disconnect()
    return [...n].map(([e, t]) => [e.className || e.id || e.tagName, [...new Set(t)]])
  })
  for (const [e, t] of said) if (t.length > 2) say(name, `a live region (${e}) spoke ${t.length} times in 6 s: ${t.slice(0, 4).join(' | ')}`)
  // ---- the Tab key
  await page.evaluate(() => { scrollTo(0, 0); document.activeElement?.blur() })
  let last = -1, back = 0
  const seen = new Set()
  for (let k = 0; k < 40; k++) {
    await page.keyboard.press('Tab')
    const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const all = [...document.querySelectorAll('*')], r = e.getBoundingClientRect(), s = getComputedStyle(e), n = (e.getAttribute('aria-label') ?? e.textContent ?? e.tagName).trim().slice(0, 40); const at = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); return { i: all.indexOf(e), n, off: r.width * r.height > 0 && (r.bottom < 1 || r.top > innerHeight - 1 || r.right < 1 || r.left > innerWidth - 1), hid: !!at?.closest('#nav, #topbar') && !e.closest('#nav, #topbar'), ring: e.matches('input, textarea') || s.outlineStyle !== 'none' || s.boxShadow !== 'none' || getComputedStyle(e, '::after').outlineStyle !== 'none', tag: e.tagName, cls: String(e.className?.baseVal ?? e.className) } })
    if (!f) break
    if (seen.has(f.i)) break
    seen.add(f.i)
    if (f.i < last) back++
    last = f.i
    if (f.off) say(name, `Tab goes to "${f.n}", which is out of sight (${f.tag}.${f.cls})`)
    if (f.hid) say(name, `Tab goes to "${f.n}", under a bar`)
    if (!f.ring) say(name, `"${f.n}" has no ring when it has the focus (${f.tag}.${f.cls})`)
  }
  if (back > 1) say(name, `Tab goes back up the page ${back} times`)
  // ---- a sheet
  for (const b of (await page.locator('main button[aria-haspopup=dialog]').filter({ visible: true }).all()).slice(0, 3)) {
    const n = await b.evaluate((e) => (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 40)).catch(() => null)
    if (n === null) continue
    await b.focus(); await page.keyboard.press('Enter')
    if (!(await page.locator('dialog[open]').first().waitFor({ timeout: 4000 }).then(() => true, () => false))) { say(name, `"${n}" says it opens a dialog, and opened none`); continue }
    await page.waitForTimeout(700)
    const inside = await page.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')].at(-1); return [d.contains(document.activeElement), !!(d.getAttribute('aria-label') || d.getAttribute('aria-labelledby'))] })
    if (!inside[0]) say(name, `the focus is not in the sheet of "${n}"`)
    if (!inside[1]) say(name, `the sheet of "${n}" has no name`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(700)
    if (await page.locator('dialog[open]').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(500) }
    const home = await b.evaluate((e) => document.activeElement === e || document.activeElement?.tagName + '.' + document.activeElement?.className).catch(() => 'gone')
    if (home !== true) say(name, `after the sheet of "${n}" the focus is on ${home}`)
  }
  // ---- words over a film: the pixels round them
  const words = await page.evaluate(() => [...document.querySelectorAll('.k-media-over *, .w-facts *, .w-acts *, .w-top *, .pf-head *, .ls *')].filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && e.checkVisibility({ opacityProperty: true })).map((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return { x: r.x, y: r.y, w: r.width, h: r.height, c: s.color, big: parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && Number(s.fontWeight) >= 700), sh: s.textShadow !== 'none', n: e.textContent.trim().slice(0, 30) } }).filter((r) => r.w > 6 && r.h > 6 && r.y > 0 && r.y + r.h < innerHeight - 60 && r.x >= 0 && r.x + r.w <= innerWidth).slice(0, 25))
  if (words.length) {
    const tag = await page.addStyleTag({ content: '.k-media-over *, .w-facts *, .w-acts *, .w-top *, .pf-head *, .ls * { color: transparent !important; text-shadow: none !important; transition: none !important; } .k-icon, canvas.w-hud { opacity: 0; }' }).catch((e) => console.log(e.message))
    await page.waitForTimeout(300)
    const png = (await page.screenshot()).toString('base64')
    for (const line of await page.evaluate(async ({ png, words }) => {
      const bin = Uint8Array.from(atob(png), (c) => c.charCodeAt(0)), pic = await createImageBitmap(new Blob([bin], { type: 'image/png' })), k = pic.width / innerWidth, c = new OffscreenCanvas(pic.width, pic.height).getContext('2d')
      c.drawImage(pic, 0, 0)
      const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), L = (r, g, b) => 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b), out = []
      for (const w of words) {
        const m = w.c.match(/[\d.]+/g).map(Number), d = c.getImageData(w.x * k, w.y * k, Math.max(1, w.w * k), Math.max(1, w.h * k)).data, all = []
        for (let i = 0; i < d.length; i += 16) { const a = m[3] ?? 1, bg = L(d[i], d[i + 1], d[i + 2]), fg = L(...[0, 1, 2].map((j) => m[j] * a + d[i + j] * (1 - a))); all.push((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05)) }
        all.sort((a, b) => a - b)
        const low = all[Math.floor(all.length * 0.1)], need = w.big ? 3 : 4.5
        if (low < need) out.push(`"${w.n}" over the film: contrast ${low.toFixed(1)}, not ${need}${w.sh ? ' (with a shadow)' : ''}`)
      }
      return out
    }, { png, words })) say(name, line)
    await tag?.evaluate((e) => e.remove())
  }
}
await ctx.close()

// ---- text at 200 %, and less motion
for (const [kind, opts] of [['200 %', PHONE], ['less motion', { ...PHONE, reducedMotion: 'reduce' }]]) {
  const c = await browser.newContext(opts)
  if (as) await c.request.post(`${url}api/more/account/local`, { data: { 0: as }, headers: { Origin: new URL(url).origin } })
  const p = await c.newPage(), s = await c.newCDPSession(p)
  if (kind === '200 %') await s.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } }).catch((e) => console.log(e.message))
  for (const [name, hash] of PAGES) {
    await p.goto('about:blank'); await p.goto(`${url}${hash}`); await p.waitForTimeout(3500)
    const lines = await p.evaluate((kind) => {
      const out = [], n = (e) => (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 40)
      if (kind === '200 %') {
        if (parseFloat(getComputedStyle(document.documentElement).fontSize) < 30) return ['the text is not large']
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`the page is ${document.documentElement.scrollWidth} wide`)
        for (const e of document.querySelectorAll('main *, #topbar *')) {
          if (![...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) || !e.checkVisibility({ opacityProperty: true })) continue
          const r = e.getBoundingClientRect(), st = getComputedStyle(e)
          if (r.width < 3 || st.clipPath !== 'none' || e.closest('.soc-sr')) continue
          if (e.scrollHeight > e.clientHeight + 6 && /hidden|clip/.test(st.overflowY) && st.webkitLineClamp === 'none') out.push(`cut: "${n(e)}"`)
          let row = false; for (let q = e; q && q !== document.body; q = q.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowX)) row = true
          if (!row && (r.right > innerWidth + 2 || r.left < -2)) out.push(`off the side: "${n(e)}"`)
        }
      } else {
        for (const v of document.querySelectorAll('video')) if (!v.paused) out.push('a video plays by itself')
        for (const a of document.getAnimations()) { const t = a.effect?.getTiming(), e = a.effect?.target; if (a.playState === 'running' && t && (t.iterations === Infinity) && e?.checkVisibility()) out.push(`goes on moving: ${a.animationName ?? 'animation'} on ${e.className}`) }
      }
      return [...new Set(out)].slice(0, 10)
    }, kind)
    for (const l of lines) say(`${name}, ${kind}`, l)
  }
  await c.close()
}
console.log(`${wrong.size} lines`)
await browser.close()
async function what(n) { try { const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: n.backendDOMNodeId }), r = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function(){return this.outerHTML.slice(0,110)}', returnByValue: true }); return r.result.value } catch { return '?' } }
