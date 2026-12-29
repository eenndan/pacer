// Names as people have them, and a machine that speaks another language (SRV-105). Loaded by ../smoke.mjs, which says how to run them. Dates, digits and usernames by themselves: src/kit/lang_check.ts.
import { everyPage } from './sight.mjs'
import { expect, PHONE, until } from '../smoke-kit.mjs'

/** The sample's drivers under other names: no sample driver can be renamed, and so each page has them. */
const NAMES = { 'Apex Otter': 'Maximiliane-Theodora Hohenbrandenburger', 'Mika Marrow': 'محمد عبد الرحمن الشمري', 'Wet Line Wren': 'Юрий Щербаков-Преображенский', 'Sideways Sable': 'Bo', 'Chicane Moth': '🏎️ Max 🔥🔥', 'Kerb Heron': '桜井 翔太', 'Pit Lane Pixel': 'Γιώργος Παπαδόπουλος', 'Redline Radish': 'Wilhelmina-Charlotte Oppenheimer-Braun' }
const LONG = 'Wilhelmina-Charlotte Oppenheimer-Braun', renamed = (page, names = NAMES) => page.route(/\/assets\/.*\.js$/, async (r) => {
  const a = await r.fetch().catch(() => null)
  if (!a) return
  const t = await a.text()
  await r.fulfill({ response: a, body: t.includes('Apex Otter') ? Object.entries(names).reduce((s, [was, is]) => s.replaceAll(was, is), t) : t }).catch(() => {})   // the page has gone on
})
const as = { ...PHONE, deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 360, height: 740 }, locale: 'ar-EG' }

export default {
  /** Every page: no word lies on another, none runs out of its page, of each name half can be read (sight.mjs); and no date is in the machine's letters: "the one shared ٣ ديسمبر" stood in an English sentence. */
  'every-page-other-names': { as, walk: async (w) => {
    const { page } = w, met = new Set()
    await renamed(page)
    /** What the page that is there says in Arabic besides those names. */
    const read = async () => { for (const x of await page.evaluate((names) => {
        const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
        for (let n; (n = walk.nextNode());) { let s = n.nodeType === 3 ? n.data : [n.ariaLabel, n.title].filter(Boolean).join(' '); for (const x of names) s = s.replaceAll(x, ''); if (/[\u0660-\u0669]|\u202f?[\u0600-\u06ff]{3}/.test(s) && !/SCRIPT|STYLE/.test(n.parentElement?.tagName ?? '')) out.push(s.trim().slice(0, 80)) }
        return out
      }, [NAMES['Mika Marrow'], ...NAMES['Mika Marrow'].split(' ')])) met.add(`${await page.evaluate(() => location.hash)}: ${x}`) }
    const said = await everyPage({ ...w, go: async (r) => { if (/^\?/.test(r)) await read(); await w.go(r) } }, 16, [['dark', 360]], '?social-as=apex_otter').catch((e) => { if (met.size) e.message += `\n        and in the machine's own letters: ${[...met].slice(0, 6).join(' · ')}`; throw e })
    await read()   // the last one: the others were read as the next was gone to
    expect(!met.size, `in the machine's own letters: ${[...met].slice(0, 8).join('\n        ')}`)
    return said
  } },
  /** Cut is its end, and not the name one is called by; and a long one widens nothing. */
  'long-names-keep-their-beginning': { as: { ...as, locale: 'de-DE' }, walk: async ({ page, go, step }) => {
    await renamed(page, { 'Apex Otter': 'Bo', 'Mika Marrow': LONG })
    step('what to try, as somebody with a long name does')
    for (const lap of ['s156']) {
      await go(`?social-as=apex_otter#/compare/${lap}/s1`)
      await page.locator('.ti p').first().waitFor()
      await page.waitForTimeout(600)
      const over = await page.locator('.ti, .ti .k-btn, .ti p').evaluateAll((all, w) => all.filter((e) => e.getBoundingClientRect().right > w + 1).map((e) => e.className || e.tagName), page.viewportSize().width)   // not innerWidth, which grows with the page
      expect(!over.length, `out of the window with a long name: ${over}`)
    }
    step('an Arabic name that is cut')
    await page.unroute(/\/assets\/.*\.js$/)
    await renamed(page)
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/vs/apex_otter/mika_marrow')
    const name = page.locator('.vs2-side.b > span').first()
    await name.waitFor()
    // Its first letter is at the right end of what is there: where the line is cut, that is what must be in it.
    const at = await name.evaluate((e) => { e.style.width = '70px'; const r = document.createRange(); r.setStart(e.firstChild, 0); r.setEnd(e.firstChild, 1); const a = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return { cut: e.scrollWidth > e.clientWidth, first: a.left >= b.left - 1 && a.right <= b.right + 1 } })
    expect(at.cut, 'the name is not cut: nothing is shown by this')
    expect(at.first, 'the first word of a name in Arabic is what was cut')
    step('what somebody with an Arabic name wrote in English')
    await page.unroute(/\/assets\/.*\.js$/)
    await renamed(page, { 'Apex Otter': 'Bo', 'Turbo Turnip': NAMES['Mika Marrow'], 'Sideways Sable': NAMES['Mika Marrow'], 'Hopper Hex': NAMES['Mika Marrow'] })
    await page.goto('about:blank')
    await go('?social-as=apex_otter#/')
    const line = page.locator('.tc-line').first()
    await line.waitFor()
    const is = await line.evaluate((e) => { e.style.width = '260px'; e.style.flex = 'none'; const t = e.lastChild, r = document.createRange(), i = t.data.search(/\S/); r.setStart(t, i); r.setEnd(t, i + 1); const a = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return { said: e.textContent, cut: e.scrollWidth > e.clientWidth, first: a.left >= b.left - 1 && a.right <= b.right + 1 } })
    expect(is.cut && /[\u0600-\u06ff]/.test(is.said), `nothing is shown by this: ${JSON.stringify(is)}`)
    expect(is.first, `the beginning of what was written is cut: ${is.said}`)
  } },
  /** A goal typed as a phone in Persian or Japanese types it. */
  'digits-of-another-keyboard': { as: PHONE, walk: async ({ page, go, on, step }) => {
    for (const [typed, is] of [['۳۱٫۲', '0:31.200'], ['３０．５', '0:30.500'], ['29,3', '0:29.300']]) {
      step(typed)
      await page.goto('about:blank')
      await go('?social-as=apex_otter#/me?goals')
      await page.getByLabel('Time to beat').fill(typed)
      await on('button', 'Set goal').click()
      await until(page, (is) => document.querySelector('main').innerText.replace(/\s/g, '').includes(is), `${typed} sets no goal of ${is}`, is)
    }
  } },
}
