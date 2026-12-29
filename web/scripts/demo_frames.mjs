// The frames of the demo's film, drawn by the app's own renderer (src/world) in Chrome: node scripts/demo_frames.mjs JOB.json DIR.
// JOB: { lap, w, h, times: seconds of the lap, still: draw the first as standing }. Writes DIR/00000.png and on. Called by make_demo_video.py.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [, , jobFile, dir] = process.argv, job = JSON.parse(readFileSync(jobFile, 'utf8'))
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', server: { port: 5229, strictPort: true, hmr: false } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://localhost:5229/dev-world.html')
  await page.waitForFunction(() => window.demoLap, null, { timeout: 60000 })
  await page.evaluate((lap) => window.demoLap(lap), job.lap)
  for (const [i, t] of job.times.entries()) {
    const png = await page.evaluate(([a, w, h, still]) => window.demoFrame(a, w, h, still), [t, job.w, job.h, job.still && i === 0])
    writeFileSync(join(dir, `${String(i).padStart(5, '0')}.png`), Buffer.from(png, 'base64'))
  }
} finally { await browser.close(); await server.close() }
