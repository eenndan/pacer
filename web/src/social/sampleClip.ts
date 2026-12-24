// Draws the video of a sample lap (WEB-105) with the export worker and keeps it where a shared lap's clip is
// kept. Asked for by the local api the first time such a lap is opened; a server would simply have the file.

import type { ExportFromWorker, SampleJob } from '../export/protocol'
import { claim, holding, tell } from './clipState'
import { clipFile, clipNames, isSampleFile, removeClip, sampleFile } from './clipStore'
import type { LapPost, LapTrace } from './contracts'
import { middleOf } from './synthetic'

/** `?sample-strip`: each frame with its number in 16 cells along its foot, for a test that must know which one is on the screen. */
const strip = (): boolean => new URLSearchParams(location.search).has('sample-strip')

let last: Promise<unknown> = Promise.resolve()

/** Some 18 MB each: so many are kept, the newest. */
const KEEP = 24
async function prune(): Promise<string[]> {
  const mine = (await clipNames()).filter((n) => n.endsWith('.mp4') && isSampleFile(n.slice(0, -4))).map((n) => n.slice(0, -4))
  if (mine.length <= KEEP) return []
  const aged = await Promise.all(mine.map(async (n) => [n, (await (await clipFile(n, 'mp4')).getFile()).lastModified] as const)), old = aged.sort((a, b) => b[1] - a[1]).slice(KEEP).map(([n]) => n)
  for (const n of old) await removeClip(n)
  return old
}

/** One at a time in this page; another tab that is at it is waited for, and its file used. Answers with the files that made room for it. */
export function makeSample({ id, track, author, conditions }: Pick<LapPost, 'id' | 'track' | 'author' | 'conditions'>, lap: LapTrace): Promise<string[]> {
  const before = last, work = async (): Promise<string[]> => {
    await before.catch(() => {})
    const out = await clipFile(sampleFile(id), 'mp4', true)
    if ((await out.getFile()).size) return []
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
        w.postMessage({ type: 'start', mode: 'sample', t: lap.t, x: lap.x, y: lap.y, lengthM: lap.lengthM, out,
          world: { trackId: track.id, trackName: track.name, conditions, seed: author.avatarSeed, middle: middleOf(track.id) ?? undefined }, strip: strip() } satisfies SampleJob)
      })
    } finally {
      w.terminate()
    }
    return prune().catch(() => [])
  }
  const p = holding(id, work)
  last = p
  return p
}
