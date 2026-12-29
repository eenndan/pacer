// online/offline.ts itself, in a page with nothing else (SRV-102): the page is made anew once the line is back, and not for an answer that was on its way as it went. node scripts/online/lineback.mjs
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const web = fileURLToPath(new URL('../..', import.meta.url))
let bad = 0
/** What Vite gives as an address (`…?url`): none of it is used here. */
const addresses = { name: 'addresses', setup(b) { b.onResolve({ filter: /\?/ }, (a) => ({ path: a.path, namespace: 'address' })); b.onLoad({ filter: /./, namespace: 'address' }, () => ({ contents: "export default ''" })) } }
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const js = (await build({ stdin: { contents: "import * as T from './online/offline'\nwindow.T = T", resolveDir: web, loader: 'ts' }, bundle: true, write: false, format: 'iife', target: 'chrome120', jsx: 'automatic', jsxImportSource: 'preact', define: { 'import.meta.env.VITE_ONLINE': '"1"', 'import.meta.env': '{}', 'import.meta.url': '"http://x/"' }, loader: { '.css': 'empty' }, plugins: [addresses], logLevel: 'error' })).outputFiles[0].text
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch())
try {
  const page = await browser.newPage()
  let up = false
  await page.route('**/*', (r) => (r.request().url().endsWith('/api/more/account/state') ? (up ? r.fulfill({ contentType: 'application/json', body: '{"value":{}}' }) : r.abort()) : r.fulfill({ contentType: 'text/html', body: '<!doctype html><main class="soc"><textarea></textarea></main>' })))
  await page.goto('http://pacer.test/')
  await page.addScriptTag({ content: js })
  await page.evaluate(() => { window.anew = 0; addEventListener('pacer:again', () => window.anew++) })
  const anew = () => page.evaluate(() => window.anew), wait = (ms) => page.waitForTimeout(ms)
  await page.evaluate(() => { T.reached(true); T.reached(false); T.gaveUp(); T.reached(true) })   // the last of these was asked before the line went
  await wait(600)
  ok('an answer from before does not make the page anew', await anew() === 0 && await page.evaluate(() => T.isOut()))
  up = true
  for (let i = 0; i < 60 && !(await anew()); i++) await wait(100)
  ok('the line does, and once', await anew() === 1 && !(await page.evaluate(() => T.isOut())))
  await page.evaluate(() => { T.reached(false); T.gaveUp(); document.querySelector('textarea').value = 'Half a'; T.reached(true) })
  await wait(600)
  ok('nor is it made anew under what is being written', await anew() === 1)
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
