// Export one lap, entirely in this worker (WEB-PLAN §3.5; ported from the spike at
// web/spikes/export/src/worker.js, which measured 3.4x real time for 60 s of 1080p60 + overlay).
//
//   overlay: File.slice demux (mediabunny) -> VideoDecoder -> OffscreenCanvas (frame + overlay)
//            -> VideoEncoder (H.264 High, prefer-hardware) -> mediabunny MP4 (longMp4.ts)
//   quick:   keyframe-aligned packet copy of video + audio, nothing decoded
//   clip:    overlay's path without the overlay, small, for a shared lap's page (WEB-100)
//   compare: two laps, one over the other (WEB-97): two such decoders at once, each reading its own
//            lap forward from one keyframe (never a seek per frame), into one canvas and encoder
//   vertical: a lap or a part of it upright, to be posted (WEB-128): overlay's path into vertical.ts's frame, or,
//            of a lap without a video, that frame alone
//   duo:     two laps at the same place, upright, square or wide, to be posted (WEB-238): compare's two decoders into duo.ts's frame
//
// Audio packets are always copied, never decoded. Every stage is bounded (Q_* below), so memory
// stays flat however long the export is (WEB-180), and the output streams to the save handle's writable: the
// clip is held in memory only when there is neither a handle nor private storage (the <a download> fallback).
//
// WEB-170: an overlay job's window may be a pass or the whole recording, of any number of chapters; what each frame says
// is telemetry.ts's.
//
// A lap may run across a chapter seam: the chapters are read one after another with their packet
// timestamps moved onto the chained media clock. Only chapters whose streams cannot be joined
// (a different codec setup) fail, with CROSSES_FILES.
import {
  BlobSource, MP4, QTFF, BufferTarget, EncodedAudioPacketSource, EncodedPacket, EncodedPacketSink,
  EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, StreamTarget,
  type InputAudioTrack, type InputVideoTrack, type StreamTargetChunk, type Target,
} from 'mediabunny'
import { setCues, setUnits } from '../app/format'
import { paintLook } from './looks'
import { bitsOf, clearOf, frameOf } from './frameShape'
import { pngFrames } from './pngFrames'
import { comparePainter } from './compareOverlay'
import { ASKED } from './estimate'
import { avcCodec, compareBitrate, compareFps, compareGeometry, comparePlan, passPlan } from './comparePlan'
import { makeTelemetry } from './telemetry'
import { openTemp } from './tempFile'
import { longMp4, type Room } from './longMp4'
import { CROSSES_FILES, FULL_BROWSER, NOT_WRITTEN, type ClipFacts, type CompareJob, type DuoJob, type ExportChapter, type ExportFromWorker, type ExportJob, type ExportToWorker, type LapJob, type Out, type VerticalJob } from './protocol'
import { through } from './pageFile'
import { limitedFrames, writesFullRange } from './levels'
import { cardAt, duoBits, duoFps, duoFrames, filmAt, paintDuo } from './duo'
import { CLIP_H, CLIP_W, REPLAY_FPS, momentAt, paintVertical } from './vertical'

const Q_DECODE = 6 // packets queued inside the decoder
const Q_FRAMES = 3 // decoded frames waiting to be drawn
const Q_ENCODE = 4 // frames queued inside the encoder
const Q_MUX = 32 // encoded packets waiting for the muxer / writer
const EPS = 1e-4 // s: timestamp slack for the cut
const MAX_LONG = 1920
const MAX_SHORT = 1080
const KEY_EVERY_S = 2
// WEB-100, a shared lap's clip: 4 Mb/s at 1280x720 and 30 fps (30 MB a minute), less for less picture;
// a key frame a second, so a scrub decodes at most a second of frames (the proxy's rule).
const CLIP_LONG = 1280
const CLIP_SHORT = 720
const CLIP_FPS = 30
const CLIP_BITS_PER_PIXEL = 0.145
const CLIP_KEY_S = 1
// SRV-44, its small version, for a phone in a list: a quarter of the bytes. Of no use without a server, so the other build has nothing of it.
const SMALL = { long: 640, short: 360, bits: 0.13 }
const POSTER_LONG = 640
// WEB-128, an upright clip: every frame up to 60 a second, 0.13 bit a pixel, at most 12 Mb/s: the apps it goes to code it again.
const VERTICAL_FPS = 60
const VERTICAL_BITS_PER_PIXEL = 0.13
const VERTICAL_BITRATE = 12e6
const REACH_S = 0.05 // past the finish line, for a comparison's finish frame (_FINISH_FRAME_REACH_S)

