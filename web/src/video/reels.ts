// A sample lap's video while it is being drawn (WEB-226). Its address is a name, `reel:<lap>`; `useFilm` makes of it an address for one
// <video>, which plays the pieces as they come (Media Source Extensions) and any time later. Any other address is passed on as it is.
// The pieces come from world/clip.worker.ts, through social/sampleClip.ts, some ten times as fast as they play; a <video> sent to a place
// that is not there yet has that place drawn next.

import type { RefObject } from 'preact'
import { useEffect, useMemo } from 'preact/hooks'

const TYPE = 'video/mp4; codecs="avc1.640028"'
type Source = typeof MediaSource
const Way = (): Source | undefined => (typeof MediaSource !== 'undefined' ? MediaSource : (globalThis as { ManagedMediaSource?: Source }).ManagedMediaSource)
export const canStream = (): boolean => !!Way()?.isTypeSupported(TYPE)

export class Reel {
  /** As they came: each a stretch of the video that can be read by itself or after the one before it. */
  private parts: Uint8Array<ArrayBuffer>[] = []
  private whole: Blob | null = null
  private state: 'making' | 'made' | 'failed' = 'making'
  private waiting: (() => void)[] = []
  private eyes = 0
  constructor(readonly durationS: number, private readonly ask: { watched(on: boolean): void; aim(s: number): void }) {}
  add(part: Uint8Array<ArrayBuffer>): void { this.parts.push(part); this.wake() }
  end(ok: boolean): void {
    this.state = ok ? 'made' : 'failed'
    this.whole = new Blob(this.parts)   // the browser may keep it on the disk
    this.parts = []
    this.wake()
  }
  get failed(): boolean { return this.state === 'failed' }
  private wake(): void { for (const f of this.waiting.splice(0)) f() }

  /** An address for one <video>, and what lets go of it. */
  open(): { url: string; close: () => void } {
    const ms = new (Way()!)(), url = URL.createObjectURL(ms)
    let gone = false
    if (!this.eyes++) this.ask.watched(true)
    ms.addEventListener('sourceopen', () => { this.feed(ms, () => gone).catch((e) => { if (!gone && ms.readyState === 'open') { console.warn('[reel]', e); try { ms.endOfStream('decode') } catch { /* it has ended */ } } }) }, { once: true })
    return { url, close: () => { if (gone) return; gone = true; URL.revokeObjectURL(url); this.wake(); if (!--this.eyes) this.ask.watched(false) } }
  }
  private async feed(ms: MediaSource, gone: () => boolean): Promise<void> {
    ms.duration = this.durationS
    const sb = ms.addSourceBuffer(TYPE)
    const put = (b: ArrayBuffer | Uint8Array<ArrayBuffer>) => new Promise<void>((ok, no) => {
      sb.addEventListener('updateend', () => ok(), { once: true })
      sb.addEventListener('error', () => no(new Error('a piece could not be read')), { once: true })
      sb.appendBuffer(b)
    })
    for (let i = 0, at = 0; !gone() && ms.readyState !== 'closed';) {
      if (this.whole) {
        const rest = this.whole.slice(at)
        if (rest.size) await put(await rest.arrayBuffer())
        if (ms.readyState === 'open') ms.endOfStream(this.failed ? 'decode' : undefined)
        return
      }
      const p = this.parts[i]
      if (p) { i++; at += p.byteLength; await put(p) } else await new Promise<void>((ok) => this.waiting.push(ok))
    }
  }
  aim(s: number): void { if (this.state === 'making') this.ask.aim(s) }
}

export const reels = new Map<string, Reel>()
export const reelUrl = (id: string): string => `reel:${id}`

/** What `src` a <video> is to have for this address: one of its own for a reel. */
export function useFilm(url: string | null | undefined, el: RefObject<HTMLVideoElement>): string | undefined {
  const mine = useMemo(() => { const r = url?.startsWith('reel:') ? reels.get(url.slice(5)) : undefined; return r ? { r, ...r.open() } : null }, [url])
  useEffect(() => {
    const v = el.current
    if (!mine) return
    const look = () => { const t = v!.currentTime, b = v!.buffered; for (let i = 0; i < b.length; i++) if (t >= b.start(i) && t < b.end(i)) return; mine.r.aim(t) }
    v?.addEventListener('seeking', look)
    return () => { v?.removeEventListener('seeking', look); mine.close() }
  }, [mine])
  return mine?.url ?? url ?? undefined
}
