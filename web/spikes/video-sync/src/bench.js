// Spike (c): original-file <video> playback, seek latency, rVFC frame sync, WebCodecs 720p proxy.
// Every function is exposed on window.bench and driven by run.mjs through Playwright.
import {
  Input, BlobSource, ALL_FORMATS, EncodedPacketSink, Output, Mp4OutputFormat, StreamTarget,
  EncodedVideoPacketSource, EncodedPacket, Conversion,
} from 'mediabunny';
import { Muxer, FileSystemWritableFileStreamTarget } from 'mp4-muxer';

const $ = (s) => document.querySelector(s);
let file = null, video = null, info = null, input = null, track = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const med = (a) => pct(a, 0.5);
const round = (x, d = 1) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const heap = () => (performance.memory ? performance.memory.usedJSHeapSize : null);

// ---- load + probe -------------------------------------------------------------------------
async function load() {
  file = $('#file').files[0];
  input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  track = await input.getPrimaryVideoTrack();
  const stats = await track.computePacketStats(300);
  const dec = await track.getDecoderConfig();
  const audio = await input.getPrimaryAudioTrack();
  info = {
    name: file.name, sizeMB: round(file.size / 2 ** 20), codec: track.codec, codecString: dec?.codec,
    width: track.codedWidth, height: track.codedHeight, fps: round(stats.averagePacketRate, 2),
    duration: await input.computeDuration(), audioCodec: audio ? await audio.getCodecParameterString() : null,
    audioDec: audio ? await audio.getDecoderConfig() : null, dec,
  };
  video = $('#v');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  video.src = URL.createObjectURL(file);
  const ok = await new Promise((res) => {
    video.onloadeddata = () => res(true);
    video.onerror = () => res(false);
    setTimeout(() => res(false), 15000);
  });
  info.videoLoaded = ok;
  info.videoError = video.error ? `${video.error.code} ${video.error.message}` : null;
  info.videoWH = [video.videoWidth, video.videoHeight];
  return info;
}

async function probe() {
  const d = info.dec, out = { canPlayType: {}, decodingInfo: null, isConfigSupported: null, audio: {} };
  const mime = `video/mp4; codecs="${d.codec}"`;
  out.canPlayType[mime] = video.canPlayType(mime);
  out.canPlayType[`video/mp4; codecs="${d.codec},${info.audioCodec}"`] = video.canPlayType(`video/mp4; codecs="${d.codec},${info.audioCodec}"`);
  try {
    const r = await navigator.mediaCapabilities.decodingInfo({
      type: 'file',
      video: { contentType: mime, width: info.width, height: info.height, bitrate: Math.round(file.size * 8 / info.duration), framerate: info.fps },
    });
    out.decodingInfo = { supported: r.supported, smooth: r.smooth, powerEfficient: r.powerEfficient };
  } catch (e) { out.decodingInfo = `error: ${e.message}`; }
  if (typeof VideoDecoder === 'undefined') out.isConfigSupported = 'no VideoDecoder';
  else for (const hw of ['no-preference', 'prefer-hardware', 'prefer-software']) {
    try {
      const r = await VideoDecoder.isConfigSupported({ ...d, hardwareAcceleration: hw });
      (out.isConfigSupported ??= {})[hw] = r.supported;
    } catch (e) { (out.isConfigSupported ??= {})[hw] = `error: ${e.message}`; }
  }
  if (typeof AudioDecoder !== 'undefined' && info.audioDec) {
    try { out.audio.isConfigSupported = (await AudioDecoder.isConfigSupported(info.audioDec)).supported; } catch (e) { out.audio.isConfigSupported = `error: ${e.message}`; }
  }
  out.rVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  out.fastSeek = 'fastSeek' in HTMLVideoElement.prototype;
  out.VideoEncoder = typeof VideoEncoder !== 'undefined';
  out.opfs = !!navigator.storage?.getDirectory;
  return out;
}

// ---- frame number readback --------------------------------------------------------------
const cv = document.createElement('canvas');
const cx = cv.getContext('2d');
function readFrameNo() {
  const cw = 640, ch = Math.round(640 * video.videoHeight / video.videoWidth);
  if (cv.width !== cw) { cv.width = cw; cv.height = ch; }
  cx.drawImage(video, 0, 0, cw, ch);
  const blk = cw / 32; // 16 square blocks across the left half
  const row = cx.getImageData(0, Math.floor(blk / 2), cw / 2, 1).data;
  let n = 0;
  for (let b = 0; b < 16; b++) if (row[4 * Math.floor((b + 0.5) * blk)] > 128) n |= 1 << b;
  return n;
}

