// Two clips locked to the same place on the track (WEB-105), as the comparison video is (export/comparePlan.ts):
// not to the clock. Clip A, the page's lap, plays in real time; a place on its lap is the same fraction of the
// other's (the pairing the Δ has), and that is a time in clip B. B is steered there by its playback rate:
//
//   rate(B) = rate(A) × how fast B's lap runs through this place, relative to A's  (the feed-forward)
//             + the error left / TAU_S                                              (the correction)
//
// The error is measured, never assumed: requestVideoFrameCallback says which frame of each is on the screen
// and since when. That is told up to a refresh late, now more and now less, and a rate that shook with it lost
// frames: 32 in 40 s of two laps alike, where one that glides loses 5, however often it is set (WEB-141). So each
// video has a clock here that runs on at its rate, and a frame told of moves it by a tenth of what it is off. A gap no rate closes soon (a stalled decoder, a hidden tab, the start) is closed by a seek.
// Paused, both are sought to the middle of the frame A shows, so at rest the lock is exact.
//
// `lock` 'moment' (WEB-206): both leave one place, the stretch's start, at once and run at one rate; the quicker pulls away.
// B then belongs where its own clock is as long after that place as A's is, and it waits at its lap's end if it is there first.

import { type Film, tells } from '../video/seam'
import { frameReader } from '../video/shownFrame'
import { ClipSync, FPS, ONCE_RATE, type Clip, type Stretch } from './clipSync'
import { atFraction, fractionAt } from './maths'

const TAU_S = 0.2           // the error left after this long is a third
const LEAD_S = 0.04         // a new rate is heard by the decoder about this much later
const SEEK_S = 0.2          // an error (at real time) past this is sought, not steered
const SEEK_AGAIN_MS = 600   // a seek takes a while to show; not another meanwhile
const RATE_MIN = 0.0625, RATE_MAX = 4   // Chrome's floor; a ceiling that decodes
const HEARD = 0.1           // how much of what a clock is off by one frame puts right; more in slow motion, where they are few and told of as well
export const EVEN_MAX = 2   // times A's speed: past it, A is slowed if that was asked for
const SHORT_S = 12, SEEN_S = 0.3   // a stretch no longer than that is waited for whole, where the line is slow; so long the line is looked at
const DRY_MS = 120         // a film without its next picture for longer stands, and the other with it: a seek inside what is there takes less
const FIRST_S = 1.5, MORE_S = 4   // seconds they are to play for before both start, also from another place, and before they go on where the line did not keep up
const LOST_S = 0.04         // off by more (at real time), it has jumped or stood still: the frame is believed at once

/** A video's clock: it was at `t` (s) as the page's was at `at` (ms). `frame`: when the one last on the screen begins; `n`: how many were told of. */
interface Seen { t: number; at: number; frame: number; n: number }
/** The clock at `now`, having run at `rate` since. */
const on = (c: Seen, now: number, rate: number): Seen => ({ ...c, t: c.t + ((now - c.at) / 1000) * rate, at: now })
/** The clock, now that the frame `s` was told of. */
const heard = (c: Seen | null, s: Seen, rate: number): Seen => {
  if (!c) return s
  // The first is the one it stood on, and says little: the second is believed, then their mean, until that is a tenth.
  const p = on(c, s.at, rate), off = s.t - p.t, by = Math.max(HEARD, HEARD / Math.max(rate, HEARD), 1 / c.n)
  return Math.abs(off) > LOST_S * Math.max(rate, 0.5) ? s : { ...s, t: p.t + by * off, n: c.n + 1 }
}
/** So many seconds from where the film is are there. Of two files read as one that is not known, nor needed: they are on the disk. */
function ahead(v: Film): number {
  const { buffered: b, currentTime: t } = v as HTMLVideoElement
  if (!b) return Infinity
  for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.1 && b.end(i) > t) return b.end(i) - t
  return 0
}
/** SRV-92: the film has `s` seconds more at hand, or as much as the browser means to fetch. */
/** One that is over waits for nothing. */
const stocked = (v: Film, s: number): boolean => v.ended || (!v.seeking && v.readyState >= 3 && ((v as HTMLVideoElement).networkState !== 2 || ahead(v) >= s))
const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
/** What a video runs at now. */
const rateOf = (v: Film): number => (v.paused ? 0 : v.playbackRate)

/** How fast lap B's clock runs through the place `f` for A's. */
export function paceRatio(ta: readonly number[], tb: readonly number[], f: number): number {
  const h = 0.5 / (ta.length - 1), lo = Math.max(0, f - h), hi = Math.min(1, f + h)
  const da = atFraction(ta, hi) - atFraction(ta, lo), db = atFraction(tb, hi) - atFraction(tb, lo)
  return da > 0 ? db / da : 1
}

