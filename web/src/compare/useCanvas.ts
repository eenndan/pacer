// The comparison's canvases (WEB-211): a still layer drawn when something changes, and over it one for what moves every
// frame (cursor, dots). Nothing here re-renders a component: `over()` is called from a store's subscriber or a video's clock.

import type { RefObject } from 'preact'
import { useEffect, useMemo, useRef } from 'preact/hooks'
import { type CanvasSize, context2d, observeCanvasSize } from '../app/canvas'
import { HUE } from '../app/format'
import { SLOTS } from './types'

/** The theme's tokens as a canvas needs them: resolved colours. */
export interface Ink {
  dark: boolean; bg: string; sf1: string; sf2: string; sf3: string; hair: string; hair2: string; fg: string; fg2: string; fg3: string
  gain: string; loss: string
  /** By slot: SLOTS' ink. */ slots: string[]
  /** Slow to quick. */ speed: string[]
}
const DARK: Record<string, string> = { '--bg': '#0b0b0d', '--sf1': '#141417', '--sf2': '#1d1d21', '--sf3': '#28282e', '--hair': '#ffffff14', '--hair-2': '#ffffff29',
  '--fg': '#f5f5f7', '--fg-2': '#b4b4bd', '--fg-3': '#8b8b96', '--gain': '#2ee27d', '--loss': '#ff5c5c', '--me': '#ff7a1a', '--rival': '#35c8ff', '--third': '#f5f5f7',
  '--fourth': '#ff8ad8', '--v0': '#a83214', '--v1': '#ff5a1f', '--v2': '#ffb45e', '--v3': '#fff3d6' }
const LIGHT: Record<string, string> = { ...DARK, '--bg': '#ffffff', '--sf1': '#f6f6f8', '--sf2': '#ececf0', '--sf3': '#e0e0e6', '--hair': '#0000001a', '--hair-2': '#00000033',
  '--fg': '#111114', '--fg-2': '#55555f', '--fg-3': '#6a6a75', '--gain': '#0a7a3f', '--loss': '#c9201f', '--me': '#b34600', '--rival': '#0070a8', '--third': '#111114',
  '--fourth': '#a3247c', '--v0': '#7a2410', '--v1': '#c2410c', '--v2': '#e08a1e', '--v3': '#f2b84b' }

/** Read once for a still layer, not once a frame. */
export function inkOf(el: Element): Ink {
  const css = getComputedStyle(el), dark = !css.colorScheme.startsWith('light'), own = dark ? DARK : LIGHT
  const v = (name: string): string => css.getPropertyValue(name).trim() || own[name]!
  return {
    dark, bg: v('--bg'), sf1: v('--sf1'), sf2: v('--sf2'), sf3: v('--sf3'), hair: v('--hair'), hair2: v('--hair-2'), fg: v('--fg'), fg2: v('--fg-2'), fg3: v('--fg-3'),
    gain: HUE.cb ? HUE.ahead : v('--gain'), loss: HUE.cb ? HUE.behind : v('--loss'), slots: SLOTS.map((s) => v(s.ink)),
    // On white the ramp's quick end has to be darker than the token, which is near white.
    speed: dark ? ['--v0', '--v1', '--v2', '--v3'].map(v) : ['--v0', '--v1', '--v2', '--v3'].map((k) => LIGHT[k]!),
  }
}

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
        const again = (): void => { frame ||= requestAnimationFrame(now) }
        const theme = new MutationObserver(again), mq = matchMedia('(prefers-color-scheme: light)')
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
        mq.addEventListener('change', again)
        addEventListener('pacer-units', again)
        return () => { stop(); theme.disconnect(); mq.removeEventListener('change', again); removeEventListener('pacer-units', again); cancelAnimationFrame(frame); frame = 0 }
      },
    }
  }, [])
  useEffect(() => api.start(), [api])
  useEffect(() => { api.now() }, deps)
  return api
}

export const FONT = '500 11px ui-sans-serif, -apple-system, "SF Pro Text", "Segoe UI Variable", "Segoe UI", Roboto, sans-serif'
export const BOLD = FONT.replace('500', '700')
/** Figures of one width: a canvas has no font-variant-numeric in every browser, so each digit is set in the widest one's room. */
export function figures(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: 'left' | 'right' = 'left'): number {
  const one = Math.max(ctx.measureText('0').width, ctx.measureText('4').width), wide = (c: string): number => (c >= '0' && c <= '9' ? one : ctx.measureText(c).width)
  const total = [...text].reduce((a, c) => a + wide(c), 0)
  let at = align === 'right' ? x - total : x
  const was = ctx.textAlign
  ctx.textAlign = 'center'
  for (const c of text) { const w = wide(c); ctx.fillText(c, at + w / 2, y); at += w }
  ctx.textAlign = was
  return total
}
/** A colour at a part of its strength, whatever way the token was written. */
export function faint(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void): void {
  const was = ctx.globalAlpha
  ctx.globalAlpha = was * alpha
  draw()
  ctx.globalAlpha = was
}
export const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches
