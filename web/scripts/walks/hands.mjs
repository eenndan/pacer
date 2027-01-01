// Hands (SRV-105): cold ones in gloves, one thumb, one that trembles. What is pressed is large enough for it, and with less movement asked for nothing moves by itself. Loaded by ../smoke.mjs, which says how to run them.
import { writeFileSync } from 'node:fs'
import { addresses, oneHour } from '../addresses.mjs'
import { FEW, third } from './large.mjs'
import { demo, engine, expect, PHONE, until } from '../smoke-kit.mjs'

/** In the page: what a finger has of each control, across and down through its middle, px: the control itself, what it spreads (::after), its label. Not the words of a sentence that are a link. */
export const small = (most) => {
  const out = new Map(), top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document, own = (e, q) => !!q && (e.contains(q) || [...e.labels ?? []].some((l) => l.contains(q)))
  for (const e of top.querySelectorAll('a[href], button, summary, input:not([type=hidden]), select, textarea, [role=button], [role=slider], [role=tab], [role=radio], [role=switch]')) {
    if (e.matches(':disabled, [aria-disabled=true]') || e.closest('[inert], [aria-hidden=true]') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    if (getComputedStyle(e).display === 'inline' && e.parentElement.closest('p, li, dd, span') && [...e.parentElement.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue
    e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
    if (r.width < 2 || r.height < 2 || x < 0 || x > innerWidth || !own(e, document.elementFromPoint(x, y))) continue
    const far = (dx, dy) => { let n = 0; while (n < most && own(e, document.elementFromPoint(x + dx * (n + 1), y + dy * (n + 1)))) n++; return n }, edge = (v, end) => (v < 1 || v > end - 1 ? most : 0)
    const l = far(-1, 0), w = Math.min(most, l + edge(x - l - 1, innerWidth)) + Math.min(most, far(1, 0)) + 1, h = Math.min(most, far(0, -1)) + Math.min(most, far(0, 1)) + 1
    if (w >= most * 2 - 1 && h >= most * 2 - 1) continue
    const k = `${e.tagName.toLowerCase()}.${(e.getAttribute('class') ?? '').trim() || `(in ${e.parentElement.getAttribute('class')})`}`
    const is = out.get(k); if (!is || w * h < is[0] * is[1]) out.set(k, [w, h, (e.ariaLabel ?? e.textContent).trim().slice(0, 28), (is?.[3] ?? 0) + 1]); else is[3]++
  }
  return [...out]
}
/** Less than that through its middle, and why it is right. */
const FINE = [
  ['bd-go bd-name', 'the whole place on the podium is pressed, but for the picture over its name'],
  ['(in w-driver)', 'its lower part is "Follow", of 44 px itself; the name below leads to the same page'],
  ['(in fd-caption', '"more", a word at the end of a line'],
  ['a.soc-link', 'words in a line of a table, each line as high as the next allows'],
]
const NOT = /^(Delete|Remove everything|Sign out|Choose a folder|Choose|Add (your )?video|Open a (friend's )?file|Record|Play|Pause|Mute|Sound|Follow|Like|Save this)/
/** Said and not red where a film is drawn too slowly to tell; on GitHub, where it is drawn, red. */
const DRAWS = (what) => `NOT LOOKED AT: ${what}. This machine draws no film in time`
export default {
  /** Each thing that is dragged, pinched or held, by single presses of a finger. */
  'every-drag-by-presses': { as: { ...PHONE, reducedMotion: 'reduce' }, walk: async (w) => {
    const { page, go, on, step } = w
    step('the map: nearer and wider')
    await demo(w)
    await on('tab', 'Track').tap()
    await until(page, () => document.querySelector('.slot-map > canvas')?.__map?.comet, 'the map has no hands')
    const scale = () => page.evaluate(() => document.querySelector('.slot-map > canvas').__map.k), whole = await scale()
    await on('button', 'Zoom in on the map').tap()
    await until(page, (k) => document.querySelector('.slot-map > canvas').__map.k > k * 1.3, 'the map comes no nearer', whole)
    await on('button', 'Zoom out on the map').tap()
    await until(page, (k) => Math.abs(document.querySelector('.slot-map > canvas').__map.k / k - 1) < 0.01, 'the map does not go back', whole)
    step('the start line')
    await on('button', 'Edit track').tap()
    const line = () => page.evaluate(() => document.querySelector('.slot-map > canvas').__map.session.track.line.join()), end = on('button', 'Start/finish line, end 2'), was = await line()
    await end.waitFor()
    const b = await end.boundingBox(), cdp = engine === 'chrome' ? await page.context().newCDPSession(page) : null, x = b.x + b.width / 2, y = b.y + b.height / 2
    if (cdp) {
      // A thumb that trembles: down, three pixels off, up.
      for (const [type, d] of [['touchStart', 0], ['touchMove', 3], ['touchMove', 1], ['touchEnd']]) await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d === undefined ? [] : [{ x: x + d, y: y + d }] })
      await page.waitForTimeout(300)   // nothing is to come: a line that has moved
      expect(await line() === was, 'a press that trembled has moved the start line')
    } else await end.tap()
    const pad = page.getByRole('group', { name: 'Move end 2 of the start line by a metre' })
    await pad.getByRole('button', { name: 'Right' }).tap()
    await until(page, (was) => document.querySelector('.slot-map > canvas').__map.session.track.line.join() !== was, 'the arrow does not move the end of the line', was)
    const by = (await line()).split(',').map((v, i) => v - was.split(',')[i])
    expect(Math.abs(by[2] - 1) < 1e-6 && !by[0] && !by[1] && !by[3], `one press moved it by ${by}`)
    await on('button', 'Undo').tap()
    await until(page, (was) => document.querySelector('.slot-map > canvas').__map.session.track.line.join() === was, 'it cannot be taken back', was)
    step('two pictures over each other: the other one')
    await go('?social-as=apex_otter#/compare/s156/s1')
    await page.locator('.cmp-stage').waitFor()
    await page.keyboard.press('Shift+Digit4')
    const over = on('button', /^Hold for/), shown = () => page.evaluate(() => document.querySelector('.cmp-stage').dataset.blink === '1')
    await over.tap()
    await until(page, () => document.querySelector('.cmp-stage').dataset.blink === '1', 'a press does not show the other picture')
    await page.waitForTimeout(600)   // nothing is to come: it stays
    expect(await shown(), 'it goes as the finger does')
    await over.tap()
    await until(page, () => document.querySelector('.cmp-stage').dataset.blink !== '1', 'a second press does not put it back')
    step('an arrow, by where it begins and where it points')
    await page.keyboard.press('Shift+Digit2')
    await on('button', /^View and options/).tap()
    await on('button', 'Draw on the picture').tap()
    await on('button', 'Arrow').tap()
    const glass = page.locator('.cmp-glass').first(), g = await glass.boundingBox()
    await page.touchscreen.tap(g.x + g.width * 0.3, g.y + g.height * 0.3)
    expect(await on('button', 'Undo').isDisabled(), 'one press is an arrow already')
    await page.touchscreen.tap(g.x + g.width * 0.6, g.y + g.height * 0.6)
    await until(page, () => !document.querySelector('.cmp-draw [aria-label=Undo]').disabled, 'two presses make no arrow')
    step('what is on or off, by a hand that presses twice')
    await go('?social-as=apex_otter#/lap/s156')
    const like = page.locator('main button[aria-pressed]').filter({ visible: true }).first(), l = await like.boundingBox()
    // On a slow machine the two come further apart than a hand's do: then once more.
    await page.evaluate(() => { window.__taps = []; addEventListener('pointerup', (e) => window.__taps.push(e.timeStamp), true) })
    let near = false
    for (let k = 0; k < 12 && !near; k++) {
      const is = await like.getAttribute('aria-pressed')
      await Promise.all([0, 1].map(() => page.touchscreen.tap(l.x + l.width / 2, l.y + l.height / 2)))
      await page.waitForTimeout(400)   // nothing is to come: it goes back by itself
      near = await page.evaluate(() => { const [a, b] = window.__taps.slice(-2); return b - a < 250 })
      if (near) expect(await like.getAttribute('aria-pressed') !== is, 'the second touch of one press took back the first')
    }
    expect(near, 'two touches never came within a quarter of a second')
    step('the ends of a clip')
    await go('?social-as=apex_otter#/analysis/an-s171-s4')
    const starts = page.getByRole('group', { name: 'Starts' })
    try { await on('button', /Save a clip/).first().tap({ timeout: 60_000 }); await starts.waitFor({ timeout: 60_000 }) } catch (e) { if (process.env.GITHUB_ACTIONS) throw e; return DRAWS('the ends of a clip') }
    const at = () => starts.locator('b').innerText(), from = await at()
    await starts.getByRole('button', { name: 'Starts later' }).tap()
    await until(page, (from) => document.querySelector('.strip-by b').textContent !== from, 'the start of the clip stays', from)
    expect(Math.abs(parseFloat(await at()) - parseFloat(from) - 0.5) < 0.11, `from ${from} to ${await at()}`)
  } },
  /** What was typed in a sheet, and a finger that slipped beside it: the sheet stays, or has it when it is opened again. */
  'typed-and-slipped': { as: { ...PHONE, reducedMotion: 'reduce' }, walk: async ({ page, go }) => {
    await oneHour(page)
    const seen = new Set(), wrong = new Set(), kept = []
    /** Presses the first of a kind that was not pressed yet, or the first of the kind `only`; in the sheet on top its rows, on the page its buttons. */
    const press = (inside, only) => page.evaluate(([seen, not, inside, only]) => {
      const d = [...document.querySelectorAll('dialog[open]')].at(-1)
      for (const e of inside ? d?.querySelectorAll('button.k-row, [role=menuitem], button.k-btn:not([type=submit])') ?? [] : document.querySelectorAll('main button:not(:disabled, [role=radio], [role=tab], [aria-pressed], [aria-expanded=true])')) {
        const n = (e.ariaLabel ?? e.textContent).trim(), k = `${inside ? `${d.ariaLabel?.split(/[\s,:]/)[0]} > ` : ''}${e.className} ${n.split(/[\s,:]/).slice(0, inside ? 2 : 1).join(' ').replace(/\d+/g, '#')}`
        if ((only ? k !== only : seen.includes(k)) || new RegExp(not).test(n) || e.matches(':disabled') || !e.checkVisibility({ visibilityProperty: true }) || e.closest('[inert]')) continue
        e.click()
        return [k, n.slice(0, 40)]
      }
      return null
    }, [[...seen], `${NOT.source}|^(Block|Leave|Report|Mute|Copy|Share|Send|Hide|Unfollow|Take|Close|Cancel|Post|Reset|Make|Who sees)`, inside, only])
    const comes = async (ms = 700) => { const is = await page.waitForFunction(() => document.querySelector('dialog[open]'), null, { timeout: ms, polling: 'raf' }).then(() => true, () => false); if (is) await page.waitForTimeout(400); return is }   // nothing is to come: a sheet that has a field has it by then
    const field = () => page.evaluate(() => { const f = [...[...document.querySelectorAll('dialog[open]')].at(-1)?.querySelectorAll('textarea, input:not([type]), input[type=text]') ?? []].find((e) => e.checkVisibility() && !e.readOnly && !e.disabled && !e.closest('[role=search]') && !/search|find/i.test(`${e.placeholder} ${e.ariaLabel}`)); if (!f) return null; f.focus(); return f.value })
    const there = () => page.evaluate(() => [...document.querySelectorAll('dialog[open] :is(textarea, input)')].some((e) => e.value.includes('Zebra'))).catch(() => null)
    let nth = 0
    for await (const r of addresses(page)) {
      // On a pull request a third of the pages, as large.mjs has it.
      if (FEW && nth++ % 3 !== Number(third)) { await go(`?social-as=apex_otter${r}`); continue }
      const fresh = async () => { await page.goto('about:blank').catch(() => page.waitForTimeout(500).then(() => page.goto('about:blank'))); await go(`?social-as=apex_otter${r}`); await page.waitForFunction(() => document.querySelector('main h1, main h2') && !document.querySelector('main [aria-busy=true]'), null, { timeout: 4000 }).catch(() => {}) }
      const here = () => page.evaluate((r) => location.hash === r && !document.querySelector('dialog[open]'), r).catch(() => false)
      /** `way`: the kinds pressed to come to the sheet that is open. */
      const slip = async (name, way) => {
        await page.keyboard.type('Zebra')
        for (let i = 0; i < 2; i++) await page.touchscreen.tap(195, 6)   // a hand that slips may do so twice
        await page.waitForTimeout(500)   // nothing is to come: a sheet that shuts takes 190 ms
        const is = await there()
        if (is) return void kept.push(name)
        if (is === null || !await here()) await fresh()
        // It was there a moment ago, so it is waited for: a slow machine had neither the button nor the sheet within 0.7 s (batch 75).
        const again = async (inside, k) => { for (let i = 0; i < 40; i++) { if (await press(inside, k).catch(() => null)) return true; await page.waitForTimeout(100) } return false }
        for (const [i, k] of way.entries()) if (!await again(!!i, k) || !await comes(5000)) return void wrong.add(`${r}, "${name}": it is gone, and cannot be opened again`)
        if ((await field())?.includes('Zebra')) kept.push(name); else wrong.add(`${r}, "${name}"`)
      }
      await fresh()
      for (let turn = 0; turn < 60; turn++) {
        // The one before led on to a page of its own, and that came only now.
        const name = await press().catch(async () => { await fresh(); return press() })
        if (!name) break
        seen.add(name[0])
        if (await comes()) {
          if (await field().catch(() => null) !== null) await slip(name[1], [name[0]])
          // What a menu leads to.
          else for (let row = 0; row < 12; row++) {
            const next = await press(true).catch(() => null)
            if (!next) break
            seen.add(next[0])
            await page.waitForTimeout(300)   // nothing is to come: the menu goes before what it leads to
            if (await comes() && await field().catch(() => null) !== null) await slip(`${name[1]} > ${next[1]}`, [name[0], next[0]])
            await fresh()
            if (!await press(false, name[0]).catch(() => null) || !await comes()) break
          }
        }
        if (!await here()) await fresh()
      }
    }
    expect(!wrong.size, `${wrong.size} lose what was typed: ${[...wrong].join('\n        ')}; kept: ${kept.join(', ')}`)
    expect(kept.length > (FEW ? 0 : 6), `only ${kept.length} with a field: ${kept}`)
    return `${kept.length} sheets keep what was typed: ${kept.join(', ')}`
  } },
  'every-press-by-a-thumb': { as: { ...PHONE, reducedMotion: 'reduce' }, walk: async ({ page, go }) => {
    await oneHour(page)
    const all = new Map()
    for await (const r of addresses(page)) {
      await go(`?social-as=apex_otter${r}`)
      await page.waitForFunction(() => document.querySelector('main h1, main h2') && !document.querySelector('main [aria-busy=true]'), null, { timeout: 4000 }).catch(() => {})
      await page.evaluate(() => document.querySelectorAll('.k-toasts').forEach((e) => e.style.setProperty('display', 'none', 'important')))   // news lies over what is under it, and goes
      let found = await page.evaluate(small, 22)
      // What a page still coming in shifts under the finger is no fault: it has to be so twice.
      if (found.length) { await page.waitForTimeout(500)   // nothing is to come: a page that has come in stands
        const again = new Map(await page.evaluate(small, 22)); found = found.filter(([k]) => again.has(k)).map(([k, v]) => [k, [Math.max(v[0], again.get(k)[0]), Math.max(v[1], again.get(k)[1]), v[2], v[3]]]) }
      for (const [k, v] of found) { const is = all.get(k); all.set(k, is ? [Math.min(is[0], v[0]), Math.min(is[1], v[1]), is[2], is[3] + v[3], is[4]] : [...v, r]) }
      await page.evaluate(() => scrollTo(0, 0))
    }
    for (const k of all.keys()) if (FINE.some(([is]) => k.includes(is)) || (all.get(k)[0] >= 40 && all.get(k)[1] >= 40)) all.delete(k)   // 40: a row that scrolls cuts off two of 44 at each side
    const list = [...all].sort((a, b) => a[1][0] * a[1][1] - b[1][0] * b[1][1]).map(([k, v]) => `${v[0]}x${v[1]} ${k} "${v[2]}" ×${v[3]} ${v[4]}`)
    if (process.env.HANDS) writeFileSync(process.env.HANDS, list.join('\n'))
    expect(!list.length, `${list.length}: ${list.slice(0, 12).join('\n        ')}`)
  } },
  'nothing-moves-by-itself': { as: { ...PHONE, deviceScaleFactor: 1, reducedMotion: 'reduce' }, walk: async ({ page, go }) => {
    if (engine !== 'chrome') return 'asked of Chrome alone'
    const wrong = []
    let n = 0, blind = false
    const pages = async function* () { yield '#/watch'; yield* addresses(page) }
    for await (const r of pages()) {
      // The first with all that moves: so it is known that this sees it.
      await page.emulateMedia({ reducedMotion: n ? 'reduce' : 'no-preference' })
      if (n === 1) await page.goto('about:blank')
      await go(`?social-as=apex_otter${r}`)
      await page.waitForFunction(() => document.querySelector('main h1, main h2') && !document.querySelector('main [aria-busy=true]'), null, { timeout: 4000 }).catch(() => {})
      await page.waitForTimeout(1200)   // nothing is to come: what comes in has come
      // A machine that draws slowly has not begun by then.
      if (!n) for (const end = Date.now() + 40_000; Date.now() < end && !await page.evaluate(() => [...document.querySelectorAll('video')].some((v) => v.currentTime > 0.5 && !v.paused)); ) await page.waitForTimeout(500)
      const moved = []
      // Three times running: a message that comes and goes is no movement.
      for (let i = 0; i < 3 && moved.every(Boolean); i++) {
        const a = (await page.screenshot()).toString('base64'); await page.waitForTimeout(700); const b = (await page.screenshot()).toString('base64')
        moved.push(await page.evaluate(async ([a, b]) => { const d = await Promise.all([a, b].map(async (s) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height) })); let k = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; const W = d[0].width; for (let i = 0; i < d[0].data.length; i += 4) if (Math.abs(d[0].data[i] - d[1].data[i]) + Math.abs(d[0].data[i + 1] - d[1].data[i + 1]) + Math.abs(d[0].data[i + 2] - d[1].data[i + 2]) > 40) { k++; const p = i / 4, x = p % W, y = (p / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) } const e = k && document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2); return k ? `${k} px in ${[x0, y0, x1, y1]}: ${e?.tagName}.${e?.getAttribute('class')}` : '' }, [a, b]))
      }
      if (!n && !process.env.GITHUB_ACTIONS && !moved.every(Boolean)) blind = true
      else if (!n) expect(moved.every(Boolean), 'Watch stands still for whom it should drive: does this walk see what moves?')
      else if (moved.every(Boolean)) wrong.push(`${r}: ${moved[1]}`)
      n++
    }
    expect(!wrong.length, `${wrong.length}: ${wrong.join('\n        ')}`)
    return blind ? DRAWS('whether this walk sees what moves') : `${n - 1} pages stand still`
  } },
}
