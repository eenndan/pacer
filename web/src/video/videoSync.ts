// One <video> element playing a chained recording (WEB-PLAN §3.4). The original chapter files
// play from object URLs, one source at a time, switched at the chapter boundary. The video is the
// master clock: every presented frame reports its sample index, read from the `mediaTime` of
// requestVideoFrameCallback — never `currentTime`, which the spike found one frame behind.
// A plain seek is fast enough (spike: ≤ 80 ms p95), so there is no keyframe-then-refine step.
//
// A chapter may also have alternate sources (WEB-23): the 720p proxy of the whole chapter, or of
// one lap's span. Each maps onto the same chained clock through its own offset — its media time 0
// shows chapter-local `startLocal` — so the marker, the lap clock and seeks never know which file
// is on screen. A whole-chapter proxy beats a lap file, which beats the original.

import type { ChapterFile, Lap, Session } from '../contracts'
import type { DemuxedRecording } from '../demux/index'
import { mark } from '../perf'
import { type ChapterTable, chainedT, chapterAt, chapterEnd, sampleIdxAt } from './mediaClock'
import type { ProxySource } from './proxy.protocol'
import { frameReader } from './shownFrame'

/** The desktop's LAP_SEEK_NUDGE_S: a lap seek lands 10 ms past the lap start so the frame shown
 * (and the sample it looks up) is already inside the lap, not the last frame of the one before. */
export const LAP_SEEK_NUDGE_S = 0.01

/** A switch of source re-seeks to the frame on screen, whose time IS its start: through the float
 * chain (chapter start in, the proxy's startLocal out) that can come out a hair before it, and the
 * new source then shows the frame before (WEB-40: −16.7 ms on a 59.94 fps GoPro's lap proxy).
 * 1 ms in stays inside the frame at any rate below 1000 fps. */
export const SWITCH_SEEK_INTO_FRAME_S = 0.001

/** WEB-46: how long after a paused seek's `seeked` its frame may take to come through
 * requestVideoFrameCallback before the landing is reported from `currentTime` instead. Far past
 * rVFC's own latency (a frame or two; ~100 ms on a CPU throttled 6×), so it only ever stands in. */
export const SEEK_FRAME_FALLBACK_MS = 250

/** A drag that outruns the decoder goes from key frame to key frame, and to its own frame once it has rested this long. On 4K60 HEVC with
 *  a key frame a second, a picture takes 26 ms at a key frame and 115 to 215 further in: 8 pictures a second of a drag, not 25. */
const REST_MS = 60

export type FrameListener = (sampleIdx: number, chainedT: number) => void

