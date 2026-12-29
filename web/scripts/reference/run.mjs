// `npm run reference` (WEB-146), for developers alone: builds the app with the HTTP client in place of `localApi`, starts the
// reference server on 127.0.0.1 and says where. Every browser (or profile, or private window) that opens the address is another
// driver. Ctrl-C ends it and deletes everything that was shared. Nothing of it is written to dist/.
//
//   npm run reference                  the app and the server, until Ctrl-C
//   npm run reference -- --check       two drivers in two browser profiles: one shares a lap, the other sees it
//     [--repeat N] [--throttle X]      as the edge cases have them
//
// The check opens the bundled demo, or, with PACER_PYTHON (numpy) and PACER_FFMPEG, a synthetic recording with a picture: then the
// lap goes with its video.

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { connect } from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { guardWaits } from '../wait-guard.mjs'
import { buildApp, buildServer, start } from './build.mjs'

const args = process.argv.slice(2), opt = (n) => (args.includes(n) ? Number(args[args.indexOf(n) + 1]) : 1)
const tmp = mkdtempSync(join(tmpdir(), 'pacer-reference-')), site = join(tmp, 'site'), code = join(tmp, 'server')
const expect = (ok, what) => { if (!ok) throw new Error(what) }

/** What the server refuses, asked without a browser, which would not send most of it. */
async function refusals(url) {
  const { host, port, hostname, origin } = new URL(url)
  const ask = (method, path, headers) => new Promise((ok, no) => request({ host: hostname, port, method, path, headers }, (r) => { r.resume(); ok(r.statusCode) }).on('error', no).end(method === 'POST' ? '{}' : undefined))
  const me = '/pacer-reference/me', good = { Host: host, Origin: origin }
  const asked = [
    ['its own page', 401, 'POST', me, good],   // let in, and nobody yet
    ['another name for this machine', 403, 'GET', '/', { Host: `localhost:${port}` }], ['another Host', 403, 'GET', '/', { Host: 'pacer.example' }], ['another Host, asking', 403, 'POST', me, { Host: 'pacer.example', Origin: 'http://pacer.example' }],
    ['another Origin', 403, 'POST', me, { ...good, Origin: 'http://pacer.example' }], ['no page at all', 403, 'POST', me, { ...good, Origin: 'null' }], ['a question of no origin', 403, 'POST', me, { Host: host }],
    ['a picture on another site', 403, 'GET', '/pacer-reference/clip/x.jpg', { Host: host, 'Sec-Fetch-Site': 'cross-site' }], ['a clip, by nobody', 404, 'GET', '/pacer-reference/clip/x.mp4', { Host: host }],
    ['a file beside the page', 404, 'GET', '/%2e%2e/server/server.mjs', { Host: host }], ["the suite's own", 401, 'POST', '/pacer-reference/test/break', good],
  ]
  for (const [what, want, ...a] of asked) { const got = await ask(...a); expect(got === want, `${what}: ${got}, not ${want}`) }
  const others = Object.values(networkInterfaces()).flat().filter((i) => !i.internal && i.family === 'IPv4').map((i) => i.address)
  for (const at of others) expect(await new Promise((ok) => { const s = connect({ host: at, port, timeout: 2000 }, () => { s.destroy(); ok(false) }); s.on('error', () => ok(true)); s.on('timeout', () => { s.destroy(); ok(true) }) }), 'it answers at an address other than 127.0.0.1')
  return `${asked.length - 1} questions refused, and ${others.length} other address(es) of this machine`
}

/** A recording that nobody filmed, if there is what makes one. */
function film() {
  const python = process.env.PACER_PYTHON
  if (!python) return null
  const out = join(tmp, 'film')
  mkdirSync(out)
  return execFileSync(python, ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nfor p in sg.generate(sys.argv[2], laps=3, chapters=1, ffmpeg=sys.argv[3] or None).paths: print(p)',
    fileURLToPath(new URL('../../..', import.meta.url)), out, process.env.PACER_FFMPEG ?? ''], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n')
}

