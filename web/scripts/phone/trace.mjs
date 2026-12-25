// Where a phone's time goes (SRV-45): `node scripts/phone/trace.mjs <url> '#/' scroll|tap:<selector>|cold` prints the functions and the browser's own work that
// took longest, by a CPU profile and a trace. Figures to read, not a check.
import { chromium } from 'playwright'
const [url, hash, what = 'scroll', cpu = '4'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome' }), c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), p = await c.newPage(), s = await c.newCDPSession(p), bs = await b.newBrowserCDPSession()
await s.send('Emulation.setCPUThrottlingRate', { rate: Number(cpu) })
if (what !== 'cold') { await p.goto(url + hash); await p.waitForTimeout(9000) }
const ev = []
bs.on('Tracing.dataCollected', (e) => { for (const x of e.value) ev.push(x) })
await s.send('Profiler.enable'); await s.send('Profiler.setSamplingInterval', { interval: 500 }); await s.send('Profiler.start')
await bs.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'disabled-by-default-devtools.timeline.invalidationTracking'] } })
if (what === 'cold') { await p.goto(url + hash); await p.waitForTimeout(7000) }
else if (what === 'scroll') for (let i = 0; i < 10; i++) {
  await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 600 }] })
  for (let k = 1; k <= 10; k++) { await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 600 - 42 * k }] }); await p.waitForTimeout(8) }
  await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(650)
} else { await p.locator(what.slice(4)).filter({ visible: true }).first().tap(); await p.waitForTimeout(2500) }
const { profile } = await s.send('Profiler.stop')
const done = new Promise((ok) => bs.once('Tracing.tracingComplete', ok)); await bs.send('Tracing.end'); await done
const self = new Map(), by = new Map(profile.nodes.map((n) => [n.id, n]))
profile.samples.forEach((id, i) => { const f = by.get(id).callFrame, k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}:${f.columnNumber}`; self.set(k, (self.get(k) ?? 0) + profile.timeDeltas[i] / 1000) })
console.log('self, ms'); for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(v.toFixed(0).padStart(7), k)
const main = ev.find((e) => e.name === 'thread_name' && e.args.name === 'CrRendererMain' && ev.some((x) => x.tid === e.tid && x.pid === e.pid && x.name === 'FunctionCall')), sum = new Map()
for (const e of ev) if (e.ph === 'X' && e.pid === main.pid && e.tid === main.tid && !/RunTask|ThreadControllerImpl/.test(e.name)) { const v = sum.get(e.name) ?? [0, 0, 0]; v[0] += e.dur / 1000; v[1]++; v[2] = Math.max(v[2], e.dur / 1000); sum.set(e.name, v) }
console.log('the page\'s thread: all ms, times, longest'); for (const [k, v] of [...sum].sort((a, b) => b[1][0] - a[1][0]).slice(0, 18)) console.log(v[0].toFixed(0).padStart(7), String(v[1]).padStart(6), v[2].toFixed(0).padStart(5), k)
console.log('styles made anew for more than 100 elements: how many, times, all ms'); const st = ev.filter((e) => e.name === 'UpdateLayoutTree' && e.pid === main.pid && (e.args?.elementCount ?? 0) > 100); console.log(`  ${st.length} times, ${st.reduce((n, e) => n + e.dur / 1000, 0).toFixed(0)} ms, ${st.map((e) => e.args.elementCount).slice(0, 40)}`)
const why = new Map(); for (const e of ev) if (/InvalidationTracking/.test(e.name) && e.pid === main.pid) { const d = e.args.data, k = `${d.reason ?? d.extraData ?? ''} ${String(d.nodeName).slice(0, 70)} ${d.changedClass ?? d.changedPseudo ?? d.changedAttribute ?? ''} ${(d.stackTrace?.[0] ?? {}).url?.split('/').pop() ?? ''}:${(d.stackTrace?.[0] ?? {}).columnNumber ?? ''}`; why.set(k, (why.get(k) ?? 0) + 1) }
for (const [k, v] of [...why].filter(([k]) => /HTML|BODY|#document|DIV id='social'|MAIN|:|sheet/i.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(String(v).padStart(7), k)
console.log('longest tasks'); for (const t of ev.filter((e) => /RunTask/.test(e.name) && e.pid === main.pid && e.tid === main.tid && e.dur > 30_000).sort((a, b) => b.dur - a.dur).slice(0, 6)) {
  const inside = ev.filter((e) => e.ph === 'X' && e.pid === main.pid && e.tid === main.tid && e.ts >= t.ts && e.ts + (e.dur ?? 0) <= t.ts + t.dur && e.dur > 4000 && !/RunTask/.test(e.name)).sort((a, b) => b.dur - a.dur).slice(0, 7)
  console.log(`  ${(t.dur / 1000).toFixed(0)}: ${inside.map((e) => `${e.name} ${(e.dur / 1000).toFixed(0)}${e.args?.data?.url ? ` ${e.args.data.url.split('/').pop()}:${e.args.data.lineNumber}:${e.args.data.columnNumber} ${e.args.data.functionName ?? ''}` : ''}${e.args?.elementCount ? ` (${e.args.elementCount})` : ''}`).join(' · ')}`)
}
await b.close()
