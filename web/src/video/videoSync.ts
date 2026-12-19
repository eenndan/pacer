// One <video> element playing a chained recording (WEB-PLAN §3.4). The original chapter files
// play from object URLs, one source at a time, switched at the chapter boundary. The video is the
// master clock: every presented frame reports its sample index, read from the `mediaTime` of
// requestVideoFrameCallback — never `currentTime`, which the spike found one frame behind.
// A plain seek is fast enough (spike: ≤ 80 ms p95), so there is no keyframe-then-refine step.

import type { ChapterFile, Lap, Session } from '../contracts'
import { mark } from '../perf'
import { type ChapterTable, chainedT, chapterAt, chapterEnd, sampleIdxAt } from './mediaClock'

/** The desktop's LAP_SEEK_NUDGE_S: a lap seek lands 10 ms past the lap start so the frame shown
 * (and the sample it looks up) is already inside the lap, not the last frame of the one before. */
export const LAP_SEEK_NUDGE_S = 0.01

export type FrameListener = (sampleIdx: number, chainedT: number) => void

interface FrameMeta {
  mediaTime: number
}
type RVFC = (cb: (now: number, meta: FrameMeta) => void) => number
type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: RVFC
  cancelVideoFrameCallback?: (h: number) => void
}

export class VideoSync {
  readonly video: HTMLVideoElement
  private readonly files: ChapterFile[]
  private readonly session: Session
  private readonly table: ChapterTable
  private readonly urls: (string | null)[]
  private chapter = -1 // the chapter whose source is loaded (or loading)
  private loading = false // a source switch is in flight: seeks wait for loadedmetadata
  private seekBusy = false // a currentTime seek is in flight: the next one waits for `seeked`
  private pending: { chapter: number; localT: number } | null = null
  private wantPlay = false // play once the pending seek lands (a lap seek, or a chapter roll)
  private stopAtT: number | null = null
  private listeners: FrameListener[] = []
  private frameHandle = 0
  private rafHandle = 0
  private destroyed = false
  private firstFrameDue = false // mark('first-frame') on the next presented frame after playLap
  private firstFrameT0 = 0
  private firstFrameAim: { chapter: number; localT: number } | null = null
  private chapterRollT0 = 0 // when `ended` fired, to time the gap into the next chapter
  private lastT = 0
  private lastIdx = -1
  /** The lap last asked for by showLap()/playLap() (the Player skips re-showing it). */
  lapN: number | null = null
  /** ms from the last seek()/playLap() call to its first presented frame. */
  lastSeekMs: number | null = null
  /** ms between the end of one chapter and the first frame of the next, last time it rolled. */
  lastChapterGapMs: number | null = null
  /** Called with the measured ms whenever a seek's first frame is presented. */
  onSeekFrame: ((ms: number) => void) | null = null
  /** Called once if the browser cannot play a chapter (error event, or no video track). */
  onUnsupported: ((reason: string) => void) | null = null

  constructor(video: HTMLVideoElement, files: ChapterFile[], session: Session) {
    this.video = video
    this.files = files
    this.session = session
    this.table = {
      starts: session.raw.chapterMediaStartS,
      durations: session.raw.chapterDurationS,
    }
    this.urls = files.map(() => null)
    video.muted = true // autoplay is never blocked while muted
    video.playsInline = true
    video.preload = 'auto'
    video.addEventListener('seeked', this.onSeeked)
    video.addEventListener('loadedmetadata', this.onLoadedMetadata)
    video.addEventListener('ended', this.onEnded)
    video.addEventListener('error', this.onError)
    this.armFrameLoop()
  }

  // ---- public API --------------------------------------------------------------------------

  get playing(): boolean {
    return !this.video.paused && !this.video.ended
  }

  get muted(): boolean {
    return this.video.muted
  }
  set muted(m: boolean) {
    this.video.muted = m
  }
  toggleMute(): boolean {
    this.video.muted = !this.video.muted
    return this.video.muted
  }

  /** The chained media time last presented (or last asked for, before a frame arrives). */
  get currentT(): number {
    return this.lastT
  }

  /** Show chained time `t`: switches chapter source when needed. While a seek is in flight only
   * the latest target is kept, and issued once the previous `seeked` fires (scrub coalescing). */
  seek(t: number): void {
    const pos = chapterAt(this.table, t)
    const chapter = Math.min(pos.chapter, Math.max(0, this.files.length - 1))
    this.pending = { chapter, localT: pos.localT }
    this.lastT = t
    this.firstFrameT0 = performance.now()
    this.firstFrameAim = { chapter, localT: pos.localT }
    this.pump()
  }

  /** Seek to the lap's start (+10 ms) and play; stops at the lap end only if stopAt() asks. */
  playLap(lap: Lap): void {
    this.showLap(lap)
    this.wantPlay = true
    this.firstFrameDue = true
    // Calling play() inside the click's task keeps the user activation for an unmuted play.
    this.pump()
  }

  /** Seek to the lap's start (+10 ms), paused: its first frame on screen. */
  showLap(lap: Lap): void {
    this.lapN = lap.n
    this.wantPlay = false
    this.video.pause()
    this.seek(lap.startMediaT + LAP_SEEK_NUDGE_S)
    this.firstFrameDue = true
  }

  play(): void {
    this.wantPlay = true
    this.pump()
  }

  pause(): void {
    this.wantPlay = false
    this.video.pause()
  }

  toggle(): void {
    if (this.playing || this.wantPlay) this.pause()
    else this.play()
  }

