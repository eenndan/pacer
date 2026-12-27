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
/** `fn` at each step while `el` is in sight or `read` in it has the focus, once as it comes back, and once as the cursor comes to rest: on a page scrolled away from its film each step
 *  still laid out and drew the clock, the charts and the map, thirty times a second (SRV-96). Until the browser has said where `el` is, it is taken to be in sight. */
export function onSeen(cursor: Cursor, el: Element, fn: (f: number) => void, read: Element | null = null): () => void {
  let seen = true, late = false, rest: ReturnType<typeof setTimeout> | undefined
  const now = (): void => { late = false; fn(cursor.at) }
  const step = (): void => {
    clearTimeout(rest)
    if (seen || (read && read === document.activeElement)) return now()
    late = true
    rest = setTimeout(now, 300)   // what a screen reader is told of it is right there too
  }
  const io = new IntersectionObserver((es) => { seen = es[es.length - 1]!.isIntersecting; if (seen && late) step() }, { rootMargin: '200px' }), off = cursor.on(step)
  io.observe(el)
  return () => { off(); io.disconnect(); clearTimeout(rest) }
}
/** What an element says, by its own text node: a new node at each frame made the browser ask every `:has()` of the page again. */
export function write(el: Element | null, text: string): void {
  const n = el?.firstChild
  if (n instanceof Text) { if (n.data !== text) n.data = text } else if (el) el.textContent = text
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
