// The demo's stand-in for VideoSync (WEB-22): the same surface the VideoPanel drives — playLap,
// showLap, toggle, seek, onFrame, playing, lapN, destroy — on a clock with no video behind it.
// Time is the session's media clock, advanced by requestAnimationFrame at 1x while playing, so
// the marker, the chart, Space and a lap click behave exactly as they do over a real file.

import type { Lap, Session } from '../contracts'
import { mark } from '../perf'
import type { FrameListener } from '../video/videoSync'
import { sampleIdxAt } from '../video/mediaClock'

/** VideoSync's LAP_SEEK_NUDGE_S, copied so this chunk does not pull the <video> code in. */
const LAP_SEEK_NUDGE_S = 0.01

export class VirtualClockSync {
  lapN: number | null = null
  private t: number
  private run = false
  private raf = 0
  private last = 0
  private firstFrameDue = false
  stopAtT: number | null = null   // WEB-96: a played clip's end, as VideoSync's
  onDrive: ((play: boolean) => void) | null = null   // WEB-113, as VideoSync's
  rate = 1
  private listeners: FrameListener[] = []
  private readonly end: number

  constructor(private readonly session: Session) {
    const m = session.mediaT
    this.t = m[0] ?? 0
    this.end = m[m.length - 1] ?? 0
  }

  get playing(): boolean {
    return this.run
  }

  get currentT(): number {
    return this.t
  }
  get aimT(): number {
    return this.t
  }

  seek(t: number): void {
    this.stopAtT = null
    this.t = Math.min(Math.max(t, this.session.mediaT[0] ?? 0), this.end)
    this.emit()
    this.onDrive?.(false)
  }

  showLap(lap: Lap, at = lap.startMediaT + LAP_SEEK_NUDGE_S): void {
    this.lapN = lap.n
    this.pause()
    this.seek(at)
  }

  playLap(lap: Lap, clip?: [number, number]): void {
    this.showLap(lap, clip?.[0])
    this.firstFrameDue = true
    this.play()
    this.stopAtT = clip?.[1] ?? null
  }

  play(): void {
    this.stopAtT = null
    this.start()
    this.onDrive?.(true)
  }

  private start(): void {
    if (this.run) return
    if (this.t >= this.end) this.t = this.session.mediaT[0] ?? 0
    this.run = true
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
    this.onPlayState?.(true)
  }

  pause(): void {
    this.stopAtT = null
    if (!this.run) return
    this.run = false
    cancelAnimationFrame(this.raf)
    this.onPlayState?.(false)
  }

  toggle(): void {
    if (this.run) this.pause()
    else this.play()
  }

  /** Play/pause changes, for the panel's button. */
  onPlayState: ((playing: boolean) => void) | null = null

  onFrame(cb: FrameListener): () => void {
    this.listeners.push(cb)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
  }

  destroy(): void {
    this.pause()
    this.listeners = []
    this.onPlayState = null
  }

  private tick = (now: number): void => {
    if (!this.run) return
    // A background tab's long gap is not driving time: cap a step at a quarter second.
    this.t += this.rate * Math.min(now - this.last, 250) / 1000
    this.last = now
    const end = Math.min(this.stopAtT ?? Infinity, this.end)
    if (this.t >= end) {
      this.t = end
      this.emit()
      this.pause()
      return
    }
    this.emit()
    if (this.firstFrameDue) {
      this.firstFrameDue = false
      mark('first-frame')
    }
    this.raf = requestAnimationFrame(this.tick)
  }

  private emit(): void {
    const idx = sampleIdxAt(this.session.mediaT, this.t)
    for (const l of this.listeners) l(idx, this.t)
  }
}
