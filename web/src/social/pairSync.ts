// Two clips locked to the same place on the track (WEB-105), as the comparison video is (export/comparePlan.ts):
// not to the clock. Clip A, the page's lap, plays in real time; a place on its lap is the same fraction of the
// other's (the pairing the Δ has), and that is a time in clip B. B is steered there by its playback rate:
//
//   rate(B) = rate(A) × how fast B's lap runs through this place, relative to A's  (the feed-forward)
//             + the error left / TAU_S                                              (the correction)
//
// The error is measured, never assumed: requestVideoFrameCallback says which frame of each is on the screen
// and since when. A gap no rate closes soon (a stalled decoder, a hidden tab, the start) is closed by a seek.
// Paused, both are sought to the middle of the frame A shows, so at rest the lock is exact.

import { ClipSync, FPS, ONCE_RATE, type Clip, type Stretch } from './clipSync'
import { atFraction, fractionAt } from './maths'

const TAU_S = 0.2           // the error left after this long is a third
const LEAD_S = 0.04         // a new rate is heard by the decoder about this much later
const SEEK_S = 0.2          // an error (at real time) past this is sought, not steered
const SEEK_AGAIN_MS = 600   // a seek takes a while to show; not another meanwhile
const RATE_MIN = 0.0625, RATE_MAX = 4   // Chrome's floor; a ceiling that decodes

/** Where a video is: the frame last on the screen, and when it came. */
interface Seen { t: number; at: number }

export class PairSync implements Clip {
  private readonly ca: ClipSync
  private readonly cb: ClipSync
  private readonly off = new AbortController()
  private a: Seen | null = null
  private b: Seen | null = null
  private speed = 1
  /** The speed picked, for after `once`, and where that stops (null: it is not at it). */
  private picked = 1
  private until: number | null = null
  private part: Stretch | null = null
  /** Where on the lap both are, or are on their way to. */
  place = 0
  private sought = 0
  private starting = 0
  constructor(private readonly va: HTMLVideoElement, private readonly vb: HTMLVideoElement, private readonly ta: readonly number[],
    private readonly tb: readonly number[], private readonly fps = FPS, private readonly moved: (f: number) => void = () => {},
    shown: (clip: 0 | 1, f: number) => void = () => {}, fpsB = FPS) {
    this.ca = new ClipSync(va, ta, (f) => {
      this.place = f
      moved(f)
      if (this.until !== null && f >= this.until) va.pause()
      else if (this.part && f >= this.part[1]) {
        // Back to the start of the stretch, both: playing on, or from the clip's end, where A has stopped by itself.
        this.go(this.part[0])
        if (va.paused) void this.start()
      }
    }, (f) => shown(0, f), fps)
    this.cb = new ClipSync(vb, tb, () => {}, (f) => shown(1, f), fpsB)
    this.watch(va, (s) => { this.a = s; this.steer() })
    this.watch(vb, (s) => { this.b = s; this.steer() })
    // Paused from anywhere (the end, a media key): the other with it, then both on one place.
    va.addEventListener('pause', () => { if (va.paused) { this.left(); this.rest() } }, { signal: this.off.signal })
  }

  get playing(): boolean {
    return !this.va.paused || this.starting > 0
  }
  seek(f: number): void {
    this.left()
    this.go(f)
  }
  private go(f: number): void {
    this.place = f
    this.b = null
    this.sought = performance.now()
    this.ca.seek(f)
    this.cb.seek(f)
  }
  toggle(): void {
    if (this.playing) {
      this.starting = 0
      this.va.pause()
    } else void this.start()
  }
  /** 1, 0.5, 0.25: clip A's rate; B's follows. */
  set rate(r: number) {
    this.until = null
    this.picked = r
    this.pace(r)
  }
  once(from: number, to: number): void {
    this.until = to
    this.go(from)
    this.pace(ONCE_RATE)
    if (!this.playing) void this.start()
  }
  get stretch(): Stretch | null {
    return this.part
  }
  set stretch(s: Stretch | null) {
    this.part = s
    if (s) this.seek(s[0])
  }
  private left(): void {
    if (this.until === null) return
    this.until = null
    this.pace(this.picked)
  }
  private pace(r: number): void {
    this.speed = r
    this.va.playbackRate = r
    this.steer()
  }
  /** One frame of clip A on (`n` ±1), counted from the one on the screen; the place is that frame's middle. */
  step(n: number): void {
    if (this.playing) this.toggle()
    const k = Math.floor(atFraction(this.ta, this.place) * this.fps + 1e-3)
    const f = fractionAt(this.ta, Math.max(0, k + n + 0.5) / this.fps)
    this.seek(f)
    this.moved(f)
  }
  close(): void {
    this.starting = 0
    this.off.abort()
    this.ca.close()
    this.cb.close()
  }

