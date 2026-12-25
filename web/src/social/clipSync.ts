// The lap page's <video> tied to the lap (WEB-100): a place on the lap is a time in the clip, by the times
// the post carries for its trace's samples (ClipVideo.t). videoSync.ts's rules, for one small file:
// the picture's place is read from requestVideoFrameCallback's `mediaTime`, never `currentTime`; a seek
// goes a millisecond into the frame it wants; and while one is in flight only the latest is kept.

import { type Film, tells } from '../video/seam'
import { frameReader } from '../video/shownFrame'
import { atFraction, fractionAt } from './maths'

const INTO_FRAME_S = 0.001
/** Clips made before they said their rate are GoPro's. */
export const FPS = 30000 / 1001

/** What the page's cursor is tied to: one clip, or two side by side (pairSync.ts). */
export interface Clip {
  /** Shows the place `f` of the lap, 0..1; playing, it plays on from there. */
  seek(f: number): void
  readonly playing: boolean
  toggle(): void
  /** Plays from one place to the other, once, at half speed, and stops there. Moved, stopped or given another
   *  speed meanwhile, it is an ordinary playing video again (WEB-107). */
  once(from: number, to: number): void
  /** The part of the lap it keeps to (WEB-120): at its start at once, and from its end back to its start as long as it
   *  plays. null: the whole lap, once. */
  stretch: Stretch | null
}
/** From and to, 0..1 of the lap. */
export type Stretch = readonly [number, number]
export const ONCE_RATE = 0.5

export class ClipSync implements Clip {
  private want: number | null = null
  private wanted = 0
  /** The place last sought, its time, and whether its picture has been told of. */
  private aim: { f: number; t: number; told: boolean } | null = null
  private busy = false
  private raf = 0
  /** Where `once` stops; null: it is not at it. */
  private until: number | null = null
  private part: Stretch | null = null
  /** The speed picked, for after `once`. */
  private picked = 1
  /** At the end of the stretch: back to its start (true), or stop there (WEB-206). */
  loops = true
  private readonly off = new AbortController()
  /** `moved`: the picture has moved the lap's cursor by itself (it is playing, or has just stopped).
   *  `shown`: the picture on the screen is that of the place `f`, whoever brought it there: what a clock beside it says (WEB-141). */
  constructor(private readonly video: Film, private readonly t: readonly number[], private readonly moved: (f: number) => void,
    private readonly shown: (f: number) => void = () => {}, private readonly fps = FPS) {
    const on = (type: string, f: () => void) => video.addEventListener(type, f, { signal: this.off.signal })
    on('seeked', () => {
      this.busy = false
      this.landed()
      // The next one after this frame has been painted, or a fast drag would show none of them.
      if (this.want !== null) this.raf = requestAnimationFrame(() => this.pump())
    })
    on('loadedmetadata', () => this.pump())
    on('ended', () => {
      moved(1)
      shown(1)
      if (!this.part || !this.loops) return
      this.seek(this.part[0])
      this.toggle()
    })
    on('pause', () => { if (video.paused) this.left() })
    this.follow()
  }

