// Export one lap, entirely in this worker (WEB-PLAN §3.5; ported from the spike at
// web/spikes/export/src/worker.js, which measured 3.4x real time for 60 s of 1080p60 + overlay).
//
//   overlay: File.slice demux (mediabunny) -> VideoDecoder -> OffscreenCanvas (frame + overlay)
//            -> VideoEncoder (H.264 High, prefer-hardware) -> mediabunny MP4 (fastStart 'reserve')
//   quick:   keyframe-aligned packet copy of video + audio, nothing decoded
//
// Audio packets are always copied, never decoded. Every stage is bounded (Q_* below), so memory
// stays flat however long the lap is, and the output streams to the save handle's writable: the
// clip is held in memory only when there is no handle (the <a download> fallback).
//
// A lap may run across a chapter seam: the chapters are read one after another with their packet
// timestamps moved onto the chained media clock. Only chapters whose streams cannot be joined
// (a different codec setup) fail, with CROSSES_FILES.
import {
  BlobSource, MP4, QTFF, BufferTarget, EncodedAudioPacketSource, EncodedPacket, EncodedPacketSink,
  EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, StreamTarget,
  type InputAudioTrack, type InputVideoTrack, type StreamTargetChunk, type Target,
} from 'mediabunny'
import { interpAt } from '../analysis/lag'
import { drawOverlay } from './overlay'
import { CROSSES_FILES, type ExportChapter, type ExportFromWorker, type ExportJob, type ExportToWorker } from './protocol'

const Q_DECODE = 6 // packets queued inside the decoder
const Q_FRAMES = 3 // decoded frames waiting to be drawn
const Q_ENCODE = 4 // frames queued inside the encoder
const Q_MUX = 32 // encoded packets waiting for the muxer / writer
const EPS = 1e-4 // s: timestamp slack for the cut
const TAIL_S = 2.4 // the comet tail on the mini-map
const MAX_LONG = 1920
const MAX_SHORT = 1080
const BITRATE = 15e6
const KEY_EVERY_S = 2

class Cancelled extends Error {}

let cancelled = false
let wake: (() => void) | null = null
const tick = () => new Promise<void>((r) => { wake = r })
const poke = () => { const w = wake; wake = null; w?.() }
const post = (m: ExportFromWorker) => (self as unknown as Worker).postMessage(m)
const check = () => { if (cancelled) throw new Cancelled() }

self.onmessage = (ev: MessageEvent<ExportToWorker>) => {
  const msg = ev.data
  if (msg.type === 'cancel') { cancelled = true; poke(); return }
  const t0 = performance.now()
  run(msg).then(
    (r) => post({ type: 'done', blob: r.blob, frames: r.frames, wallS: (performance.now() - t0) / 1000, encoder: r.encoder }),
    (e) => {
      if (e instanceof Cancelled) post({ type: 'cancelled' })
      else post({ type: 'error', line: oneLine(e) })
    },
  )
}

function oneLine(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e)
  if (s === CROSSES_FILES) return s
  return `Export failed: ${s.split('\n')[0]}`
}

// ---- progress: ~4x a second, ETA from a smoothed rate ------------------------------------------
function makeProgress(total: number) {
  let lastAt = performance.now(), lastDone = 0, rate = 0
  return (done: number, force = false) => {
    const now = performance.now()
    if (!force && now - lastAt < 250) return
    const inst = ((done - lastDone) * 1000) / Math.max(1, now - lastAt)
    rate = rate > 0 ? 0.75 * rate + 0.25 * inst : inst
    lastAt = now; lastDone = done
    const etaS = rate > 0 ? Math.max(0, total - done) / rate : NaN
    post({ type: 'progress', done: Math.min(done, total), total, etaS })
  }
}

// ---- output: the save handle's writable (streamed) or memory --------------------------------------
async function makeTarget(out: FileSystemFileHandle | null) {
  if (!out) {
    const t = new BufferTarget()
    return { target: t as Target, abort: async () => {}, blob: () => new Blob([t.buffer!], { type: 'video/mp4' }) }
  }
  const fw = await out.createWritable()
  let aborted = false
  const ws = new WritableStream<StreamTargetChunk>({
    write: (c) => fw.write({ type: 'write', position: c.position, data: c.data as Uint8Array<ArrayBuffer> }),
    // mediabunny closes the stream on finalize AND on cancel: a cancelled export must not leave a
    // half-written file behind, so the close becomes an abort (Chrome then drops its swap file).
    close: () => (aborted ? fw.abort() : fw.close()),
    abort: () => fw.abort(),
  })
  return {
    target: new StreamTarget(ws, { chunked: true, chunkSize: 4 << 20 }) as Target,
    abort: async () => { aborted = true },
    blob: () => undefined,
  }
}

