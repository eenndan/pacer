// Messages between proxy.ts (page) and proxy.worker.ts. Type-only on the page side, so the page
// chunk never pulls mediabunny in.

export interface ProxyChapter {
  file: File
  /** Chained media time at which this chapter starts (Session.raw.chapterMediaStartS). */
  mediaStartS: number
  durationS: number
}

/** A finished proxy file: chapter-local times [startLocal, endLocal) of `chapter`, its media
 * time 0 showing chapter-local `startLocal` (0 for a whole-chapter proxy). */
export interface ProxySource {
  file: File
  kind: 'lap' | 'chapter'
  chapter: number
  startLocal: number
  endLocal: number
  /** The lap a lap-span proxy was cut for. */
  lapN?: number
}

export interface ProbeReply {
  type: 'probe'
  /** The exact RFC 6381 string (e.g. hvc1.1.6.L153.B0), or null when the demuxer has none. */
  codecString: string | null
  /** Average bits per second of the video track. */
  bitrate: number
  /** VideoDecoder.isConfigSupported on the track's own decoder config, and an H.264 720p
   * VideoEncoder: both must hold for a proxy. */
  canDecode: boolean
  canEncode: boolean
}

export type ProxyToWorker =
  | { type: 'probe'; file: File }
  | {
      type: 'make'
      key: string
      chapters: ProxyChapter[]
      /** The lap to cut first, chapter-local, clipped to its start chapter. */
      lap: { n: number; chapter: number; fromLocal: number; toLocal: number } | null
    }
  | { type: 'cancel' }

export type ProxyFromWorker =
  | ProbeReply
  | { type: 'ready'; source: ProxySource; reused: boolean; wallS: number; mediaS: number }
  | { type: 'progress'; phase: 'lap' | 'chapter'; done: number; total: number; etaS: number }
  | { type: 'done'; encoder: string }
  | { type: 'cancelled' }
  | { type: 'error'; line: string; quota?: boolean }

/** WEB-40: the browser's storage is full (a 4K chapter's proxy is ~1.5 GB; an Incognito window's
 * OPFS gives out far sooner than its reported quota). Finished proxies stay; the rest is the original. */
export const PROXY_QUOTA_LINE = 'Not enough browser storage for a lighter copy — playing the original.'