const nextFrame = () => new Promise((r) => video.requestVideoFrameCallback((now, m) => r({ now, wall: performance.now(), m })));

// ---- seek → first presented frame ---------------------------------------------------------
// mode: 'plain'  currentTime = t; play()
//       'key'    snap t to the key packet at or before t (from the demuxer), then as plain
//       'fast'   fastSeek(t) where it exists (keyframe-granular by spec), then play()
async function seekBench(n = 20, mode = 'plain', seed = 1) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const sink = new EncodedPacketSink(track);
  const lat = [], latNow = [], landErr = [], firstErr = [], fails = [];
  if (mode === 'fast' && !video.fastSeek) return { unsupported: 'fastSeek' };
  for (let i = 0; i < n; i++) {
    video.pause();
    await sleep(150);
    let t = 1 + rnd() * (info.duration - 3);
    if (mode === 'key') t = (await sink.getKeyPacket(t)).timestamp;
    const p = nextFrame();
    const t0 = performance.now();
    if (mode === 'fast') video.fastSeek(t); else video.currentTime = t;
    const pl = video.play().catch((e) => fails.push(e.message));
    const r = await Promise.race([p, sleep(5000).then(() => null)]);
    if (!r) { fails.push(`timeout at ${t}`); continue; }
    lat.push(r.wall - t0); latNow.push(r.now - t0);
    // r.now is the vsync time of the presentation; performance.now() after is just a check
    const fn = readFrameNo();
    firstErr.push(fn - Math.round(t * info.fps));
    landErr.push(Math.round(r.m.mediaTime * info.fps) - Math.round(t * info.fps));
    await pl;
  }
  video.pause();
  return {
    mode, n: lat.length, medianMs: round(med(lat)), p95Ms: round(pct(lat, 0.95)), maxMs: round(Math.max(...lat)),
    // same, measured to rVFC's own `now` (the frame's vsync) rather than when the callback ran
    rvfcNowMedianMs: round(med(latNow)), rvfcNowP95Ms: round(pct(latNow, 0.95)),
    // frames between requested t and what was first shown (pixels) / what rVFC said (mediaTime)
    firstFramePixelOffset: { median: med(firstErr), min: Math.min(...firstErr), max: Math.max(...firstErr) },
    firstFrameMediaTimeOffset: { median: med(landErr), min: Math.min(...landErr), max: Math.max(...landErr) },
    fails,
  };
}

// ---- 1x sync: rVFC mediaTime vs burned-in number; dropped frames -------------------------
async function syncBench(seconds = 8, from = 2) {
  video.pause(); video.currentTime = from;
  await new Promise((r) => (video.onseeked = r));
  const q0 = video.getVideoPlaybackQuality?.();
  const rows = [];
  let stop = false;
  const cb = (now, m) => {
    if (stop) return;
    rows.push({ mt: m.mediaTime, ct: video.currentTime, pf: m.presentedFrames, fn: readFrameNo(), now });
    video.requestVideoFrameCallback(cb);
  };
  video.requestVideoFrameCallback(cb);
  await video.play();
  await sleep(seconds * 1000);
  stop = true; video.pause();
  const q1 = video.getVideoPlaybackQuality?.();
  const fps = info.fps;
  const errMt = rows.map((r) => r.fn - Math.round(r.mt * fps));
  const errCt = rows.map((r) => r.fn - Math.round(r.ct * fps));
  const hist = (a) => a.reduce((h, x) => ((h[x] = (h[x] || 0) + 1), h), {});
  const pfGaps = rows.slice(1).filter((r, i) => r.pf - rows[i].pf > 1).length;
  const fnGaps = rows.slice(1).map((r, i) => r.fn - rows[i].fn);
  const frameSpan = rows.length ? rows.at(-1).fn - rows[0].fn + 1 : 0;
  return {
    callbacks: rows.length, frameSpan, expectedFrames: Math.round(seconds * fps),
    errMediaTimeFrames: hist(errMt), errCurrentTimeFrames: hist(errCt),
    callbacksSkippingFrames: pfGaps, frameNoStepHist: hist(fnGaps),
    quality: q1 && { total: q1.totalVideoFrames - (q0?.totalVideoFrames || 0), dropped: q1.droppedVideoFrames - (q0?.droppedVideoFrames || 0) },
    rafHz: await measureRaf(),
  };
}
async function measureRaf() {
  const ts = []; await new Promise((r) => { const f = (t) => { ts.push(t); ts.length < 61 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); });
  return round(60000 / (ts.at(-1) - ts[0]), 0);
}

