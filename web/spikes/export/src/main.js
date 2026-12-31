// Main thread: owns only the UI. The export runs in a Worker; we watch long tasks and rAF gaps
// to prove the UI stays usable, and sample memory while it runs.
const $ = (id) => document.getElementById(id);
const longTasks = [];
new PerformanceObserver((l) => { for (const e of l.getEntries()) longTasks.push(e.duration); })
  .observe({ type: 'longtask', buffered: false });

let spinA = 0;
function spin() { spinA += 3; $('spin').style.transform = `rotate(${spinA}deg)`; requestAnimationFrame(spin); }
requestAnimationFrame(spin);

async function memSample() {
  const r = { heap: performance.memory ? performance.memory.usedJSHeapSize : null, uasm: null };
  return r;
}

window.runExport = async (opts) => {
  const file = opts.file || $('file').files[0];
  if (!file) throw new Error('no file');
  longTasks.length = 0;
  const gaps = []; let last = performance.now(), watching = true;
  const raf = (now) => { gaps.push(now - last); last = now; if (watching) requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  const memo = { heapPeak: 0, uasmPeak: 0, uasmSamples: 0 };
  const heapTimer = setInterval(() => {
    if (performance.memory) memo.heapPeak = Math.max(memo.heapPeak, performance.memory.usedJSHeapSize);
  }, 200);
  let uasmLoop = true;
  (async () => {
    if (!opts.uasm || !self.crossOriginIsolated || !performance.measureUserAgentSpecificMemory) return;
    while (uasmLoop) {
      try { const m = await performance.measureUserAgentSpecificMemory();
        memo.uasmPeak = Math.max(memo.uasmPeak, m.bytes); memo.uasmSamples++; } catch (e) { memo.uasmErr = String(e); break; }
    }
  })();
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const progress = [];
  const res = await new Promise((resolve, reject) => {
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'progress') { progress.push(m); $('prog').textContent = `${m.done}/${m.total} ETA ${m.eta.toFixed(1)} s`; }
      else if (m.type === 'done') resolve(m.res);
      else if (m.type === 'error') reject(new Error(m.error));
    };
    w.onerror = (e) => reject(new Error(e.message));
    const { upload: _u, uasm: _m, ...rest } = opts;
    w.postMessage({ ...rest, file });
  });
  w.terminate();
  watching = false; uasmLoop = false; clearInterval(heapTimer);
  gaps.sort((a, b) => a - b);
  res.ui = { longTasks: longTasks.length, longTaskMax: Math.max(0, ...longTasks),
    longTaskTotal: longTasks.reduce((a, b) => a + b, 0),
    rafP50: gaps[Math.floor(gaps.length / 2)], rafP99: gaps[Math.floor(gaps.length * 0.99)], rafMax: gaps[gaps.length - 1] };
  res.mem = memo;
  // ETA honesty: the estimate at 10 % vs. the real remaining time
  const p10 = progress.find((p) => p.done >= p.total * 0.1);
  if (p10) res.eta10 = { est: p10.eta, actual: res.wallMs / 1000 - p10.elapsed };
  if (opts.upload) {
    const root = await navigator.storage.getDirectory();
    const f = await (await root.getFileHandle('out.mp4')).getFile();
    const r = await fetch('/upload?name=' + encodeURIComponent(opts.upload), { method: 'POST', body: f });
    res.uploaded = r.status;
  }
  $('log').textContent += JSON.stringify(res) + '\n';
  return res;
};

window.probe = async () => {
  const cfg = (hw, codec) => ({ codec, width: 1920, height: 1080, bitrate: 15e6, framerate: 60, hardwareAcceleration: hw });
  const out = { crossOriginIsolated: self.crossOriginIsolated, ua: navigator.userAgent };
  for (const hw of ['prefer-hardware', 'prefer-software'])
    out['enc_' + hw] = (await VideoEncoder.isConfigSupported(cfg(hw, 'avc1.64002a'))).supported;
  for (const [n, c, W, H] of [['h264_4k', 'avc1.640033', 3840, 2160], ['hevc_4k', 'hvc1.1.6.L153.B0', 3840, 2160]])
    for (const hw of ['prefer-hardware', 'prefer-software'])
      out[`dec_${n}_${hw}`] = (await VideoDecoder.isConfigSupported({ codec: c, codedWidth: W, codedHeight: H, hardwareAcceleration: hw })).supported;
  out.aac = (await AudioDecoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2 })).supported;
  out.showSaveFilePicker = typeof showSaveFilePicker;
  return out;
};

// N workers at once, each on its own slice of the span: does the media engine have headroom?
window.runParallel = async (opts, n) => {
  const file = $('file').files[0];
  const t0 = performance.now();
  const seg = opts.dur / n;
  const one = (i) => new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (ev) => { if (ev.data.type === 'done') { w.terminate(); resolve(ev.data.res); }
      else if (ev.data.type === 'error') reject(new Error(ev.data.error)); };
    w.postMessage({ ...opts, file, start: opts.start + i * seg, dur: seg, outName: `seg${i}.mp4` });
  });
  const parts = await Promise.all([...Array(n)].map((_, i) => one(i)));
  return { wallMs: performance.now() - t0, parts: parts.map((p) => ({ wallMs: p.wallMs, frames: p.frames })) };
};

$('go').onclick = () => window.runExport({ start: 12.37, dur: 60 }).catch((e) => { $('log').textContent += e + '\n'; });
