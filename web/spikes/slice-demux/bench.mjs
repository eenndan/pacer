// Spike (b) driver: serve this folder, open it in Chrome via Playwright, set the chapter file(s) on
// the <input type=file>, read window.__result. Usage:
//   node bench.mjs --files A.MP4[,B.MP4...] [--strategy coalesced] [--parallel 8] [--maxGap 0]
//                  [--runs 5] [--cold] [--throttle 4] [--keep out.json] [--browser chrome|chromium]
// --cold re-evicts the moov + GPMF pages before every run (make_big.py --evict, msync
// MS_INVALIDATE; mincore checks it) — no sudo/purge needed.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const files = String(args.files).split(',');
const runs = +(args.runs || 5);
const PY = process.env.PACER_PY || '/Users/daniil/Developer/pacer/.pixi/envs/default/bin/python';

const server = http.createServer((req, res) => {
  const p = path.join(here, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(here) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html', 'cache-control': 'no-store' });
  fs.createReadStream(p).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const port = server.address().port;

const browser = await chromium.launch(args.browser === 'chromium' ? {} : { channel: 'chrome' });
const q = new URLSearchParams({ strategy: args.strategy || 'coalesced', parallel: args.parallel || 8,
                                maxGap: args.maxGap || 0, keep: args.keep ? '1' : '0' });
const out = [];
for (let i = 0; i < runs; i++) {
  if (args.cold) {
    const ev = spawnSync(PY, [path.join(here, 'make_big.py'), '--evict', ...files], { encoding: 'utf8', env: { ...process.env, PACER_APP_SUPPORT_JAIL: '1' } });
    if (ev.status) throw new Error(ev.stderr);
    if (i === 0) process.stderr.write(ev.stdout);
  }
  const page = await browser.newPage();
  if (args.throttle) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: +args.throttle });
  }
  await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
  await page.setInputFiles('#f', files);
  await page.waitForFunction(() => window.__result, null, { timeout: 120000, polling: 50 });
  const r = await page.evaluate(() => {
    const r = window.__result;
    return { ...r, files: r.files.map(({ cols, ...f }) => ({ ...f, cols: cols && Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, Array.from(v)])) })) };
  });
  await page.close();
  out.push(r);
  console.log(JSON.stringify({ run: i, moov: +r.moov.toFixed(1), first: +r.first.toFixed(1), all: +r.all.toFixed(1),
    bytesRead: r.bytesRead, slices: r.slices, workerMs: r.files.map(f => +f.workerMs.toFixed(1)),
    firstLapGpsAt: r.files[0].chunks.find(c => c[2] >= 92)?.[0]?.toFixed(1) }));
}
const med = (k) => { const v = out.map(r => r[k]).sort((a, b) => a - b); return +v[v.length >> 1].toFixed(1); };
console.log('MEDIAN', JSON.stringify({ strategy: q.get('strategy'), parallel: q.get('parallel'), maxGap: q.get('maxGap'),
  cold: !!args.cold, throttle: args.throttle || 1, moov: med('moov'), first: med('first'), all: med('all'),
  bytesRead: out[0].bytesRead, slices: out[0].slices }));
if (args.keep) fs.writeFileSync(args.keep, JSON.stringify(out[out.length - 1].files.map(f => ({ name: f.name, cols: f.cols }))), { flag: 'wx' });
await browser.close();
server.close();