class Cancelled extends Error {}

let cancelled = false
let toPicked = false
let toDisk = false // WEB-170: a whole recording is many GB
let wake: (() => void)[] = [] // several waiters: a comparison's two decoders and its encoder
const tick = () => new Promise<void>((r) => { wake.push(r) })
const poke = () => { const w = wake; wake = []; for (const f of w) f() }
const post = (m: ExportFromWorker) => (self as unknown as Worker).postMessage(m)
const check = () => { if (cancelled) throw new Cancelled() }

self.onmessage = (ev: MessageEvent<ExportToWorker>) => {
  const msg = ev.data
  if (msg.type === 'cancel') { cancelled = true; poke(); return }
  toPicked = !!msg.out || ('png' in msg && !!msg.png)
  const t0 = performance.now()
  run(msg).then(
    (r) => post({ type: 'done', blob: r.blob, temp: r.temp, frames: r.frames, wallS: (performance.now() - t0) / 1000, bytes: r.bytes, encoder: r.encoder, clip: r.clip }),
    (e) => {
      if (e instanceof Cancelled) post({ type: 'cancelled' })
      else post({ type: 'error', line: oneLine(e) })
    },
  )
}

function oneLine(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e)
  if (s === CROSSES_FILES || s === NOT_WRITTEN) return s
  if (e instanceof Error && e.name === 'QuotaExceededError') return toPicked ? NOT_WRITTEN : FULL_BROWSER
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

// ---- output: the save handle's writable (streamed); with none, a file of the browser's own storage, or memory ----------
// WEB-180: on a disk it is longMp4.ts's, whose memory does not grow with the length; `plain` (a sound it cannot index) and
// a clip in memory are mediabunny's own.
async function makeTarget(out: Out, room: Room, plain: boolean) {
  const file = out ? out instanceof MessagePort ? await sent(out) : await openOwn(out) : toDisk ? await openTemp() : null
  if (!file) {
    const t = new BufferTarget()
    return {
      target: t as Target, format: new Mp4OutputFormat({ fastStart: 'reserve' }), temp: false,
      abort: async (o: Output) => { await o.cancel().catch(() => {}) },
      blob: async (): Promise<Blob | undefined> => new Blob([t.buffer!], { type: 'video/mp4' }),
    }
  }
  const long = plain ? null : longMp4(room, file.write)
  let aborted = false
  const ws = new WritableStream<StreamTargetChunk>({
    write: async (c) => { await (long ?? file).write(c.data as Uint8Array<ArrayBuffer>, c.position) },
    // mediabunny closes the stream on finalize AND on cancel: a cancelled export must not become a file
    close: async () => { if (!aborted) { await long?.finish(); await file.done() } },
  })
  return {
    target: new StreamTarget(ws, { chunked: true, chunkSize: 4 << 20 }) as Target,
    format: long?.format ?? new Mp4OutputFormat({ fastStart: 'reserve' }),
    temp: !out,
    // Dropped here, not by the stream: one whose write failed (a full disk) is never told to abort.
    abort: async (o: Output) => { aborted = true; await o.cancel().catch(() => {}); await file.drop() },
    blob: async (): Promise<Blob | undefined> => file.made(),
  }
}

const told = () => { throw new Error(NOT_WRITTEN) }

/** The picked file: the page writes it, lets go of it and takes it away if it is not finished (run.ts). */
async function sent(port: MessagePort) {
  const to = through(port)
  await to.open()
  return {
    write: (data: Uint8Array<ArrayBuffer>, position: number) => to.write(data, position).catch(told),
    done: () => to.close().catch(told),
    made: async () => undefined,
    drop: async () => {},
  }
}

