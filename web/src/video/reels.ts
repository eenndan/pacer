// A sample lap's video while it is being drawn (WEB-226). Its address is a name, `reel:<lap>`; `useFilm` makes of it an address for one
// <video>, which plays the pieces as they come (Media Source Extensions) and any time later. Any other address is passed on as it is.
// The pieces come from world/clip.worker.ts, through social/sampleClip.ts, some ten times as fast as they play; a <video> sent to a place
// that is not there yet has that place drawn next.
// An iPhone has the managed kind alone (WEB-234). It opens only in a <video> with `disableRemotePlayback`, set before its `src`; and it may
// throw away what it was given when memory is short: a <video> that comes to such a hole is given all of it again.

import type { RefObject } from 'preact'
import { useEffect, useMemo } from 'preact/hooks'

const TYPE = 'video/mp4; codecs="avc1.640028"'
type Source = typeof MediaSource
const Way = (): Source | undefined => (typeof MediaSource !== 'undefined' ? MediaSource : (globalThis as { ManagedMediaSource?: Source }).ManagedMediaSource)
export const canStream = (): boolean => !!Way()?.isTypeSupported(TYPE)

/** What the browser has thrown away of it since it was last given; whether it is to be given again. */
interface Held { lost: boolean; again: boolean }
/** `hole`: the <video> has come to a place that is not there; true if it had been, and is on its way again. */
interface Open { url: string; hole: () => boolean; close: () => void }

export class Reel {
  /** As they came: each a stretch of the video that can be read by itself or after the one before it. */
  private parts: Uint8Array<ArrayBuffer>[] = []
  private whole: Blob | null = null
  private all: Blob | null = null
  private state: 'making' | 'made' | 'failed' = 'making'
  private waiting: (() => void)[] = []
  private eyes = 0
  constructor(readonly durationS: number, private readonly ask: { watched(on: boolean): void; aim(s: number, plays: boolean): void }) {}
  add(part: Uint8Array<ArrayBuffer>): void { this.parts.push(part); this.wake() }
  /** `all`: the same in the lap's order. The pieces are in the order they were asked for, which a file's reader can lose its way in (WEB-271). */
  end(ok: boolean, all: Blob | null = null): void {
    this.state = ok ? 'made' : 'failed'
    this.all = all
    this.whole = new Blob(this.parts)   // the browser may keep it on the disk
    this.parts = []
    this.wake()
  }
  /** The whole video, once it is drawn: for what reads a file and not an address (WEB-238). Drawn at once, as for one who watches. */
  async file(): Promise<Blob> {
    if (!this.eyes++) this.ask.watched(true)
    try {
      while (this.state === 'making') await new Promise<void>((ok) => this.waiting.push(ok))
    } finally { if (!--this.eyes) this.ask.watched(false) }
    if (!this.all || this.failed) throw new Error("The sample's video couldn't be made.")
    return this.all
  }
  get failed(): boolean { return this.state === 'failed' }
  private wake(): void { for (const f of this.waiting.splice(0)) f() }

  /** An address for one <video>, and what lets go of it. */
  open(): Open {
    const ms = new (Way()!)(), url = URL.createObjectURL(ms), held: Held = { lost: false, again: false }
    let gone = false
    if (!this.eyes++) this.ask.watched(true)
    ms.addEventListener('sourceopen', () => { this.feed(ms, held, () => gone).catch((e) => { if (!gone && ms.readyState === 'open') { console.warn('[reel]', e); try { ms.endOfStream('decode') } catch { /* it has ended */ } } }) }, { once: true })
    return { url, hole: () => { if (!held.lost) return false; held.lost = false; held.again = true; this.wake(); return true }, close: () => { if (gone) return; gone = true; URL.revokeObjectURL(url); this.wake(); if (!--this.eyes) this.ask.watched(false) } }
  }
  private async feed(ms: MediaSource, held: Held, gone: () => boolean): Promise<void> {
    ms.duration = this.durationS
    const sb = ms.addSourceBuffer(TYPE)
    sb.addEventListener('bufferedchange', (e) => { if ((e as Event & { removedRanges?: TimeRanges }).removedRanges?.length) held.lost = true })
    const put = (b: ArrayBuffer | Uint8Array<ArrayBuffer>) => new Promise<void>((ok, no) => {
      sb.addEventListener('updateend', () => ok(), { once: true })
      sb.addEventListener('error', () => no(new Error('a piece could not be read')), { once: true })
      sb.appendBuffer(b)
    })
    for (let i = 0, at = 0, done = false; !gone() && ms.readyState !== 'closed';) {
      if (held.again) { held.again = done = false; i = at = 0 }
      if (this.whole) {
        if (done) { await new Promise<void>((ok) => this.waiting.push(ok)); continue }
        const rest = this.whole.slice(at)
        if (rest.size) await put(await rest.arrayBuffer())
        if (ms.readyState === 'open') ms.endOfStream(this.failed ? 'decode' : undefined)
        if (this.failed) return
        done = true
        at = this.whole.size
        continue
      }
      const p = this.parts[i]
      if (p) { i++; at += p.byteLength; await put(p) } else await new Promise<void>((ok) => this.waiting.push(ok))
    }
  }
  /** `plays`: that <video> is not at rest, so somebody waits for it. */
  aim(s: number, plays: boolean): void { if (this.state === 'making') this.ask.aim(s, plays) }
}

export const reels = new Map<string, Reel>()
export const reelUrl = (id: string): string => `reel:${id}`

/** What `src` a <video> is to have for this address: one of its own for a reel. */
export function useFilm(url: string | null | undefined, el: RefObject<HTMLVideoElement>): string | undefined {
  const mine = useMemo(() => { const r = url?.startsWith('reel:') ? reels.get(url.slice(5)) : undefined; return r ? { r, ...r.open() } : null }, [url])
  useEffect(() => {
    const v = el.current
    if (!mine) return
    const there = () => { const t = v!.currentTime, b = v!.buffered; for (let i = 0; i < b.length; i++) if (t >= b.start(i) && t < b.end(i) - 0.05) return true; return t >= mine.r.durationS - 0.1 }
    const seeking = () => { if (there() || !mine.hole()) mine.r.aim(v!.currentTime, !v!.paused) }, waiting = () => { if (there() || !mine.hole()) mine.r.aim(v!.currentTime, !v!.paused) }
    v?.addEventListener('seeking', seeking)
    // It may be drawn from another place on (WEB-329): the one this <video> stands at once it is asked to stand somewhere.
    const known = () => void setTimeout(() => { if (v!.readyState && !v!.seeking) mine.r.aim(v!.currentTime, !v!.paused) })
    v?.addEventListener('waiting', waiting)
    v?.addEventListener('loadedmetadata', known)
    return () => { v?.removeEventListener('seeking', seeking); v?.removeEventListener('waiting', waiting); v?.removeEventListener('loadedmetadata', known); mine.close() }
  }, [mine])
  return mine?.url ?? url ?? undefined
}
