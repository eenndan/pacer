// The comparison's engine over <video> elements (WEB-206): two are steered by social/pairSync.ts, one by clipSync.ts, and with
// no video at all a clock runs over lap A's own times, so that the map and the charts can still be played.
import { ClipSync, FPS, ONCE_RATE, type Clip, type Stretch } from '../social/clipSync'
import { atFraction, fractionAt } from '../social/maths'
import { type Beside, besideReady, PairSync } from '../social/pairSync'
import { type Film, SeamFilm } from '../video/seam'
import { applyLook } from './cssCompositor'
import type { CompareClip, CompareEngine, Lock, Look } from './types'

export interface EngineEvents {
  /** Playing has moved the cursor (0..1 of the reference), or a step has. */
  moved(f: number): void
  /** A place was asked for; its picture may still be on its way. */
  aimed(f: number): void
  /** The picture now on the screen is that of the place `f` of clip 0 or 1. */
  shown(clip: 0 | 1, f: number): void
  playing(on: boolean): void
}
export interface EngineParts { stage: HTMLElement; a: CompareClip | null; b: CompareClip | null; va: Film | null; vb: Film | null; /** Lap A's and lap B's seconds at each sample. */ ta: readonly number[]; tb: readonly number[] }

type Inner = Clip & { rate: number; loops: boolean; settled: boolean; keep(s: Stretch | null): void; close(): void }

/** A lap with no video, by its own clock. */
class Clock implements Inner {
  private s = 0
  private raf = 0
  private last = 0
  private part: Stretch | null = null
  private until: number | null = null
  private speed = 1
  private now = 1
  loops = true
  readonly settled = true
  constructor(private readonly t: readonly number[], private readonly moved: (f: number) => void, private readonly playingIs: (on: boolean) => void) {}
  get playing(): boolean { return this.raf !== 0 }
  get place(): number { return fractionAt(this.t, this.s) }
  set rate(r: number) { this.until = null; this.speed = this.now = r }
  get stretch(): Stretch | null { return this.part }
  set stretch(s: Stretch | null) { this.part = s; if (s) this.seek(s[0]) }
  keep(s: Stretch | null): void { this.part = s }
  seek(f: number): void { this.until = null; this.now = this.speed; this.s = atFraction(this.t, f) }
  once(from: number, to: number): void {
    this.seek(from)
    this.until = to
    this.now = ONCE_RATE
    if (!this.playing) this.go()
  }
  toggle(): void {
    if (this.playing) return this.close()
    const [from, to] = this.part ?? [0, 1]
    if (this.place >= to - 5e-4) this.seek(from)
    this.go()
  }
  private go(): void {
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
    this.playingIs(true)
  }
  close(): void {
    if (!this.raf) return
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.playingIs(false)
  }
  private readonly tick = (now: number): void => {
    this.s += (Math.min(250, Math.max(0, now - this.last)) / 1000) * this.now
    this.last = now
    this.raf = requestAnimationFrame(this.tick)
    const f = this.place, end = this.until ?? this.part?.[1] ?? 1
    if (f < end) return this.moved(f)
    if (this.until === null && this.part && this.loops) this.seek(this.part[0])
    else { this.s = atFraction(this.t, end); this.moved(this.place) /* where it stops, before it says that it did */; this.close(); this.until = null; this.now = this.speed }
    this.moved(this.place)
  }
}

export class ElementEngine implements CompareEngine {
  readonly kind = 'elements'
  place = 0
  /** The film itself came to `place`, playing; false: it was sent there. */
  ran = false
  private readonly inner: Inner
  readonly pair: PairSync | null = null
  private readonly off = new AbortController()
  /** The other films on the stage (Grid.tsx): all start together. */
  readonly beside = new Set<Beside>()
  /** They are being waited for, by the start with this number; with two of its own, the pair does it. */
  private starting = 0
  private starts = 0
  private speed = 1
  private how: Lock = 'place'
  private heard: 'off' | 'a' | 'b' = 'off'

  constructor(readonly p: EngineParts, private readonly on: EngineEvents) {
    const { a, b, va, vb } = p, moved = (f: number) => { this.place = f; this.ran = this.inner.playing; on.moved(f) }
    for (const v of [va, vb]) if (v) v.muted = true   // the attribute alone does not mute a <video> a script made
    if (a && b && va && vb) this.inner = this.pair = new PairSync(va, vb, a.t, b.t, a.fps, moved, on.shown, b.fps, [a.keyS, b.keyS])
    else if ((a && va) || (b && vb)) {
      const which = a && va ? 0 : 1, c = (which ? b : a)!, v = (which ? vb : va)!
      this.inner = new ClipSync(v, c.t, moved, (f) => { on.shown(0, f); on.shown(1, f) }, c.fps, c.keyS)
    } else this.inner = new Clock(p.ta, (f) => { moved(f); this.both(f) }, on.playing)
    if (this.pair) { this.pair.beside = this.beside; this.pair.refused = () => on.playing(false) }
    const lead = va && a ? va : vb && b ? vb : null
    for (const [e, is] of [['play', true], ['pause', false]] as const) lead?.addEventListener(e, () => { if (is) this.byHand = false; on.playing(is) }, { signal: this.off.signal })
  }
  /** Where the leading film is at this moment, between two frames as well: what more laps on the stage go by (Grid.tsx, WEB-271). */
  get lead(): { on: boolean; f: number; t: readonly number[]; rate: number } {
    const { a, b, va, vb, ta } = this.p, v = a && va ? va : b && vb ? vb : null, t = v ? (v === va ? a : b)!.t : ta
    return { on: v ? !v.paused : this.inner.playing, f: v && !v.paused && !v.seeking ? fractionAt(t, v.currentTime) : this.place, t, rate: v && !v.paused ? v.playbackRate : this.speed }
  }
  private both(f: number): void { this.on.shown(0, f); this.on.shown(1, f) }

