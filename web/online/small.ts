// The small version of a film, for a phone in a list (SRV-44): made in this browser of the finished clip, frame for frame, before both go up. It takes some seconds.
import type { ClipFigures } from '../src/social/contracts'
import type { ExportFromWorker, LapJob } from '../src/export/protocol'

export interface Small { blob: Blob; bytes: number; width: number; height: number }
/** Null: none is needed, or none could be made; the film itself is what counts. */
export async function makeSmall(file: Blob, of: ClipFigures, signal?: AbortSignal): Promise<Small | null> {
  if (Math.max(of.width, of.height) <= 640 || typeof VideoEncoder === 'undefined') return null
  const none = new Float32Array(0), end = of.durationS + 1
  const job: LapJob = { type: 'start', mode: 'overlay', clip: 'small', out: null, chapters: [{ file: file instanceof File ? file : new File([file], 'clip.mp4'), mediaStartS: 0, durationS: end }], lap: { n: 1, timeS: of.durationS, startMediaT: 0, endMediaT: end, isBest: false }, mediaT: new Float64Array(0), x: none, y: none, speed: none }
  const w = new Worker(new URL('../src/export/media.worker.ts', import.meta.url), { type: 'module', name: 'export' })
  let stop = (): void => {}
  try {
    const m = await new Promise<Extract<ExportFromWorker, { type: 'done' }>>((ok, no) => {
      stop = () => no(new Error('stopped'))
      signal?.addEventListener('abort', stop, { once: true })
      w.onmessage = ({ data }: MessageEvent<ExportFromWorker>) => { if (data.type === 'done') ok(data); else if (data.type === 'error') no(new Error(data.line)) }
      w.onerror = (e) => no(new Error(e.message || 'the worker stopped'))
      w.postMessage(job)
    })
    // Other frames than the film's would be other moments of the lap.
    if (!m.blob || !m.clip || m.blob.size >= file.size || Math.abs(m.frames - Math.round(of.durationS * (of.fps ?? m.clip.fps))) > 1) return null
    console.info(`[small] ${m.clip.width}×${m.clip.height}, ${m.blob.size} bytes in ${m.wallS.toFixed(2)} s`)
    return { blob: m.blob, bytes: m.blob.size, width: m.clip.width, height: m.clip.height }
  } catch (e) {
    if (!signal?.aborted) console.warn('[small]', e)
    return null
  } finally { signal?.removeEventListener('abort', stop); w.terminate() }
}