/** Another film on the stage that goes by these two (compare/Grid.tsx): whether it stands ready where they are, and to play with them. */
export interface Beside { ready(): boolean; go(): void }
const WAIT_MS = 4000        // for those, at a start: one that cannot come does not hold up the rest
/** All of them are ready, or have been waited for; at once where they are already. */
export async function besideReady(all: ReadonlySet<Beside>, on: () => boolean): Promise<void> {
  for (const end = performance.now() + WAIT_MS; on() && [...all].some((x) => !x.ready()) && performance.now() < end;) await new Promise((ok) => setTimeout(ok, 8))
}

export class PairSync implements Clip {
  /** They start together with the two (WEB-292): a film that joins late is still catching up in the first second, where a comparison is looked at most. */
  beside: ReadonlySet<Beside> = new Set()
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
  private how: 'place' | 'moment' = 'place'
  /** At the end of the stretch: back to its start (true), or stop there (WEB-206). */
  loops = true
  /** Where B would have to run at more than twice the speed, A is slowed instead (WEB-255): both pictures stay smooth, and A's is then not
   *  in real time, which whoever shows a clock says. */
  private evenly = false
  /** Where on the lap both are, or are on their way to. */
  place = 0
  /** The browser would not let them play: a phone that saves its battery, and no press (WEB-234). */
  refused: () => void = () => {}
  private pressed = false
  private sought = 0
  private starting = 0
  /** One of them stands at the end of its file, whose next is not ready (video/seam.ts), or for want of the line (`dry`): the other stands with it. */
  private waits = false
  private looks = false
  constructor(private readonly va: Film, private readonly vb: Film, private readonly ta: readonly number[],
    private readonly tb: readonly number[], private readonly fps = FPS, private readonly moved: (f: number) => void = () => {},
    shown: (clip: 0 | 1, f: number) => void = () => {}, fpsB = FPS, keys: readonly [number?, number?] = []) {
    this.ca = new ClipSync(va, ta, (f) => {
      this.place = f
      moved(f)
      if (this.until !== null && f >= this.until) va.pause()
      else if (this.part && f >= this.part[1]) {
        if (!this.loops) return va.pause()
        // Back to the start of the stretch, both: playing on, or from the clip's end, where A has stopped by itself.
        this.go(this.part[0])
        if (va.paused) void this.start()
      }
    }, (f) => shown(0, f), fps, keys[0])
    this.cb = new ClipSync(vb, tb, () => {}, (f) => shown(1, f), fpsB, keys[1])
    this.watch(va, fps, (s) => { this.a = va.seeking ? null : heard(this.a, s, rateOf(va)); this.steer() })
    this.watch(vb, fpsB, (s) => { this.b = vb.seeking ? null : heard(this.b, s, rateOf(vb)); this.steer() })
    // Paused from anywhere (the end, a media key): the other with it, then both on one place.
    va.addEventListener('pause', () => { if (va.paused) { this.left(); this.rest() } }, { signal: this.off.signal })
    for (const [v, other] of [[va, vb], [vb, va]] as const) {
      v.addEventListener('waiting', () => void this.dry(), { signal: this.off.signal })
      v.addEventListener('hold', () => { this.waits = true; other.playbackRate = 0 }, { signal: this.off.signal })
      v.addEventListener('go', () => {
        this.waits = false
        this.a = this.b = null
        va.playbackRate = this.base(this.place)
        vb.playbackRate = this.follow(this.place).rate
      }, { signal: this.off.signal })
    }
  }