// ---- the chapters the lap touches --------------------------------------------------------------
interface Seg {
  ch: ExportChapter
  input: Input
  vt: InputVideoTrack
  at: InputAudioTrack | null
  from: number // local seconds, inclusive
  to: number // local seconds, exclusive
}

async function openSegs(job: ExportJob): Promise<Seg[]> {
  const T0 = job.lap.startMediaT, T1 = job.lap.endMediaT
  const segs: Seg[] = []
  for (const ch of job.chapters) {
    const from = Math.max(0, T0 - ch.mediaStartS)
    const to = Math.min(ch.durationS, T1 - ch.mediaStartS)
    if (to <= from) continue
    const input = new Input({ source: new BlobSource(ch.file), formats: [MP4, QTFF] })
    const vt = await input.getPrimaryVideoTrack()
    if (!vt) throw new Error(`${ch.file.name} has no video track`)
    segs.push({ ch, input, vt, at: await input.getPrimaryAudioTrack(), from, to })
  }
  if (!segs.length) throw new Error('the lap is outside the video')
  return segs
}

function sameBytes(a?: AllowSharedBufferSource, b?: AllowSharedBufferSource): boolean {
  if (!a || !b) return a === b
  const x = ArrayBuffer.isView(a) ? new Uint8Array(a.buffer, a.byteOffset, a.byteLength) : new Uint8Array(a)
  const y = ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b)
  if (x.length !== y.length) return false
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
  return true
}

/** Throws CROSSES_FILES unless every chapter's stream continues the first one's. */
async function checkJoinable(segs: Seg[], video: boolean) {
  if (segs.length < 2) return
  const v0 = await segs[0].vt.getDecoderConfig()
  const a0 = segs[0].at ? await segs[0].at.getDecoderConfig() : null
  for (const s of segs.slice(1)) {
    const a = s.at ? await s.at.getDecoderConfig() : null
    if (!!a !== !!a0 || (a && a0 && (a.codec !== a0.codec || a.sampleRate !== a0.sampleRate ||
      a.numberOfChannels !== a0.numberOfChannels || !sameBytes(a.description, a0.description)))) {
      throw new Error(CROSSES_FILES)
    }
    if (video) {
      const v = await s.vt.getDecoderConfig()
      if (!v || !v0 || v.codec !== v0.codec || !sameBytes(v.description, v0.description)) throw new Error(CROSSES_FILES)
    }
  }
}

/** Audio packets across the segments, timestamps on the media clock, from `from` (media s). */
async function* audioPackets(segs: Seg[], from: number, to: number): AsyncGenerator<{ p: EncodedPacket; t: number }> {
  for (const s of segs) {
    if (!s.at) continue
    const off = s.ch.mediaStartS
    const lo = Math.max(s.from, from - off)
    const hi = Math.min(s.ch.durationS, to - off)
    if (hi <= lo) continue
    const sink = new EncodedPacketSink(s.at)
    let p = await sink.getPacket(lo)
    if (!p) p = await sink.getFirstPacket()
    if (p && p.timestamp < lo - 1e-6) p = await sink.getNextPacket(p) // first one starting at/after the cut
    while (p && p.timestamp < hi - 1e-6) {
      yield { p, t: p.timestamp + off }
      p = await sink.getNextPacket(p)
    }
  }
}

function packetBudget(durS: number, fps: number, sampleRate: number) {
  // an upper bound is required by fastStart 'reserve'; it only sizes the reserved moov
  return {
    v: Math.ceil((durS + 10) * fps * 1.2) + 64,
    a: Math.ceil(((durS + 10) * sampleRate) / 1024 * 1.33) + 64,
  }
}

