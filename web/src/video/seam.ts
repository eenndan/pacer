// A lap that runs over from one of a recording's files into the next, as one film (WEB-242). A GoPro cuts a file every few minutes, so a best
// lap can be such a one. Two <video>s lie over each other, one to a file, and `SeamFilm` is to its caller (social/clipSync.ts,
// social/pairSync.ts) what one <video> of both would be: its times run on over the seam, and it tells of the frames of the one on the screen.
//
// The second file stands loaded on its first frame while the first plays. It is started as the first comes to its end, and has the screen when
// that is over; the clock of whoever steers by the frames runs on. If it is not there in time the film stands on its last picture
// and says so ('hold', then 'go'), for the other lap to stand with it. After a seek over the seam the old picture stays until the new one is there.

import type { MutableRef } from 'preact/hooks'

/** As much of a <video> as is asked of a lap's film. */
export type Film = Pick<HTMLVideoElement, 'currentTime' | 'duration' | 'paused' | 'ended' | 'seeking' | 'readyState' | 'error' | 'loop' | 'muted' | 'playbackRate' | 'play' | 'pause' | 'addEventListener' | 'removeEventListener' | 'requestVideoFrameCallback'>
export type FilmRef = MutableRef<Film | null>
/** It tells of its frames: a browser without that has none on a film of two either. */
export const tells = (v: Film): boolean => typeof v.requestVideoFrameCallback === 'function'

const EARLY_S = 0.3        // this long before the end its start is set by the clock
const START_S = 0.035      // a video at rest on its first frame moves on about this much after it is told to
const HOLD_MS = 50         // later than this after the end, and the other lap waits too
const END_S = 0.001        // a seek to the last moment of a file stays inside its last frame

export class SeamFilm extends EventTarget {
  readonly loop = false
  private at: 0 | 1 = 0
  /** It is to play: what `paused` says, whatever the two do between them. */
  private on = false
  /** The second has been started and the first is still on the screen. */
  private over = false
  private held = false
  private rate = 1
  private timers: ReturnType<typeof setTimeout>[] = []
  private asked: VideoFrameRequestCallback[] = []
  private readonly off = new AbortController()

  /** `seam`: where the second file begins, in the first one's seconds. */
  constructor(private readonly films: readonly [HTMLVideoElement, HTMLVideoElement], readonly seam: number) {
    super()
    for (const i of [0, 1] as const) {
      const v = films[i], hear = (type: string, f: () => void) => v.addEventListener(type, f, { signal: this.off.signal })
      hear('loadedmetadata', () => { if (this.duration > 0) this.tell('loadedmetadata') })
      hear('error', () => this.tell('error'))
      hear('seeked', () => { if (i !== this.at) return; this.show(i); this.tell('seeked') })
      hear('ended', () => { if (i !== this.at) return; if (i) this.tell('ended'); else this.end() })
      // By the browser itself: a media key, a phone that saves its battery. The first file stopping at its end is not a pause.
      hear('pause', () => { if (i === this.at && this.on && v.paused && (i || !this.last)) this.stop() })
      hear('play', () => { if (i === this.at && !this.on && !v.paused) { this.on = true; this.tell('play') } })
      if (tells(v)) {
        const next: VideoFrameRequestCallback = (now, m) => {
          if (this.off.signal.aborted) return
          this.frame(i, now, m)
          v.requestVideoFrameCallback(next)
        }
        v.requestVideoFrameCallback(next)
      } else Object.defineProperty(this, 'requestVideoFrameCallback', { value: undefined })
    }
    this.show(0)
  }
  private tell(type: string): void { this.dispatchEvent(new Event(type)) }
  private get film(): HTMLVideoElement { return this.films[this.at] }
  /** The first file has no more to show. */
  private get last(): boolean { const v = this.films[0]; return v.ended || v.currentTime >= Math.min(v.duration, this.seam) - END_S }

