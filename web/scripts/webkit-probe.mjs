// TEMPORARY (SRV-94): does WebKit drop a MessageChannel nobody holds before its message is there? node scripts/webkit-probe.mjs [chrome|webkit|firefox]
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'
import { firefox, webkit } from './quiet.mjs'
const web = new URL('..', import.meta.url).pathname, which = process.argv[2] ?? 'webkit', LOADS = Number(process.argv[3] ?? 60)
const server = spawn(process.execPath, [web + 'node_modules/vite/bin/vite.js', 'preview', '--port', '4555', '--strictPort', '--host', '127.0.0.1'], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok) => server.stdout.on('data', (d) => String(d).includes('4555') && ok()))
const url = 'http://127.0.0.1:4555/', b = which === 'chrome' ? await chromium.launch({ channel: 'chrome' }) : await { webkit, firefox }[which].launch()
// 1. the thing itself
const p = await b.newPage()
await p.goto(url + '#/about')
for (const held of [false, true]) {
  const r = await p.evaluate(async (held) => {
    const keep = new Set(), breath = () => new Promise((ok) => { const c = new MessageChannel(); if (held) keep.add(c); c.port1.onmessage = () => { keep.delete(c); c.port1.close(); ok() }; c.port2.postMessage(0) })
    let sent = 0, came = 0
    const end = performance.now() + 8_000
    while (performance.now() < end) {
      for (let i = 0; i < 50; i++) { sent++; void breath().then(() => came++) }
      const junk = []; for (let i = 0; i < 20_000; i++) junk.push({ i, s: [i] })
      await new Promise((ok) => setTimeout(ok, 0))
    }
    await new Promise((ok) => setTimeout(ok, 3000))
    return { sent, came, lost: sent - came }
  }, held)
  console.log(`${which}: channel ${held ? 'held    ' : 'not held'}`, JSON.stringify(r))
}
await p.close()
// 2. pages of the app, with garbage made beside them
for (const held of [false, true]) {
  let empty = 0, n = 0, lostIn = 0
  const say = []
  const left = Array.from({ length: LOADS }, (_, i) => ['#/messages/th-rival', '#/reviews', '#/tracks'][i % 3])
  await Promise.all([1, 2, 3].map(async () => { for (let to; (to = left.shift());) {
    const c = await b.newContext(), page = await c.newPage()
    await page.addInitScript((held) => {
      const M = MessageChannel, keep = []
      window.__sent = 0; window.__came = 0
      window.MessageChannel = function () { const c = new M(); if (held) keep.push(c); c.port1.addEventListener('message', () => window.__came++); const post = c.port2.postMessage; c.port2.postMessage = function (...a) { window.__sent++; return post.apply(this, a) }; return c }
      setInterval(() => { const junk = []; for (let i = 0; i < 30_000; i++) junk.push({ i, s: [i] }) }, 1)
    }, held)
    await page.goto(url + to)
    const what = to === '#/reviews' ? page.getByRole('link', { name: /What am I doing wrong here/ }) : to === '#/tracks' ? page.getByRole('link', { name: /^Quillmere Park, / }).first() : page.getByRole('textbox', { name: /^Message to/ })
    n++
    const there = await what.waitFor({ state: 'attached', timeout: 12_000 }).then(() => true, () => false), s = await page.evaluate(() => ({ sent: window.__sent, came: window.__came, main: document.querySelector('main')?.innerText.slice(0, 80), busy: document.querySelectorAll('[aria-busy=true]').length }))
    if (s.sent > s.came) lostIn++
    if (!there) { empty++; if (say.length < 4) say.push(`${to} ${JSON.stringify(s)}`) }
    await c.close()
  } }))
  console.log(`${which}: ${n} pages, channel ${held ? 'held    ' : 'not held'}: ${empty} without what they should show, ${lostIn} with a message that never came`, say.join('\n   '))
}
await b.close(); server.kill(); process.exit(0)
