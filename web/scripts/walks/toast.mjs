// The line over the page (kit/toast.ts), by itself on Home: what is said once and never again is not lost to what comes after it.
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { PHONE } from '../smoke-kit.mjs'

const made = build({ stdin: { contents: "import { toast } from './toast'; window.sayLine = toast", resolveDir: fileURLToPath(new URL('../../src/kit', import.meta.url)), loader: 'ts' }, bundle: true, write: false, format: 'iife', loader: { '.css': 'empty' }, logLevel: 'error' })

export default {
  'news-said-once': async ({ page, go, step }) => {
    await go('#/')
    await page.getByRole('article').first().waitFor()
    await page.evaluate((await made).outputFiles[0].text)
    step('one that is up, the one that is said once, and another after it')
    await page.evaluate(() => {
      window.told = []
      const news = () => true
      sayLine('A first line', { ms: 1200 })
      sayLine('Said this once', { news, once: true, ms: 1500, shown: () => told.push('once'), action: { label: 'Go', run() {} } })
      sayLine('Said elsewhere too', { news, action: { label: 'Open', run() {} } })
    })
    if (await page.evaluate(() => told.length)) throw new Error('told as said before it was')
    await page.getByText('Said this once').waitFor({ timeout: 6000 }).catch(() => { throw new Error('what is said once was put out by the news after it') })
    if ((await page.evaluate(() => told.join())) !== 'once') throw new Error('not told as said, or twice')
    return 'it waited its turn'
  },
  // Its place was looked at as it came, and then for 6 s no more: scrolling brought a button under it (SRV-105).
  'news-goes-from-under-a-thumb': { as: PHONE, walk: async ({ page, go, step }) => {
    await go('#/about')
    await page.getByRole('heading', { level: 1 }).waitFor()
    await page.evaluate((await made).outputFiles[0].text)
    // A page of one's own making: free for a screen, then a button at every 60 px.
    await page.evaluate(() => {
const main = document.querySelector('main'), put = (tag, css) => { const e = document.createElement(tag); e.textContent = tag === 'button' ? 'Press' : ''; Object.assign(e.style, css); main.append(e) }
      main.replaceChildren()
      put('div', { height: '1600px' })
      for (let i = 0; i < 40; i++) put('button', { display: 'block', width: '100%', height: '44px', margin: '16px 0' })
    })
    // Until the page keeps still under what was put there, and draws: beside heavy walks that begin with it, a machine without a graphics chip drew no frame for 2.4 s, two seconds in, and the line could not go (SRV-103).
    await page.waitForTimeout(3000)
    await page.evaluate(async () => { for (let n = 0; n < 20;) { n = 0; const end = performance.now() + 1000; while (performance.now() < end) { await new Promise(requestAnimationFrame); n++ } } })
    await page.evaluate(() => {
      scrollTo({ top: 300, behavior: 'instant' })
      sayLine('Somebody drove', { news: () => true, action: { label: 'Open', run() {} } })
    })
    const line = page.getByRole('status').getByText('Somebody drove')
    await line.waitFor()
    step('a little further, with nothing under it: it stays')
    await page.evaluate(() => scrollBy({ top: 40, behavior: 'instant' }))
    await page.waitForTimeout(200)
    if (!(await line.count())) throw new Error('it went though nothing came under it')
    step('buttons come under it')
    await page.evaluate(() => scrollBy({ top: 1700, behavior: 'instant' }))
    await line.waitFor({ state: 'detached', timeout: 2000 }).catch(() => { throw new Error('it lies on a button that scrolling brought under it') })   // well before its own end, 6 s: a busy machine needs a moment
    step('back where there is room: said again, for it was hardly there')
    await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }))
    await line.waitFor({ timeout: 8000 })
    step('a finger is on it: what it lets go of is this line, not what has come below')
    await page.getByRole('status').getByRole('button', { name: 'Open' }).dispatchEvent('pointerdown', { bubbles: true })
    await page.evaluate(() => scrollBy({ top: 1700, behavior: 'instant' }))
    await page.waitForTimeout(200)
    if (!(await line.count())) throw new Error('it went from under the finger that presses it')
    await page.evaluate(() => dispatchEvent(new Event('touchend')))
    await line.waitFor({ state: 'detached', timeout: 2000 }).catch(() => { throw new Error('it stays on a button once the finger has gone') })   // well before its own end, 6 s: a busy machine needs a moment
  } },
}
