// Which picture of a lap makes its cover (SRV-32). At one fixed part of the lap every driver's cover showed the same place of the track, and a camera on
// a helmet had often only grey road there. A few pictures are looked at, small: the one with the most to see in it is taken, above the wheel and the legs.
import type { Film } from './reel'
import { Screen } from './screen'
import { COVER_H, COVER_W, seen } from './coverSeen'

const LOOKS = 10
/** The part of the film between two moments, 0..1; null: no picture came, or `off` was asked for. */
export async function coverAt(film: Film, from: number, to: number, off: () => boolean): Promise<number | null> {
  const s = new Screen(film), c = document.createElement('canvas')
  c.width = COVER_W
  c.height = COVER_H
  const g = c.getContext('2d', { willReadFrequently: true })!
  let best: { at: number; is: number } | null = null
  try {
    for (let i = 0; i < LOOKS && !off(); i++) {
      const at = (i + 0.5) / LOOKS
      await s.frame(from + at * (to - from))
      const p = s.picture
      if (!p?.w) break
      const w = Math.min(p.w, (p.h * COVER_W) / COVER_H), h = Math.min(p.h, (p.w * COVER_H) / COVER_W)
      g.drawImage(p.src, (p.w - w) / 2, (p.h - h) / 2, w, h, 0, 0, COVER_W, COVER_H)
      const is = seen(g.getImageData(0, 0, COVER_W, COVER_H).data)
      if (!best || is > best.is) best = { at, is }
    }
  } finally { s.close() }
  return off() ? null : best?.at ?? null
}