  /** Both on their first frame, then both at once. */
  private async start(): Promise<void> {
    const mine = (this.starting = performance.now())
    if (this.place > 0.9995) this.moved(0)
    this.go(this.place > 0.9995 ? 0 : this.place)
    await Promise.all([this.ready(this.va, this.ca), this.ready(this.vb, this.cb)])
    if (this.starting !== mine) return
    this.vb.playbackRate = this.follow(this.place).rate
    await Promise.all([this.va, this.vb].map((v) => v.play().catch(() => {})))
    if (this.starting === mine) this.starting = 0
  }
  /** There, not only at rest: from the clip's end the seek back waits for the one before it, and a video told to play
   *  while it still stands at its end starts at 0, which is not where a stretch starts (WEB-125). */
  private ready(v: HTMLVideoElement, c: ClipSync): Promise<void> {
    return new Promise((ok) => {
      const look = () => {
        if (this.off.signal.aborted || (c.settled && !v.seeking && v.readyState >= 3) || v.error) ok()
        else setTimeout(look, 8)
      }
      look()
    })
  }
  private rest(): void {
    this.vb.pause()
    if (this.off.signal.aborted) return
    // The middle of the frame A shows; past the line, the line.
    const f = this.place >= 1 || !this.a ? this.place : fractionAt(this.ta, (Math.round(this.a.t * this.fps) + 0.5) / this.fps)
    this.seek(f)
    this.moved(f)
  }

  private watch(v: HTMLVideoElement, seen: (s: Seen) => void): void {
    const gone = this.off.signal
    if ('requestVideoFrameCallback' in v) {
      const next = (_: number, m: VideoFrameCallbackMetadata) => {
        if (gone.aborted) return
        seen({ t: m.mediaTime, at: m.expectedDisplayTime })
        v.requestVideoFrameCallback(next)
      }
      v.requestVideoFrameCallback(next)
    } else {
      const next = (now: number) => {
        if (gone.aborted) return
        seen({ t: (v as HTMLVideoElement).currentTime, at: now })
        requestAnimationFrame(next)
      }
      requestAnimationFrame(next)
    }
  }
  /** Where B belongs when A's lap is at `f`, and the rate that keeps it there. */
  private follow(f: number): { t: number; rate: number } {
    const h = 0.5 / (this.ta.length - 1), lo = Math.max(0, f - h), hi = Math.min(1, f + h)
    const da = atFraction(this.ta, hi) - atFraction(this.ta, lo), db = atFraction(this.tb, hi) - atFraction(this.tb, lo)
    return { t: atFraction(this.tb, f), rate: this.speed * (da > 0 ? db / da : 1) }
  }
  private steer(): void {
    const { a, b, va, vb } = this
    if (!a || !b || va.paused || vb.seeking || va.seeking) return
    const now = performance.now()
    const ta = a.t + ((now - a.at) / 1000) * va.playbackRate
    const want = this.follow(fractionAt(this.ta, ta)).t, ahead = this.follow(fractionAt(this.ta, ta + LEAD_S * va.playbackRate)).rate
    const err = want - (b.t + ((now - b.at) / 1000) * (vb.paused ? 0 : vb.playbackRate))
    if (Math.abs(err) > SEEK_S * Math.max(this.speed, 0.5)) {
      if (now - this.sought < SEEK_AGAIN_MS) return
      this.sought = now
      this.b = null
      this.cb.seek(fractionAt(this.ta, ta))
      if (vb.paused && !vb.ended) void vb.play().catch(() => {})
      return
    }
    const rate = Math.min(RATE_MAX, Math.max(RATE_MIN, ahead * 0.5, Math.min(ahead * 2, ahead + err / TAU_S)))
    if (Math.abs(rate - vb.playbackRate) > 0.01 * this.speed) vb.playbackRate = rate
  }
}
