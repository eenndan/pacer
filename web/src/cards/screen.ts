// The film's picture at a moment (WEB-128, WEB-218): one seek at a time, and only the latest asked for. And a row of small ones, to trim or to pick by.

import type { Film } from './reel'
import type { Picture } from '../export/vertical'
import { pictured } from '../video/pictured'

export class Screen {
  private readonly v = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', playsInline: true })
  private url = ''
  private want: number | null = null
  private busy = false
  private idle: (() => void)[] = []
  bad = false
  private readonly has: () => boolean
  /** Sought, and no picture yet. */
  private late = false
  constructor(private readonly film: Film, shown: () => void = () => {}) {
    const rest = () => { if (this.want === null || this.bad) for (const f of this.idle.splice(0)) f() }
    const there = () => { this.busy = false; shown(); this.pump(); if (!this.busy) rest() }
    this.has = pictured(this.v, () => { if (this.late) { this.late = false; there() } })
    this.v.addEventListener('loadeddata', () => { this.busy = false; this.pump(); shown() })
    this.v.addEventListener('seeked', () => { if (this.has()) there(); else this.late = true })
    this.v.addEventListener('error', () => { if (this.url) { this.bad = true; this.busy = false; shown(); rest() } })
  }
  at(s: number): void {
    this.want = s
    this.pump()
  }
  /** Ends once that picture is there, or none can be. */
  frame(s: number): Promise<void> {
    if (this.bad) return Promise.resolve()
    const p = new Promise<void>((ok) => this.idle.push(ok))
    this.at(s)
    return p
  }
  private pump(): void {
    if (this.busy || this.bad || this.want === null) return
    const s = this.want, p = this.film.pieces.filter((x) => x.startS <= s).at(-1) ?? this.film.pieces[0]!
    this.busy = true
    if (p.url !== this.url) {   // its first frame first, then the place asked for
      this.v.src = this.url = p.url
      return
    }
    this.want = null
    this.v.currentTime = Math.max(0, s - p.startS) + 0.001
  }
  get picture(): Picture | null {
    return this.v.readyState >= 2 && this.has() ? { src: this.v, w: this.v.videoWidth, h: this.v.videoHeight } : null
  }
  close(): void {
    this.url = ''
    this.bad = true
    for (const f of this.idle.splice(0)) f()
    this.v.removeAttribute('src')
    this.v.load()
  }
}

/** `n` small pictures of the film between two moments, each given as it is there. Returns what stops it. */
export function strip(film: Film, from: number, to: number, n: number, each: (i: number, c: HTMLCanvasElement) => void): () => void {
  const s = new Screen(film)
  let live = true
  void (async () => {
    for (let i = 0; i < n && live; i++) {
      await s.frame(from + ((i + 0.5) / n) * (to - from))
      const p = s.picture
      if (!live || !p?.w) return
      const c = document.createElement('canvas'), h = 112, k = h / p.h
      c.height = h
      c.width = Math.round(p.w * k)
      c.getContext('2d')!.drawImage(p.src, 0, 0, c.width, h)
      each(i, c)
    }
    s.close()
  })()
  return () => { live = false; s.close() }
}