/** A file of the browser's own storage. Chrome writes a swap file, which becomes it at `done` and goes at `drop`. */
async function openOwn(out: FileSystemFileHandle) {
  const fw = await out.createWritable()
  return {
    write: (data: Uint8Array<ArrayBuffer>, position: number) => fw.write({ type: 'write', position, data }).catch(told),
    done: () => fw.close().catch(told),
    made: async () => undefined,
    drop: () => fw.abort().catch(() => {}),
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
  users: number // who still reads it: its picture, its sound
}

/** WEB-180: a chapter that nobody reads any more gives back its cache (8 MB) and its index, so an hour holds two at most. */
const leave = (s: Seg) => { if (!--s.users) s.input.dispose() }

async function openSegs(chapters: ExportChapter[], T0: number, T1: number): Promise<Seg[]> {
  const segs: Seg[] = []
  for (const ch of chapters) {
    const from = Math.max(0, T0 - ch.mediaStartS)
    const to = Math.min(ch.durationS, T1 - ch.mediaStartS)
    if (to <= from) continue
    const input = new Input({ source: new BlobSource(ch.file), formats: [MP4, QTFF] })
    const vt = await input.getPrimaryVideoTrack()
    if (!vt) throw new Error(`${ch.file.name} has no video track`)
    segs.push({ ch, input, vt, at: await input.getPrimaryAudioTrack(), from, to, users: 1 })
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
    if (hi <= lo) { leave(s); continue }
    const sink = new EncodedPacketSink(s.at)
    let p = await sink.getPacket(lo)
    if (!p) p = await sink.getFirstPacket()
    if (p && p.timestamp < lo - 1e-6) p = await sink.getNextPacket(p) // first one starting at/after the cut
    while (p && p.timestamp < hi - 1e-6) {
      yield { p, t: p.timestamp + off }
      p = await sink.getNextPacket(p)
    }
    leave(s)
  }
}

function packetBudget(durS: number, fps: number, sampleRate: number): Room {
  // an upper bound: it sizes the room kept for the index at the file's head
  return {
    v: Math.ceil((durS + 10) * fps * 1.2) + 64,
    a: Math.ceil(((durS + 10) * sampleRate) / 1024 * 1.33) + 64,
  }
}

// ---- encoder + muxer: frames in, the MP4 out --------------------------------------------------------
interface SinkOptions {
  W: number; H: number; fps: number; bitrate: number
  durS: number; total: number
  /** Pane A's chapters: the audio is copied from them, up to media time `to`. */
  segs: Seg[]; to: number
  out: Out
  keyS?: number
}

async function openSink({ W, H, fps, bitrate, durS, total, segs, to, out, keyS = KEY_EVERY_S }: SinkOptions) {
  const at = segs[0]?.at   // none in a sample's
  const aCfg = at ? await at.getDecoderConfig() : null
  const aCodec = at ? await at.getCodec() : null
  const progress = makeProgress(total)
  // hardware if the platform has one, anything otherwise
  const encBase: VideoEncoderConfig = {
    codec: avcCodec(W, H, fps), width: W, height: H, bitrate, framerate: fps,
    latencyMode: 'quality', bitrateMode: 'variable', avc: { format: 'avc' },
  }
  let encConf: VideoEncoderConfig = { ...encBase, hardwareAcceleration: 'prefer-hardware' }
  if (!(await VideoEncoder.isConfigSupported(encConf)).supported) {
    encConf = { ...encBase, hardwareAcceleration: 'no-preference' }
    if (!(await VideoEncoder.isConfigSupported(encConf)).supported) throw new Error('this browser cannot encode H.264')
  }
  const full = writesFullRange(encConf)   // asked while the file is opened
  const budget = packetBudget(durS, fps, aCfg?.sampleRate ?? 48000)
  const tgt = await makeTarget(out, budget, !!aCodec && aCodec !== 'aac')
  const output = new Output({ format: tgt.format, target: tgt.target })
  const vs = new EncodedVideoPacketSource('avc')
  output.addVideoTrack(vs, { frameRate: fps, maximumPacketCount: budget.v })
  const as = aCodec ? new EncodedAudioPacketSource(aCodec) : null
  if (as) output.addAudioTrack(as, { maximumPacketCount: budget.a })
  if (as) for (const s of segs) s.users++
  await output.start()
  // ---- canvas ----
  const canvas = new OffscreenCanvas(W, H)
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) as OffscreenCanvasRenderingContext2D

  // Limited range from every browser (WEB-133): its own frames where it writes that, else converted here.
  const limited = (await full) ? limitedFrames(canvas) : null
  const frameAt = (at: { timestamp: number; duration: number }) => limited?.(at) ?? new VideoFrame(canvas, at)

  let base = NaN // media time of the first output frame
  let encErr: unknown = null
  let muxPending = 0, encoded = 0, outIdx = 0, bytes = 0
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
      if (!aIt) aIt = audioPackets(segs, base, to)
      if (!aNext) aNext = await aIt.next()
      if (aNext.done) { audioDone = true; break }
      const { p, t } = aNext.value
      if (t - base > upTo) break
      aNext = null
      bytes += p.byteLength
      await as!.add(p.clone({ timestamp: t - base }), aFirst ? { decoderConfig: aCfg! } : undefined)
      aFirst = false
    }
  }
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      const p = EncodedPacket.fromEncodedChunk(chunk)
      bytes += chunk.byteLength
      const m = firstEnc ? meta : undefined
      firstEnc = false
      muxPending++
      if (as) audioChain = audioChain.then(() => feedAudio(p.timestamp + 0.25)).catch((e) => { encErr ??= e; poke() })
      muxChain = muxChain.then(async () => {
        await vs.add(p, m)
        muxPending--; encoded++
        progress(encoded)
        poke()
      }).catch((e) => { encErr ??= e; poke() })
    },
    error: (e) => { encErr = e; poke() },
  })
  enc.configure(encConf)
  enc.ondequeue = poke
  const keyEvery = Math.max(1, Math.round(keyS * fps))
  return {
    ctx,
    /** Waits until the encoder and the muxer have room for one more frame. */
    async room() {
      while ((enc.encodeQueueSize >= Q_ENCODE || muxPending >= Q_MUX) && !encErr && !cancelled) await tick()
      check()
      if (encErr) throw encErr
    },
    /** Encodes the canvas as the frame at media time `t`; the first one is the clip's time 0. */
    encode(t: number, key = false) {
      if (outIdx === 0) base = t
      const vf = frameAt({ timestamp: Math.round((t - base) * 1e6), duration: Math.round(1e6 / fps) })
      enc.encode(vf, { keyFrame: key || outIdx % keyEvery === 0 })
      vf.close()
      outIdx++
    },
    async finish() {
      await enc.flush()
      await muxChain
      if (encErr) throw encErr
      if (as && outIdx) { audioChain = audioChain.then(() => feedAudio(Infinity)); await audioChain }
      if (encErr) throw encErr
      check()
      if (outIdx === 0) throw new Error('no video frames inside the lap')
      await output.finalize()
      if (enc.state !== 'closed') enc.close()
      progress(total, true)
      return { blob: await tgt.blob(), temp: tgt.temp, frames: outIdx, bytes, encoder: encConf.hardwareAcceleration ?? '' }
    },
    async abort() {
      if (enc.state !== 'closed') enc.close()
      await tgt.abort(output)
    },
  }
}

