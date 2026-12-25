// The comparison's canvases (WEB-211): a still layer drawn when something changes, and over it one for what moves every
// frame (cursor, dots). Nothing here re-renders a component: `over()` is called from a store's subscriber or a video's clock.

import type { RefObject } from 'preact'
import { useEffect, useMemo, useRef } from 'preact/hooks'
import { type CanvasSize, context2d, observeCanvasSize } from '../app/canvas'
import { type Ink, inkOf, onTheme } from '../app/ink'

export { BOLD, FONT, type Ink, faint, figures, inkOf, still } from '../app/ink'

export type Paint = (ctx: CanvasRenderingContext2D, size: CanvasSize, ink: Ink) => void
export interface Layers {
  /** Put both on their canvases: `<div><canvas ref={still} /><canvas ref={moving} /></div>`, the second over the first. */
  still: RefObject<HTMLCanvasElement>; moving: RefObject<HTMLCanvasElement>
  /** Draw the still layer again (and the moving one). One drawing a frame however often it is called. */ redraw(): void
  /** Draw the moving layer now: cheap, for every frame. */ over(): void
  /** CSS px, of the last drawing. */ size(): CanvasSize
}

/** `paint` draws the still layer: again when `deps` change, on a resize, a theme, unit or palette change. `paintOver` draws what moves. */
export function useCanvas(paint: Paint, paintOver: Paint | null, deps: readonly unknown[]): Layers {
  const still = useRef<HTMLCanvasElement>(null), moving = useRef<HTMLCanvasElement>(null), fns = useRef({ paint, paintOver })
  fns.current = { paint, paintOver }
  const api = useMemo(() => {
    let size: CanvasSize = { w: 0, h: 0, dpr: 1 }, ink: Ink | null = null, frame = 0
    const run = (cv: HTMLCanvasElement | null, f: Paint | null): void => {
      if (!cv || !f || !size.w || !size.h) return
      const ctx = context2d(cv, size.dpr)
      ctx.clearRect(0, 0, size.w, size.h)
      ctx.lineJoin = ctx.lineCap = 'round'
      f(ctx, size, ink ??= inkOf(cv))
    }
    const over = (): void => run(moving.current, fns.current.paintOver)
    const now = (): void => { cancelAnimationFrame(frame); frame = 0; ink = null; run(still.current, fns.current.paint); over() }
    return {
      still, moving, over, now, size: () => size,
      redraw: () => { frame ||= requestAnimationFrame(now) },
      start(): () => void {
        const stop = observeCanvasSize(still.current!, (s) => {
          size = s
          const m = moving.current
          if (m) { m.width = still.current!.width; m.height = still.current!.height }
          now()
        })
        const again = (): void => { frame ||= requestAnimationFrame(now) }, off = onTheme(again)
        addEventListener('pacer-units', again)
        return () => { stop(); off(); removeEventListener('pacer-units', again); cancelAnimationFrame(frame); frame = 0 }
      },
    }
  }, [])
  useEffect(() => api.start(), [api])
  useEffect(() => { api.now() }, deps)
  return api
}
/** A slot's number on its colour. */
export function badge(ctx: CanvasRenderingContext2D, ink: Ink, x: number, y: number, slot: number, r = 9): void {
  // Drawn once, then put there: to set a font in a canvas of the page makes the browser finish the page's styles first, for each number of each frame (SRV-45).
  const k = ctx.getTransform().a, key = `${ink.slots[slot] ?? ink.fg}${ink.dark}${slot} ${r} ${k}`, half = Math.ceil(r) + 1
  let pic = badges.get(key)
  if (!pic) {
    pic = document.createElement('canvas')
    pic.width = pic.height = Math.ceil(2 * half * k)
    const c = pic.getContext('2d')!
    c.setTransform(k, 0, 0, k, 0, 0)
    number(c, ink, half, half, slot, r)
    if (badges.size > 60) badges.clear()
    badges.set(key, pic)
  }
  ctx.drawImage(pic, x - half, y - half, pic.width / k, pic.height / k)
}
const badges = new Map<string, HTMLCanvasElement>()
function number(ctx: CanvasRenderingContext2D, ink: Ink, x: number, y: number, slot: number, r: number): void {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI)
  ctx.fillStyle = ink.slots[slot] ?? ink.fg
  ctx.fill()
  ctx.fillStyle = ink.dark ? '#0b0b0d' : '#ffffff'
  ctx.font = `800 ${Math.round(r * 1.35)}px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(slot + 1), x, y + 0.5)
}
