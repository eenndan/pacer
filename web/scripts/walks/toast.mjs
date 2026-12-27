// The line over the page (kit/toast.ts), by itself on Home: what is said once and never again is not lost to what comes after it.
import { build } from 'esbuild'

const made = build({ stdin: { contents: "import { toast } from './toast'; window.sayLine = toast", resolveDir: new URL('../../src/kit', import.meta.url).pathname, loader: 'ts' }, bundle: true, write: false, format: 'iife', loader: { '.css': 'empty' }, logLevel: 'error' })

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
}
