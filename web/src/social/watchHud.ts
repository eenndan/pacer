// What moves on the Watch page (WEB-118): the lap's figures and its dot, drawn over a ground that is drawn once. At a
// frame of the video, or of the replay, it is one blit, one dot and three figures: no layout, no component.

import { type CanvasSize, THEME, makeLayer, observeCanvasSize, strokePolyline } from '../app/canvas'
import { HUE, U, gap, kmh, lapTime } from '../app/format'
import type { Clip } from './clipSync'
import type { LapPost, LapTrace } from './contracts'
import { begin, dot, drawMap, placeOn } from './draw'
import { atFraction, fractionAt } from './maths'

/** The figures' row, and the room beside them, CSS px. */
const FIGURES = 56, PAD = 14
const face = (px: number) => `650 ${px}px ${THEME.font.slice(THEME.font.indexOf(' ') + 1)}`

/** The record of the lap's class at its track: another's lap, this very lap ('own'), or none (null); undefined: not known yet. */
export type Record_ = LapPost | 'own' | null | undefined
export const gapAt = (lap: LapTrace, rec: LapPost, f: number): number => atFraction(lap.t, f) - atFraction(rec.trace.t, f)
/** The figures in words, for the position's control. */
export const saidAt = (lap: LapTrace, rec: Record_, f: number): string =>
  `${lapTime(atFraction(lap.t, f))} · ${kmh(atFraction(lap.speed, f))} ${U.speed}${rec && rec !== 'own' ? ` · ${gap(gapAt(lap, rec, f))} to the class record` : ''}`

/** A canvas with a ground, and what is drawn over it at a place of the lap. */
export class Live {
  private size: CanvasSize | null = null
  private ground: HTMLCanvasElement | null = null
  private over: ((ctx: CanvasRenderingContext2D, f: number, seen: number) => void) | null = null
  private f = 0
  private seen = 0
  readonly close: () => void
  constructor(private readonly canvas: HTMLCanvasElement, private readonly make: (ctx: CanvasRenderingContext2D, size: CanvasSize) => (ctx: CanvasRenderingContext2D, f: number, seen: number) => void) {
    this.close = observeCanvasSize(canvas, (s) => {
      this.size = s
      this.ground = null
      this.at(this.f, this.seen)
    })
  }
  /** The dot is at `f`; the figures are those of `seen`, the place whose picture is under them (WEB-141). */
  at(f: number, seen = f): void {
    this.f = f
    this.seen = seen
    const s = this.size
    if (!s?.w || !s.h) return
    if (!this.ground) {
      this.ground = makeLayer(s)
      this.over = this.make(begin(this.ground, s), s)
    }
    const ctx = begin(this.canvas, s)
    ctx.drawImage(this.ground, 0, 0, s.w, s.h)
    this.over!(ctx, f, seen)
  }
}

const widths = new Map<string, number>()
/** A figure whose digits all take the room of a 0, so that it does not shiver as it counts. `side`: 0 from `x` on, 0.5 about it, 1 up to it. */
function figure(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, side: number): void {
  const room = (c: string) => {
    const d = c >= '0' && c <= '9' ? '0' : c, key = ctx.font + d
    let w = widths.get(key)
    if (w === undefined) widths.set(key, (w = ctx.measureText(d).width))
    return w
  }
  let at = x
  if (side) for (const c of s) at -= side * room(c)
  ctx.textAlign = 'center'
  for (const c of s) { const w = room(c); ctx.fillText(c, at + w / 2, y); at += w }
}

/** The figures, and under them where on the track that is; `film` false: the map is the picture itself, so the speed over the lap. */
export function hud(canvas: HTMLCanvasElement, lap: LapTrace, rec: Record_, film: boolean): Live {
  return new Live(canvas, (g, { w, h }) => {
    const box = { w, h: h - FIGURES }, room = box.h > 40
    const span = Math.max(1, lap.maxSpeed - lap.minSpeed)
    const X = (f: number) => PAD + f * (w - 2 * PAD), Y = (v: number) => h - PAD - ((v - lap.minSpeed) / span) * (box.h - 2 * PAD)
    const on = film ? placeOn(box, lap, 3) : null
    if (room && film) {
      g.save()
      g.translate(0, FIGURES)
      drawMap(g, { ...box, dpr: 1 }, lap, 3)
      g.restore()
    } else if (room) {
      const xy = new Float32Array(lap.speed.flatMap((v, i) => [X(i / (lap.speed.length - 1)), Y(v)]))
      g.strokeStyle = THEME.accent
      g.lineWidth = 1.75
      strokePolyline(g, xy)
    }
    g.font = THEME.font
    g.textBaseline = 'alphabetic'
    g.fillStyle = THEME.dim
    g.textAlign = 'left'
    g.fillText(U.speed, PAD, 50)
    g.textAlign = 'center'
    g.fillText('this lap', w * 0.46, 50)
    g.textAlign = 'right'
    if (rec !== undefined) g.fillText(rec === 'own' ? 'of its class' : rec ? 'to the record' : 'no record yet', w - PAD, 50)
    if (rec === 'own') {
      g.font = face(20)
      g.fillStyle = THEME.accent
      g.fillText('Record', w - PAD, 32)
    }
    return (ctx, f, seen) => {
      if (room) {
        const [x, y] = on ? on(f) : [X(f), Y(atFraction(lap.speed, f))]
        dot(ctx, x, on ? y + FIGURES : y)
      }
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = THEME.fg
      ctx.font = face(26)
      figure(ctx, kmh(atFraction(lap.speed, seen)), PAD, 32, 0)
      ctx.font = face(20)
      figure(ctx, lapTime(atFraction(lap.t, seen)), w * 0.46, 32, 0.5)
      if (!rec || rec === 'own') return
      const d = gapAt(lap, rec, seen)
      ctx.fillStyle = Math.abs(d) < 0.0005 ? THEME.fg : d > 0 ? HUE.behind : HUE.ahead
      figure(ctx, gap(d), w - PAD, 32, 1)
    }
  })
}

const MAP_W = 6
/** The picture of a lap without a video: its line, large, and the kart on it. */
export const replayMap = (canvas: HTMLCanvasElement, lap: LapTrace): Live => new Live(canvas, (g, s) => {
  drawMap(g, s, lap, MAP_W)
  const on = placeOn(s, lap, MAP_W)
  return (ctx, f) => dot(ctx, ...on(f))
})

/** What Watch asks of a playing lap: a video's (clipSync.ts), or this clock's. */
export type Playing = Pick<Clip, 'seek' | 'playing' | 'toggle'>

/** The lap without a video, in real time by its own clock, round and round as a video's `loop`. */
export class Replay implements Playing {
  private s = 0
  private raf = 0
  private last = 0
  constructor(private readonly t: readonly number[], private readonly moved: (f: number) => void) {}
  get playing(): boolean {
    return this.raf !== 0
  }
  seek(f: number): void {
    this.s = atFraction(this.t, f)
  }
  toggle(): void {
    if (this.raf) return this.close()
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }
  close(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }
  private readonly tick = (now: number): void => {
    // A long gap between two frames is no driving: a quarter of a second at most.
    this.s = (this.s + Math.min(250, Math.max(0, now - this.last)) / 1000) % this.t[this.t.length - 1]!
    this.last = now
    this.raf = requestAnimationFrame(this.tick)
    this.moved(fractionAt(this.t, this.s))
  }
}