/** One chapter's decoder, configured; `onFrame` gets each frame with its media time. */
async function openDecoder(s: Seg, onFrame: (f: VideoFrame, t: number) => void, onError: (e: unknown) => void) {
  const off = s.ch.mediaStartS
  const decCfg = (await s.vt.getDecoderConfig())!
  const dec = new VideoDecoder({
    output: (f) => { onFrame(f, f.timestamp / 1e6 + off); poke() },
    error: (e) => { console.warn('[export] the decoder:', e); onError(new Error("this browser could not read the recording's video")); poke() },
  })
  let dConf: VideoDecoderConfig = { ...decCfg, hardwareAcceleration: 'prefer-hardware' }
  if (!(await VideoDecoder.isConfigSupported(dConf)).supported) dConf = { ...decCfg }
  dec.configure(dConf)
  dec.ondequeue = poke
  return dec
}

// ---- the job ------------------------------------------------------------------------------------
async function run(job: ExportJob): Promise<{ blob?: Blob; temp?: boolean; frames: number; bytes?: number; encoder: string; clip?: ClipFacts }> {
  setUnits(!!job.mph)
  setCues(!!job.cb)
  toDisk = job.mode !== 'vertical' && job.mode !== 'duo' && !('clip' in job)
  if (job.mode === 'compare') return compare(job)
  if (job.mode === 'vertical') return vertical(job)
  if (job.mode === 'duo') return duo(job)
  const segs = await openSegs(job.chapters, job.cut?.from ?? job.lap.startMediaT, job.cut?.to ?? job.lap.endMediaT)
  try {
    return job.mode === 'quick' ? await quick(job, segs) : await overlay(job, segs)
  } finally {
    for (const s of segs) s.input.dispose?.()
  }
}

