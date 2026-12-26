// Spike (d): export a lap span with a telemetry overlay, entirely in a Worker.
// File.slice demux (mediabunny BlobSource) -> VideoDecoder -> OffscreenCanvas 2D overlay ->
// VideoEncoder (prefer-hardware) -> muxer (mediabunny | mp4-muxer) -> OPFS sync access handle.
// Audio packets are copied, never decoded. Every stage is bounded (see Q_* below).
import {
  Input, BlobSource, MP4, QTFF, EncodedPacketSink, EncodedPacket,
  Output, Mp4OutputFormat, StreamTarget, EncodedVideoPacketSource, EncodedAudioPacketSource,
} from 'mediabunny';
import { Muxer as Mp4Muxer, StreamTarget as Mp4StreamTarget } from 'mp4-muxer';
import { makeTelemetry, makeOverlay } from './overlay.js';

const Q_DECODE = 6;   // packets queued inside the decoder
const Q_FRAMES = 3;   // decoded frames waiting to be drawn
const Q_ENCODE = 4;   // frames queued inside the encoder
const Q_MUX = 32;     // encoded packets waiting for the muxer/writer

let wake = null;
const tick = () => new Promise((r) => { wake = r; });
const poke = () => { const w = wake; wake = null; if (w) w(); };

self.onmessage = async (ev) => {
  try {
    const res = await run(ev.data);
    self.postMessage({ type: 'done', res });
  } catch (e) {
    self.postMessage({ type: 'error', error: String(e && e.stack || e) });
  }
};

async function openSink(name) {
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry(name); } catch { /* first run */ }
  const fh = await root.getFileHandle(name, { create: true });
  const h = await fh.createSyncAccessHandle();
  let bytes = 0, writes = 0, maxEnd = 0;
  return {
    write(data, position) {
      h.write(data, { at: position }); writes++; bytes += data.byteLength;
      maxEnd = Math.max(maxEnd, position + data.byteLength);
    },
    close() { h.flush(); const size = h.getSize(); h.close(); return { size, writes, bytes, maxEnd }; },
  };
}

function makeMuxer(kind, fastStart, vcodec, fps, expect) {
  // returns { addVideo(EncodedPacket, meta), addAudio(EncodedPacket, meta), finalize(), sink }
  return (async () => {
    const sink = await openSink(expect.outName || 'out.mp4');
    if (kind === 'mediabunny') {
      const ws = new WritableStream({ write(c) { sink.write(c.data, c.position); } });
      const fs = fastStart === 'none' ? false : fastStart;
      const output = new Output({
        format: new Mp4OutputFormat({ fastStart: fs, minimumFragmentDuration: 1 }),
        target: new StreamTarget(ws, { chunked: true, chunkSize: 4 << 20 }),
      });
      const vs = new EncodedVideoPacketSource(vcodec);
      const as = new EncodedAudioPacketSource('aac');
      output.addVideoTrack(vs, { frameRate: fps, maximumPacketCount: expect.v + 8 });
      output.addAudioTrack(as, { maximumPacketCount: expect.a + 8 });
      await output.start();
      return {
        addVideo: (p, m) => vs.add(p, m),
        addAudio: (p, m) => as.add(p, m),
        finalize: () => output.finalize(),
        sink,
      };
    }
    // mp4-muxer: synchronous adds, no backpressure of its own; position-addressed writes
    let fs = fastStart === 'none' ? false : fastStart;
    if (fs === 'reserve') fs = { expectedVideoChunks: expect.v + 8, expectedAudioChunks: expect.a + 8 };
    const mux = new Mp4Muxer({
      target: new Mp4StreamTarget({ onData: (d, pos) => sink.write(d, pos), chunked: true, chunkSize: 4 << 20 }),
      video: { codec: vcodec === 'hevc' ? 'hevc' : 'avc', width: expect.w, height: expect.h, frameRate: fps },
      audio: { codec: 'aac', numberOfChannels: expect.ch, sampleRate: expect.sr },
      fastStart: fs, firstTimestampBehavior: 'cross-track-offset', minFragmentDuration: 1,
    });
    const chunk = (p, Ctor) => new Ctor({ type: p.type, timestamp: Math.round(p.timestamp * 1e6),
      duration: Math.round(p.duration * 1e6), data: p.data });
    return {
      addVideo: async (p, m) => mux.addVideoChunk(chunk(p, EncodedVideoChunk), m),
      addAudio: async (p, m) => mux.addAudioChunk(chunk(p, EncodedAudioChunk), m),
      finalize: async () => mux.finalize(),
      sink,
    };
  })();
}

