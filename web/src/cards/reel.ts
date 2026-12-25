// What an upright clip is made of (WEB-128): a shared lap's own clip, or the files of the open recording.

import { chaptersOf } from '../export/run'
import type { ExportChapter } from '../export/protocol'
import type { ChapterFile, Lap, Session } from '../contracts'
import { api } from '../social/api'
import { askCorners } from '../social/askCorners'
import { clipTimes } from '../social/clipTimes'
import type { LapPost } from '../social/contracts'
import { traceOfLap } from '../social/fromSession'
import { type Facts, lapFacts, openFacts } from './facts'

/** The film a lap is on: pieces of video, each from a moment of the film's clock on. */
export interface Film { pieces: { url: string; startS: number }[]; close(): void; chapters(from: number, to: number): Promise<ExportChapter[]> }
export interface Reel {
  facts: Facts
  /** Seconds on the film's clock at each sample of the trace. */
  at: number[]
  film: Film | null
  /** The lap's corners, as parts of its distance, numbered as on the page it is opened from. */
  corners(): Promise<{ n: number; enter: number; exit: number }[]>
}

export function reelOf(p: LapPost): Reel {
  const v = p.media?.state === 'ready' ? p.media.video : null, at = v ? [...v.t] : p.trace.t
  // The clip's first frame is a little past the start line, and a time before it is kept as 0 (clips.ts clipTimes): the line is
  // put back where it is, or the clock would be behind the first frames.
  if (v) at[0] = Math.min(at[0]!, at[1]! - (p.trace.t[1]! - p.trace.t[0]!))
  return {
    facts: lapFacts(p), at,
    film: v ? {
      pieces: [{ url: v.url, startS: 0 }], close: () => {},
      chapters: async () => {
        const { clip } = await api.exportPost(p.id)
        if (!clip) throw new Error("The lap's video is not here any more.")
        return [{ file: new File([clip], 'clip.mp4'), mediaStartS: 0, durationS: Infinity }]
      },
    } : null,
    corners: async () => {
      const [a, t] = await Promise.all([api.telemetry(p.id), api.track(p.track.id)])
      return (await askCorners({ a, b: null, outline: t.track.outline })).corners
    },
  }
}
export async function openReel(s: Session, files: ChapterFile[], lap: Lap): Promise<Reel> {
  const pieces = chaptersOf(s, files, lap.startMediaT, lap.endMediaT).map((c) => ({ url: URL.createObjectURL(c.file), startS: c.mediaStartS }))
  const ref = s.corners
  return {
    facts: await openFacts(s, lap), at: pieces.length ? clipTimes(s, lap, 0) : traceOfLap(s, lap)!.t,
    film: pieces.length ? { pieces, close: () => pieces.forEach((p) => URL.revokeObjectURL(p.url)), chapters: async (from, to) => chaptersOf(s, files, from, to) } : null,
    corners: async () => (ref?.list ?? []).map((c) => ({ n: c.n, enter: c.startDist / ref!.refDistM, exit: c.endDist / ref!.refDistM })),
  }
}
