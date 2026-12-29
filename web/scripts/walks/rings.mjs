// The first visit by keyboard alone (SRV-105): where one is, is seen, and what one came for is not behind sixty presses. Loaded by ../smoke.mjs, which says how to run them.
import { addresses, oneHour } from '../addresses.mjs'
import { engine, expect, until } from '../smoke-kit.mjs'

/** In the page: how many of two pictures' pixels are others, by the side of the box they are nearest to: top, right, bottom, left. */
const sides = async ([a, b, pad]) => {
  const [p, q] = await Promise.all([a, b].map(async (s) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height) })), W = p.width, H = p.height, n = [0, 0, 0, 0]
  for (let i = 0; i < p.data.length; i += 4) if (Math.abs(p.data[i] - q.data[i]) + Math.abs(p.data[i + 1] - q.data[i + 1]) + Math.abs(p.data[i + 2] - q.data[i + 2]) > 60) { const x = (i / 4) % W, y = (i / 4 / W) | 0, d = [y, W - 1 - x, H - 1 - y, x], k = d.indexOf(Math.min(...d)); n[k]++ }
  return n
}
export default {
  /** One of each kind of control on every page, come to by a key: something of it is another then. "Create" had three large tiles with their ring under the picture. */
  'every-ring-is-seen': { as: { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, walk: async ({ page, go, on }) => {
    if (engine !== 'chrome') return 'asked of Chrome alone'
    await oneHour(page)
    const seen = new Set(), again = new Set(), wrong = [], none = []
    let n = 0
    const all = async (where) => {
      await page.keyboard.press('Shift')   // from here on a focus is by keys
      for (let i = 0; i < 90; i++) {
        const box = await page.evaluate(async (seen) => {
          const d = [...document.querySelectorAll('dialog[open]')].at(-1)
          for (const e of (d ?? document.querySelector('main') ?? document.body).querySelectorAll('a[href], button:not(:disabled), summary, input:not([type=hidden], :disabled), textarea, select')) {
            const k = `${e.tagName}.${e.getAttribute('class') ?? `(in ${e.parentElement.getAttribute('class')})`}`
            if (seen.includes(k) || e.closest('[inert], [aria-hidden=true]') || e.tabIndex < 0 || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.getBoundingClientRect().width < 4) continue
            document.activeElement?.blur()
            e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
            await new Promise((ok) => setTimeout(ok, 60))
            // One that is pressed by all of its row has its ring round that.
            const wide = getComputedStyle(e, '::after').position === 'absolute' && getComputedStyle(e).position === 'static' ? e.offsetParent : null, r = (wide ?? e).getBoundingClientRect(), x = Math.max(0, r.x - 6), y = Math.max(0, r.y - 6)
            window.__ring = e
            return { k, name: (e.ariaLabel ?? e.textContent).trim().slice(0, 30), clip: { x, y, width: Math.min(innerWidth, r.right + 6) - x, height: Math.min(innerHeight, r.bottom + 6) - y } }
          }
          return null
        }, [...seen])
        if (!box) break
        seen.add(box.k)
        if (box.clip.width < 4 || box.clip.height < 4) continue
        const shot = async () => (await page.screenshot({ clip: box.clip, scale: 'css' })).toString('base64'), a = await shot()
        if (!await page.evaluate(() => { window.__ring.focus({ preventScroll: true }); return document.activeElement === window.__ring && window.__ring.matches(':focus-visible') })) { none.push(`${where} ${box.k}`); continue }
        await page.waitForTimeout(40)
        const s = await page.evaluate(sides, [a, await shot()])
        n++
        // A page still coming in moves it out of the picture: it has to be so twice.
        if (s.reduce((x, y) => x + y) < 40 && !again.has(box.k)) { again.add(box.k); seen.delete(box.k); await page.waitForTimeout(500); continue }   // nothing is to come: a page that has come in stands
        if (s.reduce((x, y) => x + y) < 40) wrong.push(`${where}: nothing is seen of the focus on ${box.k} "${box.name}" (${s})`)
      }
      await page.evaluate(() => document.activeElement?.blur())
    }
    for await (const r of addresses(page)) {
      await go(`?social-as=apex_otter${r}`)
      await page.waitForFunction(() => document.querySelector('main h1, main h2') && !document.querySelector('main [aria-busy=true]'), null, { timeout: 4000 }).catch(() => {})
      await all(r)
    }
    await go('?social-as=apex_otter#/')
    await page.locator('#nav .create').click()
    await page.locator('.crt-tile').first().waitFor()
    await all('Create')
    expect(!wrong.length, `${wrong.length}: ${wrong.slice(0, 25).join('\n        ')}`)
    expect(n > 200 && none.length < 10, `${n} kinds were looked at, and ${none.length} took no focus: ${none.join(', ')}`)
    return `${n} kinds, ${none.length} that took no focus`
  } },
  'first-visit-by-keys': { as: { viewport: { width: 1440, height: 900 } }, walk: async ({ page, go, step }) => {
    const at = () => page.evaluate(() => document.activeElement?.textContent.trim())
    step('to the page, and to what a newcomer came for')
    await go('#/')
    await page.locator('.fd-aside .pitch .k-btn').first().waitFor()
    await page.keyboard.press('Tab')
    expect(await at() === 'To the page', `the first stop is "${await at()}"`)
    await page.keyboard.press('Enter')
    await until(page, () => document.activeElement?.closest('main'), 'the focus is not on the page')
    await page.keyboard.press('Tab')
    expect(await at() === 'See one, or add your video', `after the heading comes "${await at()}"`)
    await page.keyboard.press('Enter')
    expect(await at() === 'Add your video', `it leads to "${await at()}"`)
    await page.keyboard.press('Tab')
    expect(await at() === 'See one', `beside it is "${await at()}"`)
    step('from Activity to what was said')
    await go('?social-as=apex_otter#/activity')
    const line = page.locator('main a[href*="?talk="]').first()
    await line.waitFor()
    const who = decodeURIComponent(/talk=(.*)/.exec(await line.getAttribute('href'))[1])
    await line.focus()
    await page.keyboard.press('Enter')
    await until(page, () => document.activeElement?.matches('.cm li[data-id], li[data-id]'), 'the focus is not on what was said')
    let n = 0
    for (; n < 6 && !/^Reply/.test(await page.evaluate(() => document.activeElement?.ariaLabel ?? document.activeElement?.textContent ?? '')); n++) await page.keyboard.press('Tab')
    expect(n < 6, `"Reply" to ${who} is more than six presses away`)
    step('what is left to win, where it is looked for')
    for (const tab of ['goals', 'progress']) {
      await go(`?social-as=apex_otter#/me?${tab}`)
      await page.getByRole('link', { name: /^What is left at / }).first().click()
      await page.locator('#corners .dr li').first().waitFor()
    }
    return `"Reply" after ${n}`
  } },
}
