// A lap sent with a place (SRV-101): its track with that corner lit and named. Under the picture of a film stood "At C4", and which bend that is only
// somebody knew who has the numbers in their head.
import { TEXT } from '../kit/textSize'
import { FONT as FAMILY } from '../kit/theme'
import { toPx, viewOf } from '../compare/mapDraw'
import { useCanvas } from '../compare/useCanvas'
import type { LapPost } from '../social/contracts'
import { atFraction } from '../social/maths'
import type { Facts } from './facts'

/** The corner a place is in, or right beside; of a stretch (`toM`) the one its middle is in. The first that was near enough was taken: C6, sent, was told as C5, which ends 4 m before it (SRV-104.37). */
export const cornerAt = (f: Facts | null, atM: number, lengthM: number, toM = atM) => { const m = (atM + toM) / 2, off = (r: { enter: number; exit: number }) => Math.max(r.enter * lengthM - m, m - r.exit * lengthM, 0); return f?.compared.rows.filter((r) => off(r) <= (toM > atM ? 0 : 5)).sort((p, q) => off(p) - off(q))[0] }

/** `f`: the lap beside itself, for its corners; until it is known the line stands there alone, and where it cannot be known (`failed`) the place is a dot. `foot`: room below for the time, as a part of the height. */
export function CornerMap(props: { post: LapPost; f: Facts | null; failed?: boolean; atM: number; foot?: number; small?: boolean }) {
  const { post: p, f, failed, atM, small, foot = 0 } = props, l = p.trace, c = cornerAt(f, atM, l.lengthM)
  const { still } = useCanvas((ctx, whole, ink) => {
    const size = { w: whole.w, h: whole.h * (1 - foot) }, v = viewOf(size, l, [0, 1], small ? 24 : 40), n = l.x.length - 1, wide = small ? 3 : 5, lit = ink.speed[1]!
    const px = (k: number): [number, number] => toPx(size, v, atFraction(l.x, k), atFraction(l.y, k))
    const path = (a: number, b: number) => { ctx.beginPath(); ctx.moveTo(...px(a)); for (let i = Math.ceil(a * n); i <= Math.floor(b * n); i++) ctx.lineTo(...toPx(size, v, l.x[i]!, l.y[i]!)); ctx.lineTo(...px(b)); ctx.stroke() }
    ctx.lineWidth = wide
    ctx.strokeStyle = ink.fg3
    path(0, 1)
    if (!f && !failed) return
    const at = c?.apex ?? atM / l.lengthM, [x, y] = px(at)
    ctx.strokeStyle = ctx.fillStyle = lit
    if (!c) { ctx.beginPath(); ctx.arc(x, y, wide + 2, 0, 2 * Math.PI); ctx.fill(); return }
    ctx.lineWidth = wide * 2.2
    ctx.shadowColor = lit; ctx.shadowBlur = small ? 6 : 14
    path(c.enter, c.exit)
    ctx.shadowBlur = 0
    // Its name on the side away from the middle of the corner's chord: outside of the bend, where no line runs.
    const [x0, y0] = px(c.enter), [x1, y1] = px(c.exit), dx = x - (x0 + x1) / 2, dy = y - (y0 + y1) / 2, d = Math.hypot(dx, dy), [mx, my] = [size.w / 2, size.h / 2], far = (small ? 14 : 20) * TEXT
    const [ux, uy] = d > 2 ? [dx / d, dy / d] : [(x - mx) / (Math.hypot(x - mx, y - my) || 1), (y - my) / (Math.hypot(x - mx, y - my) || 1)]
    ctx.font = `800 ${(small ? 13 : 17) * TEXT}px ${FAMILY}`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    const name = `C${c.n}`, half = ctx.measureText(name).width / 2 + 3, hold = (a: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, a))
    const tx = hold(x + ux * far, half, size.w - half), ty = hold(y + uy * far, 10 * TEXT, size.h - 10 * TEXT)
    ctx.lineWidth = 4; ctx.strokeStyle = '#0b0b0d'; ctx.strokeText(name, tx, ty)
    ctx.fillStyle = ink.fg; ctx.fillText(name, tx, ty)
  }, null, [l, f, failed, atM, foot, small])
  return <span class="cc-map" data-theme="dark" role="img" aria-label={c ? `The track, C${c.n} marked` : 'The track, the place marked'}><canvas ref={still} /></span>
}
