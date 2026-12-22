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
}

export class ClipSync implements Clip {
  private want: number | null = null
  private busy = false
  private raf = 0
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
    this.follow()
  }

  /** Shows the lap at the fraction `f`; playing, it plays on from there. */
  seek(f: number): void {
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
      if (!v.paused && !v.seeking && this.want === null) this.moved(fractionAt(this.t, at))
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
