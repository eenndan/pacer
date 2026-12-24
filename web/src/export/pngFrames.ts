// WEB-208: the overlay alone, over nothing, for an editor: a PNG a frame, overlay_000001.png on, at most 30 a second
// (export_video._PNG_PATTERN). No film is decoded. Several canvases at once: a PNG is made on another thread.
import { paintLook } from './looks'
import { makeTelemetry } from './telemetry'
import type { LapJob } from './protocol'

const AT_ONCE = 6
export async function pngFrames(o: { W: number; H: number; clear: [number, number]; job: LapJob; fps: number; from: number; to: number; check(): void; progress(total: number): (done: number, force?: boolean) => void }) {
  const fps = o.fps / Math.max(1, Math.ceil(o.fps / 30 - 0.01)), total = Math.max(1, Math.ceil((o.to - o.from) * fps - 1e-6))
  const say = makeTelemetry(o.job, fps), tell = o.progress(total), dir = o.job.png!
  let next = 0, done = 0, bytes = 0
  const one = async (): Promise<void> => {
    const c = new OffscreenCanvas(o.W, o.H), ctx = c.getContext('2d')!
    while (next < total) {
      o.check()
      const k = next++
      ctx.clearRect(0, 0, o.W, o.H)
      paintLook(ctx, o.W, o.H, say(o.from + k / fps), o.job.extras, o.clear)
      const png = await c.convertToBlob({ type: 'image/png' })
      const w = await (await dir.getFileHandle(`overlay_${String(k + 1).padStart(6, '0')}.png`, { create: true })).createWritable()
      await w.write(png)
      await w.close()
      bytes += png.size
      tell(++done)
    }
  }
  // all of them, or a stop would go on writing behind the reader's back
  const ends = await Promise.allSettled(Array.from({ length: AT_ONCE }, one)), bad = ends.find((e) => e.status === 'rejected')
  if (bad) throw (bad as PromiseRejectedResult).reason
  tell(total, true)
  return { frames: done, bytes, encoder: `png ${fps.toFixed(2)} fps` }
}
