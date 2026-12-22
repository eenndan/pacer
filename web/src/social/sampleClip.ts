// Draws the video of a sample lap (WEB-105) with the export worker and keeps it where a shared lap's clip is
// kept. Asked for by the local api the first time such a lap is opened; a server would simply have the file.

import type { ExportFromWorker, SampleJob } from '../export/protocol'
import { LOCK, claim, tell } from './clipState'
import { clipFile } from './clipStore'
import type { LapTrace } from './contracts'

let last: Promise<unknown> = Promise.resolve()

/** One at a time in this page; another tab that is at it is waited for, and its file used. */
export function makeSample(id: string, lap: LapTrace): Promise<void> {
  const before = last, work = async () => {
    await before.catch(() => {})
    const out = await clipFile(id, 'mp4', true)
    if ((await out.getFile()).size) return
    const w = new Worker(new URL('../export/export.worker.ts', import.meta.url), { type: 'module' })
    try {
      await new Promise<void>((ok, no) => {
        w.onmessage = ({ data: m }: MessageEvent<ExportFromWorker>) => {
          if (m.type === 'done') ok()
          else if (m.type === 'error') no(new Error(m.line))
          else if (m.type === 'progress') {
            claim(id).fraction = m.total ? m.done / m.total : 0
            tell(id)
          }
        }
        w.onerror = (e) => no(new Error(e.message || 'the worker stopped'))
        w.postMessage({ type: 'start', mode: 'sample', t: lap.t, x: lap.x, y: lap.y, lengthM: lap.lengthM, out } satisfies SampleJob)
      })
    } finally {
      w.terminate()
    }
  }
  const p = (async () => { await (navigator.locks ? navigator.locks.request(LOCK + id, work) : work()) })()
  last = p
  return p
}
