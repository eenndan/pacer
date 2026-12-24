// The 720p proxy (WEB-PLAN §3.4), entirely in this worker: when the original can't play smoothly
// (or at all) a light H.264 copy is made with WebCodecs into OPFS. The spike measured HEVC 4K60 →
// 720p H.264 8 Mb/s at 4.3–5.5x real time with hardware, first chunk in 45–170 ms.
//
//   File.slice demux (mediabunny) -> VideoDecoder -> OffscreenCanvas 720p -> VideoEncoder H.264
//   (prefer-hardware) -> mediabunny MP4 (fastStart 'reserve') -> OPFS createWritable()
//
// The selected lap's span is made first, as its own small file, so it plays within seconds; then
// each whole chapter. A file counts as finished only once its manifest (<name>.json) is written
// after the MP4 is finalized: a cancelled or crashed run leaves no manifest, and is redone.
// Every stage is bounded (the Q_* below), as in export.worker.ts: the clip is never held in RAM.
// No audio: the proxy is for watching the line, and the original stays what is exported.
import {
  BlobSource, MP4, QTFF, EncodedPacket, EncodedPacketSink, EncodedVideoPacketSource, Input,
  Mp4OutputFormat, Output, StreamTarget, type InputVideoTrack, type StreamTargetChunk,
} from 'mediabunny'
import { PROXY_QUOTA_LINE, type ProxyChapter, type ProxyFromWorker, type ProxySource, type ProxyToWorker } from './proxy.protocol'

const Q_DECODE = 8
const Q_FRAMES = 3
const Q_ENCODE = 6
const Q_MUX = 32
const EPS = 1e-4
const HEIGHT = 720
const MAX_FPS = 60
const BITS_PER_PIXEL_FRAME = 0.12 // 1280x720 at 60 fps → 6.6 Mb/s; at 30 fps 3.3, floored below
const MIN_BITRATE = 4e6
const MAX_BITRATE = 8e6
const KEY_EVERY_S = 1 // a 1 s GOP: a seek into the proxy decodes at most a second of frames
const LAP_PAD_S = 0.5 // the lap file starts this much before the lap, so its first frame is inside

class Cancelled extends Error {}
/** Not started: the estimate says the chapter's proxy would not fit (WEB-40). */
class NoRoom extends Error {}

// OPFS hygiene (WEB-40): a 4K chapter's proxy is ~1.5 GB (6.8 Mb/s measured on a HERO13), and
// nothing else ever deletes one. Only the proxies of the KEEP_RECORDINGS most recently used
// recordings are kept, and a whole-chapter proxy is not started unless its estimated size
// (duration × MAX_BITRATE, the encoder's ceiling) fits in ROOM_SHARE of the free quota.
const KEEP_RECORDINGS = 2
const ROOM_SHARE = 0.6

let cancelled = false
let wake: (() => void) | null = null
const tick = () => new Promise<void>((r) => { wake = r })
const poke = () => { const w = wake; wake = null; w?.() }
const post = (m: ProxyFromWorker) => (self as unknown as Worker).postMessage(m)
const check = () => { if (cancelled) throw new Cancelled() }

self.onmessage = (ev: MessageEvent<ProxyToWorker>) => {
  const msg = ev.data
  if (msg.type === 'cancel') { cancelled = true; poke(); return }
  if (msg.type === 'probe') {
    probe(msg.file).then(post, (e) => post({ type: 'error', line: oneLine(e) }))
    return
  }
  cancelled = false
  make(msg.key, msg.chapters, msg.lap).then(
    (encoder) => post({ type: 'done', encoder }),
    (e) => post(e instanceof Cancelled ? { type: 'cancelled' }
      : isQuota(e) ? { type: 'error', line: PROXY_QUOTA_LINE, quota: true }
      : { type: 'error', line: oneLine(e) }),
  )
}

/** The storage is full: OPFS throws a QuotaExceededError (Chrome's message: "...exceed its
 * storage quota"). Measured on a real 4K recording in an off-the-record profile (WEB-40). */
function isQuota(e: unknown): boolean {
  return e instanceof NoRoom || (e instanceof DOMException && e.name === 'QuotaExceededError') ||
    /quota/i.test(e instanceof Error ? e.message : String(e))
}

function oneLine(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e)
  return `Proxy failed: ${s.split('\n')[0]}`
}

// ---- the probe's heavy half: the exact codec string and decoder config from the file ---------

