// SRV-48: small grey pictures of a stretch of a film, with the film's own time of each: for what is told by pictures (analysis/film.ts). For a worker: it brings
// mediabunny. Only the stretch is read, from the key frame before it. A frame is made small on canvases and many are read back at once: no big picture is ever copied. One stretch at a time: there is one decoder.
import { BlobSource, EncodedPacketSink, Input, type InputVideoTrack, MP4, QTFF, UrlSource } from 'mediabunny'
import { isGone } from './gone'

export interface Frames { /** s of the file. */ times: Float64Array; /** wide x high bytes each, row by row. */ grey: Uint8Array }
export interface How {
  /** s from one to the next. */
  every: number
  /** The middle 16:9 of the picture, upright, is made so wide; and its upper rows are kept: 68 of 120 are all of it. */
  wide?: number; high?: number
  /** Asked now and then, and waited for: while a film plays, say. */
  /** From the key frame before `from`: those frames are decoded all the same. */
  lead?: boolean
  hold?: () => Promise<void> | void
  signal?: AbortSignal
}

const COLS = 8, SHEET = 256, QUEUE = 4, WAIT_MS = 15_000, REST_MS = 3000, HOLD_EVERY = 32
/** The file open now: stretches come in order, so the next is mostly of the same one. */
let open: { source: Blob | string; input: Input; track: InputVideoTrack; config: VideoDecoderConfig; turn: number; /** The file was gone as more was fetched ahead than was asked for: nobody waits for that, and it came up as an error of the page, once a piece (SRV-104). */ lost: { e?: unknown } } | null = null
async function opened(source: Blob | string): Promise<NonNullable<typeof open>> {
  if (open?.source === source) return open
  close()
  open?.input.dispose?.()
  open = null
  const lost: { e?: unknown } = {}, input = new Input({ source: typeof source === 'string' ? new UrlSource(source, { handleUnhandledError: (e) => { if (isGone(e)) lost.e ??= e; else console.warn('[film] ahead:', e) } /* the next read that needs that piece asks for it anew, and says so itself where it fails again */ }) : new BlobSource(source), formats: [MP4, QTFF] }), track = await input.getPrimaryVideoTrack(), config = track && await track.getDecoderConfig()
  if (!track || !config) throw new Error('no film in this file')
  const quick: VideoDecoderConfig = { ...config, hardwareAcceleration: 'prefer-hardware' }
  return (open = { source, input, track, lost, turn: await track.getRotation(), config: (await VideoDecoder.isConfigSupported(quick).catch(() => null))?.supported ? quick : config })
}
/** One decoder for all stretches: each holds some 200 MB of big frames, and one that is closed lets go of them only after a while. It goes when nothing is read. */
let held: { dec: VideoDecoder; config: VideoDecoderConfig; out: (f: VideoFrame) => void; no: (e: unknown) => void } | null = null, rest: ReturnType<typeof setTimeout> | undefined
const close = (): void => { if (held && held.dec.state !== 'closed') held.dec.close(); held = null }
function decoder(config: VideoDecoderConfig, out: (f: VideoFrame) => void, no: (e: unknown) => void): VideoDecoder {
  clearTimeout(rest)
  if (held?.config !== config || held.dec.state !== 'configured') {
    close()
    const is = (held = { dec: new VideoDecoder({ output: (f) => is.out(f), error: (e) => is.no(e) }), config, out, no })
    is.dec.configure(config)
  }
  Object.assign(held, { out, no })
  return held.dec
}
/** Whether this browser can read the film. */
export const canRead = async (source: Blob | string): Promise<boolean> =>
  typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && !!(await VideoDecoder.isConfigSupported((await opened(source)).config)).supported

