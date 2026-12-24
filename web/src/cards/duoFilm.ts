// The video files behind two laps on the comparison's table (WEB-238): a shared lap's own clip, a friend's out of their file, a sample's once
// it is drawn, or the open recording. A file, not an address: a sample's address may be a name only a <video> understands (video/reels.ts).

import { store as app } from '../app/store'
import type { Slot } from '../compare/store'
import { fileAt } from '../compare/storeLaps'
import { api } from '../social/api'
import { clipFile, sampleFile } from '../social/clipStore'
import type { ExportChapter } from '../export/protocol'
import type { LapMedia } from '../social/contracts'
import { reels } from '../video/reels'
import { isSample } from '../world/poster'
import type { Film } from './reel'

export interface DuoFilm extends Pick<Film, 'pieces' | 'close'> {
  /** The same files for the export: two where the lap runs over into the recording's next one (WEB-248). */
  chapters: ExportChapter[]
  width: number; height: number; fps?: number
  /** Seconds into the film, which begins with its first file, at each sample of the lap's trace. */
  t: number[]
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
async function ready(x: Slot, gone: () => boolean): Promise<LapMedia | undefined> {
  if (x.local) return x.post.media
  for (;;) {
    const { media } = await api.post(x.key)
    if (media?.state !== 'preparing' || gone()) return media
    await wait(700)
  }
}
/** null: the lap has no video in this browser. `gone`: nobody waits for it any more. */
export async function filmOf(x: Slot, gone: () => boolean): Promise<DuoFilm | null> {
  const v = (await ready(x, gone))?.video, { t } = x.post.trace
  if (!v) return null
  const read = (id: string) => clipFile(id, 'mp4').then((h) => h.getFile())
  const file = x.local ? fileAt(v.url) : v.url.startsWith('reel:') ? await reels.get(v.url.slice(5))?.file() : await read(isSample(x.post) ? sampleFile(x.key) : x.key)
  const after = v.next && fileAt(v.next.url)
  if (!file?.size || (v.next && !after)) return null
  const named = file instanceof File ? file : new File([file], 'lap.mp4'), at = [...v.t]
  const chapters: ExportChapter[] = [{ file: named, mediaStartS: 0, durationS: v.next?.at ?? Infinity }, ...(after ? [{ file: after, mediaStartS: v.next!.at, durationS: Infinity }] : [])]
  const pieces = chapters.map((c) => ({ url: URL.createObjectURL(c.file), startS: c.mediaStartS }))
  // The clip's first frame is a little past the line, and a time before it is kept as 0: the line is put back where it is (cards/reel.ts).
  if (!x.local) at[0] = Math.min(at[0]!, at[1]! - (t[1]! - t[0]!))
  return { chapters, pieces, width: v.width, height: v.height, ...(v.fps ? { fps: v.fps } : {}), t: at, close: () => pieces.forEach((p) => URL.revokeObjectURL(p.url)) }
}
export const sampleLap = (x: Slot): boolean => isSample(x.post) || !!x.post.demo || (x.key.startsWith('open-') && !!app.get().demo)