  /** Pause when playback reaches chained time `t`; null (the default) keeps playing. */
  stopAt(t: number | null): void {
    this.stopAtT = t
  }

  /** Subscribe to presented frames; returns the unsubscribe. */
  onFrame(cb: FrameListener): () => void {
    this.listeners.push(cb)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
  }

  destroy(): void {
    this.destroyed = true
    const v = this.video as VideoWithRVFC
    if (this.frameHandle && v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(this.frameHandle)
    if (this.rafHandle) cancelAnimationFrame(this.rafHandle)
    v.removeEventListener('seeked', this.onSeeked)
    v.removeEventListener('loadedmetadata', this.onLoadedMetadata)
    v.removeEventListener('ended', this.onEnded)
    v.removeEventListener('error', this.onError)
    v.pause()
    v.removeAttribute('src')
    v.load()
    for (const u of this.urls) if (u) URL.revokeObjectURL(u)
    this.urls.fill(null)
    this.listeners = []
  }

  // ---- seeking -----------------------------------------------------------------------------

  private url(k: number): string {
    let u = this.urls[k]
    if (!u) {
      u = URL.createObjectURL(this.files[k]!.file)
      this.urls[k] = u
    }
    return u
  }

  /** Issue the pending seek if nothing is in flight; start playing once nothing is pending. */
  private pump(): void {
    if (this.destroyed || this.loading || this.seekBusy) return
    const p = this.pending
    const v = this.video
    if (p) {
      if (p.chapter !== this.chapter) {
        // A new source: the seek is issued on loadedmetadata.
        this.chapter = p.chapter
        this.loading = true
        v.src = this.url(p.chapter)
        return
      }
      this.pending = null
      this.seekBusy = true
      v.currentTime = p.localT
    }
    if (this.wantPlay && v.paused) this.startPlay()
  }

  private startPlay(): void {
    this.video.play().catch(() => {
      // Autoplay refused (unmuted without a gesture) or the source failed: stay paused.
      this.wantPlay = false
    })
  }

  private onLoadedMetadata = (): void => {
    if (this.video.videoWidth === 0 && this.video.videoHeight === 0) {
      this.unsupported('no decodable video track')
      return
    }
    this.loading = false
    this.pump()
  }

  private onSeeked = (): void => {
    this.seekBusy = false
    this.pump()
  }

  /** The end of a chapter: roll into the next one from its start, still playing. */
  private onEnded = (): void => {
    const next = this.chapter + 1
    if (next >= this.files.length) return
    if (this.stopAtT !== null && chainedT(this.table, next, 0) >= this.stopAtT) return
    this.chapterRollT0 = performance.now()
    this.wantPlay = true
    this.pending = { chapter: next, localT: 0 }
    this.pump()
  }

  private onError = (): void => {
    const e = this.video.error
    this.unsupported(e ? `${e.code}${e.message ? ' ' + e.message : ''}` : 'unknown error')
  }

  private unsupportedSent = false
  private unsupported(reason: string): void {
    this.loading = false
    this.wantPlay = false
    if (this.unsupportedSent) return
    this.unsupportedSent = true
    this.onUnsupported?.(reason)
  }

  // ---- frames ------------------------------------------------------------------------------

  private armFrameLoop(): void {
    const v = this.video as VideoWithRVFC
    if (typeof v.requestVideoFrameCallback === 'function') {
      const cb = (_now: number, meta: FrameMeta): void => {
        if (this.destroyed) return
        this.frame(meta.mediaTime)
        this.frameHandle = v.requestVideoFrameCallback!(cb)
      }
      this.frameHandle = v.requestVideoFrameCallback(cb)
    } else {
      // No rVFC (older Firefox): poll currentTime each animation frame, firing on change only.
      let last = NaN
      const tick = (): void => {
        if (this.destroyed) return
        const t = v.currentTime
        if (t !== last && !this.loading && !v.seeking) {
          last = t
          this.frame(t)
        }
        this.rafHandle = requestAnimationFrame(tick)
      }
      this.rafHandle = requestAnimationFrame(tick)
    }
  }

  private frame(localT: number): void {
    if (this.loading) return // a stale frame of the previous source
    const t = chainedT(this.table, this.chapter, localT)
    const now = performance.now()
    const aim = this.firstFrameAim
    // A frame is the seek's first only once it shows the target: one presented before the seek
    // lands (playback still running, or the old chapter) must not stop the clock.
    if (this.firstFrameT0 && aim && aim.chapter === this.chapter && Math.abs(localT - aim.localT) < 0.25) {
      this.firstFrameAim = null
      this.lastSeekMs = now - this.firstFrameT0
      this.firstFrameT0 = 0
      this.onSeekFrame?.(this.lastSeekMs)
      if (this.firstFrameDue) {
        this.firstFrameDue = false
        mark('first-frame')
      }
    }
    if (this.chapterRollT0) {
      this.lastChapterGapMs = now - this.chapterRollT0
      this.chapterRollT0 = 0
    }
    this.lastT = t
    if (this.stopAtT !== null && t >= this.stopAtT && !this.video.paused) {
      this.pause()
    }
    // The end of the last chapter's media is clamped: never report a time past it.
    const end = chapterEnd(this.table, this.chapter)
    const idx = sampleIdxAt(this.session.mediaT, Math.min(t, end))
    this.lastIdx = idx
    for (const l of this.listeners) l(idx, t)
  }

  /** The sample index of the last presented frame (-1 before any). */
  get sampleIdx(): number {
    return this.lastIdx
  }
}