async function probe(file: File): Promise<ProxyFromWorker> {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF] })
  try {
    const vt = await input.getPrimaryVideoTrack()
    if (!vt) return { type: 'probe', codecString: null, bitrate: 0, canDecode: false, canEncode: false }
    const codecString = await vt.getCodecParameterString()
    const cfg = await vt.getDecoderConfig()
    const dur = await vt.computeDuration()
    const stats = await vt.computePacketStats(120)
    const bitrate = stats.averageBitrate || (dur > 0 ? (file.size * 8) / dur : 0)
    const canDecode = !!cfg && typeof VideoDecoder !== 'undefined' && !!(await VideoDecoder.isConfigSupported(cfg).catch(() => null))?.supported
    const w = await vt.getDisplayWidth(), h = await vt.getDisplayHeight()
    const enc = await encoderConfig(outSize(w, h), Math.min(MAX_FPS, stats.averagePacketRate || 30))
    return { type: 'probe', codecString, bitrate, canDecode, canEncode: !!enc }
  } finally {
    input.dispose?.()
  }
}

// ---- encoding ----------------------------------------------------------------------------------

function outSize(w: number, h: number): { W: number; H: number } {
  const H = Math.min(HEIGHT, h - (h % 2))
  const W = Math.round((w * H) / h / 2) * 2
  return { W, H }
}

function avcCodec(w: number, h: number, fps: number) {
  const mbps = Math.ceil(w / 16) * Math.ceil(h / 16) * fps
  const level = mbps <= 108000 ? 0x1f : mbps <= 245760 ? 0x28 : 0x2a // 3.1 / 4.0 / 4.2
  return `avc1.6400${level.toString(16)}`
}

async function encoderConfig({ W, H }: { W: number; H: number }, fps: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof OffscreenCanvas === 'undefined') return null
  const bitrate = Math.max(MIN_BITRATE, Math.min(MAX_BITRATE, W * H * fps * BITS_PER_PIXEL_FRAME))
  const base: VideoEncoderConfig = {
    codec: avcCodec(W, H, fps), width: W, height: H, bitrate, framerate: fps,
    latencyMode: 'quality', bitrateMode: 'variable', avc: { format: 'avc' },
  }
  for (const hw of ['prefer-hardware', 'no-preference'] as const) {
    const c = { ...base, hardwareAcceleration: hw }
    if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) return c
  }
  return null
}

// ---- OPFS --------------------------------------------------------------------------------------

async function dirFor(key: string): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  const proxy = await root.getDirectoryHandle('proxy', { create: true })
  return proxy.getDirectoryHandle(key, { create: true })
}

/** Record `key` as just used in proxy/index.json and delete every other recording's proxy folder
 * past the KEEP_RECORDINGS most recently used (a folder missing from the index counts as oldest). */
