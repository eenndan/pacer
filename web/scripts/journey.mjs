// The drop → laps journey in the installed Chrome (WEB-18a): starts `vite preview` on a free
// port, opens the page with ?perf, sets the given files on the hidden file input, and waits
// for the lap table or a one-line error. Prints what a user would read plus the perf marks.
//
//   npm run build && node scripts/journey.mjs [--dev] [--shot out.png] FILE.MP4 [FILE2.MP4 ...]
//
// Not a gate yet (WEB-24 adds budgets); a probe to drive the real page by hand.

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
let shot = null
let dev = false
const files = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--shot') shot = args[++i]
  else if (args[i] === '--dev') dev = true // the dev server instead of the built site
  else files.push(args[i])
}
if (!files.length) {
  console.error('usage: node scripts/journey.mjs [--dev] [--shot out.png] FILE.MP4 [...]')
  process.exit(2)
}

const freePort = () =>
  new Promise((res, rej) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => res(port))
    })
    s.on('error', rej)
  })

const port = await freePort()
const web = new URL('..', import.meta.url).pathname
const server = spawn('npx', ['vite', ...(dev ? [] : ['preview']), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: web,
  stdio: ['ignore', 'pipe', 'inherit'],
})
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes(String(port)) && res())
  server.on('exit', (c) => rej(new Error(`vite preview exited ${c}`)))
})

const browser = await chromium.launch({ channel: 'chrome', headless: true })
let code = 0
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  page.on('pageerror', (e) => console.error('page error:', e.message))
  page.on('response', (r) => r.status() >= 400 && console.error(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(`http://127.0.0.1:${port}/?perf`)
  // Let the idle prefetch run, as it would for a user reading the drop screen.
  await page.waitForTimeout(500)
  await page.setInputFiles('#file', files)
  const outcome = await Promise.race([
    page.waitForSelector('section.laps tbody tr', { timeout: 30000 }).then(() => 'laps'),
    page.waitForSelector('.error', { timeout: 30000 }).then(() => 'error'),
  ])
  // first-lap / scan-done are marked a frame after the paint.
  await page.waitForFunction(() => window.__pacerPerf()['scan-done'] !== undefined || !!document.querySelector('.error'), null, { timeout: 5000 })
  if (outcome === 'laps') {
    const r = await page.evaluate(() => ({
      laps: document.querySelectorAll('section.laps tbody tr').length,
      fastest: document.querySelector('.strip .stat .stat-value')?.textContent,
      fastestWhy: document.querySelector('.strip .stat .stat-why')?.textContent,
      track: document.querySelector('.track')?.textContent,
      canvases: [...document.querySelectorAll('canvas')].map((c) => `${c.getAttribute('aria-label')} ${c.width}x${c.height}`),
    }))
    console.log(`laps in table: ${r.laps}`)
    console.log(`fastest lap:   ${r.fastest} (${r.fastestWhy})`)
    console.log(`track:         ${r.track}`)
    console.log(`canvases:      ${r.canvases.join(', ')}`)
  } else {
    console.log(`error line:    ${await page.textContent('.error')}`)
    // Never a dead end: the button leads back to the drop screen.
    await page.click('.error .again')
    await page.waitForSelector('#drop', { state: 'visible', timeout: 10000 })
    console.log('way back:      "Choose another file" shows the drop screen again')
  }
  const perf = await page.evaluate(() => window.__pacerPerf())
  console.log('perf (ms from drop):', JSON.stringify(Object.fromEntries(Object.entries(perf).map(([k, v]) => [k, Math.round(v)]))))
  if (shot) {
    await page.screenshot({ path: shot })
    console.log(`screenshot:    ${shot}`)
  }
} catch (e) {
  console.error(e)
  code = 1
} finally {
  await browser.close()
  server.kill()
}
process.exit(code)
