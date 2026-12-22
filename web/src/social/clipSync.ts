// The lap page's <video> tied to the lap (WEB-100): a place on the lap is a time in the clip, by the times
// the post carries for its trace's samples (ClipVideo.t). videoSync.ts's rules, for one small file:
// the picture's place is read from requestVideoFrameCallback's `mediaTime`, never `currentTime`; a seek
// goes a millisecond into the frame it wants; and while one is in flight only the latest is kept.

import { atFraction, fractionAt } from './maths'

const INTO_FRAME_S = 0.001

/** What the page's cursor is tied to: one clip, or two side by side (pairSync.ts). */
export interface Clip {
  /** Shows the place `f` of the lap, 0..1; playing, it plays on from there. */
  seek(f: number): void
  readonly playing: boolean
  toggle(): void
  /** Plays from one place to the other, once, at half speed, and stops there. Moved, stopped or given another
   *  speed meanwhile, it is an ordinary playing video again (WEB-107). */
  once(from: number, to: number): void
}
export const ONCE_RATE = 0.5

export class ClipSync implements Clip {
  private want: number | null = null
  private busy = false
  private raf = 0
  /** Where `once` stops; null: it is not at it. */
  private until: number | null = null
  private readonly off = new AbortController()
  /** `moved`: the picture has moved the lap's cursor by itself (it is playing, or has just stopped). */
  constructor(private readonly video: HTMLVideoElement, private readonly t: readonly number[], private readonly moved: (f: number) => void) {
    const on = (type: string, f: () => void) => video.addEventListener(type, f, { signal: this.off.signal })
    on('seeked', () => {
      this.busy = false
      // The next one after this frame has been painted, or a fast drag would show none of them.
      if (this.want !== null) this.raf = requestAnimationFrame(() => this.pump())
    })
    on('loadedmetadata', () => this.pump())
    on('ended', () => moved(1))
    on('pause', () => { if (video.paused) this.left() })
    this.follow()
  }

  /** Shows the lap at the fraction `f`; playing, it plays on from there. */
  seek(f: number): void {
    this.left()
    this.want = atFraction(this.t, f)
    this.pump()
  }
  get playing(): boolean {
    return !this.video.paused
  }
  toggle(): void {
    if (this.video.paused) void this.video.play().catch(() => {})
    else this.video.pause()
  }
  once(from: number, to: number): void {
    this.seek(from)
    this.until = to
    this.video.playbackRate = ONCE_RATE
    void this.video.play().catch(() => this.left())
  }
  private left(): void {
    if (this.until === null) return
    this.until = null
    this.video.playbackRate = 1
  }
  close(): void {
    this.off.abort()
    cancelAnimationFrame(this.raf)
  }

  private pump(): void {
    const v = this.video
    if (this.want === null || this.busy || !(v.duration > 0)) return
    const t = Math.min(this.want + INTO_FRAME_S, v.duration - INTO_FRAME_S)
    this.want = null
    this.busy = true
    v.currentTime = t
  }

  private follow(): void {
    const v = this.video, gone = this.off.signal
    const frame = (at: number) => {
      // Only a playing picture moves the cursor. One that a seek brought is where the user put it already.
      if (v.paused || v.seeking || this.want !== null) return
      const f = fractionAt(this.t, at)
      this.moved(f)
      if (this.until !== null && f >= this.until) v.pause()
    }
    if ('requestVideoFrameCallback' in v) {
      const next = (_: number, m: VideoFrameCallbackMetadata) => {
        if (gone.aborted) return
        frame(m.mediaTime)
        v.requestVideoFrameCallback(next)
      }
      v.requestVideoFrameCallback(next)
    } else {
      const next = () => {
        if (gone.aborted) return
        frame((v as HTMLVideoElement).currentTime)
        requestAnimationFrame(next)
      }
      requestAnimationFrame(next)
    }
  }
}