interface FrameMeta {
  mediaTime: number
  /** performance.now() clock: when the frame was handed to the compositor. */
  presentationTime?: number
  /** Frames handed to the compositor since the source loaded, rVFC callbacks run or not. */
  presentedFrames?: number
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
  private readonly urls = new Map<File, string>()
  private chapter = -1 // the chapter whose source is loaded (or loading)
  private alt: ProxySource | null = null // the alternate source loaded for it, null = the original
  private alts: ProxySource[] = []
  private loading = false // a source switch is in flight: seeks wait for loadedmetadata
  private fromStart = false // WEB-174: a new source, its seek's picture not seen yet (frame())
  private sentLocal = 0 // where in the chapter the last seek sent goes
  private hurry = false // the seek about to go out had been waiting for the one before it
  private rest: { chapter: number; localT: number; alt: ProxySource | null } | null = null // a key frame stands in for it
  private restTimer = 0
  private owed = 0 // a step that waits for the picture before it (stepFrame)
  private seekBusy = false // a currentTime seek is in flight: the next one waits for `seeked`
  private pending: { chapter: number; localT: number; alt: ProxySource | null } | null = null
  private want = false
  /** Play once the pending seek lands (a lap seek, or a chapter roll). */
  private get wantPlay(): boolean { return this.want }
  private set wantPlay(is: boolean) { if (is === this.want) return; this.want = is; this.onWanted?.() }
  /** WEB-96: where a played clip pauses; any seek, play or pause drops it. WEB-113: app/pass.ts sets
   *  it for a loop (Infinity: nothing pauses, its own frame listener goes back). */
  stopAtT: number | null = null
  /** WEB-113: told after every seek() (false) and play() (true), whoever asked (app/pass.ts). */
  onDrive: ((play: boolean) => void) | null = null
  private listeners: FrameListener[] = []
  private lapListeners: ((lap: Lap) => void)[] = []
  private frameHandle = 0
  private rafHandle = 0
  private seekFallback = 0
  private deferRaf = 0 // WEB-49: a seek held for the frame before it to be painted (onSeeked)
  private deferTimer = 0
  private seekIssuedAt = 0 // performance.now() of the last currentTime write
  private destroyed = false
  private firstFrameDue = false // mark('first-frame') on the next presented frame after playLap
  private firstFrameT0 = 0
  private firstFrameAim: { chapter: number; localT: number } | null = null
  private chapterRollT0 = 0 // when `ended` fired, to time the gap into the next chapter
  private lastT = 0
  private lastIdx = -1
  // WEB-42: the source's frame interval, the smallest step seen between two presented frames
  // (1/24 s until one is seen; reset with the source). A seek's first frame must COVER its target:
  // WebKit, playing while it seeks, presents a frame or two before the target first.
  private frameDt = 1 / 24
  private lastLocal = NaN
  // WEB-49: the interval is learned only from a step seen twice running. WebKit's rVFC reports
  // the first frame after a seek while playing at the time asked for, not the frame's own start
  // (a lap start + 10 ms), and the step from it to the next frame taught 0.011-0.028 s on a
  // 29.97 fps file: the seek window, the fallback's check and the frame count all shrank with it.
  private lastStep = NaN
  // WEB-85: the frame step's heading — where the last step sent the picture, while nothing else
  // has moved it (PlayerPane._fs_heading) — and the last presented frame's start, its chapter.
  private fsHeading: number | null = null
  private shownLocal = NaN
  private shownChapter = -1
  /** The last step sent (the edge cases read it). */
  fsLast: { chapter: number; k: number; period: number; t: number } | null = null
  /** The lap last asked for by showLap()/playLap() (the Player skips re-showing it). */
  lapN: number | null = null
  /** ms from the last seek()/playLap() call to its first presented frame. */
  lastSeekMs: number | null = null
  /** ms between the end of one chapter and the first frame of the next, last time it rolled. */
  lastChapterGapMs: number | null = null
  /** Called with the measured ms whenever a seek's first frame is presented. */
  onSeekFrame: ((ms: number) => void) | null = null
  /** Paused seeks whose landing was read from currentTime, rVFC silent past the wait (WEB-46). */
  seekFallbacks = 0
  /** SRV-100: a play is asked for that has not begun, or is taken back, or refused: no event of the video's says so. */
  onWanted: (() => void) | null = null
  /** Called once if the browser cannot play a chapter (error event, or no video track). */
  onUnsupported: ((reason: string) => void) | null = null
  /** Called once if the original drops > 10 % of its frames over 3 s of play. */
  onRough: ((dropped: number, total: number) => void) | null = null
  private roughTimer = 0
  private roughWin: { at: number; total: number; dropped: number }[] = []
  private roughSent = false
  // WEB-49: what the eye got, counted from rVFC: the frames the media time crossed while playing
  // against the frames presented over the same span (see countFrames).
  private seen: { total: number; dropped: number } | null = null // null: no rVFC
  private seenPrev: { local: number; presented: number } | null = null
  // WEB-49: a paused seek's frame turned away as stale by its stamp, kept for its `seeked`.
  private heldFrame: { mediaTime: number; shownAt: number } | null = null

  constructor(video: HTMLVideoElement, files: ChapterFile[], session: Session) {
    this.video = video
    this.files = files
    this.session = session
    this.table = {
      starts: session.raw.chapterMediaStartS,
      durations: session.raw.chapterDurationS,
    }
    video.muted = true // autoplay is never blocked while muted
    video.playsInline = true
    video.preload = 'auto'
    video.addEventListener('seeked', this.onSeeked)
    video.addEventListener('loadedmetadata', this.onLoadedMetadata)
    video.addEventListener('ended', this.onEnded)
    video.addEventListener('error', this.onError)
    this.armFrameLoop()
    this.roughTimer = window.setInterval(this.sampleQuality, 500)
  }