  /** Shows the lap at the fraction `f`; playing, it plays on from there. */
  seek(f: number): void {
    this.left()
    this.wanted = f
    this.want = atFraction(this.t, f)
    this.pump()
  }
  get playing(): boolean {
    return !this.video.paused
  }
  /** No seek is on its way, nor one waiting for it. */
  get settled(): boolean {
    return !this.busy && this.want === null
  }
  toggle(): void {
    if (!this.video.paused) return this.video.pause()
    // From the end of a stretch it plays the stretch again; from a lap's in a longer film, the lap.
    if (!this.part && this.longer && this.want === null && this.video.currentTime >= this.t[this.t.length - 1]!) this.seek(0)
    if (this.part && this.want === null && fractionAt(this.t, this.video.currentTime) >= this.part[1] - 5e-4) this.seek(this.part[0])
    void this.video.play().catch(() => {})
  }
  /** 1, 0.5, 0.25. */
  set rate(r: number) {
    this.until = null
    this.video.playbackRate = this.picked = r
  }
  once(from: number, to: number): void {
    this.seek(from)
    this.until = to
    this.video.playbackRate = ONCE_RATE
    void this.video.play().catch(() => this.left())
  }
  get stretch(): Stretch | null {
    return this.part
  }
  set stretch(s: Stretch | null) {
    this.part = s
    if (s) this.seek(s[0])
  }
  /** The stretch without a seek to its start (WEB-206): a loop switched on or off where it plays. */
  keep(s: Stretch | null): void {
    this.part = s
  }
  /** The film goes on after the lap: it is a whole chapter of a recording, not a clip of the lap (WEB-233). */
  private get longer(): boolean {
    return this.video.duration - this.t[this.t.length - 1]! > 0.2
  }
  private left(): void {
    if (this.until === null) return
    this.until = null
    this.video.playbackRate = this.picked
  }
  close(): void {
    this.off.abort()
    cancelAnimationFrame(this.raf)
  }

  private pump(): void {
    const v = this.video
    if (this.want === null || this.busy || !(v.duration > 0)) return
    const t = Math.min(this.want + INTO_FRAME_S, v.duration - INTO_FRAME_S)
    this.aim = { f: this.wanted, t, told: false }
    this.want = null
    this.busy = true
    v.currentTime = t
  }

  /** The seek is over, and its picture there: Chrome tells of that frame a refresh later, or at rest not at all. */
  private landed(): void {
    const a = this.aim
    if (!a || a.told || !this.video.paused) return
    a.told = true
    this.shown(a.f)
  }
  /** The frame that begins at `at` is on the screen. At rest, the place asked for if it is inside that frame; else the frame's own.
   *  Told of after the film has ended, it is the finish. */
  private tell(at: number): void {
    const a = this.aim, here = !!a && this.video.paused && a.t > at - INTO_FRAME_S && a.t < at + 1 / this.fps
    // Within a few ms of a frame's end Chrome may show the next one: that is what the seek has brought, then.
    if (here || (a && at > a.t && at - a.t < 0.005)) a.told = true
    this.shown(this.video.ended ? 1 : here ? a.f : fractionAt(this.t, at))
  }

  private follow(): void {
    const v = this.video, gone = this.off.signal
    const frame = (at: number) => {
      // Only a playing picture moves the cursor. One that a seek brought is where the user put it already.
      // (`loop` seeks by itself: its first frame, told of before that seek is over, had the end's clock over it. WEB-139)
      if (v.paused || (v.seeking && this.busy) || this.want !== null) return
      const f = fractionAt(this.t, at)
      this.moved(f)
      if (this.until !== null && f >= this.until) v.pause()
      else if (this.part && f >= this.part[1]) { if (this.loops) this.seek(this.part[0]); else v.pause() }
      else if (f >= 1 && !this.busy && this.longer) v.pause()   // `busy`: whoever was told has sent it elsewhere
    }
    if (tells(v)) {
      const frameAt = frameReader()
      const next = (_: number, m: VideoFrameCallbackMetadata) => {
        if (gone.aborted) return
        // Named too early: the next is told of two or three frames on, and until then the video's own clock is within a frame of the picture (WEB-160).
        const at = frameAt(v, m.mediaTime, 1 / this.fps) ?? (v.seeking ? null : Math.round(v.currentTime * this.fps) / this.fps)
        if (at !== null) {
          frame(at)
          this.tell(at)
        }
        v.requestVideoFrameCallback(next)
      }
      v.requestVideoFrameCallback(next)
    } else {
      const next = () => {
        if (gone.aborted) return
        frame(v.currentTime)
        if (!v.paused && !v.seeking) this.tell(v.currentTime)
        requestAnimationFrame(next)
      }
      requestAnimationFrame(next)
    }
  }
}