  get playing(): boolean { return this.inner.playing || this.starting > 0 || this.standing }
  // ---- the finish (SRV-104.33): it stands at the line for a moment and then goes round, and counts as playing meanwhile, for whoever stops it, sends it elsewhere or asks ----
  private stood: ReturnType<typeof setTimeout> | undefined
  /** The last stop was somebody's, and not the end of the film. */
  byHand = false
  get standing(): boolean { return this.stood !== undefined }
  /** The film itself is at its end: the last picture told of may be of a while before. */
  get over(): boolean { const { a, va, vb } = this.p; return this.place >= 1 || !!(va && a ? va : vb)?.ended }
  stand(ms: number): void {
    this.unstand()
    this.stood = setTimeout(() => { if (document.hidden) return this.stand(500); this.unstand(); this.toggle() }, ms)
  }
  private unstand(): boolean { const was = this.standing; clearTimeout(this.stood); this.stood = undefined; return was }
  seek(f: number): void {
    const goesOn = this.unstand()
    this.place = f
    this.ran = false
    this.on.aimed(f)
    this.inner.seek(f)
    if (this.inner instanceof Clock) this.both(f)
    if (goesOn) this.toggle()
  }
  toggle(): void {
    this.byHand = this.playing
    if (this.unstand()) return this.on.playing(false)
    if (this.starting) { this.starting = 0; return this.on.playing(false) }
    // On its way to playing it counts as playing: a second press of a button that still said "Play" called the start off (SRV-74). No event says so.
    if (this.pair && this.p.va!.paused) { this.inner.toggle(); return this.on.playing(this.inner.playing) }
    if (this.pair || this.inner.playing || [...this.beside].every((x) => x.ready())) {
      this.inner.toggle()
      if (!this.pair && this.inner.playing) for (const x of this.beside) x.go()
      return
    }
    const mine = (this.starting = ++this.starts)
    this.on.playing(true)
    void besideReady(this.beside, () => this.starting === mine).then(() => {
      if (this.starting !== mine) return
      this.starting = 0
      this.inner.toggle()
      for (const x of this.beside) x.go()
    })
  }
  once(from: number, to: number): void { this.unstand(); this.place = from; this.inner.once(from, to) }
  get stretch(): Stretch | null { return this.inner.stretch }
  set stretch(s: Stretch | null) {
    this.inner.stretch = s
    if (s) { this.place = s[0]; this.on.aimed(s[0]) }
  }
  keep(s: Stretch | null): void { this.inner.keep(s) }
  set loops(on: boolean) { this.inner.loops = on }
  get rate(): number { return this.speed }
  set rate(r: number) { this.speed = r; this.inner.rate = r }
  get lock(): Lock { return this.how }
  set lock(l: Lock) { this.how = l; if (this.pair) this.pair.lock = l }
  get sound(): 'off' | 'a' | 'b' { return this.heard }
  set sound(s: 'off' | 'a' | 'b') {
    this.heard = s
    if (this.p.va) this.p.va.muted = s !== 'a'
    if (this.p.vb) this.p.vb.muted = s !== 'b'
  }
  /** One frame of the leading clip. */
  step(n: number): void {
    if (this.standing) this.toggle()
    this.byHand = true
    if (this.pair) return this.pair.step(n)
    if (this.playing) this.toggle()
    const c = this.p.a && this.p.va ? this.p.a : this.p.b && this.p.vb ? this.p.b : null, t = c?.t ?? this.p.ta, fps = c?.fps ?? FPS
    const k = Math.floor(atFraction(t, this.place) * fps + 1e-3), f = fractionAt(t, Math.max(0, k + n + 0.5) / fps)
    this.seek(f)
    this.on.moved(f)
  }
  /** Slow both where the second would have to run at more than twice the speed (WEB-255). */
  set even(on: boolean) { if (this.pair) this.pair.even = on }
  async still(which: 0 | 1): Promise<ImageBitmap | null> {
    await this.settled()
    const f = which ? this.p.vb : this.p.va, v = f instanceof SeamFilm ? f.shown : (f as HTMLVideoElement | null)
    return v && v.readyState >= 2 && v.videoWidth ? createImageBitmap(v) : null
  }
  look(l: Look): void { applyLook(this.p.stage, l) }
  async settled(): Promise<void> {
    while (!this.off.signal.aborted && !this.inner.settled) await new Promise((ok) => setTimeout(ok, 8))
  }
  close(): void {
    this.unstand()
    this.starting = 0
    this.off.abort()
    this.inner.close()
  }
}
