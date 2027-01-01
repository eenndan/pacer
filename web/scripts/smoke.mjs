// `npm run smoke` (WEB-227): the walks a person takes, on the built page (dist/) in one Chrome, a few side by side. What is on a page is found as a
// person finds it, by role and visible name, never by how it is styled. Every page of the run is watched: an error in the console or a request
// beyond its own address fails the walk it came from.
//
//   npm run build && npm run smoke                 all of it
//   npm run smoke -- compare,share                 the walks with one of these in their name; one that has `hand: true` runs only so
//   npm run smoke -- --dist DIR --jobs 2 --show    another build · how many at once (3) · with a window
//   npm run smoke -- --plain                         Chrome with no 3D at all, for a machine without a graphics chip (CI): the lap films are drawn the app's plain way
//   npm run smoke -- --browser webkit home,route   in Playwright's WebKit or Firefox. Their Linux builds are not Safari's or a person's Firefox: no walk that
//                                                  needs a film to play is asked of them on CI
//   npm run smoke -- --list                          their names, files and limits alone; with --shard 1/2, those of that machine
//   npm run smoke -- --times 20 friend-returns     each of them so many times: what fails now and then
//   npm run smoke -- --at 3.5                      as in so many days, or --at 2026-12-31T23:50Z: what will be red by the calendar alone. Pages and walks have that clock, workers have not
//   npm run smoke -- --throttle 6                  Chrome's processor so many times slower: what only CI's machine meets, here
//
// A walk that fails says at which step and leaves a picture in $SMOKE_PICTURES, if there is one.
//
// The walks are in walks/*.mjs, by area: a file there whose `default` is an object of them is loaded, and nothing is written down here. A walk is a function, or
// { as, walk } for a phone or another kind of browser, and is given ({ page, go, on, step }):
// `go`: to an address · `on(role, name)`: what is there by that name · `step`: names what follows, for the report

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statfsSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { AWAKE, awake } from './awake.mjs'
import { deal } from './edge-runner.mjs'
import { firefox, webkit } from './quiet.mjs'
import { after, args, dist, engine, show, web } from './smoke-kit.mjs'
import { guardWaits } from './wait-guard.mjs'

