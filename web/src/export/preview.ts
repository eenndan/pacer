// WEB-208: the Export dialog's picture: a real frame of the recording with the look painted by the very functions the worker paints
// with, so what is seen is what is saved. It plays and is dragged along like a player; a comparison shows both pictures.
import type { ExportChapter } from './protocol'
import { clearOf, frameOf, FRAME_DEFAULTS, type FrameChoice } from './frameShape'
import { paintLook, type Extras, type LookName } from './looks'
import { makeTelemetry } from './telemetry'
import type { Telemetry } from './scopes'
import type { CompareConfig } from './compareFrame'
import type { ComparePlan } from './comparePlan'
import type { OverlayFrame } from './overlay'
import { pictured } from '../video/pictured'

export interface LapScene { kind: 'lap'; job: Telemetry; from: number; to: number; chapters: ExportChapter[]; frame?: FrameChoice
  /** The overlay alone: over the squares that stand for nothing. */
  alone?: boolean }
export interface PairScene { kind: 'pair'; plan: ComparePlan; config: CompareConfig; chapters: [ExportChapter[], ExportChapter[]]; geo: typeof import('./compareFrame').compareGeometry; painter: typeof import('./compareOverlay').comparePainter }
export type Scene = LapScene | PairScene
export interface Clock { at: number; length: number; playing: boolean }

const LONG = 1280

/** One video element over the chapters of a recording. */
class Reel {
  readonly el = document.createElement('video')
  private file: File | null = null
  private url = ''
  private ch: ExportChapter | null = null
  broken = false
  private readonly has: () => boolean
  constructor(on: () => void) {
    this.has = pictured(this.el, on)
    this.el.muted = true
    this.el.playsInline = true
    this.el.preload = 'auto'
    for (const e of ['seeked', 'loadeddata']) this.el.addEventListener(e, on)
    this.el.addEventListener('error', () => { this.broken = true; on() })
  }
  /** To media second `t`; the picture comes with 'seeked'. */
  seek(chapters: ExportChapter[], t: number): void {
    const ch = [...chapters].reverse().find((c) => t >= c.mediaStartS - 1e-3) ?? chapters[0]
    if (!ch) return
    this.ch = ch
    if (ch.file !== this.file) {
      if (this.url) URL.revokeObjectURL(this.url)
      this.file = ch.file
      this.broken = false
      this.el.src = this.url = URL.createObjectURL(ch.file)
    }
    this.el.currentTime = Math.max(0, Math.min(t - ch.mediaStartS, ch.durationS - 0.02))
  }
  get at(): number { return this.el.currentTime + (this.ch?.mediaStartS ?? 0) }
  get ready(): boolean { return this.el.readyState >= 2 && this.el.videoWidth > 0 && !this.broken && this.has() }
  close(): void { this.el.pause(); this.el.removeAttribute('src'); this.el.load(); if (this.url) URL.revokeObjectURL(this.url) }
}

export class Preview {
  private a = new Reel(() => this.draw())
  private b: Reel | null = null
  private scene: Scene | null = null
  private say: ((t: number) => OverlayFrame) | null = null
  private saidAt = Infinity
  private paintPair: ReturnType<PairScene['painter']> | null = null
  private at = 0   // seconds into the scene
  private playing = false
  private raf = 0
  private tiles: [HTMLCanvasElement, Extras | undefined][] = []
  private tileT = 0
  constructor(private canvas: HTMLCanvasElement, private told: (c: Clock) => void) {}

  get length(): number { const s = this.scene; return !s ? 0 : s.kind === 'lap' ? s.to - s.from : (s.plan.frames.length - 1) / s.plan.fps }