  get duration(): number { const [a, b] = this.films; return a.duration > 0 && b.duration > 0 ? this.seam + b.duration : NaN }
  get paused(): boolean { return !this.on }
  get ended(): boolean { return this.at === 1 && this.films[1].ended }
  get seeking(): boolean { return this.film.seeking }
  get readyState(): number { return this.film.readyState }
  get error(): MediaError | null { return this.films[0].error ?? this.films[1].error }
  get muted(): boolean { return this.film.muted }
  set muted(is: boolean) { for (const v of this.films) v.muted = is }
  get playbackRate(): number { return this.rate }
  set playbackRate(r: number) {
    this.rate = r
    this.film.playbackRate = r
    if (this.over) this.films[1].playbackRate = r
    else if (this.timers.length && !this.at) this.soon()   // set by the old rate
  }
  get currentTime(): number { return this.at ? this.seam + this.films[1].currentTime : this.films[0].currentTime }
  set currentTime(t: number) {
    this.quiet()
    const to = t >= this.seam ? 1 : 0, v = this.films[to], other = this.films[to ? 0 : 1], moved = to !== this.at
    this.at = to
    v.playbackRate = this.rate
    v.currentTime = to ? t - this.seam : Math.min(t, (v.duration || Infinity) - END_S)
    if (!other.paused) other.pause()
    if (!to) this.wind()
    if (this.on && (moved || v.paused)) void v.play().catch(() => {})
  }
  async play(): Promise<void> {
    if (!this.on) { this.on = true; this.tell('play') }
    if (!this.at && this.films[0].ended) return this.end()
    try { await this.film.play() } catch (e) {
      if ((e as DOMException).name === 'NotAllowedError') this.stop()
      throw e
    }
  }
  pause(): void { if (this.on) this.stop() }
  private stop(): void {
    this.on = false
    const was = this.over
    this.quiet()
    for (const v of this.films) if (!v.paused) v.pause()
    if (was) this.wind()
    setTimeout(() => this.tell('pause'))   // as a <video> does, after its caller
  }
  requestVideoFrameCallback(f: VideoFrameRequestCallback): number { return this.asked.push(f) }
  close(): void {
    this.quiet()
    this.asked = []
    this.off.abort()
  }

  /** The one of the two whose picture is the film's. */
  shown!: HTMLVideoElement
  private show(i: 0 | 1): void { this.shown = this.films[i]; this.films.forEach((v, k) => v.classList.toggle('off', k !== i)) }
  /** The second back on its first frame, and ready. */
  private wind(): void { const v = this.films[1]; if (v.currentTime > 0 || v.ended) v.currentTime = 0 }
  /** What was set for the seam is off. */
  private quiet(): void {
    for (const t of this.timers) clearTimeout(t)
    this.timers = []
    this.over = false
    if (this.held) { this.held = false; this.tell('go') }
  }
  private frame(i: 0 | 1, now: number, m: VideoFrameCallbackMetadata): void {
    if (i && this.over && !this.films[1].paused) this.cross()
    if (i !== this.at) return
    if (i && this.held) this.quiet()
    const all = this.asked, told = i ? { ...m, mediaTime: m.mediaTime + this.seam } : m
    this.asked = []
    for (const f of all) f(now, told)
    if (!this.at && this.on && !this.over && !this.timers.length && this.seam - m.mediaTime < EARLY_S * this.rate) this.soon()
  }
  /** The second is started when the first will be at its end. */
  private soon(): void {
    for (const t of this.timers) clearTimeout(t)
    const left = (this.seam - this.films[0].currentTime) / this.rate
    // The screen is the second's as the first one's last frame is over: it stands on its own first frame, which nothing would tell of.
    this.timers = [setTimeout(() => this.start(), Math.max(0, left - START_S / this.rate) * 1000), setTimeout(() => { const v = this.films[1]; if (this.over && !v.paused && v.readyState >= 3) { this.cross(); this.hold(() => v.currentTime === 0) } }, Math.max(0, left) * 1000)]
  }
  private start(): void {
    if (this.over || this.at || !this.on) return
    const v = this.films[1]
    this.over = true
    v.playbackRate = this.rate
    void v.play().catch(() => {})
    if (!tells(v)) v.addEventListener('timeupdate', () => { if (this.over) this.cross() }, { once: true, signal: this.off.signal })
  }
  /** The first is at its end. */
  private end(): void {
    this.start()
    if (this.over) this.hold(() => this.over)
  }
  /** The film stands: if it still does in a moment, that is said. */
  private hold(stands: () => boolean): void { this.timers.push(setTimeout(() => { if (this.on && !this.held && stands()) { this.held = true; this.tell('hold') } }, HOLD_MS)) }
  private cross(): void {
    this.at = 1
    this.show(1)
    this.quiet()
    if (!this.films[0].paused) this.films[0].pause()
  }
}