const jobs = Number(after('--jobs', 3)), [part, parts] = after('--shard', '1/1').split('/').map(Number), throttle = Number(after('--throttle', 1)), times = Number(after('--times', 1)), then = after('--at', '0'), only = args.filter((a) => !a.startsWith('--')).flatMap((a) => a.split(','))
/** Another clock, `by` ms on: here for the walks, and in each page before anything of its own. */
const clock = (by) => { const D = Date; globalThis.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + by])) } static now() { return D.now() + by } } }
const by = Number.isFinite(Number(then)) ? Number(then) * 864e5 : Date.parse(then) - Date.now()
if (!Number.isFinite(by)) { console.error('--at takes a number of days, or a date'); process.exit(2) }
if (by) clock(by)
if (!(Number.isInteger(times) && times > 0)) { console.error('--times takes a whole number from 1'); process.exit(2) }
const WALKS = {}, FILE = {}, LINES = {}   // LINES: where in its file each walk begins
for (const f of readdirSync(new URL('walks/', import.meta.url)).filter((f) => f.endsWith('.mjs')).sort()) {
  const its = (await import(`./walks/${f}`)).default
  if (!its || !Object.keys(its).length) throw new Error(`walks/${f} has no walks: they are its default export`)
  // Of two by one name in one file JavaScript keeps the later and says nothing: they are looked for as they are written.
  const source = readFileSync(new URL(`walks/${f}`, import.meta.url), 'utf8'), begins = [...source.matchAll(/^  '?([\w-]+)'?: (?=async|\{ as)/gm)], written = begins.map((m) => m[1]), twice = written.find((n, i) => written.indexOf(n) !== i)
  if (twice) throw new Error(`two walks in walks/${f} are called ${twice}`)
  // Those that are made (`...Object.fromEntries`), and what stands after the walks, are no named one's.
  LINES[f] = [...source.matchAll(/^(?:  '?([\w-]+)'?: (?=async|\{ as)|  \.\.\.|\})/gm)].map((m) => ({ name: m[1], line: source.slice(0, m.index).split('\n').length }))
  for (const [n, w] of Object.entries(its)) {
    if (FILE[n]) throw new Error(`two walks are called ${n}: in walks/${FILE[n]} and walks/${f}`)
    if (typeof (w.walk ?? w) !== 'function') throw new Error(`${n} in walks/${f} is no walk`)
    WALKS[n] = w; FILE[n] = f
  }
}
/** About how long a walk takes on GitHub's machine, in seconds, where that is far from DEFAULT_S (the medians of 28 December, of 30 runs): so are the parts of --shard made
 *  even, and the longest begin first. One that is not here is dealt out all the same. */
const FEW = process.env.GITHUB_EVENT_NAME === 'pull_request' && process.env.GITHUB_BASE_REF !== 'main'   // walks/large.mjs: a third of the pages then
const DEFAULT_S = 8, LONG = { 'every-ring-is-seen': 170, 'nothing-moves-by-itself': 240, 'every-press-by-a-thumb': 40, 'typed-and-slipped': FEW ? 185 : 330, 'every-page-in-the-sun': 222, 'films-in-the-sun': 75, 'days-go-by': 160, 'every-page-large': 149, 'new-states-in-the-sun': 130, 'more-states-in-the-sun': 105, 'every-route-keys': 119, 'every-page-320': 87, 'every-page-tablet': 100, 'every-page-tablet-dark': 100, 'first-window': 70, 'focus-in-one-step': 190, 'every-route-large': 85, 'every-sheet-at-400': FEW ? 90 : 225, 'every-sheet-in-large-letters': FEW ? 90 : 188, 'puzzle-by-day': 71, 'three-people': 50, 'compare-sent-in-its-colours': 49, 'compare-got-on-a-phone': 47, 'compare-sent-as-it-stood': 45, 'compare-plays-on-arrival': 42, 'readable': 39, 'compare-sent-in-its-colours-wide': 38, 'every-route-phone': 36, 'own-phone-locks': 36, 'compare-no-drag': 35, 'compare-note-keeps-its-place-phone': 34, 'compare-slow-machine': 34, 'own-laps': 33, 'compare-send-stays': 32, 'every-route-computer': 29, 'compare-phone-films': 28, 'compare-three-and-freeze': 28, 'compare-note-keeps-its-place': 27, 'friend-returns': 25, 'compare-film-of-a-newcomer': 25, 'compare-told-on-a-phone': 23, 'styles-of-other-pages': 22, 'fair-reference': 22, 'logger-file': 21, 'talk-no-recorder': 21, 'compare-large-text': 20, 'link-says-where': 20, 'compare-plain-video': 20 }, secs = (n) => LONG[n] ?? DEFAULT_S
/** How long one may take before it is called stuck: twice its time, in no less than three minutes. The slowest of 30 runs took 1.7 times its own. Without an end 'days-go-by' once stood for nine
 *  minutes, until GitHub cut the machine off, and nobody was told which walk it was, nor where (SRV-94). */
const most = (n) => Math.max(180, 2 * secs(n)) * throttle
/** `hand: true`: one that runs only where it is asked for by name. It presses whatever there is, and what then happens is not the same twice on a slow machine. */
const ALL = Object.keys(WALKS).filter((n) => (only.length ? only.some((o) => n.includes(o)) : !WALKS[n].hand))
if (!(part >= 1 && part <= parts)) { console.error('--shard takes I/N, 1 ≤ I ≤ N'); process.exit(2) }
const NAMES = deal(ALL, parts, secs)[part - 1]   // --shard 1/2: each walk is in exactly one part

// ---- the run ----------------------------------------------------------------------------------------------

const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
async function preview() {
  const port = await freePort(), server = spawn(process.execPath, [join(web, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--outDir', dist], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((ok, no) => { server.stdout.on('data', (d) => String(d).includes(String(port)) && ok()); server.on('exit', (c) => no(new Error(`vite preview exited ${c}: is there a build in ${dist}?`))) })
  return { url: `http://127.0.0.1:${port}/`, server }
}

if (!NAMES.length) { console.error(`no walk is called that: ${Object.keys(WALKS).join(', ')}`); process.exit(2) }
if (args.includes('--list')) { for (const n of NAMES) console.log(`${n}  ${FILE[n]}  ${most(n)} s`); process.exit(0) }
const t0 = Date.now(), s = (ms) => `${(ms / 1000).toFixed(1)} s`
const { url, server } = await preview()
if (by) console.log(`      as at ${new Date().toISOString().slice(0, 16)}`)
// No name leads anywhere but to this machine: what a page asked of another place would fail, and be seen, and not go out.
const plain = args.includes('--plain')
const browser = engine === 'chrome'
  ? await chromium.launch({ channel: 'chrome', headless: !show, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--autoplay-policy=no-user-gesture-required', ...(plain ? ['--disable-gpu', '--disable-software-rasterizer', ...AWAKE] : [])] })
  : engine === 'webkit' ? await ownProfiles() : await firefox.launch({ headless: !show })
// In each context, also of a browser that a walk opens itself.
if (by) { const open = browser.newContext.bind(browser); browser.newContext = async (o) => { const c = await open(o); await c.addInitScript(clock, by); return c } }
/** Contexts of WebKit, each with a folder of its own: Playwright's usual ones are private windows, which keep no files (SRV-68). In memory where there is such
 *  a place, as Chrome's are anyway: the disk of GitHub's machines stands still for seconds now and then, and every page with it (SRV-94: 4.3 s seen). */
async function ownProfiles() {
  let plain   // what another has kept can be given to such a one alone
  const free = (d) => { const s = statfsSync(d); return s.bavail * s.bsize }, room = existsSync('/dev/shm') && free('/dev/shm') > 2 ** 31 ? '/dev/shm' : tmpdir()
  const dirs = new Set(), b = {
    newContext: async (o) => {
      if (o?.storageState) return (plain ??= await webkit.launch({ headless: !show })).newContext(o)
      const dir = mkdtempSync(join(room, 'pacer-smoke-')), ctx = await webkit.launchPersistentContext(dir, { headless: !show, viewport: { width: 1280, height: 720 }, ...o })
      dirs.add(dir)
      ctx.on('close', () => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); dirs.delete(dir) } catch { /* it still writes there: at the end */ } })
      ctx.browser = () => b
      return ctx
    },
    close: async () => { await plain?.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true, maxRetries: 5 }) },
  }
  return b
}
/** On a new machine the graphics' software driver (Mesa) compiles each shader the first time, and keeps it on the disk. Meanwhile WebKit draws nothing, for up to 15 s, and a press
 *  is not answered: 'analysis-post', among the first, was red by that (SRV-94). So a page with the drawn world and two films comes before the walks, until it draws evenly. */
async function shaders() {
  const from = Date.now(), c = await browser.newContext(), p = await c.newPage()
  await c.route((u) => !u.href.startsWith(url) && /^http/.test(u.protocol), (r) => r.abort())   // it is not watched, and asks nobody else either
  const how = await p.goto(`${url}#/compare/s156/s1`).then(() => p.waitForFunction(() => {
    const now = performance.now(), w = (window.drawn ??= { last: now, since: now })
    if (now - w.last > 500) w.since = now
    w.last = now
    const films = [...document.querySelectorAll('video')]
    return films.length > 1 && films.every((v) => v.readyState > 1) && now - w.since > 2000
  }, null, { timeout: 45_000 })).then(() => 'drew evenly after', (e) => `did not draw evenly (${e.message.split('\n')[0]}) in`)
  await c.close()
  console.log(`      the first page ${how} ${s(Date.now() - from)}`)
}
let bad = 0, asked = 0, cut = false, woken = 0
/** Which walk under way each page is of. */
const whose = new WeakMap()
const lookAfter = engine === 'chrome' && plain ? awake(browser, (p) => {
  const w = whose.get(p)
  woken++
  console.log(`      ${w.name}: Chrome drew nothing more, and its drawing was begun anew (awake.mjs)`)
  if (++w.woken > 1) w.wrong.push(`Chrome stopped drawing ${w.woken} times in this walk alone: once is Chrome's, more is what the page asks of it`)
}) : null
const abroad = new Set()

/** In the page, once its walk has failed: where it is, what still loads, and its first words. */
const shown = () => {
  const busy = [...document.querySelectorAll('[aria-busy=true]')].map((e) => e.className || e.tagName), late = [...document.querySelectorAll('link[rel=stylesheet]')].filter((l) => !l.sheet).map((l) => l.href.split('/').pop())
  const words = (['dialog[open], [role=dialog]', 'main'].flatMap((q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).slice(-1))[0] ?? document.body).innerText.replace(/\s+/g, ' ').slice(0, 300)
  return `${location.hash || '#'} (${document.readyState}${busy.length ? `, still busy: ${busy.slice(0, 4).join(', ')}` : ''}${late.length ? `, style sheets not here: ${late.slice(0, 4).join(', ')}` : ''}): "${words}"`
}

/** How often it draws in a second: with none the browser stands still, whatever the page does, and no press comes through (SRV-94). */
const frames = () => new Promise((ok) => { let n = 0; const f = () => { n++; requestAnimationFrame(f) }; requestAnimationFrame(f); setTimeout(() => ok(n), 1000) })

/** `f`'s answer, or null after `ms`. */
const within = (ms, f) => Promise.race([f, new Promise((ok) => setTimeout(ok, ms, null))]).catch(() => null)

/** Those that came near their limit: told of while they are well, and not first when one is red. On GitHub it stands at the run as a warning; near.mjs has it for all runs of a day. */
const NEAR = 0.75, close = []

/** What each walk under way has found wrong, by its name. */
const under = []
/** A promise nobody waits for failed, or a listener threw: in a route a walk has set, say. It ended the whole part of the run, with no walk named and none after it (SRV-94). It is the
 *  walk's whose line it is, also of one that has said "ok"; the others go on. */
function lost(e) {
  if (e?.code === 'EPIPE') return void end(1)   // nobody reads any more: to say so would be the next such error, without end
  const [, file, at] = /walks\/([\w-]+\.mjs):(\d+)/.exec(e?.stack ?? '') ?? [], named = LINES[file]?.findLast((w) => w.line <= at)?.name
  // Of a made one the line says the file alone: it is the only such walk under way, or stays without a name.
  const made = named ? [] : under.filter((u) => FILE[u.name] === file && !LINES[file].some((w) => w.name === u.name)), name = named ?? (new Set(made.map((u) => u.name)).size === 1 ? made[0].name : undefined), theirs = under.filter((u) => u.name === name)
  const said = `nobody waited for this${file ? `, walks/${file} line ${at}` : ''}: ${String(e?.message ?? e).replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim()).slice(0, 4).join('\n        ')}`
  if (theirs.length) return theirs.forEach((u) => u.wrong.push(said))
  bad++
  console.log(`FAIL  ${name ?? (file ? `a walk of ${file}` : 'no walk that is known')}  ${said}`)
}
process.on('uncaughtException', lost)   // of a promise too

async function run(name) {
  const { walk = WALKS[name], as, pending } = WALKS[name], from = Date.now(), wrong = [], waits = [], mine = { name, wrong, from, at: '', woken: 0 }
  under.push(mine)
  let page, told
  const cared = (p) => { whose.set(p, mine); void lookAfter?.(p) }
  const watched = (p) => {
    cared(p)
    p.setDefaultTimeout(20_000)
    // With when it was: a file that did not come to a page on its way out is another matter than one that a page in use went without, and the log told neither
    // (`review-words-stay` in Firefox, SRV-94).
    let moved = -Infinity
    const blame = (said, now = Date.now()) => {
      if (wrong.some((w) => w.startsWith(said))) return
      const at = `${said} [${mine.at ? `${mine.at}: ` : ''}${moved > 0 ? `${s(now - moved)} after it was last loaded` : 'before it was loaded'}`, i = wrong.push(`${at}]`) - 1
      if (p.isClosed()) wrong[i] = `${at}, and closed by then]`
      else p.once('close', () => { if (Date.now() - now < 2000) wrong[i] = `${at}, and ${s(Date.now() - now)} before it was closed]` })
    }
    p.on('pageerror', (e) => {
      if (engine === 'webkit' && /^ResizeObserver loop completed/.test(e.message)) return
      const said = `page error: ${e.message}`, now = Date.now()
      if (engine !== 'firefox' || !/dynamically imported module: \S+\.worker-/.test(said)) return void blame(said, now)
      // What a worker still asks for as its page is closed or left is cut off, and nobody misses it (`review-words-stay`, three times on GitHub). In a page that stays it is a fault as before.
      waits.push(new Promise((ok) => setTimeout(() => { if (Math.abs(moved - now) > 1000 && !p.isClosed()) blame(said, now); ok() }, 1000)))
    })
    // Firefox says this of every file a reload cut off, and Playwright's own part in it so of a worker (chrome://juggler, SRV-94). Said at any other time, the file
    // did not come: that stays a fault.
    // WebKit says its own of the kept pictures (world/poster.ts) a reload cut off (WEB-341).
    p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) moved = Date.now() })
    p.on('console', (m) => {
      if (m.type() !== 'error') return
      const said = `console: ${m.text()} (${p.url().split('#')[1] ?? ''})`, now = Date.now()
      // WebKit says so of a <video> let go while it was reading its file (SRV-68). A picture that is missing is a walk's to see.
      if (engine === 'webkit' && /WebKitBlobResource error 1\./.test(said)) return
      const cut = { firefox: /A ServiceWorker intercepted the request|NS_BINDING_ABORTED.*chrome:\/\/juggler\//, webkit: /Cache API operation failed: Context is stopped/ }[engine]
      if (!cut?.test(said)) return void blame(said)
      // Of a worker, as above: where its page is closed by then nobody misses it (`review-words-stay` in Firefox, 1 January 2027).
      waits.push(new Promise((ok) => setTimeout(() => { if (Math.abs(moved - now) > 1000 && !(engine === 'firefox' && /\.worker-/.test(said) && p.isClosed())) blame(said, now); ok() }, 1000)))
    })
  }
  // A second tab is closed by its walk as that fails, before anybody could look: what it showed is asked of it then (a press in one came to nothing, and the log told of the first alone).
  const last = [], tells = (p) => { const close = p.close.bind(p); p.close = async (...a) => { const at = p.url(); if (at !== 'about:blank') last.push(await within(1000, p.evaluate(shown))); return close(...a) } }
  // A browser of somebody's own: nothing in one is in another.
  const all = [], open = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', acceptDownloads: true, ...as, ...(engine === 'firefox' ? { isMobile: undefined } : {}) })
    if (engine !== 'chrome') await ctx.route((u) => !u.href.startsWith(url) && /^http/.test(u.protocol), (r) => r.abort())
    all.push(ctx)
    // One a walk opens by itself is looked at and closed with the rest: stuck in there, it was neither told of nor ended.
    const b = ctx.browser(), its = Object.create(b, { newContext: { value: async (o) => { const c = await b.newContext(o); all.push(c); c.on('page', cared); c.on('page', tells); return c } } })
    ctx.browser = () => its
    ctx.on('page', watched)
    ctx.on('page', tells)
    ctx.on('request', (r) => { const u = r.url(); asked++; if (!u.startsWith(url) && !/^(data|blob):/.test(u)) { abroad.add(u); wrong.push(`asked for ${u}`) } })
    await ctx.addInitScript(() => {
      addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`))
      // Where the dialog for a file would open: into the browser's own files, by its name.
      window.showSaveFilePicker = async (o) => { window.__saved = o?.suggestedName ?? 'file'; return (await navigator.storage.getDirectory()).getFileHandle(window.__saved, { create: true }) }
    })
    return ctx
  }
  // From one address of the app to another: by its own hand, and at once. Playwright's goto takes any change of address within the page for its arrival: Compare had just written
  // its `?ch=…`, the reload that followed overtook the way to Home, and a friend's lap was said to be missing there (`friend-returns`, SRV-94).
  const reach = async (page, to) => {
    if (to.startsWith('#') && page.url().startsWith(`${url}#`) && !page.url().endsWith(to)) await page.evaluate((h) => { location.hash = h }, to)
    else await page.goto(url + to)
    await page.waitForLoadState('load')
  }
  const hands = (page) => ({ page, go: (to) => reach(page, to), on: (role, name) => page.getByRole(role, { name, ...(typeof name === 'string' ? { exact: true } : {}) }) })
  try {
    const over = new Promise((_, no) => { told = setTimeout(() => no(new Error(`it is stuck: not at its end after ${most(name)} s`)), most(name) * 1000) })
    const said = await Promise.race([over, (async () => {
      const ctx = await open()
      page = guardWaits(await ctx.newPage())
      if (throttle > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle })
      const said = await walk({
        ctx, url, ...hands(page), person: async () => hands(page = await (await open()).newPage()),
        step: (what) => { mine.at = what },
      })
      await Promise.all(waits)
      return said
    })()])
    // What it has set to answer for the server may be at it still: that is over with the walk.
    for (const c of all) await Promise.all([c, ...c.pages()].map((x) => x.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})))   // it may have closed one itself
    if (wrong.length) throw new Error([...new Set(wrong)].slice(0, 5).join('\n        '))
    const took = (Date.now() - from) / 1000
    if (took > NEAR * most(name)) close.push([name, took])
    console.log(`ok    ${name}  ${s(Date.now() - from)}${said ? `  ${said}` : ''}`)
  } catch (e) {
    if (cut) return   // its page was closed under it, and it has been named
    const known = pending
    if (!known) bad++
    // The end of a long log too: cut after "retrying click action", it hid that the button was taken away (SRV-86).
    const lines = String(e.message).replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim() && !/Call log/.test(l)), line = /(walks\/[\w-]+\.mjs):(\d+)/.exec(e.stack ?? '')
    console.log(`${known ? 'later' : 'FAIL '} ${name}  ${s(Date.now() - from)}  ${known ? `(${known}) ` : ''}${mine.at && `[${mine.at}] `}${line ? `${line[1]} line ${line[2]}: ` : ''}${[...lines.slice(0, 40), ...(lines.length > 60 ? ['…'] : []), ...lines.slice(Math.max(7, lines.length - 6))].join('\n        ')}${wrong.length ? `\n        and ${[...new Set(wrong)].slice(0, 3).join('; ')}` : ''}`)
    // The pictures are not always to be had, and the log is: what each page showed then.
    for (const p of all.flatMap((c) => c.pages()).filter((p) => p.url() !== 'about:blank')) {
      const is = await within(3000, p.evaluate(shown)), drew = await within(3000, p.evaluate(frames))
      console.log(`        it showed ${is ?? 'nothing it could tell of'}, and drew ${drew ?? 'no answer to how many'} frames in a second`)
    }
    for (const is of last.slice(-3)) console.log(`        closed by then, it had shown ${is ?? 'nothing it could tell of'}`)
    if (process.env.SMOKE_PICTURES) for (const [i, p] of all.flatMap((c) => c.pages()).filter((p) => p.url() !== 'about:blank').entries()) await p.screenshot({ path: join(process.env.SMOKE_PICTURES, `${name}${i ? `-${i}` : ''}${times > 1 ? `-${from}` : ''}.png`) }).catch(() => {})
  } finally {
    clearTimeout(told)
    under.splice(under.indexOf(mine), 1)
    for (const c of all) { for (const x of [c, ...c.pages()]) await within(5000, x.unrouteAll({ behavior: 'ignoreErrors' })); await within(15_000, c.close()) }
  }
}
const end = async (code) => { await within(5000, browser.close()); server.removeAllListeners('exit'); server.kill(); process.exit(code) }
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { cut = true; for (const u of under) console.log(`CUT   ${u.name}  after ${s(Date.now() - u.from)}${u.at && `  [${u.at}]`}`); void end(130) })
const left = Array.from({ length: times }, () => NAMES).flat()
try {
  if (engine === 'webkit' && process.platform === 'linux') await shaders()
  await Promise.all(Array.from({ length: Math.min(jobs, left.length) }, async () => { for (let n; (n = left.shift());) await run(n).catch(lost) }))
  if (cut) await new Promise(() => {})   // it ends as one that was cut off, and not as all well
  console.log(`${NAMES.length} walks${times > 1 ? `, ${times} times each` : ''}, ${bad ? `${bad} failed` : 'all well'}; ${asked} requests, ${abroad.size} beyond the page's own address${woken ? `; Chrome woken ${woken} times` : ''}; ${s(Date.now() - t0)}`)
  for (const [n, took] of close) console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=A walk near its limit::' : '      near its limit: '}${n} took ${took.toFixed(0)} s, and is called stuck after ${most(n)}. Deal it into two, or put its time in LONG right (web/scripts/smoke.mjs).`)
} catch (e) { bad++; console.error(e) }   // not left to `lost`: with a browser and a server open the run would never end
await end(bad ? 1 : 0)