  /** Of each film the seconds from where it is to the end of the stretch. */
  private rest_(): [number, number] {
    const to = this.part?.[1] ?? 1, left = (v: Film, end: number) => Math.max(0, Math.min(end, v.duration - 0.1) - v.currentTime)
    return [left(this.va, atFraction(this.ta, to)), left(this.vb, this.how === 'place' ? atFraction(this.tb, to) : Infinity)]
  }
  /** Enough of each, from where it is, to play for `s` seconds at this speed, but no further than the stretch goes: at half of it half as much. */
  private both(s: number): boolean {
    const [a, b] = this.rest_(), n = s * Math.min(1, this.speed)
    return stocked(this.va, Math.min(n, a)) && stocked(this.vb, Math.min(n, b))
  }
  /** How much of what both wait for has come, 0 to 1. */
  come = 0
  /** SRV-102: whether both play on from here without standing again. How fast the line brings each is seen while they wait (`had`: what there was `s` seconds ago): a corner begins when the rest of it comes in time, and not before,
   *  for one that ran a second and stood again was worse than one that waited; of more than a corner four seconds are waited for at the most. On a quick line that is at once: four of each were waited for before every corner. */
  private lasts(had: readonly [number, number], s: number): boolean {
    const v = Math.min(1, this.speed), rest = this.rest_(), all = [this.va, this.vb].map((x, i) => {
      const is = ahead(x), short = rest[i]! <= SHORT_S, most = short ? rest[i]! : Math.min(rest[i]!, MORE_S * v), comes = s > SEEN_S ? Math.max(0, is - had[i]!) / s : 0
      const need = Math.min(most, Math.max(FIRST_S * v, most * (1 - (0.9 * comes) / v)))
      return [stocked(x, need) && (s > SEEN_S || is >= most || x.ended || (x as HTMLVideoElement).networkState !== 2), need > 0 && !x.ended ? is / need : 1] as const
    })
    this.come = Math.min(1, ...all.map(([, part]) => part))
    return all.every(([ok]) => ok)
  }
  /** SRV-92: the line is slower than the two films. One ran on alone, the other was sent after it again and again, each time to where nothing was yet. Both stand on one
   *  place until each has enough, then go on. */
  private async dry(): Promise<void> {
    const { va, vb } = this, stands = () => !va.paused && !this.starting && !this.off.signal.aborted
    if (this.looks) return
    this.looks = true
      await nap(DRY_MS)
    this.looks = false
    // Either: the second of the two to say so was not heard, and one ran on alone.
    if (!stands() || this.waits || [va, vb].every((x) => x.ended || (x.readyState >= 3 && !x.seeking))) return
    this.waits = true
    va.playbackRate = vb.playbackRate = 0
    this.a = this.b = null
    const f = this.other(fractionAt(this.ta, va.currentTime))
    if (Math.abs(atFraction(this.tb, f) - vb.currentTime) > LOST_S) this.cb.seek(f)
    // From when both pictures are there: till then nothing is known of the line.
    let from = 0, had: [number, number] = [0, 0], to = this.sought
    this.come = 0
    while (this.waits && stands()) {
      // Sent elsewhere meanwhile: looked at anew from there.
      if (to !== this.sought) { to = this.sought; from = this.come = 0 }
      if (!from && [va, vb].every((x) => x.ended || (!x.seeking && x.readyState >= 2))) { from = performance.now(); had = [ahead(va), ahead(vb)] }
      if (from && this.lasts(had, (performance.now() - from) / 1000)) break
      await nap(50)
    }
    if (!this.waits) return
    this.waits = false
    va.playbackRate = this.base(this.place)
    vb.playbackRate = this.follow(this.place).rate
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
    this.a = this.b = null
    this.sought = performance.now()
    this.ca.seek(f)
    this.cb.seek(this.other(f))
    // It waits, paused, at the end of its lap when the two are locked by the moment.
    if (this.vb.paused && !this.va.paused && !this.starting) void this.vb.play().catch(() => {})
  }
  get even(): boolean { return this.evenly }
  set even(on: boolean) {
    if (on === this.evenly) return
    this.evenly = on
    this.pace(this.speed)
  }
  /** A's rate at the place `f`. */
  private base(f: number): number {
    return this.evenly && this.how === 'place' ? this.speed * Math.min(1, EVEN_MAX / this.ratio(f)) : this.speed
  }
  get lock(): 'place' | 'moment' {
    return this.how
  }
  set lock(l: 'place' | 'moment') {
    if (l === this.how) return
    this.how = l
    this.seek(this.place)
  }
  /** No seek is on its way in either. */
  get settled(): boolean {
    return this.ca.settled && this.cb.settled
  }
  /** Where B is on its lap when A is at `f`. */
  private other(f: number): number {
    return this.how === 'place' ? f : fractionAt(this.tb, this.follow(f).t)
  }
  toggle(): void {
    if (this.playing) {
      this.starting = 0
      this.va.pause()
    } else {
      this.press()
      void this.start()
    }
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
  /** The stretch without a seek to its start: a loop switched on or off where it plays. */
  keep(s: Stretch | null): void {
    this.part = s
  }
  private left(): void {
    if (this.until === null) return
    this.until = null
    this.pace(this.picked)
  }
  private pace(r: number): void {
    this.speed = r
    if (this.waits) return
    if (this.a) this.a = on(this.a, performance.now(), rateOf(this.va))
    this.va.playbackRate = this.base(this.place)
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
    this.waits = false
    this.off.abort()
    this.ca.close()
    this.cb.close()
  }

  /** Safari on a phone that saves its battery lets a video play from the press itself on, and by the time both are ready the press is over. */
  private press(): void {
    if (this.pressed || !('GestureEvent' in globalThis) || !navigator.userActivation?.isActive) return
    this.pressed = true
    for (const v of [this.va, this.vb]) { void v.play().catch(() => {}); v.pause() }
  }
  /** Both on their first frame, then both at once. */
  private async start(): Promise<void> {
    const mine = (this.starting = performance.now())
    // From the end: the lap, or the stretch, again.
    const [from, to] = (this.until === null && this.part) || [0, 1], again = this.place >= to - 5e-4
    if (again) this.moved(from)
    this.go(again ? from : this.place)
    await Promise.all([this.ready(this.va, this.ca), this.ready(this.vb, this.cb)])
    for (const end = mine + WAIT_MS; this.starting === mine && !this.both(FIRST_S) && performance.now() < end;) await nap(8)
    await besideReady(this.beside, () => this.starting === mine)
    if (this.starting !== mine) return
    this.waits = false
    this.va.playbackRate = this.base(this.place)
    this.vb.playbackRate = this.follow(this.place).rate
    const all = Promise.all([this.va, this.vb].map((v) => v.play().catch((e: DOMException) => { if (e.name === 'NotAllowedError' && v === this.va) { this.starting = 0; this.refused() } })))
    for (const x of this.beside) x.go()
    await all
    if (this.starting === mine) this.starting = 0
  }
  /** There, not only at rest: from the clip's end the seek back waits for the one before it, and a video told to play
   *  while it still stands at its end starts at 0, which is not where a stretch starts (WEB-125). */
  private ready(v: Film, c: ClipSync): Promise<void> {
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
    const f = this.place >= 1 || !this.a ? this.place : fractionAt(this.ta, (Math.round(this.a.frame * this.fps) + 0.5) / this.fps)
    this.seek(f)
    this.moved(f)
  }

  private watch(v: Film, fps: number, seen: (s: Seen) => void): void {
    const gone = this.off.signal
    if (tells(v)) {
      const frameAt = frameReader()
      const next = (now: number, m: VideoFrameCallbackMetadata) => {
        if (gone.aborted) return
        const t = frameAt(v, m.mediaTime, 1 / fps)
        // Of a streamed video Safari tells it by another clock, days off: B was sent to its end and stayed there (WEB-234).
        const due = m.expectedDisplayTime, at = Math.abs(due - now) < 250 ? due : now
        if (t !== null) seen({ t, at, frame: t, n: 1 })
        v.requestVideoFrameCallback(next)
      }
      v.requestVideoFrameCallback(next)
    } else {
      const next = (now: number) => {
        if (gone.aborted) return
        const t = v.currentTime
        seen({ t, at: now, frame: t, n: 1 })
        requestAnimationFrame(next)
      }
      requestAnimationFrame(next)
    }
  }
  /** Where B belongs when A's lap is at `f`, and the rate that keeps it there. */
  private follow(f: number): { t: number; rate: number } {
    if (this.how === 'moment') {
      const from = this.part?.[0] ?? 0
      return { t: atFraction(this.tb, from) + atFraction(this.ta, f) - atFraction(this.ta, from), rate: this.speed }
    }
    return { t: atFraction(this.tb, f), rate: this.base(f) * this.ratio(f) }
  }
  private ratio(f: number): number { return paceRatio(this.ta, this.tb, f) }
  private steer(): void {
    const { a, b, va, vb } = this
    if (this.waits || !a || !b || va.paused || vb.seeking || va.seeking) return
    const now = performance.now()
    const ta = on(a, now, va.playbackRate).t, b1 = on(b, now, rateOf(vb))
    const want = this.follow(fractionAt(this.ta, ta)).t, ahead = this.follow(fractionAt(this.ta, ta + LEAD_S * va.playbackRate)).rate
    if (this.how === 'moment' && want >= this.tb[this.tb.length - 1]!) return vb.pause()
    if (this.evenly) {
      const to = this.base(fractionAt(this.ta, ta))
      if (Math.abs(to - va.playbackRate) > 0.01 * this.speed) { this.a = on(a, now, va.playbackRate); va.playbackRate = to }
    }
    const err = want - b1.t
    if (Math.abs(err) > SEEK_S * Math.max(this.speed, 0.5)) {
      if (now - this.sought < SEEK_AGAIN_MS) return
      this.sought = now
      this.b = null
      this.cb.seek(this.other(fractionAt(this.ta, ta)))
      if (vb.paused && !vb.ended) void vb.play().catch(() => {})
      return
    }
    const rate = Math.min(RATE_MAX, Math.max(RATE_MIN, ahead * 0.5, Math.min(ahead * 2, ahead + err / TAU_S)))
    if (Math.abs(rate - vb.playbackRate) <= 0.01 * this.speed) return
    this.b = b1
    vb.playbackRate = rate
  }
}