async function keepRecent(key: string): Promise<void> {
  const proxy = await (await navigator.storage.getDirectory()).getDirectoryHandle('proxy', { create: true })
  let used: Record<string, number> = {}
  try {
    used = JSON.parse(await (await (await proxy.getFileHandle('index.json')).getFile()).text()) as Record<string, number>
  } catch { /* first run, or unreadable: start afresh */ }
  used[key] = Date.now()
  const names: string[] = []
  for await (const [name, h] of (proxy as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (h.kind === 'directory') names.push(name)
  }
  names.sort((a, b) => (used[b] ?? 0) - (used[a] ?? 0))
  for (const name of names.slice(KEEP_RECORDINGS)) {
    if (name === key) continue
    await proxy.removeEntry(name, { recursive: true }).catch(() => {})
    delete used[name]
  }
  for (const k of Object.keys(used)) if (!names.includes(k) && k !== key) delete used[k]
  const w = await (await proxy.getFileHandle('index.json', { create: true })).createWritable()
  await w.write(JSON.stringify(used))
  await w.close()
}

/** Would a proxy of `seconds` fit in ROOM_SHARE of what the origin may still write? */
async function hasRoom(seconds: number): Promise<boolean> {
  const est = await navigator.storage?.estimate?.().catch(() => null)
  if (!est?.quota) return true // no estimate: try, and let a quota error stop it
  const need = (seconds * MAX_BITRATE) / 8
  return need <= ROOM_SHARE * Math.max(0, est.quota - (est.usage ?? 0))
}

/** A finished proxy (its manifest exists), or null. */
async function existing(dir: FileSystemDirectoryHandle, name: string): Promise<ProxySource | null> {
  try {
    const meta = JSON.parse(await (await (await dir.getFileHandle(`${name}.json`)).getFile()).text()) as Omit<ProxySource, 'file'>
    const file = await (await dir.getFileHandle(`${name}.mp4`)).getFile()
    return file.size > 0 ? { ...meta, file } : null
  } catch {
    return null
  }
}

async function finish(dir: FileSystemDirectoryHandle, name: string, meta: Omit<ProxySource, 'file'>): Promise<ProxySource> {
  const w = await (await dir.getFileHandle(`${name}.json`, { create: true })).createWritable()
  await w.write(JSON.stringify(meta))
  await w.close()
  return { ...meta, file: await (await dir.getFileHandle(`${name}.mp4`)).getFile() }
}

// ---- the run -----------------------------------------------------------------------------------

interface Job {
  name: string
  kind: 'lap' | 'chapter'
  chapter: number
  from: number // chapter-local seconds
  to: number
  lapN?: number
}

async function make(
  key: string,
  chapters: ProxyChapter[],
  lap: { n: number; chapter: number; fromLocal: number; toLocal: number } | null,
): Promise<string> {
  const dir = await dirFor(key)
  await keepRecent(key).catch(() => {}) // hygiene only: never a reason not to make the proxy
  const jobs: Job[] = []
  const done: (ProxySource | null)[] = await Promise.all(chapters.map((_, k) => existing(dir, `ch${k}`)))
  // Lap files are only a head start: once every chapter is whole (a later visit), they go. Not
  // sooner — the page may still be playing one from its File.
  if (done.every(Boolean)) {
    for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) {
      if (name.startsWith('lap')) await dir.removeEntry(name).catch(() => {})
    }
  }
  // The lap first, unless its whole chapter is already there.
  if (lap && !done[lap.chapter]) {
    const from = Math.max(0, lap.fromLocal - LAP_PAD_S)
    const to = Math.min(chapters[lap.chapter]!.durationS, lap.toLocal + LAP_PAD_S)
    jobs.push({ name: `lap${lap.n}`, kind: 'lap', chapter: lap.chapter, from, to, lapN: lap.n })
  }
  // The chapter the lap is in next, then the rest in order.
  const order = chapters.map((_, k) => k)
  if (lap) order.sort((a, b) => (a === lap.chapter ? -1 : b === lap.chapter ? 1 : a - b))
  for (const k of order) {
    const d = done[k]
    if (d) post({ type: 'ready', source: d, reused: true, wallS: 0, mediaS: d.endLocal - d.startLocal })
    else jobs.push({ name: `ch${k}`, kind: 'chapter', chapter: k, from: 0, to: chapters[k]!.durationS })
  }
  let encoder = 'reused'
  for (const job of jobs) {
    check()
    if (job.kind === 'lap') {
      const d = await existing(dir, job.name)
      // A lap file from an earlier visit covering the same span is reused.
      if (d && Math.abs(d.startLocal - job.from) < 0.6 && d.endLocal >= job.to - 0.6) {
        post({ type: 'ready', source: d, reused: true, wallS: 0, mediaS: d.endLocal - d.startLocal })
        continue
      }
    }
    // Not even started when the estimate says it would not fit: the lap file (made first) stays.
    if (job.kind === 'chapter' && !(await hasRoom(job.to - job.from))) throw new NoRoom()
    const t0 = performance.now()
    let r: Awaited<ReturnType<typeof encode>>
    try {
      r = await encode(dir, job, chapters[job.chapter]!)
    } catch (e) {
      // Out of storage: give back what the unfinished file took, then stop making proxies. The
      // ones already finished (the lap's, earlier chapters) stay, and the page keeps them.
      if (isQuota(e)) await dir.removeEntry(`${job.name}.mp4`).catch(() => {})
      throw e
    }
    encoder = r.encoder
    const src = await finish(dir, job.name, {
      kind: job.kind, chapter: job.chapter, startLocal: r.firstT, endLocal: r.lastT, lapN: job.lapN,
    })
    post({ type: 'ready', source: src, reused: false, wallS: (performance.now() - t0) / 1000, mediaS: r.lastT - r.firstT })
  }
  return encoder
}

function makeProgress(phase: 'lap' | 'chapter', total: number) {
  let lastAt = performance.now(), lastDone = 0, rate = 0
  return (done: number, force = false) => {
    const now = performance.now()
    if (!force && now - lastAt < 250) return
    const inst = ((done - lastDone) * 1000) / Math.max(1, now - lastAt)
    rate = rate > 0 ? 0.75 * rate + 0.25 * inst : inst
    lastAt = now; lastDone = done
    post({ type: 'progress', phase, done: Math.min(done, total), total, etaS: rate > 0 ? Math.max(0, total - done) / rate : NaN })
  }
}