// ---- telemetry lookup -------------------------------------------------------------------------
function makeTelemetry(job: ExportJob, fps: number) {
  const { mediaT: T, x, y, speed } = job
  const n = T.length
  const find = (t: number) => {
    // last i with T[i] <= t, clamped to [0, n-2]
    let lo = 0, hi = n - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m }
    return Math.max(0, Math.min(n - 2, lo))
  }
  const lerp = (a: ArrayLike<number>, i: number, u: number) => a[i] + (a[i + 1] - a[i]) * u
  const at = (t: number) => {
    if (n < 2) return { i: 0, u: 0 }
    const i = find(t)
    const span = T[i + 1] - T[i]
    const u = span > 0 ? Math.max(0, Math.min(1, (t - T[i]) / span)) : 0
    return { i, u }
  }
  const lap = job.lap
  const dl = job.delta
  const dGuess = { j: 0 }
  return (t: number) => {
    const { i, u } = at(t)
    const mx = n ? lerp(x, i, u) : NaN, my = n ? lerp(y, i, u) : NaN
    // the comet tail: samples inside (t - TAIL_S, t], then the marker itself
    const j0 = find(t - TAIL_S) + 1
    const m = Math.max(0, i - j0 + 1)
    const tailX = new Float32Array(m + 1), tailY = new Float32Array(m + 1)
    for (let k = 0; k < m; k++) { tailX[k] = x[j0 + k]; tailY[k] = y[j0 + k] }
    tailX[m] = mx; tailY[m] = my
    // the lap's last frame (the one the finish falls inside or after) shows the lap's own time,
    // not the media-clock span, so the clip ends on the number in the lap table
    const lapElapsedS = t + 1 / fps >= lap.endMediaT - EPS ? lap.timeS : Math.min(t - lap.startMediaT, lap.timeS - 0.001)
    // Δ to the fastest lap (WEB-31): none before the start line; the lap table's gap at the flag
    const deltaS = !dl || t < lap.startMediaT ? null
      : lapElapsedS >= lap.timeS ? dl.gapS : interpAt(lapElapsedS, dl.elapsed, dl.deltaS, dGuess)
    return {
      lapN: lap.n,
      lapElapsedS,
      deltaS,
      lapTimeS: lap.timeS,
      isBest: lap.isBest,
      speedMs: n ? lerp(speed, i, u) : NaN,
      trackX: x, trackY: y,
      markerX: mx, markerY: my, tailX, tailY,
    }
  }
}

function avcCodec(w: number, h: number, fps: number) {
  // H.264 High; the level must cover the frame size x rate (4.0: 1080p30, 4.2: 1080p60, 5.1 above)
  const mbps = Math.ceil(w / 16) * Math.ceil(h / 16) * fps
  const level = mbps <= 245760 ? 0x28 : mbps <= 522240 ? 0x2a : 0x33
  return `avc1.6400${level.toString(16)}`
}

// ---- the job ------------------------------------------------------------------------------------
async function run(job: ExportJob): Promise<{ blob?: Blob; frames: number; encoder: string }> {
  const segs = await openSegs(job)
  try {
    return job.mode === 'quick' ? await quick(job, segs) : await overlay(job, segs)
  } finally {
    for (const s of segs) s.input.dispose?.()
  }
}

async function quick(job: ExportJob, segs: Seg[]) {
  await checkJoinable(segs, true)
  const T1 = job.lap.endMediaT
  const first = segs[0], last = segs[segs.length - 1]
  const vCfg = (await first.vt.getDecoderConfig())!
  const vCodec = (await first.vt.getCodec())!
  const stats = await first.vt.computePacketStats(100)
  const fps = stats.averagePacketRate
  const aCfg = first.at ? await first.at.getDecoderConfig() : null
  const aCodec = first.at ? await first.at.getCodec() : null

  const sinks = segs.map((s) => new EncodedPacketSink(s.vt))
  const k0 = (await sinks[0].getKeyPacket(first.from)) ?? (await sinks[0].getFirstPacket())
  if (!k0) throw new Error('no video packets')
  const base = k0.timestamp + first.ch.mediaStartS
  // the exclusive end: the first key packet at/after the lap's end, in the last chapter
  const lastSink = sinks[sinks.length - 1]
  const lastLocalEnd = T1 - last.ch.mediaStartS
  let endKey = await lastSink.getKeyPacket(lastLocalEnd)
  if (endKey && endKey.timestamp < lastLocalEnd - 1e-6) endKey = await lastSink.getNextKeyPacket(endKey)
  const endMedia = endKey ? endKey.timestamp + last.ch.mediaStartS : Infinity

  const budget = packetBudget(T1 - base, fps, aCfg?.sampleRate ?? 48000)
  const tgt = await makeTarget(job.out)
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'reserve' }), target: tgt.target })
  const vs = new EncodedVideoPacketSource(vCodec)
  output.addVideoTrack(vs, { frameRate: fps, maximumPacketCount: budget.v })
  const as = aCodec ? new EncodedAudioPacketSource(aCodec) : null
  if (as) output.addAudioTrack(as, { maximumPacketCount: budget.a })
  await output.start()

  const total = Math.max(1, Math.round((Math.min(endMedia, segs.at(-1)!.ch.mediaStartS + segs.at(-1)!.ch.durationS) - base) * fps))
  const progress = makeProgress(total)
  let n = 0, vFirst = true, aFirst = true
  try {
    const aIt = audioPackets(segs, base, endMedia)
    let a = await aIt.next()
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i], off = s.ch.mediaStartS
      const start = i === 0 ? k0 : await sinks[i].getFirstPacket()
      if (!start) continue
      const end = i === segs.length - 1 && endKey ? endKey : undefined
      for await (const p of sinks[i].packets(start, end)) {
        check()
        const t = p.timestamp + off
        while (!a.done && a.value.t <= t + 0.5) {
          await as!.add(a.value.p.clone({ timestamp: a.value.t - base }), aFirst ? { decoderConfig: aCfg! } : undefined)
          aFirst = false
          a = await aIt.next()
        }
        await vs.add(p.clone({ timestamp: t - base }), vFirst ? { decoderConfig: vCfg } : undefined)
        vFirst = false
        progress(++n)
      }
    }
    while (!a.done) {
      check()
      await as!.add(a.value.p.clone({ timestamp: a.value.t - base }), aFirst ? { decoderConfig: aCfg! } : undefined)
      aFirst = false
      a = await aIt.next()
    }
    await output.finalize()
  } catch (e) {
    await tgt.abort()
    await output.cancel().catch(() => {})
    throw e
  }
  progress(total, true)
  return { blob: tgt.blob(), frames: n, encoder: 'copy' }
}

