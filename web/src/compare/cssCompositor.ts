// The comparison's modes as styles on two <video>s (WEB-206, web/docs/next/video.md §4.2). A change of mode moves the two
// elements about: nothing is sought, reloaded or stopped. Pointer moves write a custom property here; nothing renders.
import type { Look, View } from './types'

export const LOOK: Look = { view: 'side', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'br', big: 0 }, zoom: { k: 1, x: 0, y: 0 }, align: { dx: 0, dy: 0, scale: 1, rot: 0 } }
/** Those that lay one picture over the other. */
export const OVER: readonly View[] = ['wipe', 'ghost', 'pip', 'diff']
export const MAX_ZOOM = 4
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

type Zoom = Look['zoom']
/** x, y: the picture's place at the pane's top left corner, 0..1; no empty edge ever shows. */
export const fit = ({ k, x, y }: Zoom): Zoom => {
  const to = clamp(k, 1, MAX_ZOOM), most = 1 - 1 / to
  return { k: to, x: clamp(x, 0, most), y: clamp(y, 0, most) }
}
/** Zoomed to `k` with the point under (px, py), 0..1 of the pane, held where it is. */
export const zoomAt = (z: Zoom, k: number, px: number, py: number): Zoom => {
  const to = clamp(k, 1, MAX_ZOOM)
  return fit({ k: to, x: z.x + px / z.k - px / to, y: z.y + py / z.k - py / to })
}

export function applyLook(stage: HTMLElement, l: Look): void {
  const d = stage.dataset, set = (k: string, v: string | number) => stage.style.setProperty(k, String(v))
  d.view = l.view
  d.axis = l.wipeAxis
  d.corner = l.pip.corner
  d.big = String(l.pip.big)
  d.zoomed = l.zoom.k > 1 ? '1' : ''
  // A half under a fifth of the picture has no room for its name.
  d.narrow = l.view !== 'wipe' ? '' : l.wipe < 0.2 ? 'a' : l.wipe > 0.8 ? 'b' : ''
  set('--wipe', `${l.wipe * 100}%`)
  set('--mix', l.mix)
  set('--k', l.zoom.k)
  set('--zx', `${-l.zoom.x * 100}%`)
  set('--zy', `${-l.zoom.y * 100}%`)
  set('--ax', `${l.align.dx * 100}%`)
  set('--ay', `${l.align.dy * 100}%`)
  set('--as', l.align.scale)
  set('--ar-rot', `${l.align.rot}deg`)
}
