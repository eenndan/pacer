// TEMPORARY (SRV-94): first pages as smoke.mjs opens them, many times, and what hangs where one does not come. node scripts/webkit-probe.mjs <seconds> [noroute]
import { spawn } from 'node:child_process'
import { execSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { open as openFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from './quiet.mjs'
const web = new URL('..', import.meta.url).pathname, SECONDS = Number(process.argv[2] ?? 60), routed = process.argv[3] !== 'noroute'
const server = spawn(process.execPath, [web + 'node_modules/vite/bin/vite.js', 'preview', '--port', '4555', '--strictPort', '--host', '127.0.0.1'], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok) => server.stdout.on('data', (d) => String(d).includes('4555') && ok()))
const url = 'http://127.0.0.1:4555/', end = Date.now() + SECONDS * 1000
const watch = () => {
  const log = window.__log = [], t = () => Math.round(performance.now()), open = new Map(); let n = 0
  window.__open = open
  const req = (q, what) => { const k = ++n; open.set(k, `${what} @${t()}`); const off = () => open.delete(k); q.addEventListener('success', off); q.addEventListener('error', off); return q }
  const io = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) { return req(io.apply(this, a), `idb.open ${a[0]}`) }
  for (const [P, ms] of [[IDBObjectStore, ['get', 'getAll', 'put', 'add', 'getKey', 'getAllKeys', 'delete']], [IDBIndex, ['get', 'getAll']]]) for (const m of ms) { const f = P.prototype[m]; P.prototype[m] = function (...a) { return req(f.apply(this, a), `${m} ${this.name}`) } }
  const f0 = window.fetch; window.fetch = function (...a) { const k = ++n; open.set(k, `fetch ${a[0]?.url ?? a[0]} @${t()}`); const p = f0.apply(this, a); p.finally(() => open.delete(k)).catch(() => {}); return p }
  new MutationObserver((all) => { for (const m of all) for (const l of m.addedNodes) if (l.tagName === 'LINK') { const k = ++n, s = `link ${l.rel} ${l.href.split('/').pop()}`; open.set(k, `${s} @${t()}`); l.addEventListener('load', () => open.delete(k)); l.addEventListener('error', () => { open.delete(k); log.push(`ERR ${s} ${t()}`) }) } }).observe(document, { childList: true, subtree: true })
  const nm = (e) => e?.nodeType === 1 ? `${e.tagName}.${e.className?.baseVal ?? e.className}#${(e.textContent ?? '').slice(0, 12)}${e.isConnected ? '' : '(gone)'} a=${e.closest('a')?.getAttribute('href')}` : String(e?.nodeName)
  for (const k of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'pointercancel', 'dragstart']) {
    addEventListener(k, (e) => log.push(`${k} ${nm(e.target)} at ${e.clientX},${e.clientY} trusted=${e.isTrusted} ${t()}`), true)
    addEventListener(k, (e) => setTimeout(() => log.push(`  after ${k}: prevented=${e.defaultPrevented} ${location.hash} ${t()}`)))
  }
  for (const k of ['hashchange', 'popstate', 'pagehide', 'blur', 'focus']) addEventListener(k, () => log.push(`${k} ${location.hash} ${t()}`), true)
  for (const k of ['replaceState', 'pushState']) { const f = History.prototype[k]; History.prototype[k] = function (...a) { log.push(`${k} ${JSON.stringify(a)} on ${location.hash} ${t()} ${new Error().stack.split('\n').slice(1, 4).map((l) => l.split('/').pop()).join('<')}`); return f.apply(this, a) } }
  addEventListener('DOMContentLoaded', () => log.push(`dcl ${t()}`)); addEventListener('load', () => log.push(`load ${t()}`))
  addEventListener('unhandledrejection', (e) => log.push(`rejected ${e.reason} ${t()}`)); addEventListener('error', (e) => log.push(`error ${e.message} ${t()}`), true)
  addEventListener('visibilitychange', () => log.push(`${document.visibilityState} ${t()}`), true)
  navigator.serviceWorker?.addEventListener('controllerchange', () => log.push(`controller ${t()}`))
  // Each kind of answer once in 100 ms: what stands still, and since when.
  const beat = window.__beat = {}, kinds = {
    channel: () => new Promise((ok) => { const c = (window.__c = new MessageChannel()); c.port1.onmessage = ok; c.port2.postMessage(0) }),
    idb: () => new Promise((ok, no) => { const q = io.call(indexedDB, 'probe', 1); q.onsuccess = () => { q.result.close(); ok() }; q.onerror = no }),
    fetch: () => f0('/?' + Math.random(), { cache: 'no-store' }).then((r) => r.arrayBuffer()),
    timer: () => new Promise((ok) => setTimeout(ok, 0)), lock: () => navigator.locks.request('p' + Math.random(), () => {}),
  }
  for (const [k, f] of Object.entries(kinds)) { beat[k] = { n: 0, max: 0, asked: 0 }; const go = () => { const b = beat[k]; b.asked = performance.now(); const next = () => { const d = performance.now() - b.asked; b.n++; if (d > b.max) { b.max = Math.round(d); b.when = Math.round(b.asked) } b.asked = 0; setTimeout(go, 100) }; f().then(next, next) }; go() }
  let frames = 0; const fr = () => { frames++; requestAnimationFrame(fr) }; requestAnimationFrame(fr); window.__frames = () => frames
}
let n = 0, miss = 0
// The machine's own pulse: a small write brought to the disk, and the clock of this process, over and over.
const slow = []
void (async () => { const f = await openFile(join(tmpdir(), 'pulse'), 'w'); for (;;) { const a = Date.now(); await f.write('x', 0); await f.sync(); const b = Date.now(); if (b - a > 300) slow.push([a, b - a]); await new Promise((ok) => setTimeout(ok, 50)); const c = Date.now() - b; if (c > 300) slow.push([b, c, 'clock']) } })()
const took = []
await Promise.all([1, 2].map(async () => { while (Date.now() < end) {
  const to = ['#/explore', '#/messages/th-rival'][n++ % 2], dir = mkdtempSync(join(tmpdir(), 'probe-')), c = await webkit.launchPersistentContext(dir, { headless: true, viewport: { width: 1440, height: 900 }, locale: 'en-GB', acceptDownloads: true })
  if (routed) await c.route((u) => !u.href.startsWith(url) && /^http/.test(u.protocol), (r) => r.abort())
  const said = [], pending = new Set()
  c.on('request', (r) => pending.add(r)); c.on('requestfinished', (r) => pending.delete(r)); c.on('requestfailed', (r) => { pending.delete(r); said.push(`failed ${r.url().split('/').pop()} ${r.failure()?.errorText}`) })
  await c.addInitScript(watch)
  const p = await c.newPage()
  p.setDefaultTimeout(20_000)
  p.on('console', (m) => said.push(`${m.type()}: ${m.text()}`)); p.on('pageerror', (e) => said.push(`pageerror ${e.message}`))
  const t0 = Date.now(), ok = await (async () => {
    await p.goto(url + to); await p.waitForLoadState('load')
    if (to === '#/explore') await p.getByRole('link', { name: 'Tracks', exact: true }).click({ timeout: 12_000 })
    await (to === '#/reviews' ? p.getByRole('link', { name: /What am I doing wrong here/ }) : to === '#/explore' ? p.getByRole('link', { name: /^Quillmere Park, / }).first() : p.getByRole('textbox', { name: /^Message to/ })).waitFor({ state: 'attached', timeout: 6_000 })
  })().then(() => true, () => false)
  took.push(Date.now() - t0)
  if (n === 3) console.log('one that went well:', JSON.stringify(await p.evaluate(() => window.__log)))
  if (!ok) {
    miss++
    const from = t0, beats = () => Promise.race([p.evaluate(() => Object.fromEntries(Object.entries(window.__beat).map(([k, b]) => [k, `${b.n}, longest ${b.max} at ${b.when}${b.asked ? `, waiting ${Math.round(performance.now() - b.asked)}` : ''}`]))), new Promise((ok) => setTimeout(() => ok('no answer'), 4000))]).catch(String)
    const ps = (() => { try { return execSync("ps -eo pid,ppid,stat,etimes,time,wchan:24,comm | grep -iE 'webkit|minibrow|pw_' | grep -v grep", { encoding: 'utf8' }) } catch (e) { return String(e) } })()
    console.log(`BEATS ${JSON.stringify(await beats())}\nPS\n${ps}\nMACHINE ${JSON.stringify(slow.filter(([a]) => a > from - 3000).map(([a, d, k]) => [a - from, d, k]))}`)
    for (let i = 0; i < 6; i++) { await new Promise((ok) => setTimeout(ok, 5000)); console.log(`  ${Date.now() - from} ms: busy ${await Promise.race([p.evaluate(() => document.querySelectorAll('[aria-busy=true]').length + ' ' + document.querySelector('main')?.innerText.length), new Promise((ok) => setTimeout(() => ok('?'), 3000))]).catch(String)} ${JSON.stringify(await beats())}`) }
    const is = await Promise.race([p.evaluate(() => ({ at: location.hash, now: Math.round(performance.now()), ready: document.readyState, seen: document.visibilityState, frames: window.__frames(), body: document.body.className, main: document.querySelector('main')?.innerText.slice(0, 200) ?? '(no main)', nav: !!document.querySelector('nav'), busy: [...document.querySelectorAll('[aria-busy=true]')].map((e) => e.className), open: [...window.__open.values()].slice(0, 25), log: window.__log, res: performance.getEntriesByType('resource').length, last: performance.getEntriesByType('resource').slice(-3).map((r) => `${r.name.split('/').pop()} ${Math.round(r.responseEnd)}`) })), new Promise((ok) => setTimeout(() => ok('the page does not answer'), 4000))]).catch((e) => String(e))
    console.log(`MISS ${to} after ${Date.now() - t0} ms, page ${n}\n  ${JSON.stringify(is)}\n  pending: ${[...pending].map((r) => r.url().split('/').pop()).slice(0, 20)}\n  said: ${said.slice(0, 12).join(' | ')}`)
    // Does it come if one waits, or if one asks again?
    await p.reload().catch(() => {}); console.log('  after a reload:', await p.getByRole('main').innerText({ timeout: 5000 }).then((x) => x.slice(0, 80).replace(/\n/g, ' '), (e) => e.message.split('\n')[0]))
  }
  await c.close(); rmSync(dir, { recursive: true, force: true })
} }))
took.sort((a, b) => a - b)
console.log(`machine: ${slow.length} pauses over 300 ms, the longest ${Math.max(0, ...slow.map((x) => x[1]))}`)
console.log(`${n} pages${routed ? '' : ', no route'}: ${miss} missed; ms median ${took[took.length >> 1]}, p99 ${took[Math.floor(took.length * 0.99)]}`)
server.kill(); process.exit(0)