async function quick(job: LapJob, segs: Seg[]) {
  await checkJoinable(segs, true)
  const T1 = job.cut?.to ?? job.lap.endMediaT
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
  const tgt = await makeTarget(job.out, budget, !!aCodec && aCodec !== 'aac')
  const output = new Output({ format: tgt.format, target: tgt.target })
  const vs = new EncodedVideoPacketSource(vCodec)
  output.addVideoTrack(vs, { frameRate: fps, maximumPacketCount: budget.v })
  const as = aCodec ? new EncodedAudioPacketSource(aCodec) : null
  if (as) output.addAudioTrack(as, { maximumPacketCount: budget.a })
  if (as) for (const s of segs) s.users++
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
      leave(s)
    }
    while (!a.done) {
      check()
      await as!.add(a.value.p.clone({ timestamp: a.value.t - base }), aFirst ? { decoderConfig: aCfg! } : undefined)
      aFirst = false
      a = await aIt.next()
    }
    await output.finalize()
  } catch (e) {
    await tgt.abort(output)
    throw e
  }
  progress(total, true)
  return { blob: await tgt.blob(), temp: tgt.temp, frames: n, encoder: 'copy' }
}

async function overlay(job: LapJob, segs: Seg[]) {
  await checkJoinable(segs, false) // video is re-encoded, so only the audio has to join
  const T0 = job.cut?.from ?? job.lap.startMediaT, T1 = job.cut?.to ?? job.lap.endMediaT
  const first = segs[0]
  const stats = await first.vt.computePacketStats(200)
  // a clip takes every 2nd frame of a 60 fps source, every 4th of 120 (never a rate in between)
  const small = import.meta.env.VITE_ONLINE && job.clip === 'small' ? SMALL : null
  const every = job.clip ? Math.max(1, Math.round(stats.averagePacketRate / CLIP_FPS)) : 1
  const fps = stats.averagePacketRate / every
  const srcW = await first.vt.getDisplayWidth(), srcH = await first.vt.getDisplayHeight()
  // at most 1920x1080 (or 1080x1920), aspect kept, even sizes
  const scale = Math.min(1, (small ? small.long : job.clip ? CLIP_LONG : MAX_LONG) / Math.max(srcW, srcH), (small ? small.short : job.clip ? CLIP_SHORT : MAX_SHORT) / Math.min(srcW, srcH))
  // WEB-208: or the shape and size asked for
  const own = job.frame ? frameOf(srcW, srcH, job.frame) : null
  const W = own?.W ?? Math.round((srcW * scale) / 2) * 2, H = own?.H ?? Math.round((srcH * scale) / 2) * 2
  const pic = own ?? { x: 0, y: 0, w: W, h: H }, clear = clearOf(H, job.frame?.shape ?? 'source')
  if (job.png) return pngFrames({ W, H, clear, job, fps, from: T0, to: T1, check, progress: makeProgress })
  const telemetry = job.clip ? null : makeTelemetry(job, fps)
  const bitrate = job.clip ? Math.round(W * H * fps * (small ? small.bits : CLIP_BITS_PER_PIXEL)) : own ? bitsOf(W, H, job.frame!.quality) : ASKED
  let inLap = 0, start = NaN
  let poster: Promise<void> | null = null
  const sink = await openSink({ W, H, fps, bitrate, keyS: job.clip && CLIP_KEY_S, durS: T1 - T0, total: Math.max(1, Math.round((T1 - T0) * fps)), segs, to: T1, out: job.out })
  const handle = (f: VideoFrame, t: number) => {
    if (t < T0 - EPS || t >= T1 - EPS || inLap++ % every) return
    if (job.clip && !small && !poster) {
      start = t
      poster = makePoster(f)
    }
    if (pic.y > 0.5 || pic.x > 0.5) { sink.ctx.fillStyle = '#000'; sink.ctx.fillRect(0, 0, W, H) } // the bars of a picture shown whole
    sink.ctx.drawImage(f, pic.x, pic.y, pic.w, pic.h)
    f.close() // before the encoder's turn: a decoder has few buffers
    if (telemetry) paintLook(sink.ctx, W, H, telemetry(t), job.extras, clear)
    sink.encode(t)
  }

  try {
    await readThrough(segs, sink.room, handle)
    await poster
    const made = await sink.finish()
    return job.clip ? { ...made, clip: { t0: start, width: W, height: H, fps } } : made
  } catch (e) {
    await sink.abort()
    throw e
  }
}

