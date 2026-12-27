// Temporary (SRV-94): where a browser stops drawing on GitHub's machines, what it waits for. node scripts/probe.mjs chrome|webkit <seconds>
import { execSync, spawn } from 'node:child_process'
import { chromium, webkit } from 'playwright'
const [, , engine = 'chrome', SEC = '400', channel = 'chrome', without = ''] = process.argv, PORT = 8861, B = `http://127.0.0.1:${PORT}`, end = Date.now() + SEC * 1000, wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
for (let i = 0; i < 60 && !(await fetch(B).then((r) => r.ok, () => false)); i++) await wait(250)
const F = () => { let last = performance.now(); window.N = 0; const f = () => { window.N++; last = performance.now(); window.L = last; requestAnimationFrame(f) }; requestAnimationFrame(f) }
const since = (p) => Promise.race([p.evaluate(() => performance.now() - window.L), wait(4000).then(() => 'no answer')])
const ps = () => execSync("ps -eo pcpu,pmem,rss,stat,wchan:20,args --sort=-pcpu | grep -iE 'chrome|webkit|wpe|minibrowser' | grep -v grep | head -9 | cut -c1-210; uptime; free -m | sed -n 2p; df -m /dev/shm /tmp | tail -2", { encoding: 'utf8' })
const seen = (p) => Promise.race([p.evaluate(() => ({ vis: document.visibilityState, vt: !!document.activeViewTransition, anim: document.getAnimations().length, videos: [...document.querySelectorAll('video')].map((v) => [v.closest('[data-id]')?.dataset.id, v.className, v.paused ? 'paused' : 'plays', v.readyState, +v.currentTime.toFixed(2), v.networkState]), canvases: [...document.querySelectorAll('canvas')].filter((c) => c.checkVisibility()).map((c) => `${c.width}x${c.height}`).join(' '), css: [...document.querySelectorAll('link[rel=stylesheet]')].filter((l) => !l.sheet).map((l) => l.href.split('/').pop()) })), wait(4000).then(() => 'no answer')])
const OFF = { hidden: () => { addEventListener('DOMContentLoaded', () => { const e = document.createElement('style'); e.textContent = '.w-item[inert]{content-visibility:hidden}'; document.head.append(e) }) }, films: () => { delete window.VideoEncoder }, bitmaps: () => { delete window.OffscreenCanvas } }
const stacks = () => { try { console.log(execSync("for p in $(ps -eo pid,pcpu,args --sort=-pcpu | grep [W]PEWebProcess | awk '$2>40{print $1}' | head -2); do echo \"== $p $(ps -o pcpu=,etimes= -p $p)\"; sudo timeout 20 gdb -p $p -batch -ex 'thread apply all bt 14' 2>/dev/null | grep '^#\\|^Thread' | sed 's#/home/runner[^ ]*/##; s#0x0000##' | cut -c1-170; done", { encoding: 'utf8', timeout: 90_000 })) } catch (e) { console.log('no stacks', e.message.slice(0, 200)) } }
const FLAGS = { tiles: ['--default-tile-width=2048', '--default-tile-height=2048'], gl: ['--enable-unsafe-swiftshader', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--use-angle=swiftshader'] }[without] ?? []
if (FLAGS.length) console.log('with', FLAGS)
let turns = 0, stalls = 0
/** Records all the while, the last of it kept: what the standing page's drawing had begun and not ended. */
let tape = null
async function record(b) {
  const cdp = await b.newBrowserCDPSession(), ev = []; tape = { cdp, ev }
  cdp.on('Tracing.dataCollected', (d) => { for (const e of d.value) ev.push(e) })
  await cdp.send('Tracing.start', { traceConfig: { recordMode: 'recordContinuously', traceBufferSizeInKb: 60_000, includedCategories: ['cc', '__metadata'], excludedCategories: ['*'] }, transferMode: 'ReportEvents' })
}
async function played(b) {
  const { cdp, ev } = tape, done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok)), t = Date.now()
  await cdp.send('Tracing.end'); await Promise.race([done, wait(90_000)]); tape = null
  ev.sort((x, y) => x.ts - y.ts)
  const name = new Map(ev.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid}.${e.tid}`, e.args.name])), th = (e) => name.get(`${e.pid}.${e.tid}`), real = ev.filter((e) => e.ph !== 'M' && e.ts), end = real.at(-1)?.ts ?? 0
  console.log(`  TAPE ${ev.length} events, ${((end - (real[0]?.ts ?? 0)) / 1e6).toFixed(1)} s, read in ${Date.now() - t} ms`)
  const act = /ActivateSyncTree/, last = new Map(), says = new Map()
  for (const e of real) { if (act.test(e.name)) last.set(e.pid, e.ts); if (/DidNotProduceFrame/.test(e.name) && end - e.ts < 1e6) says.set(e.pid, (says.get(e.pid) ?? 0) + 1) }
  for (const [pid, n] of says) { const at = last.get(pid); if (n < 20 || !at || end - at < 2e6) continue
    const mine = real.filter((e) => e.pid === pid), ms = (e) => ((e.ts - at) / 1000).toFixed(2), say = (e) => `${ms(e)} ${th(e)}/${e.tid} ${e.ph} ${e.name}${e.dur ? ` ${(e.dur / 1000).toFixed(2)}ms` : ''} ${JSON.stringify(e.args).slice(0, 240)}`
    console.log(`  THE STANDING PAGE ${pid}: its last tree became active ${((end - at) / 1e6).toFixed(1)} s before the end`)
    const tile = mine.filter((e) => /Raster|Decode|TileTask|TileManager|Activat|Commit|PrepareTiles|WorkerPool/i.test(e.name) && !/SetNeedsCommit|SolidColor|WaitForCommit|SendBeginMain|ReduceCache/.test(e.name) && e.ts > at - 100_000 && !(/SchedulerStateMachine|ThrottleSend/.test(e.name)))
    console.log('   tiles, from 30 ms before:\n    ' + tile.slice(-170).map(say).join('\n    '))
    const pool = new Map(), late = mine.filter((e) => /ThreadPool_RunTask/.test(e.name) && e.ts > at); for (const e of late) { const k = `${th(e)}/${e.tid} ${JSON.stringify(e.args).replace(/"(sequence|task_id|trace_id|execution_id|chrome_task_annotator)[^,}]*[,}]/g, '').slice(0, 300)}`; const v = pool.get(k) ?? [0, 0, 0]; v[0]++; v[1] = Math.max(v[1], e.dur ?? 0); v[2] += e.dur ?? 0; pool.set(k, v) }
    console.log('   the pool since:\n    ' + [...pool].sort((x, y) => y[1][2] - x[1][2]).slice(0, 40).map(([k, v]) => `${v[0]}x, longest ${(v[1] / 1000).toFixed(1)} ms, together ${(v[2] / 1000).toFixed(0)} ms ${k}`).join('\n    '))
    const open = new Map(); for (const e of mine) { const k = `${e.tid}`; if (e.ph === 'B') (open.get(k) ?? open.set(k, []).get(k)).push(e); if (e.ph === 'E') open.get(k)?.pop() }
    console.log('   begun and not ended:', [...open.values()].flat().slice(0, 20).map(say).join('\n    '))
  }
}
async function trace(b) {
  const cdp = await b.newBrowserCDPSession(), ev = []
  cdp.on('Tracing.dataCollected', (d) => ev.push(...d.value))
  const done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok))
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['cc', 'viz', 'toplevel', 'sequence_manager', 'renderer.scheduler', 'disabled-by-default-renderer.scheduler', 'disabled-by-default-renderer.scheduler.debug', 'devtools.timeline', 'scheduler', 'gpu', 'media', 'blink', 'benchmark', 'disabled-by-default-cc.debug.scheduler', 'disabled-by-default-viz.surface_lifecycle', 'disabled-by-default-cc.debug.scheduler.frames', '__metadata'] }, transferMode: 'ReportEvents' })
  await wait(2500); await cdp.send('Tracing.end'); await Promise.race([done, wait(15_000)])
  const name = new Map(ev.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid}.${e.tid}`, e.args.name])), pname = new Map(ev.filter((e) => e.name === 'process_name').map((e) => [e.pid, e.args.name])), count = new Map(), sample = new Map()
  for (const e of ev) { if (e.ph === 'M') continue; const k = `${pname.get(e.pid)} ${e.pid} ${name.get(`${e.pid}.${e.tid}`)}: ${e.name}`; count.set(k, (count.get(k) ?? 0) + 1); if (/Scheduler|state|Activat|Surface/i.test(e.name)) sample.set(k, JSON.stringify(e.args).slice(0, 1500)) }
  // What the standing page itself did: its process is the one whose compositor says it produced no frame and never drew.
  const made = new Map(), pids = new Set(ev.filter((e) => /DidNotProduceFrame/.test(e.name)).map((e) => e.pid))
  for (const e of ev) if (e.name === 'ProxyMain::BeginMainFrame') made.set(e.pid, (made.get(e.pid) ?? 0) + 1)
  for (const pid of pids) if ((made.get(pid) ?? 0) < 6 && /Renderer/.test(pname.get(pid))) {
    const n = new Map(); let st
    for (const e of ev) if (e.pid === pid && e.ph !== 'M') { const t = name.get(`${pid}.${e.tid}`); const k = `${t}: ${e.name}`; if (!/VideoEncoder|DedicatedWorker/.test(k)) n.set(k, (n.get(k) ?? 0) + 1); if (/SchedulerStateMachine|ScheduledTasksState/.test(e.name) && JSON.stringify(e.args).length > 300) st = e }
    console.log(`  STANDS: ${pid}, main frames ${made.get(pid) ?? 0}\n   ` + [...n].sort((a, b) => b[1] - a[1]).slice(0, 90).map(([k, v]) => `${v} ${k}`).join('\n   '))
    console.log('  STATE', JSON.stringify(st?.args).slice(0, 7000))
    const main = ev.filter((e) => e.pid === pid && name.get(`${pid}.${e.tid}`) === 'CrRendererMain' && e.dur > 0).sort((a, b) => b.dur - a.dur).slice(0, 12)
    console.log('  LONGEST ON MAIN', main.map((e) => `${e.name} ${(e.dur / 1000).toFixed(1)} ms ${JSON.stringify(e.args).slice(0, 160)}`).join('\n   '))
  }
  console.log('  trace', ev.length, '\n   ' + [...count].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, n]) => `${n} ${k}`).join('\n   '))
  console.log('  samples\n   ' + [...sample].slice(0, 16).map(([k, v]) => `${k} ${v}`).join('\n   '))
}
/** Said once a page has drawn nothing for 4 s; then what brings it back. */
async function look(b, p, what, others) {
  let g = await since(p)
  if (typeof g === 'number' && g < 3000) return false
  stalls++
  if (tape) await played(b).catch((e) => console.log('no tape', e.message))
  console.log(`\nSTALL ${stalls}: ${what}, no frame for ${g}`, JSON.stringify(await seen(p)))
  console.log('  others:', JSON.stringify(await Promise.all(others().filter((q) => q !== p).map(since))))
  console.log(ps())
  if (engine === 'chrome' && stalls < 0) await trace(b).catch((e) => console.log('no trace', e.message))
  for (const [how, f] of [['nothing', () => {}], ['a question', () => p.evaluate(() => document.body.offsetHeight)], ['a style changed', () => p.evaluate(() => { document.body.style.outline = '1px solid red' })], ['the films paused', () => p.evaluate(() => document.querySelectorAll('video').forEach((v) => v.pause()))], ['the films gone', () => p.evaluate(() => document.querySelectorAll('video').forEach((v) => { v.removeAttribute('src'); v.load() }))], ['canvases gone', () => p.evaluate(() => document.querySelectorAll('canvas').forEach((c) => c.remove()))], ['another size', () => p.setViewportSize({ width: 401, height: 800 })], ['a picture taken', () => p.screenshot({ timeout: 5000 })]]) {
    await Promise.race([Promise.resolve().then(f).catch((e) => console.log(`   (${e.message.split('\n')[0]})`)), wait(6000)])
    await wait(2000); g = await since(p)
    console.log(`  after ${how}: ${typeof g === 'number' && g < 1500 ? 'IT DRAWS' : g}`)
    if (typeof g === 'number' && g < 1500) break
  }
  return true
}
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, open = new Set(), others = () => [...open]
if (engine === 'chrome') {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--autoplay-policy=no-user-gesture-required', ...(without === 'gl' ? [] : ['--disable-gpu', '--disable-software-rasterizer']), ...FLAGS] })
  console.log('browser', b.version())

  const page = async (o) => { const c = await b.newContext(o), p = await c.newPage(); await p.addInitScript(F); if (OFF[without]) await p.addInitScript(OFF[without]); open.add(p); return [p, async () => { open.delete(p); await c.close() }] }
  const watch = async () => { while (Date.now() < end) { const [p, close] = await page(phone); try { await p.goto(`${B}/#/watch`); await p.waitForSelector('.w-item'); for (let i = 0; i < 3 && Date.now() < end; i++) { if (i) await p.keyboard.press('ArrowDown'); turns++; let ok = false; for (let k = 0; k < 40 && !ok; k++) { await wait(300); if (await look(b, p, `watch, lap ${i + 1}`, others)) { i = 9; break } ok = await p.evaluate(() => { const v = document.querySelector('.w-item:not([inert]) video.seen'); return !!v && !v.paused && v.currentTime > 0.5 }) } await wait(700) } } catch (e) { console.log('watch:', e.message.split('\n')[0]) } await close() } }
  const R = ['#/compare/s156/s1?p=c2', '#/', '#/lap/s1', '#/compare/s1/s2?v=wipe', '#/session/s1', '#/analysis/new?a=s1&b=s156']
  const other = async () => { for (let i = 0; Date.now() < end; i++) { const [p, close] = await page(i % 2 ? { viewport: { width: 1440, height: 900 } } : phone); try { await p.goto(`${B}/${R[i % R.length]}`); for (let j = 0; j < 6; j++) { await wait(900); await p.mouse.wheel(0, 500); if (await look(b, p, R[i % R.length], others)) break } } catch (e) { console.log('other:', e.message.split('\n')[0]) } await close() } }
  await Promise.all([watch(), watch(), other()])
  await b.close()
} else {
  let emptied = 0
  // Without what the graphics' software driver keeps of its shaders on the disk, is it as slow again as on a new machine?
  setInterval(() => { if (without === 'cold') { emptied++; execSync('rm -rf ~/.cache/mesa_shader_cache* || rm -rf ~/.cache/mesa_shader_cache* || true'); console.log('EMPTIED at turn', turns) } }, 45_000)
  console.log(execSync('ls -la ~/.cache; du -sh ~/.cache/mesa* 2>/dev/null || true', { encoding: 'utf8' }))
  const one = async (k) => { for (let i = 0; Date.now() < end; i++) { const t0 = Date.now(), c = await webkit.launchPersistentContext(`/dev/shm/probe-${k}-${i}`, { viewport: { width: 1280, height: 720 } }), p = await c.newPage(); open.add(p); await p.addInitScript(F)
    const net = new Set(), log = []; p.on('request', (r) => net.add(r.url().slice(B.length))); for (const e of ['requestfinished', 'requestfailed']) p.on(e, (r) => { net.delete(r.url().slice(B.length)); if (e === 'requestfailed') log.push(r.url().slice(B.length)) })
    try {
      const t = Date.now(); await p.goto(`${B}/#/compare/s156/s1`); const post = p.getByRole('button', { name: 'Post comparison' }).first(); await post.waitFor(); turns++
      const click = post.click({ timeout: 20_000 }).then(() => 'clicked', (e) => `not clicked: ${e.message.split('\n').slice(-2).join(' ')}`)
      const how = await Promise.race([click, wait(6000).then(() => 'late')])
      if (how !== 'clicked') { console.log(`\nLATE at the press, ${Date.now() - t} ms after the start; still asked for: ${[...net].slice(0, 12)}; failed: ${log.slice(-6)}`); await look(null, p, 'compare, at the press', others); console.log('  no frame for', await since(p), JSON.stringify(await seen(p))); console.log(ps()); stacks(); console.log('  in the end:', await click) }
      const title = p.getByRole('textbox', { name: 'Title' }), came = await title.waitFor({ timeout: 6000 }).then(() => true, () => false)
      if (!came) { console.log(`\nLATE composer; still asked for: ${[...net].slice(0, 12)}; failed: ${log.slice(-6)}; no frame for ${await since(p)}`, JSON.stringify(await seen(p))); console.log(ps()); console.log('  in the end:', await title.waitFor({ timeout: 25_000 }).then(() => 'it came', () => 'never')) }
    } catch (e) { console.log('webkit:', e.message.split('\n')[0]) }
    console.log(`turn ${k}.${i}: ${((Date.now() - t0) / 1000).toFixed(1)} s`)
    open.delete(p); await c.close(); execSync(`rm -rf /dev/shm/probe-${k}-${i}`) } }
  // The routes one after another, as every-route goes beside the walk.
  const R = ['#/', '#/watch', '#/lap/s1', '#/tracks', '#/session/s1', '#/clubs', '#/analysis/new?a=s1&b=s156', '#/compare/s1/s2?v=wipe', '#/profile']
  const routes = async () => { for (let i = 0; Date.now() < end; i++) { const c = await webkit.launchPersistentContext(`/dev/shm/probe-r-${i}`, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), p = await c.newPage(); for (const r of R) { await p.goto(`${B}/${r}`).catch(() => {}); await wait(700) } await c.close(); execSync(`rm -rf /dev/shm/probe-r-${i}`) } }
  await Promise.all([one(1), one(2), routes()])
}
console.log(JSON.stringify({ engine, turns, stalls })); server.kill(); process.exit(0)