  /** `at`: how far into it to open, 0..1; absent: where it stands, where that is still inside. */
  show(scene: Scene, at?: number): void {
    const was = this.scene, same = was?.kind === scene.kind && (scene.kind === 'lap' ? (was as LapScene).from === scene.from && (was as LapScene).to === scene.to : (was as PairScene).plan === scene.plan)
    this.scene = scene
    this.say = null
    this.paintPair = null
    if (same) return this.draw()
    this.pause()
    this.seek((at ?? 0.35) * this.length)
  }
  seek(s: number): void {
    this.at = Math.max(0, Math.min(this.length, s))
    const q = this.scene
    if (!q) return
    if (q.kind === 'lap') this.a.seek(q.chapters, q.from + this.at)
    else {
      this.b ??= new Reel(() => this.draw())
      const i = this.index(q)
      this.a.seek(q.chapters[0], q.plan.t0 + Math.min(i, q.plan.framesA - 1) / q.plan.fps)
      this.b.seek(q.chapters[1], q.plan.tB0 + q.plan.kB[i]! / q.plan.fps)
    }
    this.draw()
  }
  toggle(): void { if (this.playing) this.pause(); else this.play() }
  private play(): void {
    if (!this.scene || !this.a.ready) return
    if (this.at >= this.length - 0.05) this.seek(0)
    this.playing = true
    void this.a.el.play().catch(() => this.pause())
    if (this.scene.kind === 'pair') void this.b?.el.play().catch(() => {})
    const step = (): void => {
      const q = this.scene
      if (!this.playing || !q) return
      this.at = this.a.at - (q.kind === 'lap' ? q.from : q.plan.t0)
      if (this.at >= this.length || this.a.el.ended) { this.at = Math.min(this.at, this.length); this.pause(); return }
      if (q.kind === 'pair' && this.b) {
        // the second one kept level by its rate; far off, it is sent there
        const off = q.plan.tB0 + q.plan.kB[this.index(q)]! / q.plan.fps - this.b.at
        if (Math.abs(off) > 0.4) this.b.el.currentTime += off
        else this.b.el.playbackRate = Math.max(0.25, Math.min(3, 1 + 2.5 * off))
      }
      this.draw()
      this.raf = requestAnimationFrame(step)
    }
    this.raf = requestAnimationFrame(step)
  }
  pause(): void {
    this.playing = false
    cancelAnimationFrame(this.raf)
    this.a.el.pause()
    this.b?.el.pause()
    this.draw()
  }
  private index(q: PairScene): number { return Math.max(0, Math.min(q.plan.frames.length - 1, Math.round(this.at * q.plan.fps))) }

  /** The looks' own little pictures, painted from the same frame. */
  setTiles(t: [HTMLCanvasElement, Extras | undefined][]): void { this.tiles = t; this.paintTiles() }

  /** The frame as it stands, at its full size: what "Picture" saves. */
  async still(): Promise<Blob> {
    const q = this.scene
    if (q?.kind !== 'lap') throw new Error('There is no picture yet')
    const { videoWidth: w, videoHeight: h } = this.a.el, f = frameOf(w || 1920, h || 1080, q.frame ?? FRAME_DEFAULTS), c = document.createElement('canvas')
    c.width = f.W
    c.height = f.H
    this.paint(c.getContext('2d')!, q, f.W, f.H, q.job.extras)
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made'))), 'image/png'))
  }