/** Every frame of the segments, in order, from the key frame at or before each one's start: `handle` leaves out what
 *  is before the cut or after it, and `room` is waited for ahead of each. */
async function readThrough(segs: Seg[], room: () => Promise<void>, handle: (f: VideoFrame, t: number) => void) {
  let decErr: unknown = null
  const frameQ: { f: VideoFrame; t: number }[] = []
  const pump = async () => {
    while (frameQ.length) {
      await room()
      const { f, t } = frameQ.shift()!
      try { handle(f, t) } finally { f.close() }
    }
  }
  for (const s of segs) {
    const packets = new EncodedPacketSink(s.vt)
    const dec = await openDecoder(s, (f, t) => frameQ.push({ f, t }), (e) => { decErr = e })
    try {
      // decode from the keyframe at/before the cut; frames before it are dropped in handle()
      const key = (await packets.getKeyPacket(s.from)) ?? (await packets.getFirstPacket())
      if (!key) continue
      for await (const p of packets.packets(key)) {
        check()
        if (p.type === 'key' && p.timestamp >= s.to - EPS) break
        while (dec.decodeQueueSize >= Q_DECODE || frameQ.length >= Q_FRAMES) {
          if (decErr) throw decErr
          check()
          if (frameQ.length) await pump()
          else await tick()
        }
        if (decErr) throw decErr // or the closed decoder's own complaint is what is told (WEB-270)
        dec.decode(p.toEncodedVideoChunk())
        await pump()
      }
      await dec.flush().catch((e) => { throw decErr ?? e })
      await pump()
      if (decErr) throw decErr
    } finally {
      while (frameQ.length) frameQ.shift()!.f.close()
      if (dec.state !== 'closed') dec.close()
    }
    leave(s)
  }
}

async function vertical(job: VerticalJob) {
  const { from, to, look, course, still } = job
  const segs = job.chapters.length ? await openSegs(job.chapters, from, to) : []
  try {
    if (job.sound) await checkJoinable(segs, false)
    const rate = segs.length ? (await segs[0]!.vt.computePacketStats(200)).averagePacketRate : REPLAY_FPS
    const every = Math.max(1, Math.round(rate / VERTICAL_FPS)), fps = rate / every, total = Math.max(1, Math.ceil((to - from) * fps - EPS))
    const sink = await openSink({
      W: CLIP_W, H: CLIP_H, fps, bitrate: Math.min(VERTICAL_BITRATE, Math.round(CLIP_W * CLIP_H * fps * VERTICAL_BITS_PER_PIXEL)),
      durS: to - from, total, segs: job.sound ? segs : [], to, out: job.out,
    })
    const paint = (t: number, pic: Parameters<typeof paintVertical>[4]) =>
      paintVertical(sink.ctx, look, course, still, pic, momentAt(course, t, job.finish && t + 1 / fps >= to - EPS))
    try {
      if (!segs.length) {
        for (let k = 0; k < total; k++) {
          await sink.room()
          sink.ctx.fillRect(0, 0, CLIP_W, CLIP_H)
          paint(from + k / fps, null)
          sink.encode(from + k / fps)
        }
      } else {
        const turn = await segs[0]!.vt.getRotation()
        let n = 0
        await readThrough(segs, sink.room, (f, t) => {
          if (t < from - EPS || t >= to - EPS || n++ % every) return
          paint(t, { src: f, w: f.displayWidth, h: f.displayHeight, turn })
          f.close()
          sink.encode(t)
        })
      }
      return await sink.finish()
    } catch (e) {
      await sink.abort()
      throw e
    }
  } finally {
    still.close()
    for (const s of segs) s.input.dispose?.()
  }
}

/** The clip's first frame as a small JPEG: what a card shows, and the player until it has a frame. */
async function makePoster(f: VideoFrame) {
  const k = Math.min(1, POSTER_LONG / Math.max(f.displayWidth, f.displayHeight))
  const c = new OffscreenCanvas(Math.round(f.displayWidth * k), Math.round(f.displayHeight * k))
  c.getContext('2d')!.drawImage(f, 0, 0, c.width, c.height) // before the first await: the caller closes `f`
  post({ type: 'poster', blob: await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }) })
}

