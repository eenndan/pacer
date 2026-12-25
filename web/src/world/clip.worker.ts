// Draws and encodes the sample laps' videos (WEB-207, WEB-226), a second at a time: what is on the screen first, and the second it is asked for
// first. Each second goes to the page as a piece of MP4 the moment it is there (video/reels.ts plays it); all of them end as one ordinary file.
// It stays: its stage is warm for the next lap.

import { BufferTarget, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output, StreamTarget, type StreamTargetChunk } from 'mediabunny'
import { avcCodec } from '../export/comparePlan'
import { limitedFrames, writesFullRange } from '../export/levels'
import { drawSample, drawStrip } from '../export/sampleFrame'
import { SAMPLE_FPS as FPS, SAMPLE_H as H, SAMPLE_W as W, clipFile, sampleFrames } from '../social/clipStore'
import { Film, type Lap } from './film'
import { Stage } from './stage'
import { hole, nextOf } from './turns'

export type ClipAsk =
  | { ask: 'warm'; lap: Lap }
  | { ask: 'make'; id: string; lap: Lap; lengthM: number; file: string; strip: boolean; watched: boolean; /** The second it is drawn from first: where a feed begins it (WEB-329). */ from: number }
  | { ask: 'watched'; id: string; on: boolean }
  | { ask: 'aim'; id: string; s: number; /** Its <video> is to play. */ plays: boolean }
export type ClipTold = { id: string; part?: Uint8Array<ArrayBuffer>; fraction?: number; /** With all of it. */ done?: Blob; kept?: boolean; line?: string }

const BITRATE = 1.1e6, GOP = FPS
interface Job { id: string; lap: Lap; lengthM: number; file: string; strip: boolean; watched: number; /** The seconds asked for first: a lap may stand in two <video>s, each at its own place. */ aims: number[]; /** The one asked for last, and whether to play. */ at: number; plays: boolean; /** Where it goes on after its first second, which the lap's own page begins with. */ from: number | null; /** The second being drawn now. */ now: number; total: number; chunks: (EncodedPacket | null)[]; next: number; made: number; film: Film | null; config?: VideoDecoderConfig }

const jobs: Job[] = []
let stage: Stage | null | undefined, busy = false, turn = 0
const tell = (m: ClipTold, move: Transferable[] = []) => (postMessage as (m: unknown, t: Transferable[]) => void)(m, move)
const stageNow = (): Stage | null => {
  if (stage === undefined) try { stage = new Stage(new OffscreenCanvas(W, H)) } catch (e) { console.warn('[sample] drawn plain:', e); stage = null }
  return stage
}
const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) as OffscreenCanvasRenderingContext2D

let conf: Promise<{ conf: VideoEncoderConfig; frame: (at: { timestamp: number; duration: number }) => VideoFrame }> | null = null
const encoder = () => (conf ??= (async () => {
  const base: VideoEncoderConfig = { codec: avcCodec(W, H, FPS), width: W, height: H, bitrate: BITRATE, framerate: FPS, latencyMode: 'quality', bitrateMode: 'variable', avc: { format: 'avc' } }
  for (const hardwareAcceleration of ['prefer-hardware', 'no-preference'] as const) {
    const c = { ...base, hardwareAcceleration }
    if (!(await VideoEncoder.isConfigSupported(c)).supported) continue
    const limited = (await writesFullRange(c)) ? limitedFrames(canvas) : null
    return { conf: c, frame: (at: { timestamp: number; duration: number }) => limited?.(at) ?? new VideoFrame(canvas, at) }
  }
  throw new Error('this browser cannot encode H.264')
})())

const gopHas = (j: Job, k: number) => !!j.chunks[Math.floor(k / GOP) * GOP]
const pick = (): Job | undefined => nextOf(jobs, GOP)

function paint(j: Job, k: number): void {
  const st = stageNow()
  if (st) {
    const part = st.plain ? 0.5 : 1
    j.film!.draw(k / FPS, W * part, H * part, 'onboard', { taps: 7 })
    ctx.drawImage(st.canvas, 0, 0, W, H)
  } else drawSample(ctx, { t: [...j.lap.t], x: [...j.lap.x], y: [...j.lap.y], lengthM: j.lengthM }, k)
  if (j.strip) drawStrip(ctx, k)
}