// ---- proxy: demux (File.slice) → VideoDecoder → canvas 720p → VideoEncoder → mux → OPFS ----
async function opfsWritable(name) {
  let root;
  try { root = await navigator.storage.getDirectory(); } catch (e) {
    // Playwright WebKit refuses OPFS (real Safari has it): count bytes instead, flagged in the result
    let bytes = 0;
    const w = new WritableStream({ write(c) { bytes = Math.max(bytes, c.position + c.data.byteLength); } });
    w.close = WritableStream.prototype.close; w.noOpfs = String(e);
    return { fh: { getFile: async () => ({ size: bytes }) }, w };
  }
  const fh = await root.getFileHandle(name, { create: true });
  return { fh, w: await fh.createWritable() };
}

// scale: 'canvas' = drawImage onto a 1280x720 OffscreenCanvas; 'encoder' = hand the full-size
// frame to a 1280x720 encoder and let the browser scale (Chrome does; not in the spec's MUSTs)
async function proxy(muxer = 'mediabunny', start = 0, end = Infinity, scale = 'canvas') {
  end = Math.min(end, info.duration);
  const t0 = performance.now();
  let peakHeap = heap();
  const W = 1280, H = 720, fps = info.fps;
  const { fh, w } = await opfsWritable(`proxy-${muxer}-${start}-${Date.now()}.mp4`);
  const encCfg = { codec: fps > 30 ? 'avc1.640020' : 'avc1.64001f', width: W, height: H, bitrate: 8e6, framerate: fps,
    hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality', avc: { format: 'avc' } };
  const encSupport = await VideoEncoder.isConfigSupported(encCfg);
  if (!encSupport.supported) { encCfg.hardwareAcceleration = 'no-preference'; }

  let addChunk, finish;
  if (muxer === 'mediabunny') {
    const output = new Output({ format: new Mp4OutputFormat(), target: new StreamTarget(w, { chunked: true }) });
    const src = new EncodedVideoPacketSource('avc');
    output.addVideoTrack(src, { frameRate: fps });
    await output.start();
    let q = Promise.resolve();
    addChunk = (c, m) => { q = q.then(() => src.add(EncodedPacket.fromEncodedChunk(c), m)); };
    finish = async () => { await q; await output.finalize(); };
  } else {
    const mx = new Muxer({ target: new FileSystemWritableFileStreamTarget(w), video: { codec: 'avc', width: W, height: H, frameRate: fps }, fastStart: false, firstTimestampBehavior: 'offset' });
    addChunk = (c, m) => mx.addVideoChunk(c, m);
    finish = async () => { mx.finalize(); await w.close(); };
  }

  let encoded = 0, firstOut = null, err = null;
  const enc = new VideoEncoder({ output: (c, m) => { encoded++; firstOut ??= performance.now() - t0; addChunk(c, m); }, error: (e) => (err = e) });
  enc.configure(encCfg);
  const oc = new OffscreenCanvas(W, H), octx = oc.getContext('2d');
  let n = 0;
  const startUs = start * 1e6, endUs = end * 1e6;
  const dec = new VideoDecoder({
    output: (f) => {
      if (f.timestamp < startUs - 1 || f.timestamp >= endUs) { f.close(); return; }
      let vf;
      if (scale === 'canvas') {
        octx.drawImage(f, 0, 0, W, H);
        vf = new VideoFrame(oc, { timestamp: f.timestamp - startUs, duration: f.duration ?? undefined });
      } else vf = new VideoFrame(f, { timestamp: f.timestamp - startUs });
      f.close();
      enc.encode(vf, { keyFrame: n++ % Math.round(fps / 2) === 0 });
      vf.close();
    },
    error: (e) => (err = e),
  });
  dec.configure({ ...info.dec, hardwareAcceleration: 'prefer-hardware' });
  const sink = new EncodedPacketSink(track);
  const k0 = await sink.getKeyPacket(start);
  const last = await sink.getPacket(end);
  // backpressure on the codecs' dequeue events (a setTimeout poll clamps to 4 ms)
  let wake = null;
  dec.ondequeue = enc.ondequeue = () => { if (wake) { const w = wake; wake = null; w(); } };
  const wait = async () => { while (dec.decodeQueueSize > 16 || enc.encodeQueueSize > 16) await new Promise((r) => (wake = r)); };
  let pk = 0;
  console.log('proxy start', k0?.timestamp, last?.timestamp);
  for await (const p of sink.packets(k0, end >= info.duration ? undefined : last)) {
    if (err) break;
    dec.decode(p.toEncodedVideoChunk());
    if (++pk % 600 === 0) console.log(`proxy pk=${pk} dq=${dec.decodeQueueSize} eq=${enc.encodeQueueSize} out=${n} enc=${encoded} t=${Math.round(performance.now() - t0)}`);
    await wait();
    const hh = heap(); if (hh > peakHeap) peakHeap = hh;
  }
  console.log('proxy flushing', err);
  if (!err) { await dec.flush(); console.log('dec flushed'); await enc.flush(); console.log('enc flushed'); await finish(); console.log('finished'); }
  dec.close(); enc.close();
  const ms = performance.now() - t0;
  const out = await fh.getFile();
  return {
    muxer, scale, span: [start, round(end, 2)], encHw: encCfg.hardwareAcceleration, encSupported: encSupport.supported,
    frames: n, encoded, wallS: round(ms / 1000, 2), xRealtime: round((end - start) / (ms / 1000), 2),
    firstChunkMs: round(firstOut), outMB: round(out.size / 2 ** 20, 2), peakHeapMB: peakHeap && round(peakHeap / 2 ** 20),
    error: err ? String(err) : null, opfs: w.noOpfs ? `no (${w.noOpfs.slice(0, 40)}) - bytes counted only` : 'yes',
  };
}

// mediabunny's own Conversion pipeline (decode → resize → encode → mux) for comparison
async function convert(start = 0, end = 30) {
  const t0 = performance.now();
  const { fh, w } = await opfsWritable(`conv-${start}-${Date.now()}.mp4`);
  const output = new Output({ format: new Mp4OutputFormat(), target: new StreamTarget(w, { chunked: true }) });
  const conv = await Conversion.init({
    input, output, tracks: 'primary',
    video: { width: 1280, height: 720, fit: 'contain', codec: 'avc', bitrate: 8e6, hardwareAcceleration: 'prefer-hardware', forceTranscode: true },
    audio: { discard: true }, trim: { start, end: Math.min(end, info.duration) },
  });
  if (!conv.isValid) return { invalid: conv.discardedTracks.map((d) => d.reason) };
  await conv.execute();
  const ms = performance.now() - t0;
  return { pipeline: 'mediabunny Conversion', span: [start, end], wallS: round(ms / 1000, 2), xRealtime: round((Math.min(end, info.duration) - start) / (ms / 1000), 2), outMB: round((await fh.getFile()).size / 2 ** 20, 2) };
}

// play the proxy we just wrote back in <video> (does OPFS → object URL → video work?)
async function playOpfsLatest() {
  const root = await navigator.storage.getDirectory();
  let best = null;
  for await (const [name, h] of root.entries()) if (name.startsWith('proxy-') && (!best || name > best.name)) best = { name, h };
  const f = await best.h.getFile();
  const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(f);
  const t0 = performance.now();
  const ok = await new Promise((r) => { v.onloadeddata = () => r(true); v.onerror = () => r(false); });
  v.currentTime = 10; const p = new Promise((r) => v.requestVideoFrameCallback(() => r(performance.now() - t0)));
  await v.play();
  return { name: best.name, ok, duration: v.duration, seekToFirstFrameMs: round(await p) };
}

async function clearOpfs() {
  const root = await navigator.storage.getDirectory();
  for await (const name of root.keys()) await root.removeEntry(name);
}

window.bench = { load, probe, seekBench, syncBench, proxy, convert, playOpfsLatest, clearOpfs };
window.benchReady = true;