// ---- compare (WEB-97) -----------------------------------------------------------------------------
/** One lap's picture, read strictly forward: `at(t)` is the frame showing at media time `t` (never
 *  earlier than the last ask), the last one held once the stream has ended. Decoding runs ahead by
 *  the same bounds as a single lap's (Q_DECODE packets, Q_FRAMES frames) and waits when they are
 *  full, so two of these hold twice a lap's frames, however long the laps are. */
class Pane {
  private q: { f: VideoFrame; t: number }[] = []
  private cur: { f: VideoFrame; t: number } | null = null
  private ended = false
  private closed = false
  private err: unknown = null
  private feeding: Promise<void>
  constructor(private segs: Seg[]) {
    this.feeding = this.feed().catch((e) => { this.err ??= e }).finally(() => { this.ended = true; poke() })
  }

  private async feed() {
    for (const s of this.segs) {
      const packets = new EncodedPacketSink(s.vt)
      const key = (await packets.getKeyPacket(s.from)) ?? (await packets.getFirstPacket())
      if (!key || this.closed) continue
      const dec = await openDecoder(s, (f, t) => { if (this.closed) f.close(); else this.q.push({ f, t }) }, (e) => { this.err ??= e })
      const stop = () => this.closed || cancelled || this.err
      try {
        for await (const p of packets.packets(key)) {
          while (!stop() && (dec.decodeQueueSize >= Q_DECODE || this.q.length >= Q_FRAMES)) await tick()
          if (stop() || (p.type === 'key' && p.timestamp >= s.to - EPS)) break
          dec.decode(p.toEncodedVideoChunk())
        }
        if (!stop()) await dec.flush()
      } finally {
        if (dec.state !== 'closed') dec.close()
      }
      leave(s)
    }
  }

  async at(t: number): Promise<{ f: VideoFrame; t: number } | null> {
    for (;;) {
      check()
      if (this.err) throw this.err
      const next = this.q[0]
      if (next && (!this.cur || next.t <= t + EPS)) {
        this.cur?.f.close()
        this.cur = this.q.shift()!
        poke() // room for one more
      } else if (next || this.ended) return this.cur
      else await tick()
    }
  }

  async close() {
    this.closed = true
    // the frames first: a decoder out of output buffers cannot finish its flush while they are held
    for (const { f } of this.q) f.close()
    this.cur?.f.close()
    this.q = []
    this.cur = null
    poke()
    await this.feeding
  }
}