async function check(browser, url, files, throttle) {
  const out = [], errors = [], origin = new URL(url).origin
  /** A profile of its own. */
  const driver = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-GB' }), page = guardWaits(await ctx.newPage())
    if (throttle > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle })
    ctx.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).origin !== origin) out.push(r.url()) })
    page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`))
    page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text()} ${m.location().url}`))
    return page
  }
  const go = (page, h) => page.evaluate((x) => { location.hash = x }, h)
  const a = await driver('A'), b = await driver('B')
  try {
    // B is there first, with Home open, and has a name.
    await b.goto(`${url}#/me`)
    await b.click('text=Edit profile')
    await b.locator('label', { hasText: 'Username' }).locator('input').fill('second_seat')
    await b.locator('label', { hasText: /^Name/ }).locator('input').fill('Second Seat')
    await b.click('button:has-text("Save")')
    await b.waitForSelector('text=@second_seat')

    if (files) { await a.goto(url); await a.setInputFiles('#file', files) } else { await a.goto(`${url}?perf&demo`) }
    await a.waitForSelector('section.laps tbody tr', { timeout: 60_000 })
    await a.click('#nav >> text=Share lap')
    await a.waitForFunction(() => document.querySelector('.soc-fields select')?.options.length > 1)
    await a.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: 'New track…' })
    await a.locator('.soc-sheet label', { hasText: 'Track name' }).locator('input').fill('Two Seats Ring')
    await a.locator('.soc-sheet label', { hasText: 'Caption' }).locator('input').fill('From the first browser')
    await a.click('.soc-sheet button.primary')
    await a.waitForSelector('.soc-sheet >> text=See it')
    const lap = await a.locator('.soc-sheet a', { hasText: 'See it' }).getAttribute('href'), card = `.soc-card a[href="${lap}"]`
    await a.click('.soc-sheet >> text=See it')
    await a.waitForSelector('.soc-lap h1')
    const time = await a.textContent('.soc-lap h1')

    await go(b, '#/')
    await b.reload()
    await b.locator(card).first().waitFor()
    await go(b, lap)
    await b.waitForSelector('.soc-lap h1')
    expect(await b.textContent('.soc-lap h1') === time, `B sees ${await b.textContent('.soc-lap h1')}, A shared ${time}`)
    await b.waitForSelector('text=From the first browser')
    let clip = null
    if (files) {
      // The lap was there before its video, which A's page makes and sends.
      await a.waitForFunction(() => document.querySelector('.soc-lap video')?.readyState >= 2, null, { timeout: 120_000 })
      await b.reload()
      await b.waitForFunction(() => document.querySelector('.soc-lap video')?.readyState >= 2, null, { timeout: 30_000 })
      clip = await b.evaluate(() => { const v = document.querySelector('.soc-lap video'); v.currentTime = v.duration / 2; return new Promise((ok) => { v.onseeked = () => ok(v.src) }) })
    }
    await b.locator('.soc-lap .soc-like').first().click()
    await b.waitForSelector('.soc-lap .soc-like[aria-pressed=true]')
    await b.locator('.soc-lap form input').last().fill('Seen from the second')
    await b.keyboard.press('Enter')
    await b.waitForSelector('.soc-lap li:has-text("Seen from the second")')

    await go(a, '#/activity')
    await a.waitForFunction(() => [/likes?d? /, /Seen from the second/].every((r) => [...document.querySelectorAll('.soc-activity li')].some((l) => /Second Seat/.test(l.textContent) && r.test(l.textContent))))
    expect(!(await a.locator('.soc-activity li .soc-tag', { hasText: 'Sample' }).count()), 'B is called a sample')

    // Closed by A, it goes from B's open page, and its files are B's no more.
    await go(b, '#/')
    await b.locator(card).first().waitFor()
    await b.evaluate(() => { window.__same = true })
    await go(a, lap)
    await a.locator('.soc-lap select[aria-label="Who can see it"]').selectOption('private')
    await b.waitForFunction((q) => !document.querySelector(q), card)
    expect(await b.evaluate(() => window.__same), "B's page was loaded again")
    if (clip) {
      const status = (page) => page.evaluate((u) => fetch(u).then((r) => { void r.body?.cancel(); return r.status }), clip), own = await status(a)
      expect(own === 200, `A's own clip: ${own}`)
      const theirs = await status(b)
      expect(theirs === 404, `the clip of a lap that was closed, to B: ${theirs}`)
    }
    await go(b, lap)
    await b.waitForSelector("text=That lap isn't here any more.")
    // B asked for a lap and a clip that are not there any more: the browser notes the status of such an answer.
    const wrong = errors.filter((e) => !/B: Failed to load resource.*404/.test(e))
    expect(!wrong.length, wrong.join(' | '))
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `a lap shared in one browser profile is seen in another, ${files ? 'with its video, ' : '(SKIP its video: no PACER_PYTHON) '}liked and answered there, told back; closed, it goes from the other's open page; 0 requests beyond ${origin}`
  } finally {
    await a.context().close()
    await b.context().close()
  }
}

let status = 0, server = null, browser = null
const end = async () => { await browser?.close(); await server?.stop(); rmSync(tmp, { recursive: true, force: true }) }
try {
  await Promise.all([buildApp(site), buildServer(code)])
  if (!args.includes('--check')) {
    server = await start({ code, site, tmp })
    console.log(`\n  ${server.url}\n\nThe app, over the reference server. Each browser profile that opens it is another driver; Ctrl-C deletes all they shared.`)
    await new Promise((ok) => { for (const s of ['SIGINT', 'SIGTERM']) process.once(s, ok) })
  } else {
    const { chromium } = await import('playwright'), files = film()
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    for (let n = 0; n < opt('--repeat'); n++) {
      server = await start({ code, site, tmp })
      console.log(`ok    refused: ${await refusals(server.url)}`)
      console.log(`ok    two drivers: ${await check(browser, server.url, files, opt('--throttle'))}`)
      await server.stop()
    }
  }
} catch (e) {
  console.log(`FAIL  ${e.stack}`)
  status = 1
} finally {
  await end()
}
process.exit(status)