  // ---- public API --------------------------------------------------------------------------

  get playing(): boolean {
    return !this.video.paused && !this.video.ended
  }

  /** Playing, or about to: a play asked for (playLap) waits on its seek or its new source's
   * load. Not a stale wish: a video paused from outside keeps wantPlay with nothing in flight. */
  get playWanted(): boolean {
    return this.playing || (this.wantPlay && (this.loading || this.seekBusy || this.pending !== null))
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

  /** WEB-62: where the picture is going: the time the last seek (or chapter switch) asked for until
   * its first frame is presented (`seeked` can come first), else currentT. Meanwhile currentT can
   * report a frame that is not the seek's: a new file shows its media time 0 between loadedmetadata
   * and the seek's frame. */
  get aimT(): number {
    const a = this.firstFrameAim
    return a ? chainedT(this.table, a.chapter, a.localT) : this.lastT
  }

  /** What is on screen: the original file, or a proxy of a lap or of the whole chapter. */
  get sourceKind(): 'original' | 'lap' | 'chapter' {
    return this.alt?.kind ?? 'original'
  }

  /** Replace the alternate sources (an empty list goes back to the originals). The picture moves
   * to the best source for the current position at once, keeping the position and play state —
   * unless what is on screen is already a proxy covering it (the next seek picks the better). */
  setAlternates(alts: ProxySource[]): void {
    this.alts = alts.slice()
    if (this.destroyed || this.chapter < 0) return
    const failed = this.unsupportedSent
    this.unsupportedSent = false
    const local = (this.rest ? this.aimT : this.lastT) - chainedT(this.table, this.chapter, 0)
    this.rest = null
    const want = this.pick(this.chapter, local)
    if (want === this.alt && !failed) return
    if (!failed && this.alt && alts.includes(this.alt) && this.covers(this.alt, local)) return
    const resume = this.playing || this.wantPlay
    this.video.pause()
    this.pending = { chapter: this.chapter, localT: local + SWITCH_SEEK_INTO_FRAME_S, alt: want }
    this.wantPlay = resume
    this.firstFrameT0 = performance.now()
    this.firstFrameAim = { chapter: this.chapter, localT: local }
    if (failed) {
      // The source that failed is loaded afresh, even if the pick is the same file.
      this.loading = false
      this.seekBusy = false
      this.chapter = -1
    }
    this.pump()
  }

  /** Show chained time `t`: switches chapter source when needed. While a seek is in flight only
   * the latest target is kept, and issued once the previous `seeked` fires (scrub coalescing). */
  seek(t: number): void {
    clearTimeout(this.owed)
    this.fsHeading = this.stopAtT = null
    this.rest = null
    const pos = chapterAt(this.table, t)
    const chapter = Math.min(pos.chapter, Math.max(0, this.files.length - 1))
    this.pending = { chapter, localT: pos.localT, alt: this.pick(chapter, pos.localT) }
    this.lastT = t
    this.firstFrameT0 = performance.now()
    this.firstFrameAim = { chapter, localT: pos.localT }
    this.pump()
    this.onDrive?.(false)
  }

  /** Seek to the lap's start (+10 ms) and play on. WEB-96: with a `clip` [start, end] (chained
   * media seconds: a slow lap's corner pass) play that instead and pause once `end` is on screen —
   * the desktop's play_clip: any seek, play or pause after this one drops the end. */
  playLap(lap: Lap, clip?: [number, number]): void {
    this.showLap(lap, clip?.[0])
    this.stopAtT = clip?.[1] ?? null
    this.wantPlay = true
    this.firstFrameDue = true
    // Calling play() inside the click's task keeps the user activation for an unmuted play. WEB-42:
    // it is called now, while the seek showLap issued resolves, not on its `seeked` (pump returns
    // early while a seek is in flight, so before this the play waited for it). Not while a new
    // source loads: playing before its seek would flash the chapter's first frames.
    if (!this.loading && this.video.paused) this.startPlay()
    this.pump()
    // WEB-52: after this pane's seek (or its new source) is issued, inside the click's task.
    for (const l of this.lapListeners) l(lap)
  }

  /** Subscribe to playLap() calls, told synchronously once its seek is issued; returns the
   * unsubscribe. Compare's pane B pauses here, so it never decodes beside pane A's seek. */
  onPlayLap(cb: (lap: Lap) => void): () => void {
    this.lapListeners.push(cb)
    return () => {
      this.lapListeners = this.lapListeners.filter((l) => l !== cb)
    }
  }

  /** Seek to the lap's start (+10 ms), paused: its first frame on screen. */
  showLap(lap: Lap, at = lap.startMediaT + LAP_SEEK_NUDGE_S): void {
    this.lapN = lap.n
    this.wantPlay = false
    this.video.pause()
    // Before the seek: one that is skipped (the frame already shown) marks its first frame at once.
    this.firstFrameDue = true
    this.seek(at)
  }

  /** WEB-85: one video frame on (`frames` ±1), the desktop's ⌥⇧←/→ (PlayerPane.frame_step_target /
   * step_frames): on the chapter's own frame grid at its container rate (`fps[chapter]`, the stts
   * delta; no rate, no step), counted from where the picture IS — the last step's target while
   * paused, else the position, the frame on screen standing in while it is that position's frame
   * give or take one — aimed at the MIDDLE of the wanted frame, so a step off a chapter's last
   * frame lands on the next chapter's first. Never past [lo, hi]; ignored while a seek is still
   * on its way to the screen (never queued: a key that is held steps as fast as pictures come). True when a step was sent.
   * SRV-103: `owe`, a press by itself: the one last made meanwhile is done once that picture is there, for on a slow machine it was lost without a word. */
  stepFrame(frames: number, fps: ArrayLike<number> | undefined, lo: number, hi: number, owe = 0): boolean {
    if (this.firstFrameAim || this.seekBusy || this.loading) {
      // A key held on repeats, and is owed nothing: but the press it began with still is (SRV-94).
      if (owe > 0) clearTimeout(this.owed)
      if (owe > 0 && !this.destroyed) this.owed = window.setTimeout(() => this.stepFrame(frames, fps, lo, hi, owe - 1), 40)
      return false
    }
    clearTimeout(this.owed)
    const playing = this.playing
    const heading = playing ? null : this.fsHeading
    const pos = chapterAt(this.table, heading ?? this.lastT)
    const rate = fps?.[pos.chapter] ?? 0
    if (!(rate > 1)) return false
    const period = 1 / rate
    let k = Math.trunc(pos.localT / period + 1e-3)
    // WEB-147: Firefox stamps a paused seek's frame with the time asked for, anywhere inside the frame: rounded, that is the
    // next frame as often as not, and the step was two. Such a time is counted down, as `k` is.
    const asked = Math.abs(this.shownLocal - (this.alt?.startLocal ?? 0) - this.video.currentTime) < 1e-5
    if (heading === null && !asked && this.shownChapter === pos.chapter && Number.isFinite(this.shownLocal)) {
      const shown = Math.round(this.shownLocal / period)
      if (Math.abs(shown - k) <= 1) k = shown
    }
    const t = chainedT(this.table, pos.chapter, (k + frames + 0.5) * period)
    if (!(t >= lo && t <= hi)) return false
    this.seek(t)
    this.fsHeading = playing ? null : t
    this.fsLast = { chapter: pos.chapter, k, period, t }
    return true
  }

  play(): void {
    clearTimeout(this.owed)
    this.fsHeading = this.stopAtT = null
    this.wantPlay = true
    this.settle()
    this.pump()
    this.onDrive?.(true)
  }

  /** WEB-113: the playback rate, kept across a change of source (load() resets it to the default). */
  get rate(): number {
    return this.video.playbackRate
  }
  set rate(r: number) {
    this.video.defaultPlaybackRate = this.video.playbackRate = r
  }

  pause(): void {
    this.stopAtT = null
    this.wantPlay = false
    this.video.pause()
    // A seek that landed while it still played, and no frame of it was told before this: nobody asked after it any more, and no step by one frame went out until the next seek (SRV-94).
    if (this.firstFrameAim) this.lookLater()
  }

  toggle(): void {
    if (this.playing || this.wantPlay) this.pause()
    else this.play()
  }

  /** Subscribe to presented frames; returns the unsubscribe. */
  onFrame(cb: FrameListener): () => void {
    this.listeners.push(cb)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
  }

  destroy(): void {
    clearTimeout(this.owed)
    this.destroyed = true
    const v = this.video as VideoWithRVFC
    if (this.frameHandle && v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(this.frameHandle)
    if (this.rafHandle) cancelAnimationFrame(this.rafHandle)
    clearInterval(this.roughTimer)
    clearTimeout(this.seekFallback)
    clearTimeout(this.deferTimer)
    clearTimeout(this.restTimer)
    cancelAnimationFrame(this.deferRaf)
    v.removeEventListener('seeked', this.onSeeked)
    v.removeEventListener('loadedmetadata', this.onLoadedMetadata)
    v.removeEventListener('ended', this.onEnded)
    v.removeEventListener('error', this.onError)
    v.pause()
    v.removeAttribute('src')
    v.load()
    for (const u of this.urls.values()) URL.revokeObjectURL(u)
    this.urls.clear()
    this.listeners = []
    this.lapListeners = []
  }

  // ---- seeking -----------------------------------------------------------------------------

  private url(file: File): string {
    let u = this.urls.get(file)
    if (!u) {
      u = URL.createObjectURL(file)
      this.urls.set(file, u)
    }
    return u
  }

  private covers(a: ProxySource, localT: number): boolean {
    // A lap file is left 50 ms before its end, so a seek never lands on its very last frame.
    return localT >= a.startLocal - 1e-3 && localT < a.endLocal - (a.kind === 'lap' ? 0.05 : -1e-3)
  }

  /** The best source for chapter-local `localT`: the whole-chapter proxy, a lap file, the original. */
  private pick(chapter: number, localT: number): ProxySource | null {
    let best: ProxySource | null = null
    for (const a of this.alts) {
      if (a.chapter !== chapter || !this.covers(a, localT)) continue
      if (!best || (a.kind === 'chapter' && best.kind === 'lap')) best = a
    }
    return best
  }

  /** Issue the pending seek if nothing is in flight; start playing once nothing is pending. */
  private pump(): void {
    if (this.destroyed || this.loading || this.seekBusy) return
    const p = this.pending
    const v = this.video
    if (p) {
      if (p.chapter !== this.chapter || p.alt !== this.alt) {
        // A session with no chapter files (a ?fixture= session, or one whose files the store has
        // not handed over): nothing to load, so the seek is dropped rather than read files[0].
        const file = p.alt ? p.alt.file : this.files[p.chapter]?.file
        if (!file) {
          this.pending = null
          return
        }
        // A new source: the seek is issued on loadedmetadata.
        this.frameDt = 1 / 24
        this.lastLocal = NaN
        this.shownLocal = NaN
        this.lastStep = NaN
        this.chapter = p.chapter
        this.alt = p.alt
        this.loading = this.fromStart = true
        this.sentLocal = p.localT
        this.roughWin = []
        this.seenPrev = null
        this.heldFrame = null
        v.src = this.url(file)
        return
      }
      this.pending = null
      const key = this.hurry ? this.keyNear(p) : null
      this.hurry = false
      if (key !== null) this.rest = p
      this.sentLocal = key ?? p.localT
      const to = Math.max(0, this.sentLocal - (this.alt?.startLocal ?? 0))
      // WEB-42: the frame asked for is already the one on screen (a click on the lap whose first
      // frame the selection showed): no seek — a seek re-decodes from the keyframe before it,
      // ~70 ms in WebKit. Within a millisecond, so only the same target ever matches.
      // SRV-103: or so it was thought: stopped while it played, the clock stands up to one and a half pictures from the one that is drawn, now and then
      // where the next is asked for, and the step by one picture was lost. So the picture told of last has to be that one as well.
      const at = this.sentLocal - this.shownLocal, drawn = this.shownChapter === this.chapter && at > -1e-3 && at < this.frameDt + 1e-3
      if (drawn && v.paused && !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - to) < 1e-3) {
        if (this.firstFrameAim) this.frame(v.currentTime)
      } else {
        this.seekBusy = true
        this.seekIssuedAt = performance.now()
        this.seenPrev = null
        this.heldFrame = null
        v.currentTime = to
      }
    }
    if (this.wantPlay && v.paused) this.startPlay()
  }

  /** The key frame to show for `p` meanwhile; null: its own frame is as near, it is to be played from, or nobody knows where they are. */
  private keyNear(p: { chapter: number; localT: number }): number | null {
    const every = (this.session.raw as Partial<DemuxedRecording>).video?.[p.chapter]?.keyS
    if (!every || this.alt || this.wantPlay || !this.video.paused || Math.abs(p.localT - this.sentLocal) < every) return null
    const last = Math.floor(((this.table.durations[p.chapter] ?? Infinity) - 0.05) / every)
    return Math.min(Math.round(p.localT / every), last) * every + SWITCH_SEEK_INTO_FRAME_S
  }

  /** From the key frame on to the frame that was asked for. */
  private settle(): void {
    clearTimeout(this.restTimer)
    if (!this.rest) return
    this.pending ??= this.rest
    this.rest = null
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
    // WEB-49: WebKit never paints a paused seek issued before the seek it replaces was painted
    // (from that seek's `seeked`: rVFC and the picture keep the older frame, 1-2 frames off; a
    // plain page shows it). So a seek waiting behind one that just landed, paused, goes out on the
    // next animation frame (50 ms at most: a hidden page has none), the landed frame painted first.
    if (this.pending && this.video.paused && !this.loading) {
      const go = (): void => {
        cancelAnimationFrame(this.deferRaf)
        clearTimeout(this.deferTimer)
        this.hurry = true
        if (this.seekBusy) this.landed()
        this.hurry = false
      }
      this.deferRaf = requestAnimationFrame(go)
      this.deferTimer = window.setTimeout(go, 50)
      return
    }
    this.landed()
  }

  /** The seek in flight has landed: the next one goes out, or the landing is reported. */
  private landed(): void {
    this.seekBusy = false
    this.pump()
    clearTimeout(this.restTimer)
    if (this.rest && !this.seekBusy) this.restTimer = window.setTimeout(() => { this.settle(); this.pump() }, REST_MS)
    // WEB-49: the seek's frame came through rVFC before its `seeked` and was turned away by its
    // stamp (frame()): now that the seek has landed, a frame covering currentTime is the one shown.
    const held = this.heldFrame
    this.heldFrame = null
    // Only while it is still the last frame reported: an older one must not take the clock back.
    const last = held && held.mediaTime + (this.alt?.startLocal ?? 0) === this.lastLocal
    if (held && last && this.firstFrameAim && !this.seekBusy && !this.loading) this.frame(held.mediaTime, true, held.shownAt)
    // WEB-46: a paused seek's frame can be presented without rVFC ever reporting it: a callback
    // carrying an older frame (a new source's media time 0, or the last frame shown while playing)
    // runs after the seek's frame replaced it, and the callback it re-arms waits for a NEXT frame,
    // which a paused video never presents. The picture is right, but the clock and the badges keep
    // the old frame's time, and a seek whose aim the old frame did not meet never reports its
    // landing (compare's pane B, captured on a CPU throttled 4-6×). So once the wait is up, if the
    // frame last reported is not the one on screen (paused: the frame covering currentTime) or the
    // seek still waits for its frame, report the landing from currentTime; a late rVFC frame then
    // only refines the time.
    this.lookLater()
  }

  /** Whether the picture that stands is the one that was reported, once it has had its time to be. */
  private lookLater(): void {
    clearTimeout(this.seekFallback)
    if (this.seekBusy || this.loading || !this.video.paused) return
    this.seekFallback = window.setTimeout(() => {
      const v = this.video
      if (this.destroyed || this.seekBusy || this.loading || !v.paused || v.seeking || v.readyState < 2) return
      const off = v.currentTime + (this.alt?.startLocal ?? 0) - this.lastLocal
      if (!this.firstFrameAim && off > -1e-3 && off < this.frameDt + 1e-3) return
      this.seekFallbacks++
      this.frame(v.currentTime, false)
    }, SEEK_FRAME_FALLBACK_MS)
  }

  /** The end of a chapter: roll into the next one from its start, still playing. */
  private onEnded = (): void => {
    const a = this.alt
    const dur = this.table.durations[this.chapter] ?? Infinity
    if (a && a.kind === 'lap' && a.endLocal < dur - 0.05) {
      // The end of a lap file: on in the same chapter, from the original (or a newer proxy).
      if (this.stopAtT !== null && chainedT(this.table, this.chapter, a.endLocal) >= this.stopAtT) return
      this.wantPlay = true
      const pick = this.pick(this.chapter, a.endLocal)
      this.pending = { chapter: this.chapter, localT: a.endLocal, alt: pick === a ? null : pick }
      this.pump()
      return
    }
    const next = this.chapter + 1
    if (next >= this.files.length) return
    if (this.stopAtT !== null && chainedT(this.table, next, 0) >= this.stopAtT) return
    this.chapterRollT0 = performance.now()
    this.wantPlay = true
    this.pending = { chapter: next, localT: 0, alt: this.pick(next, 0) }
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
      this.seen = { total: 0, dropped: 0 } // quality() counts from rVFC from the start, never mixed
      const frameAt = frameReader()
      const cb = (_now: number, meta: FrameMeta): void => {
        if (this.destroyed) return
        if (frameAt(v, meta.mediaTime, this.frameDt) !== null) {
          this.countFrames(meta)
          this.frame(meta.mediaTime, true, meta.presentationTime)
        }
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

  /** A presented frame; `presented` false: a paused seek's landing read from `currentTime` (the
   * time asked for, not the frame's start), which must not teach the frame interval. `shownAt`:
   * rVFC's presentationTime, when the browser gives one. */
  private frame(mediaTime: number, presented = true, shownAt = Infinity): void {
    if (this.loading) return // a stale frame of the previous source
    const localT = mediaTime + (this.alt?.startLocal ?? 0)
    const aim = this.firstFrameAim
    // WEB-174: a new file shows its start until its seek lands, long enough to be told of where decoding is slow. Nobody went there: the
    // marker would jump to the chapter's start, and a pass being watched as its lighter copy came would be over.
    if (this.fromStart && aim && aim.chapter === this.chapter && localT < this.sentLocal - this.frameDt - 1e-3) return
    this.fromStart = false
    const t = chainedT(this.table, this.chapter, localT)
    const now = performance.now()
    const step = localT - this.lastLocal
    if (presented && step > 1e-4 && step < this.frameDt && Math.abs(step - this.lastStep) < 5e-4) this.frameDt = step
    this.lastStep = presented ? step : NaN
    this.lastLocal = presented ? localT : NaN
    if (presented) {
      this.shownLocal = localT
      this.shownChapter = this.chapter
    }
    // A frame is the seek's first only once it shows the target: one presented before the seek
    // lands (playback still running, the old chapter, or a frame before the target) must not stop
    // the clock. A frame starting up to one interval before the target covers it.
    const off = aim ? localT - aim.localT : NaN
    // WEB-46: nor may a frame handed to the compositor before the seek was issued (the last frame
    // of playback, its callback run late): its time can lie inside the window above.
    // WEB-49: but WebKit stamps a paused seek's own frame 5-27 ms BEFORE the currentTime write
    // that asked for it (measured in Playwright's WebKit 27.2), so the stamp alone left every such
    // seek to the 250 ms fallback. Once the seek has landed, paused, a frame covering currentTime is
    // the frame on screen whatever its stamp: it counts. One that came before `seeked` is held for it.
    const v = this.video
    const lands = presented && v.paused && !v.seeking && !this.seekBusy
    const covers = v.currentTime - mediaTime > -1e-3 && v.currentTime - mediaTime < this.frameDt + 1e-3
    const fresh = shownAt >= this.seekIssuedAt || (lands && covers)
    if (aim && presented && !fresh && v.paused) this.heldFrame = { mediaTime, shownAt }
    // WEB-197: playing on, WebKit stamps the seek's own frame before the seek too, and the next can come 0.3 s of film later: outside a
    // fixed window, so the seek never had its frame and a looped pass played on past its end. Landed, the window is what play can have covered.
    const ran = v.paused || v.seeking || this.seekBusy ? 0 : (v.playbackRate * (now - this.seekIssuedAt)) / 1000
    if (this.firstFrameT0 && aim && !this.rest && fresh && aim.chapter === this.chapter && off > -this.frameDt - 1e-3 && (!presented || off < 0.25 + ran)) {   // not told of: it is where the film stands, however far it had run on before it was stopped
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
    // never on a frame from before the clip's own seek (it may lie past the end already)
    if (this.stopAtT !== null && t >= this.stopAtT && fresh && !this.pending && !this.seekBusy && !this.video.paused) {
      this.pause()
    }
    // The end of the last chapter's media is clamped: never report a time past it.
    const end = chapterEnd(this.table, this.chapter)
    const idx = sampleIdxAt(this.session.mediaT, Math.min(t, end))
    this.lastIdx = idx
    for (const l of this.listeners) l(idx, t)
  }

  /** WEB-49: one presented frame, counted. Between two frames of uninterrupted play (no seek, no
   * new source between) the media time crossed round(step / interval) frames and the compositor
   * presented the difference of presentedFrames; the shortfall is what the eye missed. */
  private countFrames(meta: FrameMeta): void {
    const v = this.video
    if (typeof meta.presentedFrames !== 'number' || this.loading) return
    const local = meta.mediaTime + (this.alt?.startLocal ?? 0)
    const prev = this.seenPrev
    this.seenPrev = { local, presented: meta.presentedFrames }
    if (!this.seen || !prev || v.paused || v.seeking) return
    const crossed = Math.round((local - prev.local) / this.frameDt)
    const shown = meta.presentedFrames - prev.presented
    if (crossed < 1 || crossed > 600 || shown < 0) return // a jump no play makes: not counted
    this.seen.total += Math.max(crossed, shown)
    this.seen.dropped += Math.max(0, crossed - shown)
  }

  /** Frames dropped and expected since the sync was made. WEB-49: counted from rVFC where it
   * reports presentedFrames, not getVideoPlaybackQuality: WebKit's counter (Playwright's 27.2)
   * says 10-13 % dropped while rVFC sees every frame of 1× play, one video or two, and misses
   * 96 % skipped at 4×; Chrome's agrees with the rVFC count (297 vs 296 at 4×, 0 vs 0 at 1×). */
  quality(): { dropped: number; total: number } | null {
    if (this.seen) return { ...this.seen }
    const q = this.video.getVideoPlaybackQuality?.()
    return q ? { dropped: q.droppedVideoFrames, total: q.totalVideoFrames } : null
  }

  /** Dropped frames over the last 3 s of play of the original: > 10 % fires onRough once. */
  private sampleQuality = (): void => {
    const v = this.video
    if (this.roughSent || this.alt || !this.playing || v.seeking || this.loading) {
      if (!this.playing) this.roughWin = []
      return
    }
    const q = this.quality()
    if (!q) return
    const now = performance.now()
    this.roughWin.push({ at: now, total: q.total, dropped: q.dropped })
    while (this.roughWin.length > 1 && now - this.roughWin[1]!.at >= 3000) this.roughWin.shift()
    const a = this.roughWin[0]!
    if (now - a.at < 3000) return
    const total = q.total - a.total
    const dropped = q.dropped - a.dropped
    if (total > 0 && dropped / total > 0.1) {
      this.roughSent = true
      this.onRough?.(dropped, total)
    }
  }

  /** The sample index of the last presented frame (-1 before any). */
  get sampleIdx(): number {
    return this.lastIdx
  }
}