async function compare(job: CompareJob) {
  const { other } = job
  const A = job.session.laps.find((l) => l.n === job.a)!, B = (other?.session ?? job.session).laps.find((l) => l.n === job.b)!
  const named = (b: boolean) => (b ? `${other ? 'reference ' : ''}lap ${job.b}` : `lap ${job.a}`)
  // each source reaches past its finish line for the finish frame, into the next chapter if need be
  const [ca, cb] = job.pass?.clips ?? [[A.startMediaT, A.endMediaT + REACH_S], [B.startMediaT, B.endMediaT + REACH_S]]
  const segsA = await openSegs(job.chapters, ca[0], ca[1])
  const segsB = await openSegs(other?.chapters ?? job.chapters, cb[0], cb[1]).catch((e) => {
    throw other ? new Error("the reference recording's files can't be read — load it again") : e
  })
  try {
    await checkJoinable(segsA, false)
    const vt = segsA[0].vt
    const fps = compareFps((await vt.computePacketStats(200)).averagePacketRate)
    const plan = job.pass ? passPlan(job.session, job.a, job.b, job.pass, fps) : comparePlan(job.session, job.a, job.b, fps, other)
    const n = plan.frames.length, lastA = plan.t0 + (plan.framesA - 1) / fps // from there on a pass's shorter clip holds its last frame
    const geo = compareGeometry(await vt.getDisplayWidth(), await vt.getDisplayHeight(), job.config)
    const { outW: W, outH: H, paneW, paneH, side } = geo
    const sink = await openSink({ W, H, fps, bitrate: compareBitrate(W, H, fps, job.config?.quality), durS: n / fps, total: n, segs: segsA, to: plan.t0 + plan.framesA / fps, out: job.out })
    const { ctx } = sink
    const paint = comparePainter(ctx, geo, plan)
    // the whole picture inside the pane, on black (pane B may be another shape: another chapter, or another camera's)
    const draw = (f: VideoFrame, x: number, y: number) => {
      const k = Math.min(paneW / f.displayWidth, paneH / f.displayHeight)
      const w = Math.abs(f.displayWidth * k - paneW) < 2 ? paneW : f.displayWidth * k
      const h = Math.abs(f.displayHeight * k - paneH) < 2 ? paneH : f.displayHeight * k
      if (w < paneW || h < paneH) { ctx.fillStyle = '#000'; ctx.fillRect(x, y, paneW, paneH) }
      ctx.drawImage(f, x + (paneW - w) / 2, y + (paneH - h) / 2, w, h)
    }
    const a = new Pane(segsA), b = new Pane(segsB)
    try {
      for (let i = 0; i < n; i++) {
        const tA = plan.t0 + i / fps
        const showA = Math.min(tA, lastA)
        const fa = await a.at(showA), fb = await b.at(plan.tB0 + plan.kB[i] / fps)
        if (!fa || !fb) throw new Error(`${named(!!fa)} has no picture`)
        // lap A's video ran out before its finish: say so, never a clip that freezes (lap B's holds)
        if (showA - fa.t > 0.25) throw new Error(`lap ${job.a}'s video ends before the lap does`)
        await sink.room()
        draw(fa.f, 0, 0)
        draw(fb.f, side ? paneW : 0, side ? 0 : paneH)
        paint(plan.frames[i])
        sink.encode(tA, i === n - 1) // the finish frame is the one a viewer pauses on: coded whole
      }
      return await sink.finish()
    } catch (e) {
      await sink.abort()
      throw e
    } finally {
      await Promise.all([a.close(), b.close()])
    }
  } finally {
    for (const s of [...segsA, ...segsB]) s.input.dispose?.()
  }
}

// ---- two laps to be posted (WEB-238) ------------------------------------------------------------------
const FROZEN_S = 0.5   // a video that ends this long before its lap does is said, not shown standing still
async function duo({ duo: d, films, smooth, still, end, out }: DuoJob) {
  const segs: (Seg[] | null)[] = [null, null], panes: (Pane | null)[] = [null, null]
  try {
    for (const i of [0, 1] as const) {
      const film = films[i], l = d.laps[i], shown = d.panes.some((p) => p.lap === i)
      if (film && l.at && shown) segs[i] = await openSegs(film, Math.max(0, filmAt(l, d.from)!), filmAt(l, d.to)! + REACH_S)
    }
    const rates = await Promise.all(segs.flatMap((s) => (s ? [s[0]!.vt.computePacketStats(200)] : []))), fps = duoFps(rates.map((r) => r.averagePacketRate), smooth)
    const turns = await Promise.all(segs.map((s) => s?.[0]!.vt.getRotation() ?? 0)), { at, live, held } = duoFrames(d, fps), n = at.length
    const sink = await openSink({ W: d.w, H: d.h, fps, bitrate: duoBits(d.w, d.h, fps), durS: n / fps, total: n, segs: [], to: 0, out })
    try {
      segs.forEach((s, i) => { if (s) panes[i] = new Pane(s) })
      for (let k = 0; k < n; k++) {
        const f = at[k]!, pic = async (i: 0 | 1) => {
          const t = filmAt(d.laps[i], f), got = t === null ? null : await panes[i]?.at(t)
          if (!panes[i]) return null
          if (!got) throw new Error(`${d.laps[i].name}'s lap has no picture`)
          if (t! - got.t > FROZEN_S) throw new Error(`${d.laps[i].name}'s video ends before the clip does`)
          return { src: got.f, w: got.f.displayWidth, h: got.f.displayHeight, turn: turns[i]! }
        }
        const a = await pic(0), b = await pic(1)
        await sink.room()
        paintDuo(sink.ctx, d, still, end, [a, b], f, cardAt(k, live, fps), held[k])
        sink.encode(k / fps, k === live - 1 || k === n - 1)
      }
      return await sink.finish()
    } catch (e) {
      await sink.abort()
      throw e
    } finally {
      await Promise.all(panes.map((p) => p?.close()))
    }
  } finally {
    still.close()
    end.close()
    for (const s of segs.flat()) s?.input.dispose?.()
  }
}