async function encode(
  dir: FileSystemDirectoryHandle,
  job: Job,
  ch: ProxyChapter,
): Promise<{ firstT: number; lastT: number; encoder: string }> {
  const input = new Input({ source: new BlobSource(ch.file), formats: [MP4, QTFF] })
  const fh = await dir.getFileHandle(`${job.name}.mp4`, { create: true })
  // The manifest goes first: a re-run must not trust an MP4 it is about to overwrite.
  await dir.removeEntry(`${job.name}.json`).catch(() => {})
  const fw = await fh.createWritable()
  let aborted = false
  const ws = new WritableStream<StreamTargetChunk>({
    write: (c) => fw.write({ type: 'write', position: c.position, data: c.data as Uint8Array<ArrayBuffer> }),
    close: () => (aborted ? fw.abort() : fw.close()),
    abort: () => fw.abort(),
  })
  try {
    const vt = (await input.getPrimaryVideoTrack()) as InputVideoTrack | null
    if (!vt) throw new Error(`${ch.file.name} has no video track`)
    const stats = await vt.computePacketStats(200)
    const srcFps = stats.averagePacketRate || 30
    // Above 60 fps every other frame is dropped (a 120 fps GoPro mode → 60).
    const step = srcFps > MAX_FPS + 1 ? Math.round(srcFps / MAX_FPS) : 1
    const fps = srcFps / step
    const size = outSize(await vt.getDisplayWidth(), await vt.getDisplayHeight())
    const { W, H } = size
    const encConf = await encoderConfig(size, fps)
    if (!encConf) throw new Error('this browser cannot encode H.264')
    const total = Math.max(1, Math.round((job.to - job.from) * fps))
    const progress = makeProgress(job.kind, total)

    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'reserve' }), target: new StreamTarget(ws, { chunked: true, chunkSize: 4 << 20 }) })
    const vs = new EncodedVideoPacketSource('avc')
    output.addVideoTrack(vs, { frameRate: fps, maximumPacketCount: Math.ceil((job.to - job.from + 5) * fps * 1.2) + 64 })
    await output.start()

    const canvas = new OffscreenCanvas(W, H)
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) as OffscreenCanvasRenderingContext2D
    let encErr: unknown = null, decErr: unknown = null
    let muxPending = 0, encoded = 0, outIdx = 0, srcIdx = 0
    let firstT: number | null = null, lastT = 0
    let muxChain: Promise<void> = Promise.resolve()
    let firstEnc = true
    const enc = new VideoEncoder({
      output: (chunk, meta) => {
        const p = EncodedPacket.fromEncodedChunk(chunk)
        const m = firstEnc ? meta : undefined
        firstEnc = false
        muxPending++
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

    const frameQ: VideoFrame[] = []
    const keyEvery = Math.max(1, Math.round(KEY_EVERY_S * fps))
    const handle = (f: VideoFrame) => {
      const t = f.timestamp / 1e6
      if (t < job.from - EPS || t >= job.to - EPS || srcIdx++ % step !== 0) { f.close(); return }
      // A whole-chapter proxy keeps the original's timestamps (its media time = the chapter's);
      // a lap file starts at 0 on its first frame, and reports that frame's chapter time.
      if (firstT === null) firstT = job.kind === 'chapter' ? 0 : t
      lastT = t + 1 / fps
      ctx.drawImage(f, 0, 0, W, H)
      f.close()
      const vf = new VideoFrame(canvas, { timestamp: Math.round((t - firstT) * 1e6), duration: Math.round(1e6 / fps) })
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

    const sink = new EncodedPacketSink(vt)
    const decCfg = (await vt.getDecoderConfig())!
    const dec = new VideoDecoder({
      output: (f) => { frameQ.push(f); poke() },
      error: (e) => { console.warn('[proxy] the decoder:', e); decErr = new Error("this browser could not read the recording's video"); poke() },
    })
    let dConf: VideoDecoderConfig = { ...decCfg, hardwareAcceleration: 'prefer-hardware' }
    if (!(await VideoDecoder.isConfigSupported(dConf)).supported) dConf = { ...decCfg }
    dec.configure(dConf)
    dec.ondequeue = poke
    try {
      const key = (await sink.getKeyPacket(job.from)) ?? (await sink.getFirstPacket())
      if (key) {
        for await (const p of sink.packets(key)) {
          check()
          if (p.type === 'key' && p.timestamp >= job.to - EPS) break
          while (dec.decodeQueueSize >= Q_DECODE || frameQ.length >= Q_FRAMES) {
            if (decErr) throw decErr
            check()
            if (frameQ.length) await pump()
            else await tick()
          }
          if (decErr) throw decErr
          dec.decode(p.toEncodedVideoChunk())
          await pump()
        }
        await dec.flush().catch((e) => { throw decErr ?? e })
        await pump()
      }
      if (decErr) throw decErr
      await enc.flush()
      await muxChain
      if (encErr) throw encErr
      check()
      if (outIdx === 0 || firstT === null) throw new Error('no video frames in the span')
      await output.finalize()
    } catch (e) {
      aborted = true
      while (frameQ.length) frameQ.shift()!.close()
      if (enc.state !== 'closed') enc.close()
      await output.cancel().catch(() => {})
      throw e
    } finally {
      if (dec.state !== 'closed') dec.close()
    }
    if (enc.state !== 'closed') enc.close()
    progress(total, true)
    return { firstT: firstT!, lastT, encoder: encConf.hardwareAcceleration ?? '' }
  } catch (e) {
    aborted = true
    await fw.abort().catch(() => {})
    throw e
  } finally {
    input.dispose?.()
  }
}
