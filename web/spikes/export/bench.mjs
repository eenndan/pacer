// Reproduce: npm ci && npm run build && SRCDIR=<synthetic sources> OUTDIR=<fresh mktemp -d> node bench.mjs plan.json [--headed]
// Drive the spike page in the installed Google Chrome (channel 'chrome': Playwright's bundled
// Chromium has no H.264/AAC/HEVC). Usage:
//   SRCDIR=<dir of synthetic sources> OUTDIR=<fresh mktemp -d> node bench.mjs <plan.json> [--headed]
// plan.json: { "runs": 3, "cases": [ { "src": "h264_1080p60.mp4", "start": 12.37, "dur": 60,
//   "overlay": true, "muxer": "mediabunny", "fastStart": "none", "mode": "full", "throttle": 1,
//   "upload": "name.mp4" } ] }
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './server.mjs';

const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const headed = process.argv.includes('--headed');
const srcdir = process.env.SRCDIR;
const profile = mkdtempSync(join(tmpdir(), 'spike-d-profile-'));
const srv = await serve();
const url = `http://127.0.0.1:${srv.address().port}/`;
const ctx = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: !headed,
  args: ['--enable-precise-memory-info'] });
const page = ctx.pages()[0] || await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.error('[page]', m.text()); });

const cpuS = (t) => t.split(':').reduce((a, x) => a * 60 + parseFloat(x), 0);
function treeRss() {
  const rows = execFileSync('ps', ['-ax', '-o', 'pid=,ppid=,rss=,time=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n').filter(Boolean).map((l) => { const m = l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
      return m && { pid: +m[1], ppid: +m[2], rss: +m[3] * 1024, cpu: cpuS(m[4]), cmd: m[5] }; }).filter(Boolean);
  const roots = rows.filter((r) => r.cmd.includes(profile) && !r.cmd.includes('--type='));
  const set = new Set(roots.map((r) => r.pid));
  let grew = true;
  while (grew) { grew = false; for (const r of rows) if (!set.has(r.pid) && set.has(r.ppid)) { set.add(r.pid); grew = true; } }
  let total = 0, gpu = 0, rend = 0, cpuGpu = 0, cpuRend = 0, cpuAll = 0;
  for (const r of rows) if (set.has(r.pid)) { total += r.rss;
    cpuAll += r.cpu;
    if (r.cmd.includes('--type=gpu-process')) { gpu += r.rss; cpuGpu += r.cpu; }
    if (r.cmd.includes('--type=renderer')) { rend += r.rss; cpuRend += r.cpu; } }
  return { total, gpu, rend, cpuGpu, cpuRend, cpuAll };
}

const results = [];
for (const c of plan.cases) {
  for (let i = 0; i < (c.runs ?? plan.runs ?? 3); i++) {
    await page.goto(url);
    const cdp = await ctx.newCDPSession(page);
    let workerThrottled = null;
    if ((c.throttle ?? 1) > 1) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: c.throttle });
      // the export runs in a dedicated worker: attach to it and throttle it too
      workerThrottled = false;
      cdp.on('Target.attachedToTarget', async (e) => {
        if (e.targetInfo.type !== 'worker') return;
        await cdp.send('Target.sendMessageToTarget', { sessionId: e.sessionId,
          message: JSON.stringify({ id: 1, method: 'Emulation.setCPUThrottlingRate', params: { rate: c.throttle } }) });
        await cdp.send('Target.sendMessageToTarget', { sessionId: e.sessionId,
          message: JSON.stringify({ id: 2, method: 'Runtime.runIfWaitingForDebugger' }) });
      });
      cdp.on('Target.receivedMessageFromTarget', (e) => { const m = JSON.parse(e.message);
        if (m.id === 1) workerThrottled = m.error ? m.error.message : true; });
      await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: false });
    }
    if (c.src) await page.setInputFiles('#file', join(srcdir, c.src));
    const base = treeRss();
    let peak = { ...base };
    const timer = setInterval(() => { const r = treeRss();
      for (const k of ['total', 'gpu', 'rend']) peak[k] = Math.max(peak[k], r[k]); }, 250);
    const { runs, src, throttle, parallel, ...opts } = c;
    if (i > 0) delete opts.upload;
    if (opts.upload) opts.upload = opts.upload.replace('.mp4', `.${Date.now()}.mp4`);
    const t0 = Date.now();
    let res;
    try { res = c.parallel ? await page.evaluate(([o, n]) => window.runParallel(o, n), [opts, c.parallel])
        : await page.evaluate((o) => window.runExport(o), opts); }
    catch (e) { res = { error: String(e).slice(0, 600) }; }
    clearInterval(timer);
    const fin = treeRss();
    res.cpuS = { gpu: fin.cpuGpu - base.cpuGpu, renderer: fin.cpuRend - base.cpuRend, all: fin.cpuAll - base.cpuAll };
    res.outerMs = Date.now() - t0;
    res.rss = { baseMB: base.total / 2 ** 20, peakMB: peak.total / 2 ** 20, deltaMB: (peak.total - base.total) / 2 ** 20,
      gpuPeakMB: peak.gpu / 2 ** 20, rendPeakMB: peak.rend / 2 ** 20 };
    res.case = { src, parallel, throttle: throttle ?? 1, workerThrottled, ...opts, run: i };
    if (res.wallMs) res.xRealtime = (opts.dur ?? 60) / (res.wallMs / 1000);
    console.log(JSON.stringify(res));
    results.push(res);
    await cdp.detach().catch(() => {});
  }
}
if (plan.probe !== false) console.log('PROBE', JSON.stringify(await page.evaluate(() => window.probe())));
await ctx.close(); srv.close();
