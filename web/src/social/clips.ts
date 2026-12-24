// Makes the clip of a shared lap (WEB-100): the export worker's own path, small and without the overlay,
// written straight into the post's file in OPFS. The post is on the pages already; this follows it with a
// poster, the progress, and at the end the clip or one line that says why not. One at a time: two
// encoders share one piece of hardware. The page stays free: all of the work is in the worker.

import { lapColumnsOf } from '../analysis/delta'
import type { ChapterFile, Lap, Session } from '../contracts'
import { NOT_WRITTEN, type ExportFromWorker, type LapJob } from '../export/protocol'
import { api } from './api'
import { claim, holding, release, tell } from './clipState'
import { clipFile, removeClip } from './clipStore'
import { SocialError, type LapPost } from './contracts'
import { alongLap } from './maths'
import { lapOf, sourcesOf, tokenOf } from './mine'

/** The most a clip takes: 4 Mb/s of picture (export.worker.ts CLIP_*) and the camera's sound. */
const BYTES_PER_S = (4e6 + 0.2e6) / 8
/** OPFS gives out sooner than its estimate says (WEB-40), and the rest of the app needs room too. Chrome's
 *  estimate is its usage + 10 GB whatever the quota: there only the write itself finds out. */
const ROOM_SHARE = 0.6
export const clipBytes = (lap: Lap): number => Math.round((lap.endMediaT - lap.startMediaT) * BYTES_PER_S)
const mb = (n: number) => `${Math.max(1, Math.round(n / 1e6))} MB`

class NoRoom extends Error {}
/** The worker takes the clip's file for a picked one and says its disk is full (WEB-180); here that is the browser's own storage. */
const isQuota = (s: string) => s.includes(NOT_WRITTEN) || /quota/i.test(s)

let last: Promise<unknown> = Promise.resolve()

export { whyNoFiles } from './clipStore'
/** Never rejects: a failure is the post's own line. `covered` (WEB-218): its author chose the picture, so the clip's first frame is not it. */
export function makeClip(id: string, open: Session, files: ChapterFile[], lap: Lap, covered = false): Promise<void> {
  const s = { ...open }   // as its laps are cut now: the start line may be moved while this one is made (WEB-162)
  const mine = claim(id), before = last
  const work = async () => {
    await before
    if (mine.over) return
    try {
      await run(id, s, files, lap, mine, covered)
    } catch (e) {
      // What was written is no clip; the poster stays, unless the lap itself was deleted.
      await removeClip(id, mine.over ? '' : 'mp4')
      if (mine.over) return
      const why = e instanceof Error ? e.message : String(e)
      const line = e instanceof NoRoom || isQuota(why) ? `Not enough room in this browser for the video (${mb(clipBytes(lap))}).`
        : `The video couldn't be made: ${why.replace(/^Export failed: /, '').split('\n')[0]}`
      console.warn('[clip]', why)
      await api.setMedia(id, { state: 'failed', line }).catch(() => {})
    }
  }
  const p = holding(id, work).then(() => {}, () => {}).finally(() => {
    release(id)
    tell(id)
  })
  last = p
  return p
}

async function run(id: string, s: Session, files: ChapterFile[], lap: Lap, mine: ReturnType<typeof claim>, covered: boolean): Promise<void> {
  const { quota, usage } = await navigator.storage.estimate()
  if (quota !== undefined && (quota - (usage ?? 0)) * ROOM_SHARE < clipBytes(lap)) throw new NoRoom('no room')
  const out = await clipFile(id, 'mp4', true)
  const { chapterMediaStartS: starts, chapterDurationS: durs } = s.raw
  const none = new Float32Array(0)
  const job: LapJob = {
    type: 'start', mode: 'overlay', clip: true, out,
    chapters: files.map((f, i) => ({ file: f.file, mediaStartS: starts[i] ?? 0, durationS: durs[i] ?? Infinity }))
      .filter((c) => c.mediaStartS < lap.endMediaT && c.mediaStartS + c.durationS > lap.startMediaT),
    lap: { n: lap.n, timeS: lap.timeS, startMediaT: lap.startMediaT, endMediaT: lap.endMediaT, isBest: false },
    mediaT: new Float64Array(0), x: none, y: none, speed: none,
  }
  const w = new Worker(new URL('../export/media.worker.ts', import.meta.url), { type: 'module', name: 'export' })
  let poster: Promise<unknown> = Promise.resolve()
  try {
    const { clip, frames, wallS, encoder } = await new Promise<Extract<ExportFromWorker, { type: 'done' }>>((ok, no) => {
      mine.cancel = () => no(new Error('cancelled'))
      w.onmessage = ({ data: m }: MessageEvent<ExportFromWorker>) => {
        if (m.type === 'done') ok(m)
        else if (m.type === 'error') no(new Error(m.line))
        else if (m.type === 'poster') poster = covered ? poster : api.setMedia(id, { state: 'preparing', poster: m.blob }).then(() => tell(id), () => {})
        else if (m.type === 'progress') {
          mine.fraction = m.total ? m.done / m.total : 0
          tell(id)
        }
      }
      w.onerror = (e) => no(new Error(e.message || 'the worker stopped'))
      w.postMessage(job)
    })
    await poster
    if (mine.over) throw new Error('cancelled')
    const video = await out.getFile()
    const t = clipTimes(s, lap, clip!.t0)
    await api.setMedia(id, { state: 'ready', video, bytes: video.size, width: clip!.width, height: clip!.height, durationS: frames / clip!.fps, fps: clip!.fps, t })
    console.info(`[clip] ${clip!.width}×${clip!.height}, ${frames} frames, ${video.size} bytes in ${wallS.toFixed(2)} s (${encoder}), ` +
      `${(frames / clip!.fps / wallS).toFixed(2)}x real time`)
  } finally {
    mine.cancel = undefined
    w.terminate()
  }
}

/** Seconds into the clip at each sample of the trace the post carries (fromSession.ts takes the same
 *  points): the lap's own two crossings and the fixes between them, on the media clock. */
export function clipTimes(s: Session, lap: Lap, t0: number): number[] {
  const c = lapColumnsOf(s, lap)
  const at = c ? Float64Array.of(lap.startMediaT, ...s.mediaT.subarray(lap.startIdx, lap.endIdx), lap.endMediaT) : s.mediaT.subarray(lap.startIdx, lap.endIdx + 1)
  const dist = c?.dist ?? s.dist.subarray(lap.startIdx, lap.endIdx + 1)
  return Array.from(alongLap(dist, at), (t) => Math.round(Math.max(0, t - t0) * 1e4) / 1e4)
}

/** Makes it again, off the recording in the open session; throws the line that says what is missing. */
export async function retryClip(post: LapPost, s: Session | null, files: ChapterFile[]): Promise<void> {
  const lap = s && files.length ? await lapOf(s, post) : null
  if (s && !lap && (await sourcesOf([post.id])).get(post.id) === tokenOf(s)) throw new SocialError('invalid', 'The start/finish line was moved since this lap was shared. Put it back under Analyse, then try again.')
  if (!lap) throw new SocialError('invalid', 'Open the recording under Analyse first, then try again.')
  claim(post.id)
  await api.setMedia(post.id, { state: 'preparing' }).catch((e) => { release(post.id); throw e })
  tell(post.id)
  void makeClip(post.id, s!, files, lap)
}
