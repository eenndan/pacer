// The comparison's modes as styles on two <video>s (WEB-206, web/docs/next/video.md §4.2). A change of mode moves the two
// elements about: nothing is sought, reloaded or stopped. Pointer moves write a custom property here; nothing renders.
import { PLAIN } from './pictureAlign'
import type { Look, View } from './types'

export const LOOK: Look = { view: 'side', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'br', big: 0 }, zoom: { k: 1, x: 0, y: 0 }, align: { dx: 0, dy: 0, scale: 1, rot: 0 } }
/** Those that lay one picture over the other. */
export const OVER: readonly View[] = ['wipe', 'ghost', 'pip', 'diff']
/** Those in which B's picture is lined up with A's. */
export const LAID: readonly View[] = ['wipe', 'ghost', 'diff']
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

/** What of a picture, `w` by `h`, is seen in its pane: left, top, width, height (SRV-63). `which`: 0 or 1, the second with a zoom of its own where it has one. Pictures laid over one
 *  another by hand are whole: what lines them up is of the whole ones. null: all of it. */
export function seenOf(l: Look, which: 0 | 1, w: number, h: number): [number, number, number, number] | null {
  const laid = LAID.includes(l.view), z = (which && !laid && l.zoomB) || l.zoom, { dx, dy, scale, rot } = l.align
  if (z.k <= 1 || (laid && (dx || dy || rot || scale !== 1))) return null
  return [Math.round(z.x * w), Math.round(z.y * h), Math.round(w / z.k), Math.round(h / z.k)]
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
  // One over the other they are zoomed as one; apart, each may have its own (WEB-255).
  const b = (!LAID.includes(l.view) && l.zoomB) || l.zoom, al = LAID.includes(l.view) ? l.align : PLAIN
  if (b.k > 1) d.zoomed = '1'
  for (const [n, z] of [['', l.zoom], ['b', b]] as const) {
    set(`--k${n}`, z.k)
    set(`--zx${n}`, `${-z.x * 100}%`)
    set(`--zy${n}`, `${-z.y * 100}%`)
  }
  set('--ax', `${al.dx * 100}%`)
  set('--ay', `${al.dy * 100}%`)
  set('--as', al.scale)
  set('--ar-rot', `${al.rot}deg`)
}