export async function greyFrames(source: Blob | string, from: number, to: number, { every, wide = 120, high = 68, lead, hold, signal }: How): Promise<Frames> {
  const { track, config, turn, lost } = await opened(source), sink = new EncodedPacketSink(track), sheet = new OffscreenCanvas(COLS * wide, (SHEET / COLS) * high), on = sheet.getContext('2d', { alpha: false })!
  const times: number[] = [], done: Uint8Array[] = [], steps: OffscreenCanvasRenderingContext2D[] = []
  /** Halves, each made of the one before: a picture made 32 times smaller in one go shows a few of its pixels and no more. */
  const step = (i: number) => (steps[i] ??= new OffscreenCanvas(wide * 2 ** (i + 1), high * 2 ** (i + 1)).getContext('2d', { alpha: false })!)
  const draw = (f: VideoFrame, k: number): void => {
    // A taller picture has more sky and more kart, not more of the road's sides: its middle.
    const side = turn % 180 !== 0, w = side ? f.displayHeight : f.displayWidth, h = side ? f.displayWidth : f.displayHeight, tall = Math.min(h, (w * 9) / 16)
    let n = Math.max(0, Math.ceil(Math.log2(w / wide)) - 2)     // by half at most in the first go too
    const by = (wide * 2 ** (n + 1)) / w, first = step(n)
    first.setTransform(1, 0, 0, 1, (w * by) / 2, (tall * by) / 2)
    first.rotate((turn * Math.PI) / 180)
    first.drawImage(f, (-f.displayWidth * by) / 2, (-f.displayHeight * by) / 2, f.displayWidth * by, f.displayHeight * by)
    while (n > 0) { const was = step(n), next = step(--n); next.setTransform(1, 0, 0, 1, 0, 0); next.drawImage(was.canvas, 0, 0, next.canvas.width, next.canvas.height) }
    on.drawImage(step(0).canvas, (k % COLS) * wide, Math.floor(k / COLS) * high, wide, high)
  }
  const read = (n: number): void => {
    const px = on.getImageData(0, 0, sheet.width, Math.ceil(n / COLS) * high).data, grey = new Uint8Array(n * wide * high)
    for (let k = 0, o = 0; k < n; k++) for (let y = 0; y < high; y++) {
      let i = 4 * ((Math.floor(k / COLS) * high + y) * sheet.width + (k % COLS) * wide)
      for (let x = 0; x < wide; x++, i += 4) grey[o++] = (px[i]! * 77 + px[i + 1]! * 150 + px[i + 2]! * 29) >> 8
    }
    done.push(grey)
  }
  let next = from, wrong: unknown = null, wake: (() => void) | null = null
  const dec = decoder(config, (f) => {
    const t = f.timestamp / 1e6
    try {
      // half a millisecond of slack: a file's times are rounded
      if (!wrong && t >= next - 0.0005 && t < to) {
        draw(f, times.length % SHEET)
        times.push(t)
        next += every * Math.max(1, Math.round((t - next) / every + 0.5))
        if (times.length % SHEET === 0) read(SHEET)
      }
    } catch (e) { wrong = e } finally { f.close(); wake?.() }
  }, (e) => { wrong = e; wake?.() })
  dec.ondequeue = () => wake?.()
  try {
    const key = (await sink.getKeyPacket(from)) ?? (await sink.getFirstPacket())
    let was = -1, late = 0, k = 0      // a film whose frames wait for later ones is read a little past the end
    if (key && lead) next = Math.min(from, key.timestamp)
    if (key) for await (const p of sink.packets(key)) {
      signal?.throwIfAborted()
      if (lost.e) throw lost.e
      if (p.timestamp < was) late = 0.3
      was = p.timestamp
      if (p.timestamp >= to + late) break
      if (hold && ++k % HOLD_EVERY === 0) await hold()
      dec.decode(p.toEncodedVideoChunk())
      while (dec.decodeQueueSize >= QUEUE && !wrong) {
        const stuck = await new Promise<boolean>((ok) => { const by = setTimeout(ok, WAIT_MS, true); wake = () => { clearTimeout(by); ok(false) } })
        if (stuck) throw new Error('the film stopped coming')
      }
      if (wrong) throw wrong
    }
    await dec.flush()
    if (wrong) throw wrong
  } catch (e) { close(); if (open?.lost === lost) { open.input.dispose?.(); open = null } throw e } finally { rest = setTimeout(close, REST_MS) }
  if (times.length % SHEET) read(times.length % SHEET)
  const grey = new Uint8Array(times.length * wide * high)
  done.reduce((at, g) => (grey.set(g, at), at + g.length), 0)
  return { times: Float64Array.from(times), grey }
}