async function run(opt) {
  const { file, start: T0, dur, muxer = 'mediabunny', fastStart = 'none', overlay = true,
    mode = 'full', bitrate = 15e6, encExtra = {}, noMux = false, direct = false, noAudio = false, qEncode = Q_ENCODE, hw = 'prefer-hardware', outW = 1920, outH = 1080 } = opt;
  const T1 = T0 + dur;
  const t = { start: performance.now() };
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF] });
  const vt = await input.getPrimaryVideoTrack();
  const at = await input.getPrimaryAudioTrack();
  const vsink = new EncodedPacketSink(vt);
  const asink = at && !opt.noAudio ? new EncodedPacketSink(at) : null;
  const decCfg = await vt.getDecoderConfig();
  const stats = await vt.computePacketStats(200);
  const fps = Math.round(stats.averagePacketRate * 1000) / 1000;
  const fpsI = Math.round(fps);
  const total = Math.round(dur * fpsI);
  const expect = { v: total, a: Math.ceil(dur * (at ? at.sampleRate : 48000) / 1024) + 2,
    outName: opt.outName, w: outW, h: outH, ch: at ? at.numberOfChannels : 2, sr: at ? at.sampleRate : 48000 };
  t.opened = performance.now();

  const info = { src: { codec: decCfg.codec, w: vt.codedWidth, h: vt.codedHeight, fps },
    readBytes: 0 };

  // ---- quick clip: keyframe-aligned stream copy, no decode ------------------------------------
  if (mode === 'copy') {
    const mx = await makeMuxer(muxer, fastStart, vt.codec, fps,
      { ...expect, outName: opt.outName, w: vt.codedWidth, h: vt.codedHeight });
    const k0 = await vsink.getKeyPacket(T0);
    const base = k0.timestamp;
    const k1 = await vsink.getKeyPacket(T1); // first key at/after T1 is the exclusive end
    let end = k1;
    if (k1 && k1.timestamp < T1 - 1e-6) end = await vsink.getNextKeyPacket(k1);
    let n = 0, first = true, aSent = false;
    const aCfg = at ? await at.getDecoderConfig() : null;
    const aIt = audioPackets(asink, base, end ? end.timestamp : Infinity);
    let a = await aIt.next();
    for await (const p of vsink.packets(k0, end ?? undefined)) {
      while (!a.done && a.value.timestamp <= p.timestamp + 0.5) {
        await mx.addAudio(a.value.clone({ timestamp: a.value.timestamp - base }),
          aSent ? undefined : { decoderConfig: aCfg });
        aSent = true; a = await aIt.next();
      }
      await mx.addVideo(p.clone({ timestamp: p.timestamp - base }),
        first ? { decoderConfig: decCfg } : undefined);
      first = false; n++;
    }
    while (!a.done) { await mx.addAudio(a.value.clone({ timestamp: a.value.timestamp - base })); a = await aIt.next(); }
    await mx.finalize();
    const out = mx.sink.close();
    t.end = performance.now();
    return { ...info, mode, frames: n, cutStart: base, cutEnd: end ? end.timestamp : null,
      wallMs: t.end - t.start, openMs: t.opened - t.start, out, muxer, fastStart };
  }

  // ---- decoder ---------------------------------------------------------------------------------
  const frameQ = [];
  let decErr = null;
  const dec = new VideoDecoder({
    output: (f) => { frameQ.push(f); poke(); },
    error: (e) => { decErr = e; poke(); },
  });
  const decConf = { ...decCfg, hardwareAcceleration: 'prefer-hardware' };
  const decSup = await VideoDecoder.isConfigSupported(decConf);
  dec.configure(decConf);
  dec.ondequeue = poke;

  // ---- canvas + overlay ------------------------------------------------------------------------
  const canvas = new OffscreenCanvas(outW, outH);
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const telem = makeTelemetry(120);
  const drawOverlay = makeOverlay(ctx, outW, outH, telem);

  // ---- encoder + muxer -------------------------------------------------------------------------
  let enc = null, mx = null, encErr = null, encSup = null, muxPending = 0, muxChain = Promise.resolve(), audioChain = Promise.resolve();
  let firstEnc = true, encCount = 0, encBytes = 0, encLat = 0, encLatMax = 0;
  const encT = new Map();
  let audioDone = !asink;
  let aIt = null, aNext = null;
  const aDecCfg = at ? await at.getDecoderConfig() : null;
  let aFirstSent = false;
  const feedAudio = async (upTo) => {
    while (!audioDone) {
      if (!aNext) aNext = await aIt.next();
      if (aNext.done) { audioDone = true; break; }
      if (aNext.value.timestamp - T0 > upTo) break;
      const p = aNext.value; aNext = null;
      await mx.addAudio(p.clone({ timestamp: p.timestamp - T0 }),
        aFirstSent ? undefined : { decoderConfig: aDecCfg });
      aFirstSent = true;
    }
  };
  if (mode === 'full') {
    const encConf = { codec: 'avc1.64002a', width: outW, height: outH, bitrate, framerate: fps,
      hardwareAcceleration: hw, latencyMode: 'quality', bitrateMode: 'variable', avc: { format: 'avc' }, ...encExtra };
    encSup = await VideoEncoder.isConfigSupported(encConf);
    if (!encSup.supported) throw new Error('encoder config unsupported: ' + JSON.stringify(encConf));
    mx = await makeMuxer(muxer, fastStart, 'avc', fps, expect);
    if (asink) aIt = audioPackets(asink, T0, T1);
    enc = new VideoEncoder({
      output: (chunk, meta) => {
        encCount++; encBytes += chunk.byteLength;
        const st = encT.get(chunk.timestamp); encT.delete(chunk.timestamp);
        if (st !== undefined) { const l = performance.now() - st; encLat += l; encLatMax = Math.max(encLatMax, l); }
        const p = EncodedPacket.fromEncodedChunk(chunk);
        const m = firstEnc ? meta : undefined; firstEnc = false;
        if (noMux) return;
        muxPending++;
        // audio rides its own chain: mediabunny's add() may wait for the other track to catch
        // up, so awaiting audio inside the video chain can stall both (first seen 0.33x vs 1.3x,
        // but measured while ffmpeg also held VideoToolbox: not re-verified clean)
        if (asink) audioChain = audioChain.then(() => feedAudio(p.timestamp + 0.25));
        muxChain = muxChain.then(async () => {
          await mx.addVideo(p, m);
          muxPending--; poke();
        });
      },
      error: (e) => { encErr = e; poke(); },
    });
    enc.configure(encConf);
    enc.ondequeue = poke;
  }

  // ---- main loop -------------------------------------------------------------------------------
  let outIdx = 0, dropped = 0, drawMs = 0, encCallMs = 0, firstOutAt = 0, decoded = 0;
  let firstSrcPts = null, lastSrcPts = null;
  const kf = Math.round(2 * fps);
  const progressEvery = 60;
  const handleFrame = (f) => {
    decoded++;
    const pts = f.timestamp / 1e6;
    if (pts < T0 - 1e-4 || pts >= T1 - 1e-4 || outIdx >= total) { f.close(); dropped++; return; }
    if (firstSrcPts === null) { firstSrcPts = pts; firstOutAt = performance.now(); }
    lastSrcPts = pts;
    const d0 = performance.now();
    let vf = null;
    const ts = { timestamp: Math.round(outIdx * 1e6 / fps), duration: Math.round(1e6 / fps) };
    if (direct) { vf = new VideoFrame(f, ts); f.close(); }
    else {
      ctx.drawImage(f, 0, 0, outW, outH);
      f.close();
      if (overlay) drawOverlay(pts - T0, pts);
      if (mode !== 'decode') vf = new VideoFrame(canvas, ts);
    }
    if (mode === 'full') encT.set(ts.timestamp, performance.now());
    const d1 = performance.now(); drawMs += d1 - d0;
    if (mode === 'full') { enc.encode(vf, { keyFrame: outIdx % kf === 0 }); encCallMs += performance.now() - d1; }
    if (vf) vf.close();
    outIdx++;
    if (outIdx % progressEvery === 0) {
      const el = (performance.now() - t.start) / 1000;
      self.postMessage({ type: 'progress', done: outIdx, total, elapsed: el,
        eta: el / outIdx * (total - outIdx) });
    }
  };
  const pump = async () => {
    while (frameQ.length) {
      if (mode !== 'full' && mode !== 'draw' && mode !== 'decode') break;
      while (enc && (enc.encodeQueueSize >= qEncode || muxPending >= Q_MUX) && !encErr) await tick();
      if (encErr) throw encErr;
      handleFrame(frameQ.shift());
    }
  };
  const key = await vsink.getKeyPacket(T0);
  info.decodeFrom = key.timestamp;
  let maxDecQ = 0, maxFrameQ = 0, maxMux = 0;
  for await (const p of vsink.packets(key)) {
    if (p.type === 'key' && p.timestamp >= T1 - 1e-4) break;
    info.readBytes += p.byteLength;
    while (dec.decodeQueueSize >= Q_DECODE || frameQ.length >= Q_FRAMES) {
      if (decErr) throw decErr;
      if (frameQ.length) await pump(); else await tick();
    }
    dec.decode(p.toEncodedVideoChunk());
    maxDecQ = Math.max(maxDecQ, dec.decodeQueueSize); maxFrameQ = Math.max(maxFrameQ, frameQ.length);
    maxMux = Math.max(maxMux, muxPending);
    await pump();
    if (outIdx >= total) break;
  }
  await dec.flush();
  await pump();
  if (decErr) throw decErr;
  t.decodedAll = performance.now();
  let out = null;
  if (enc) {
    await enc.flush();
    t.encFlushed = performance.now();
    await muxChain;
    if (asink) { audioChain = audioChain.then(() => feedAudio(Infinity)); await audioChain; }
    await mx.finalize();
    out = mx.sink.close();
  }
  dec.close(); if (enc) enc.close();
  t.end = performance.now();
  return {
    ...info, encConf: enc ? undefined : null, mode, muxer, fastStart, overlay, bitrate, hwPref: hw,
    decSupported: decSup.supported, encSupported: encSup && encSup.supported,
    frames: outIdx, total, encLatAvg: encLat / Math.max(1, encCount), encLatMax, dropped, decoded, encCount, encBytes, firstSrcPts, lastSrcPts,
    wallMs: t.end - t.start, openMs: t.opened - t.start, firstFrameMs: firstOutAt - t.start,
    drawMs, encCallMs, tailMs: t.end - t.decodedAll,
    maxDecQ, maxFrameQ, maxMux, out,
  };
}

async function* audioPackets(sink, from, to) {
  if (!sink) return;
  let p = await sink.getPacket(from);
  if (!p) return;
  if (p.timestamp < from - 1e-6) p = await sink.getNextPacket(p); // first packet starting at/after the cut
  while (p && p.timestamp < to - 1e-6) { yield p; p = await sink.getNextPacket(p); }
}