async function overlay(job: ExportJob, segs: Seg[]) {
  await checkJoinable(segs, false) // video is re-encoded, so only the audio has to join
  const T0 = job.lap.startMediaT, T1 = job.lap.endMediaT
  const first = segs[0]
  const stats = await first.vt.computePacketStats(200)
  const fps = stats.averagePacketRate
  const srcW = await first.vt.getDisplayWidth(), srcH = await first.vt.getDisplayHeight()
  // at most 1920x1080 (or 1080x1920), aspect kept, even sizes
  const scale = Math.min(1, MAX_LONG / Math.max(srcW, srcH), MAX_SHORT / Math.min(srcW, srcH))
  const W = Math.round((srcW * scale) / 2) * 2, H = Math.round((srcH * scale) / 2) * 2
  const aCfg = first.at ? await first.at.getDecoderConfig() : null
  const aCodec = first.at ? await first.at.getCodec() : null
  const total = Math.max(1, Math.round((T1 - T0) * fps))
  const progress = makeProgress(total)
  const telemetry = makeTelemetry(job, fps)

  // ---- encoder: hardware if the platform has one, anything otherwise ----
  const encBase: VideoEncoderConfig = {
    codec: avcCodec(W, H, fps), width: W, height: H, bitrate: BITRATE, framerate: fps,
    latencyMode: 'quality', bitrateMode: 'variable', avc: { format: 'avc' },
  }
  let encConf: VideoEncoderConfig = { ...encBase, hardwareAcceleration: 'prefer-hardware' }
  if (!(await VideoEncoder.isConfigSupported(encConf)).supported) {
    encConf = { ...encBase, hardwareAcceleration: 'no-preference' }
    if (!(await VideoEncoder.isConfigSupported(encConf)).supported) throw new Error('this browser cannot encode H.264')
  }

  // ---- muxer ----
  const budget = packetBudget(T1 - T0, fps, aCfg?.sampleRate ?? 48000)
  const tgt = await makeTarget(job.out)
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'reserve' }), target: tgt.target })
  const vs = new EncodedVideoPacketSource('avc')
  output.addVideoTrack(vs, { frameRate: fps, maximumPacketCount: budget.v })
  const as = aCodec ? new EncodedAudioPacketSource(aCodec) : null
  if (as) output.addAudioTrack(as, { maximumPacketCount: budget.a })
  await output.start()

  // ---- canvas ----
  const canvas = new OffscreenCanvas(W, H)
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) as OffscreenCanvasRenderingContext2D

  let base: number | null = null // media time of the first output frame
  let encErr: unknown = null, decErr: unknown = null
  let muxPending = 0, encoded = 0, outIdx = 0
  let muxChain: Promise<void> = Promise.resolve()
  let audioChain: Promise<void> = Promise.resolve()
  let firstEnc = true, aFirst = true
  let aIt: AsyncGenerator<{ p: EncodedPacket; t: number }> | null = null
  let aNext: IteratorResult<{ p: EncodedPacket; t: number }> | null = null
  let audioDone = !as
  const feedAudio = async (upTo: number) => {
    // audio rides its own chain: mediabunny's add() may wait for the other track to catch up,
    // so awaiting audio inside the video chain can stall both (seen in the spike)
    while (!audioDone && !cancelled) {
      if (!aIt) aIt = audioPackets(segs, base!, T1)
      if (!aNext) aNext = await aIt.next()
      if (aNext.done) { audioDone = true; break }
      const { p, t } = aNext.value
      if (t - base! > upTo) break
      aNext = null
      await as!.add(p.clone({ timestamp: t - base! }), aFirst ? { decoderConfig: aCfg! } : undefined)
      aFirst = false
    }
  }
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      const p = EncodedPacket.fromEncodedChunk(chunk)
      const m = firstEnc ? meta : undefined
      firstEnc = false
      muxPending++
      if (as) audioChain = audioChain.then(() => feedAudio(p.timestamp + 0.25))
      muxChain = muxChain.then(async () => {
        await vs.add(p, m)
        muxPending--; encoded++
        progress(encoded)
        poke()
      }).catch((e) => { encErr = e; poke() })
    },
    error: (e) => { encErr = e; poke() },
  })
  enc.configure(encConf)
  enc.ondequeue = poke

  const frameQ: { f: VideoFrame; t: number }[] = []
  const keyEvery = Math.max(1, Math.round(KEY_EVERY_S * fps))
  const handle = ({ f, t }: { f: VideoFrame; t: number }) => {
    if (t < T0 - EPS || t >= T1 - EPS) { f.close(); return }
    if (base === null) base = t
    const ts = Math.round((t - base) * 1e6)
    ctx.drawImage(f, 0, 0, W, H)
    f.close()
    drawOverlay(ctx, W, H, telemetry(t))
    const vf = new VideoFrame(canvas, { timestamp: ts, duration: Math.round(1e6 / fps) })
    enc.encode(vf, { keyFrame: outIdx % keyEvery === 0 })
    vf.close()
    outIdx++
  }
  const pump = async () => {
    while (frameQ.length) {
      while ((enc.encodeQueueSize >= Q_ENCODE || muxPending >= Q_MUX) && !encErr && !cancelled) await tick()
      check()
      if (encErr) throw encErr
      handle(frameQ.shift()!)
    }
  }

  try {
    for (const s of segs) {
      const off = s.ch.mediaStartS
      const sink = new EncodedPacketSink(s.vt)
      const decCfg = (await s.vt.getDecoderConfig())!
      const dec = new VideoDecoder({
        output: (f) => { frameQ.push({ f, t: f.timestamp / 1e6 + off }); poke() },
        error: (e) => { decErr = e; poke() },
      })
      let dConf: VideoDecoderConfig = { ...decCfg, hardwareAcceleration: 'prefer-hardware' }
      if (!(await VideoDecoder.isConfigSupported(dConf)).supported) dConf = { ...decCfg }
      dec.configure(dConf)
      dec.ondequeue = poke
      try {
        // decode from the keyframe at/before the cut; frames before it are dropped in handle()
        const key = (await sink.getKeyPacket(s.from)) ?? (await sink.getFirstPacket())
        if (!key) continue
        for await (const p of sink.packets(key)) {
          check()
          if (p.type === 'key' && p.timestamp >= s.to - EPS) break
          while (dec.decodeQueueSize >= Q_DECODE || frameQ.length >= Q_FRAMES) {
            if (decErr) throw decErr
            check()
            if (frameQ.length) await pump()
            else await tick()
          }
          dec.decode(p.toEncodedVideoChunk())
          await pump()
        }
        await dec.flush()
        await pump()
        if (decErr) throw decErr
      } finally {
        while (frameQ.length) frameQ.shift()!.f.close()
        if (dec.state !== 'closed') dec.close()
      }
    }
    await enc.flush()
    await muxChain
    if (encErr) throw encErr
    if (as && base !== null) { audioChain = audioChain.then(() => feedAudio(Infinity)); await audioChain }
    check()
    if (outIdx === 0) throw new Error('no video frames inside the lap')
    await output.finalize()
  } catch (e) {
    await tgt.abort()
    if (enc.state !== 'closed') enc.close()
    await output.cancel().catch(() => {})
    throw e
  }
  if (enc.state !== 'closed') enc.close()
  progress(total, true)
  return { blob: tgt.blob(), frames: outIdx, encoder: encConf.hardwareAcceleration ?? '' }
}
