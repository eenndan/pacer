// Drive the bench page in real Chrome / Playwright Firefox / Playwright WebKit.
// usage: node run.mjs --clips DIR [--browsers chrome,firefox,webkit] [--only a,b] [--proxy a,b] [--headless] [--seeks 20]
import { chromium, firefox, webkit } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const has = (k) => process.argv.includes(`--${k}`);
const clipsDir = arg('clips');
const browsers = arg('browsers', 'chrome,firefox,webkit').split(',');
const only = arg('only')?.split(',');
const proxyClips = arg('proxy', '').split(',').filter(Boolean);
const headless = has('headless');
const seeks = +arg('seeks', 20);
const here = path.dirname(new URL(import.meta.url).pathname);

execSync('npx esbuild src/bench.js --bundle --format=esm --outfile=dist/bench.js --log-level=warning', { cwd: here, stdio: 'inherit' });

const server = http.createServer((req, res) => {
  const p = path.join(here, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  if (!p.startsWith(here) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const engines = {
  chrome: () => chromium.launch({ channel: 'chrome', headless, args: ['--autoplay-policy=no-user-gesture-required', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--enable-precise-memory-info'] }),
  firefox: () => firefox.launch({ headless, firefoxUserPrefs: { 'media.autoplay.default': 0 } }),
  webkit: () => webkit.launch({ headless }),
};

const clips = fs.readdirSync(clipsDir).filter((f) => f.endsWith('.mp4') && (!only || only.some((o) => f === `${o}.mp4`))).sort();
const results = [];
for (const b of browsers) {
  const browser = await engines[b]();
  const label = `${b === 'chrome' ? 'Google Chrome' : 'Playwright ' + b} ${browser.version()} (${headless ? 'headless' : 'headed'})`;
  for (const c of clips) {
    const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
    const r = { browser: label, clip: c };
    if (has('console')) page.on('console', (m) => console.error('   [page]', m.text()));
    const step = async (k, fn, ...a) => {
      const t = Date.now();
      try { r[k] = await Promise.race([page.evaluate(([fn, a]) => window.bench[fn](...a), [fn, a]), new Promise((_, j) => setTimeout(() => j(new Error('step timeout 240s')), 240000).unref())]); }
      catch (e) { r[k] = { error: String(e.message).split('\n')[0] }; }
      console.error(`  ${b} ${c} ${k} ${((Date.now() - t) / 1000).toFixed(1)}s`);
    };
    try {
      await page.goto(url);
      await page.waitForFunction(() => window.benchReady);
      await page.setInputFiles('#file', path.join(clipsDir, c));
      await step('info', 'load');
      await step('probe', 'probe');
      if (r.info?.videoLoaded && !has('no-play')) {
        await step('seekPlain', 'seekBench', seeks, 'plain');
        await step('seekKey', 'seekBench', seeks, 'key');
        await step('seekFast', 'seekBench', seeks, 'fast');
        await step('sync', 'syncBench', 8, 2);
      }
      if (b === 'chrome' && proxyClips.some((p) => c === `${p}.mp4`)) {
        await step('clearOpfs', 'clearOpfs');
        await step('proxyFirst30_mediabunny', 'proxy', 'mediabunny', 0, 30);
        await step('proxyFirst30_mp4muxer', 'proxy', 'mp4-muxer', 0, 30);
        await step('proxyFirst30_encoderScale', 'proxy', 'mediabunny', 0, 30, 'encoder');
        await step('proxyFull_mediabunny', 'proxy', 'mediabunny', 0, 1e9);
        await step('proxyPlayback', 'playOpfsLatest');
        await step('convertFirst30', 'convert', 0, 30);
        await step('clearOpfs', 'clearOpfs');
      } else if (b !== 'chrome' && proxyClips.some((p) => c === `${p}.mp4`)) {
        await step('proxyFirst30_mediabunny', 'proxy', 'mediabunny', 0, 30);
        await step('clearOpfs', 'clearOpfs');
      }
    } catch (e) { r.error = String(e.message).split('\n')[0]; }
    delete r.info?.dec; delete r.info?.audioDec;
    results.push(r);
    console.log(JSON.stringify(r));
    await page.close();
  }
  await browser.close();
}
server.close();
fs.mkdirSync(path.join(here, 'results'), { recursive: true });
const out = path.join(here, 'results', `run-${browsers.join('+')}-${headless ? 'headless' : 'headed'}-${Date.now()}.json`);
fs.writeFileSync(out, JSON.stringify(results, null, 1));
console.error('wrote', out);
