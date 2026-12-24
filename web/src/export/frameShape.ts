// WEB-208: the frame of an exported lap: its shape, size and bits — export_video.frame_geometry and quality_params. The first choice
// of each (as filmed, 1080p, High) is what every export was before there was a choice. DOM-free: the worker and the preview share it.
import { ASKED } from './estimate'
import { pyRound } from './compareFrame'

export type Shape = 'source' | '9:16' | '1:1'
export interface FrameChoice { shape: Shape; fit: 'crop' | 'fit'; short: number; quality: 'high' | 'standard' }
export const FRAME_DEFAULTS: FrameChoice = { shape: 'source', fit: 'crop', short: 1080, quality: 'high' }

/** The frame, and where the whole picture is drawn in it (past its edges where it is cropped). */
export interface Frame { W: number; H: number; x: number; y: number; w: number; h: number }

const MAX_PIXELS = 3840 * 2160, MAX_SIDE = 4096
const even = (n: number): number => { const r = Math.max(2, pyRound(n)); return r + (r & 1) }

function at(sw: number, sh: number, { shape, fit }: FrameChoice, want: number): [number, number] {
  if (shape === 'source') {
    const k = Math.min(1, want / Math.min(sw, sh))
    return [even(sw * k), even(sh * k)]
  }
  const ratio = shape === '1:1' ? 1 : 9 / 16   // never over 1
  if (fit === 'fit') {
    if (sw / sh >= ratio) { const w = even(Math.min(want, sw)); return [w, even(w / ratio)] }
    const h = even(Math.min(want / ratio, sh))
    return [even(h * ratio), h]
  }
  const short = Math.min(want, sw / sh > ratio ? sh * ratio : sw)
  return [even(short), even(short / ratio)]
}

/** Never larger than the picture gives, and held to one 4K frame. */
export function frameOf(sw: number, sh: number, c: FrameChoice): Frame {
  let want = c.short, [W, H] = at(sw, sh, c, want)
  if (W * H > MAX_PIXELS || Math.max(W, H) > MAX_SIDE) {
    want = 4 + 2 * Math.floor(Math.min(W, H) * Math.min(Math.sqrt(MAX_PIXELS / (W * H)), MAX_SIDE / Math.max(W, H)) / 2)
    for ([W, H] = at(sw, sh, c, want); want > 2 && (W * H > MAX_PIXELS || Math.max(W, H) > MAX_SIDE);) [W, H] = at(sw, sh, c, (want -= 2))
  }
  if (c.shape === 'source') return { W, H, x: 0, y: 0, w: W, h: H }
  const k = (c.fit === 'fit' ? Math.min : Math.max)(W / sw, H / sh), w = sw * k, h = sh * k
  return { W, H, x: (W - w) / 2, y: (H - h) / 2, w, h }
}

/** Bits a second: the lap export's 15 Mb/s for a 1080p frame, by the frame's pixels; Standard is the desktop's 0.06 to High's 0.10. */
export const bitsOf = (W: number, H: number, quality: FrameChoice['quality']): number =>
  Math.round(Math.max(2e6, ASKED * (W * H) / (1920 * 1080) * (quality === 'high' ? 1 : 0.6)))

/** An upright clip is covered by the apps that play it: nothing is written in the top 8 % and the bottom 18 % (layout.PORTRAIT_TOP, _BOTTOM). */
export const clearOf = (H: number, shape: Shape): [number, number] => (shape === '9:16' ? [Math.round(0.08 * H), Math.round(0.18 * H)] : [0, 0])