  private frameAt(q: LapScene): OverlayFrame {
    const t = q.from + this.at
    if (!this.say || t < this.saidAt - 1e-3 || t > this.saidAt + 0.5) {
      this.say = makeTelemetry(q.job, 30)
      // the dial's trail and envelope are made of what came before
      if (q.job.g) for (let k = Math.max(q.from, t - 25); k < t; k += 1 / 30) this.say(k)
    }
    this.saidAt = t
    return this.say(t)
  }
  private paint(ctx: CanvasRenderingContext2D, q: LapScene, W: number, H: number, extras: Extras | undefined): void {
    const v = this.a.el, f = frameOf(v.videoWidth || 1920, v.videoHeight || 1080, q.frame ?? FRAME_DEFAULTS), k = W / f.W
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, W, H)
    if (q.alone) squares(ctx, W, H)
    else if (this.a.ready) ctx.drawImage(v, f.x * k, f.y * k, f.w * k, f.h * k)
    else blank(ctx, W, H)
    paintLook(ctx, W, H, this.frameAt(q), extras, clearOf(H, q.frame?.shape ?? 'source'))
  }
  private draw(): void {
    const q = this.scene, c = this.canvas
    if (!q) return
    const v = this.a.el, ctx = c.getContext('2d')!
    const size = (w: number, h: number): void => { const k = Math.min(1, LONG / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; this.paintPair = null } }
    if (q.kind === 'lap') {
      const f = frameOf(v.videoWidth || 1920, v.videoHeight || 1080, q.frame ?? FRAME_DEFAULTS)
      size(f.W, f.H)
      this.paint(ctx, q, c.width, c.height, q.job.extras)
      this.paintTiles()
    } else {
      const g = q.geo(v.videoWidth || 1920, v.videoHeight || 1080, { ...q.config, short: 540 })
      if (c.width !== g.outW || c.height !== g.outH) { c.width = g.outW; c.height = g.outH; this.paintPair = null }
      this.paintPair ??= q.painter(ctx as unknown as Parameters<PairScene['painter']>[0], g, q.plan)
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, g.outW, g.outH)
      ;[this.a, this.b].forEach((r, i) => {
        if (!r?.ready) return
        const x = i && g.side ? g.paneW : 0, y = i && !g.side ? g.paneH : 0, k = Math.min(g.paneW / r.el.videoWidth, g.paneH / r.el.videoHeight), w = r.el.videoWidth * k, h = r.el.videoHeight * k
        ctx.drawImage(r.el, x + (g.paneW - w) / 2, y + (g.paneH - h) / 2, w, h)
      })
      this.paintPair(q.plan.frames[this.index(q)]!)
    }
    this.told({ at: this.at, length: this.length, playing: this.playing })
  }
  private paintTiles(): void {
    const q = this.scene
    if (q?.kind !== 'lap' || !this.tiles.length || (this.playing && performance.now() - this.tileT < 500)) return
    this.tileT = performance.now()
    const v = this.a.el, f = this.frameAt(q)
    for (const [c, extras] of this.tiles) {
      const ctx = c.getContext('2d')!, { width: W, height: H } = c
      if (this.a.ready) { const k = Math.max(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k; ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h) } else blank(ctx, W, H)
      ctx.save()
      paintLook(ctx, W, H, { ...f, bar: extras?.look === 'broadcast' ? f.bar ?? (f.deltaS != null && !f.isBest ? Math.max(0.5, Math.ceil(Math.abs(f.deltaS))) : undefined) : undefined, dial: undefined }, extras)
      ctx.restore()
    }
  }
  close(): void {
    this.playing = false
    cancelAnimationFrame(this.raf)
    this.scene = null
    this.a.close()
    this.b?.close()
  }
}

function squares(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const d = Math.max(8, Math.round(Math.min(w, h) / 36))
  ctx.fillStyle = '#3a3a42'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#4b4b55'
  for (let y = 0; y < h; y += d) for (let x = (y / d) % 2 ? d : 0; x < w; x += 2 * d) ctx.fillRect(x, y, d, d)
}

/** Where the browser cannot show the recording's picture (its codec), the look is still seen, over a plain ground. */
function blank(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#3b4a5e')
  g.addColorStop(0.55, '#5a6068')
  g.addColorStop(1, '#22262b')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

/** Which looks there are to show, each with what it says of this lap. */
export const tileExtras = (of: Extras | undefined, look: LookName, corners: Extras['corners']): Extras => ({ look, title: undefined, ...(look === 'broadcast' ? { corners } : {}), ghost: look === 'clean' ? null : of?.ghost ?? null })
