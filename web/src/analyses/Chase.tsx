// A lap that has no video, seen from above (WEB-222): the track turns under the kart, the other kart where it is at the same place.
import { useEffect, useRef } from 'preact/hooks'
import type { CompareAnswer } from '../compare/types'
import { useCanvas } from '../compare/useCanvas'
import { badge } from '../compare/chartDraw'
import { atFraction } from '../social/maths'

/** Metres seen across. */
const WIDE = 105
/** `join` gets the way to move it, and answers with how to leave. */
export function Chase(props: { cmp: CompareAnswer; slot: 0 | 1; join: (move: (f: number) => void) => () => void }) {
  const { cmp, slot } = props, at = useRef(0)
  const layers = useCanvas(() => {}, (ctx, { w, h }, ink) => {
    const own = cmp.laps[slot]!.lap, f = at.current, x = atFraction(own.x, f), y = atFraction(own.y, f), k = w / WIDE, p = (g: number, l = own) => [atFraction(l.x, (g + 1) % 1), atFraction(l.y, (g + 1) % 1)] as const
    const d = 9 / own.lengthM, [ax, ay] = p(f - d), [bx, by] = p(f + d), turn = Math.PI / 2 - Math.atan2(by - ay, bx - ax), c = Math.cos(turn), s = Math.sin(turn)
    const px = (X: number, Y: number): [number, number] => [w / 2 + k * ((X - x) * c - (Y - y) * s), h * 0.62 - k * ((X - x) * s + (Y - y) * c)]
    const draw = (l: typeof own, colour: string, width: number) => {
      ctx.beginPath()
      l.x.forEach((X, i) => { const q = px(X, l.y[i]!); if (i) ctx.lineTo(...q); else ctx.moveTo(...q) })
      ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke()
    }
    ctx.lineJoin = ctx.lineCap = 'round'
    draw(cmp.laps[0]!.lap, ink.sf2, 9 * k)
    draw(cmp.laps[0]!.lap, ink.sf3, 7.4 * k)
    const other = slot ? 0 : 1
    ctx.globalAlpha = 0.45; draw(cmp.laps[other]!.lap, ink.slots[other]!, 2); ctx.globalAlpha = 1
    draw(own, ink.slots[slot]!, 4)
    for (const [i, r] of [[other, 9], [slot, 13]] as const) { const l = cmp.laps[i]!.lap; badge(ctx, ink, ...px(atFraction(l.x, f), atFraction(l.y, f)), i, r) }
  }, [cmp, slot])
  useEffect(() => props.join((f) => { at.current = f; layers.over() }), [layers])
  return <span class="an-chase"><canvas ref={layers.still} aria-hidden="true" /><canvas ref={layers.moving} role="img" aria-label="No video: the lap from above" /></span>
}
