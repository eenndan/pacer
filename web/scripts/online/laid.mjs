// What a post says of its corners is what its reader sees (SRV-62), with real clicks and films that are read: PACER_SERVER=http://localhost:8787 PACER_FFMPEG=<ffmpeg> npx tsx scripts/online/laid.mjs [folder for pictures]
// Two laps whose GPS drifted, with made-up films of a road (analysis/madeFilm.ts). Amy posts them before her browser has read the films; Bob opens the post before and after.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { madeRoad, shot } from '../../src/analysis/madeFilm.ts'
import { WIDE } from '../../src/analysis/pictures.ts'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), dir = mkdtempSync(join(tmpdir(), 'pacer-laid-')), HIGH = 40, N = 401
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
/** A round of an oval, 800 m, with four corners; `east`: how far GPS had it off, m, and it says a part of that itself. */
function lap(pace, east) {
  const x = [], y = [], t = [], speed = [], off = (f) => east * Math.sin(2 * Math.PI * f)
  for (let i = 0, s = 0; i < N; i++) {
    const f = i / (N - 1), m = f * 800, k = Math.floor(m / 200) % 4, u = m % 200, r = 60 / (Math.PI / 2), turn = Math.max(0, Math.min(1, (u - 140) / 60)), v = (22 - 9 * Math.sin(Math.PI * Math.max(0, Math.min(1, (u - 110) / 90)))) * pace
    if (i) s += 2 / v
    let px = -70 + Math.min(u, 140), py = -70 - r
    if (turn) { const w = (turn * Math.PI) / 2; px = 70 + r * Math.sin(w); py = -70 - r * Math.cos(w) }
    const c = [1, 0, -1, 0][k], d = [0, 1, 0, -1][k]
    x.push(px * c - py * d + off(f)); y.push(px * d + py * c + off(f)); t.push(Math.round(s * 1000) / 1000); speed.push(v)
  }
  return { lengthM: 800, x, y, t, speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed), drift: Array.from({ length: 66 }, (_, i) => Math.round(6 * off(Math.floor(i / 2) / 32))) }
}
const road = madeRoad(960)
function film(l, name, across) {
  const T = l.t.at(-1), n = Math.round((T + 2) * 30), raw = new Uint8Array(n * WIDE * HIGH), at = (t) => { if (t <= 0) return t * l.speed[0]; if (t >= T) return 800 + (t - T) * l.speed.at(-1); const i = l.t.findIndex((v) => v > t); return 2 * (i - 1 + (t - l.t[i - 1]) / (l.t[i] - l.t[i - 1])) }
  for (let i = 0; i < n; i++) shot(road, HIGH, at(i / 30 - 1), across, 3 * Math.sin(i / 40), Math.sin(i / 23), raw, i * WIDE * HIGH, false)
  const [from, to] = [join(dir, `${name}.raw`), join(dir, `${name}.mp4`)]
  writeFileSync(from, raw)
  const r = spawnSync(process.env.PACER_FFMPEG ?? 'ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${WIDE}x${HIGH}`, '-r', '30', '-i', from, '-vf', 'scale=480:160:flags=neighbor,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-g', '30', '-map_metadata', '-1', '-movflags', '+faststart', to], { encoding: 'utf8' })
  if (r.status) throw new Error(r.stderr || String(r.error))
  const video = readFileSync(to)
  return { video, figures: { bytes: video.length, width: 480, height: 160, durationS: n / 30, fps: 30, t: l.t.map((t) => t + 1) } }
}
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] }), errors = []
async function person(name, viewport) {
  const ctx = await browser.newContext({ viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(25_000)
  page.on('pageerror', (e) => errors.push(`${name} ${new URL(page.url()).hash} ${e.stack}`.split('\n').slice(0, 4).join(' ')))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  await page.goto(BASE)
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => { const a = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(); if (a.error) throw new Error(`${path}: ${a.error.message}`); return a.value }, [path, args])
  await ask('more/account/local', handle)
  await page.reload()
  return { page, handle, ask, go: (h) => page.evaluate((x) => { location.hash = x }, h), shot: async (n) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${n}-${name}.png` }) } } }
}
const BY = 'Placed by the two films.', GPS = /GPS drift taken out|go by GPS, which drifted/
/** The corner times of the page's table, as they stand there. */
const corners = (p) => p.page.locator('main table').first().innerText()
try {
  const [amy, bob] = await Promise.all([person('amy', { width: 1440, height: 900 }), person('bob', { width: 390, height: 844 })])
  const share = async (p, l, name, track) => {
    const post = await p.ask('social/share', { key: crypto.randomUUID(), track, lapTimeS: l.t.at(-1), trace: l, vehicleClass: 'Senior', conditions: 'Dry', caption: `${name} ${salt}`, visibility: 'public' }), f = film(l, name, name === 'one' ? 0.2 : -0.3)
    const key = await p.page.evaluate(async (b64) => (await (await fetch('/api/blob', { method: 'PUT', body: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) })).json()).value.key, f.video.toString('base64'))
    await p.ask('social/setMedia', post.id, { state: 'ready', video: { $blob: key }, ...f.figures })
    return post
  }
  const a = await share(amy, lap(1, 4), 'one', { name: `Laid Ring ${salt}` }), b = await share(bob, lap(1.03, -3), 'two', { id: a.track.id })
  await amy.go(`#/compare/${b.id}/${a.id}`)
  await amy.page.getByText('The films are being matched').waitFor()
  ok('while the films are read the page says so: its figures may still change (SRV-63)', true)
  await amy.page.getByRole('button', { name: 'Post comparison' }).click()
  await amy.page.getByLabel('Title').fill(`Where ${salt}`)
  await amy.page.getByRole('button', { name: 'Post', exact: true }).click()
  await amy.page.getByText(GPS).waitFor()
  const x = (await amy.ask('community/analyses/analyses', { lapId: a.id })).items[0]
  await bob.go(`#/analysis/${x.id}`)
  await bob.page.getByText(GPS).waitFor()
  const plain = await corners(bob)
  ok('posted before the films were read: both are told it goes by GPS', true)
  await bob.shot('1-gps')
  const from = Date.now()
  await amy.page.getByText('Placed by the two films now').waitFor({ timeout: 240_000 })
  console.log(`     her browser took ${((Date.now() - from) / 1000).toFixed(0)} s`)
  ok('and no longer once they are', !(await amy.page.getByText('The films are being matched').count()))
  await amy.page.reload(); await bob.page.reload()
  await Promise.all([amy, bob].map((p) => p.page.getByText(BY).waitFor()))
  const [hers, his] = [await corners(amy), await corners(bob)]
  ok('then both go by the films, his at once', his !== plain)
  ok('and every corner is the same to both', hers === his)
  await amy.shot('2-films'); await bob.shot('2-films')
  const kept = await bob.page.evaluate(() => new Promise((yes) => { const r = indexedDB.open('pacer'); r.onsuccess = () => { try { const q = r.result.transaction('social').objectStore('social').getAllKeys(); q.onsuccess = () => yes(q.result.filter((k) => String(k).startsWith('~place:')).length) } catch { yes(0) } } }))
  ok('nothing was worked out in his browser', kept === 0)
  await bob.page.locator(`a[href*="of=${x.id}"]`).first().click()
  await bob.page.locator('.cs-say').waitFor()
  await bob.page.getByText(BY).first().waitFor()
  ok('Compare, opened from the post, has it too, and keeps it in its address', bob.page.url().includes(`of=${x.id}`))
  await bob.shot('3-compare')
  await bob.ask('social/setMedia', b.id, { state: 'preparing' })
  await bob.go(`#/analysis/${x.id}`); await bob.page.reload()
  await bob.page.getByText(GPS).waitFor()
  ok('one of the films is replaced: by GPS again', true)
} catch (e) { ok(e.stack, false); if (shots) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shots}/fail-${i}.png` }) }
ok(`no error on a page${errors.length ? `: ${errors.join(' | ')}` : ''}`, !errors.length)
await browser.close()
rmSync(dir, { recursive: true, force: true })
process.exit(bad ? 1 : 0)
