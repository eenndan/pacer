// Every page: with the keys, large, read aloud, by a finger, for a long time. Loaded by ../smoke.mjs, which says how to run them.

import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { addresses, oneHour } from '../addresses.mjs'
import { dist, engine, expect, PHONE, rest, until } from '../smoke-kit.mjs'
import { stands } from '../wait-guard.mjs'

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
const SHOWN = 12   // how many faults a walk names

export default {
  'every-route-phone': { as: PHONE, walk: async ({ page, go }) => {
    const wide = []
    let n = 0
    await oneHour(page)
    for await (const r of addresses(page)) {
      n++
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
    return `${n} routes`
  } },
  'every-route-computer': async ({ page, go }) => {
    let n = 0
    await oneHour(page)
    for await (const r of addresses(page)) { n++; await go(r); await page.waitForFunction(() => document.querySelector('main, h1')?.textContent.trim(), null, { timeout: 10_000 }).catch(() => { throw new Error(`${r}: an empty page`) }); await page.waitForTimeout(250) }
    return `${n} routes`
  },
  /** Every page with the keys alone, and as a screen reader has it (SRV-93): what answers a press has a name, no heading leaves a level out, what is pressed is 24 px or
   *  stands clear, and what Tab comes to is in sight, under no bar, and shows it, in a high contrast too, where no shadow is drawn. */
  'every-route-keys': { as: { reducedMotion: 'reduce', forcedColors: 'active' }, walk: async ({ page, ctx, go }) => {
    if (engine !== 'chrome') return 'only Chrome says what a screen reader has'
    const cdp = await ctx.newCDPSession(page), wrong = new Set()
    let stops = 0, n = 0
    await oneHour(page)
    for await (const r of addresses(page)) {
      n++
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
          // Of things of which one is chosen Tab comes to one, and the arrows go on (SRV-105).
          const group = e.matches('[role=radio]') && e.closest('[role=radiogroup]')
          if (group && [...window.__tabbed].some((x) => x !== e && x.matches('[role=radio]') && group.contains(x))) return done(`Tab goes from choice to choice in "${group.ariaLabel}"`)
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
    return `${n} routes, ${stops} stops`
  } },
  /** Keys that are letters can be turned off (WCAG 2.1.4), never take one from somebody who types, and a slider that moves by itself is not read out at each frame (SRV-93). */
  'letters-and-sliders': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go, on }) => {
    await go('#/lap/s1')
    const field = page.getByLabel('Add a comment').first(), has = () => field.evaluate((e) => e === document.activeElement)
    await field.waitFor({ state: 'attached' })   // under the corners in a computer's window: C brings it up (SRV-103)
    await page.waitForTimeout(800)
    await page.keyboard.press('c')
    await page.waitForTimeout(200)
    expect(await has(), 'C does not go to the comment')
    await page.keyboard.type('c m f j k l b n')
    expect((await field.inputValue()) === 'c m f j k l b n' && page.url().endsWith('#/lap/s1'), `of what was typed there is "${await field.inputValue()}"`)
    await go('#/me?privacy')
    await on('checkbox', /^Letter keys/).uncheck()
    await go('#/lap/s1')
    await field.waitFor({ state: 'attached' })
    await page.waitForTimeout(800)
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('c')
    await page.waitForTimeout(200)
    expect(!(await has()), 'C is still a key where letters are turned off')
    await go('#/watch')
    const slider = page.getByRole('slider', { name: 'Position on the lap' }).filter({ visible: true }).first()
    await slider.focus()
    // Read out while it moves: what is said once the lap has stood for a second is at rest, a film that waits too (SRV-94: 0.3 s without news was taken for that).
    const said = await slider.evaluate(async (e) => {
      const from = e.value, end = performance.now() + 2000
      let n = 0, at = performance.now(), was = from
      const moves = () => { if (e.value !== was) { was = e.value; at = performance.now() } }
      new MutationObserver(() => { moves(); if (performance.now() - at < 1000) n++ }).observe(e, { attributeFilter: ['aria-valuetext'] })
      while (performance.now() < end) { moves(); await new Promise((r) => requestAnimationFrame(r)) }
      return { n, moved: e.value !== from }
    })
    expect(!said.n, `the slider is read out ${said.n} times in 2 s, as it moves`)
    const was = await slider.getAttribute('aria-valuetext')
    await page.keyboard.press('PageUp')
    await until(page, (was) => document.activeElement.getAttribute('aria-valuetext') !== was, 'a key on the slider says nothing', was)
    return said.moved ? 'moving' : 'at rest'
  } },
  /** Every page at 400 % (320 by 256) and with a text of 200 % (SRV-93): nothing scrolls sideways, and no word is broken in two for want of room. */
  'every-route-large': { as: PHONE, walk: async ({ page, ctx, go }) => {
    if (engine !== 'chrome') return 'only Chrome lets a walk set the default size'
    // At one hour (scripts/addresses.mjs): of an evening this one has two drivers of long names side by side on Compare (SRV-94).
    await oneHour(page)
    const cdp = await ctx.newCDPSession(page), wrong = [], slow = []
    let n = 0
    for (const [how, size, standard] of [['400 %', { width: 320, height: 256 }, 16], ['text of 200 %', { width: 390, height: 844 }, 32]]) {
      await cdp.send('Page.setFontSizes', { fontSizes: { standard } })
      await page.setViewportSize(size)
      await page.goto('about:blank')
      for await (const r of addresses(page)) {
        n++
        await go(r)
        await page.waitForFunction((big) => document.querySelector('main, h1')?.textContent.trim() && (!big || 'big' in document.documentElement.dataset), standard > 16, { timeout: 10_000 }).catch(() => {})
        // Not its grey placeholders: they have no words, and a page looked at too soon was found well (SRV-94).
        await page.waitForFunction(() => ![...document.querySelectorAll('main :is([aria-busy=true], .k-skel)')].some((e) => e.getBoundingClientRect().top < innerHeight), null, { timeout: 5000 }).catch(() => { slow.push(r) })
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
            // What stands still leaves half of the window to read in: Compare's pictures were higher than all of it, and nothing under them was ever seen (SRV-105).
            const still = [...document.querySelectorAll('body *')].filter((e) => /fixed|sticky/.test(getComputedStyle(e).position) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => [e, e.getBoundingClientRect()]).filter(([e, r]) => r.width > innerWidth / 2 && r.height > 8 && !e.closest('dialog, .toast, [role=status]') && !(getComputedStyle(e).position === 'fixed' && r.height > innerHeight * 0.75) /* the page itself, which scrolls in it: Watch, a conversation */), sum = still.reduce((x, [, r]) => x + Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)), 0)
            if (sum > innerHeight * 0.6) out.push(`${Math.round(sum)} of ${innerHeight} px stand still: ${still.map(([e, r]) => `${e.tagName}.${e.className} ${Math.round(r.height)}`).join(', ')}`)
            return [...new Set(out)]
          })
          if (!bad.length) break
        }
        wrong.push(...bad.map((b) => `${r} at ${how}: ${b}`))
      }
    }
    expect(!wrong.length, `${wrong.length}: ${wrong.slice(0, SHOWN).join('\n        ')}`)
    return `${n / 2} routes, twice${slow.length ? `; still loading after 5 s: ${slow}` : ''}`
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
    await page.waitForTimeout(400)   // nothing is to come: a way back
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
    await page.waitForTimeout(700)   // nothing is to come: a way back
    expect(await page.evaluate(() => location.hash) === '#/club/new' && await name.inputValue() === 'Half a word', 'a finger that slipped took what was written with it')
    step('two taps like, one opens')
    await go('#/')
    await touches()
    const card = page.locator('article.fd-post').first(), pic = card.locator('.fd-media .k-media-hit').first()
    await pic.waitFor()
    await stands(page, () => { const r = document.querySelector('article.fd-post .fd-media .k-media-hit').getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })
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
    await page.waitForTimeout(700)   // nothing is to come: what the finger that lets go would press
    expect(await sheet.count() === 1 && await page.evaluate(() => !location.hash || location.hash === '#/'), 'let go of, the menu closed or the lap opened')
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    await page.touchscreen.tap(x, y)
    await until(page, () => location.hash.startsWith('#/lap/'), 'one tap does not open the lap')
  } },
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
}
