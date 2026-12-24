// One place on a lap, for everything a page shows of it (WEB-215): the picture, the chart, the map and the g circle listen and paint; no
// component renders for it. And a lap without a video as something that plays: its own clock (LineClip) in place of the film's.

import type { Clip, Stretch } from './clipSync'
import { ONCE_RATE } from './clipSync'
import { atFraction, fractionAt } from './maths'

export interface Cursor { /** 0..1 of the lap. */ readonly at: number; set(f: number): void; /** Gives the way to stop. */ on(fn: (f: number) => void): () => void }
export function cursorOf(): Cursor {
  const all = new Set<(f: number) => void>()
  let at = 0
  return {
    get at() { return at },
    set(f) { at = Math.min(1, Math.max(0, f)); for (const fn of all) fn(at) },
    on(fn) { all.add(fn); return () => void all.delete(fn) },
  }
}

export class LineClip implements Clip {
  private s = 0
  private raf = 0
  private last = 0
  private until: number | null = null
  private part: Stretch | null = null
  rate = 1
  constructor(private readonly t: readonly number[], private readonly moved: (f: number) => void, private readonly told: (playing: boolean) => void) {}
  private get end(): number { return this.t[this.t.length - 1]! }
  get playing(): boolean { return this.raf !== 0 }
  seek(f: number): void { this.until = null; this.s = atFraction(this.t, f) }
  toggle(): void {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; return this.told(false) }
    if (this.s >= this.end - 0.001) this.s = this.part ? atFraction(this.t, this.part[0]) : 0
    this.last = performance.now()
    this.told(true)
    this.raf = requestAnimationFrame(this.step)
  }
  once(from: number, to: number): void { this.seek(from); this.until = to; if (!this.raf) this.toggle() }
  get stretch(): Stretch | null { return this.part }
  set stretch(p: Stretch | null) { this.part = p; if (p) this.seek(p[0]) }
  close(): void { cancelAnimationFrame(this.raf); this.raf = 0 }
  private readonly step = (now: number): void => {
    this.s = Math.min(this.end, this.s + (Math.min(100, now - this.last) / 1000) * (this.until === null ? this.rate : ONCE_RATE))
    this.last = now
    const f = fractionAt(this.t, this.s), done = this.until !== null && f >= this.until
    this.moved(f)
    if (this.part && !done && f >= this.part[1]) this.s = atFraction(this.t, this.part[0])
    else if (done || f >= 1) { this.until = null; this.raf = 0; return this.told(false) }
    this.raf = requestAnimationFrame(this.step)
  }
}

/** "2 d", "3 w": how long ago; the date itself is its title. */
export function ago(ms: number, now = Date.now()): string {
  const m = Math.max(0, now - ms) / 60_000
  return m < 1 ? 'now' : m < 60 ? `${Math.floor(m)} min` : m < 1440 ? `${Math.floor(m / 60)} h` : m < 10_080 ? `${Math.floor(m / 1440)} d` : m < 525_600 ? `${Math.floor(m / 10_080)} w` : `${Math.floor(m / 525_600)} y`
}