/** Draws on from one second of the lap, to the first that is there already, or until another has to come first. */
async function run(j: Job): Promise<void> {
  const { conf, frame } = await encoder(), st = stageNow(), mine = ++turn
  if (st) { if (j.film) j.film.use(); else j.film = new Film(st, j.lap) }
  // A place asked for; on from the last one; what was left out before it.
  let k = j.aims.shift() ?? hole(j, j.at, GOP)
  if (gopHas(j, k)) k = hole(j, j.at, GOP)
  if (k < 0) k = hole(j, 0, GOP)
  if (k < 0) return
  let err: unknown = null, failed = () => {}, chain: Promise<unknown> = Promise.resolve()
  const target = new StreamTarget(new WritableStream<StreamTargetChunk>({ write: ({ data }) => { const part = new Uint8Array(data); tell({ id: j.id, part }, [part.buffer]) } }))
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 0.25 }), target }), src = new EncodedVideoPacketSource('avc')
  out.addVideoTrack(src, { frameRate: FPS })
  await out.start()
  let first = true
  const enc = new VideoEncoder({
    output: (c, meta) => {
      const p = EncodedPacket.fromEncodedChunk(c), m = first ? meta : undefined
      first = false
      j.config ??= meta?.decoderConfig
      j.chunks[Math.round(p.timestamp * FPS)] = p
      chain = chain.then(() => src.add(p, m)).catch((e) => { err ??= e })
    },
    error: (e) => { err = e; failed() },
  })
  enc.configure(conf)
  const from = j.now = k
  try {
    for (; k < j.total; k++) {
      if (k % GOP === 0 && k > from) {
        await new Promise((ok) => setTimeout(ok))   // what the page has said meanwhile
        j.next = k
        if (j.from !== null) { j.at = j.from; j.from = null; if (!gopHas(j, j.at)) j.aims.push(j.at) }
        const asked = j.aims[0] === k
        if (gopHas(j, k) || (j.aims.length && !asked) || (pick() !== j && (k - from >= GOP * 2 || (pick()!.watched && (!j.watched || (pick()!.aims.length && !asked)))))) break
        if (asked) j.aims.shift()   // only what is drawn next leaves the list
        j.now = k
      }
      while (enc.encodeQueueSize >= 4 && !err) await new Promise<void>((ok) => { failed = ok; enc.addEventListener('dequeue', () => ok(), { once: true }) })   // one that fails takes nothing more off its list
      if (err) throw err
      paint(j, k)
      const f = frame({ timestamp: Math.round((k / FPS) * 1e6), duration: Math.round(1e6 / FPS) })
      // The first pieces are short: there is a picture sooner.
      enc.encode(f, { keyFrame: k % GOP === 0 || (k < from + GOP && (k - from) % 10 === 0) })
      f.close()
      j.made++
    }
    await enc.flush()
    await chain
    if (err) throw err
    // A frame it left out is a short stand. Waited for (WEB-350), it kept this worker turning for good, and every film still to be drawn here with it.
    for (let q = from; q < k; q += GOP) if (!gopHas(j, q)) throw new Error('the encoder left out a second')
    await out.finalize()
  } finally { j.now = -1; if (enc.state !== 'closed') enc.close() }
  if (mine === turn) tell({ id: j.id, fraction: j.made / j.total })
}

/** All of it as one file, in the lap's order and with its index first. */
async function bound(j: Job): Promise<ArrayBuffer> {
  const target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), src = new EncodedVideoPacketSource('avc')
  out.addVideoTrack(src, { frameRate: FPS })
  await out.start()
  for (let i = 0; i < j.total; i++) if (j.chunks[i]) await src.add(j.chunks[i]!, i ? undefined : { decoderConfig: j.config! })
  await out.finalize()
  return target.buffer!
}
/** In the place of a shared lap's clip. */
async function keep(j: Job, all: ArrayBuffer): Promise<void> {
  const h = await (await clipFile(j.file, 'mp4', true) as FileSystemFileHandle & { createSyncAccessHandle(): Promise<{ truncate(n: number): void; write(b: ArrayBuffer): number; flush(): void; close(): void }> }).createSyncAccessHandle()
  try { h.truncate(0); h.write(all); h.flush() } finally { h.close() }
}

async function go(): Promise<void> {
  if (busy) return
  busy = true
  for (let j = pick(); j; j = pick()) {
    try {
      await run(j)
      if (hole(j, 0, GOP) >= 0) continue
      jobs.splice(jobs.indexOf(j), 1)
      const all = await bound(j)
      tell({ id: j.id, done: new Blob([all]) })
      await keep(j, all).then(() => tell({ id: j!.id, kept: true }), (e) => { console.warn('[sample] not kept:', e); tell({ id: j!.id, kept: false }) })   // another tab has it open, or the disk is full: it plays all the same
    } catch (e) {
      const at = jobs.indexOf(j)
      if (at >= 0) jobs.splice(at, 1)
      tell({ id: j.id, line: e instanceof Error ? e.message : String(e) })
    }
  }
  busy = false
}

/** Called by poster.worker.ts: the world is the stills' too, and stands there once. */
export function asked(m: ClipAsk): void {
  if (m.ask === 'warm') { void encoder().catch(() => {}); const st = stageNow(); if (st && !busy) new Film(st, m.lap).draw(1, W, H, 'onboard', { taps: 7 }); return }
  if (m.ask === 'make') {
    const total = sampleFrames(m.lap.t[m.lap.t.length - 1]!)
    jobs.push({ ...m, watched: m.watched ? 1 : 0, aims: [], at: 0, plays: false, from: Math.min(total - 1, Math.floor(m.from) * GOP), now: -1, total, chunks: Array<null>(total).fill(null), next: 0, made: 0, film: null })
    return void go()
  }
  const j = jobs.find((x) => x.id === m.id)
  if (!j) return
  if (m.ask === 'watched') { j.watched = m.on ? 1 : 0; if (!m.on) j.plays = false }
  else {
    // The second it stands in, and the one after: a <video> at the end of what there is waits for more (WEB-329).
    const k = Math.min(j.total - 1, Math.max(0, Math.floor(m.s) * GOP))
    j.from = null
    j.at = k
    j.plays = m.plays
    for (const q of [k, k + GOP]) if (q < j.total && q !== j.now && !gopHas(j, q) && !j.aims.includes(q)) j.aims.push(q)
  }
}
