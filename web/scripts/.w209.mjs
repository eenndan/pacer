import { chromium } from 'playwright'
const [,, out, which = 'demo', ...sizes] = process.argv
const D = process.env.D, steps = process.env.STEPS ? (await import(process.env.STEPS)).default : null
const b = await chromium.launch({ channel: 'chrome', headless: true })
for (const z of sizes) {
  const [w, h] = z.split('x').map(Number), touch = w < 700
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 })
  const p = await c.newPage()
  p.on('pageerror', (e) => console.log(z, 'ERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log(z, 'console', m.text()))
  await p.goto(`http://localhost:4209/${which === 'demo' ? '?demo' : ''}#/analyse`)
  if (which !== 'demo') await p.setInputFiles('#file', ['GX019001.MP4', 'GX029001.MP4'].map((f) => `${D}/rec/${f}`))
  await p.waitForSelector('main.session .head', { timeout: 60000 })
  await p.waitForTimeout(3500)
  const shot = (n) => p.screenshot({ path: `${out}/${which}-${w}-${n}.png` })
  if (steps) await steps(p, shot, w); else await shot('a')
  await c.close()
}
await b.close()
