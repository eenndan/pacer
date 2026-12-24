// "Line up pictures" (WEB-255; web/docs/next/video.md §3.1): two cameras are never mounted alike, so for the views that lay one picture over the
// other, B's is moved, scaled and turned until what stands still on both karts lies on itself. Pure but for the browser's own store at the end;
// compare/check.ts holds it.
//
// A picture is a box `ar` wide and 1 high. A point p of B's comes to: middle + (dx, dy) + scale · turn(rot) · (p − middle), as ComparePlayer.css has it.
import type { Align } from './types'
import type { Pt } from './drawing'

export const PLAIN: Align = { dx: 0, dy: 0, scale: 1, rot: 0 }
export const isPlain = (a: Align): boolean => !a.dx && !a.dy && a.scale === 1 && !a.rot
const MOST_OFF = 0.6, LEAST = 0.4, MOST = 2.5, MOST_ROT = 45, RAD = Math.PI / 180
const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v)), fine = (v: number, p: number) => Math.round(v * p) / p + 0
/** No further than a hand would mean, and no more figures than are seen. */
export const held = (a: Align): Align => ({ dx: fine(within(a.dx, -MOST_OFF, MOST_OFF), 1e5), dy: fine(within(a.dy, -MOST_OFF, MOST_OFF), 1e5), scale: fine(within(a.scale, LEAST, MOST), 1e5), rot: fine(within(a.rot, -MOST_ROT, MOST_ROT), 1e4) })

/** Where a point of B's picture comes to lie, 0..1 of A's. */
export function laid(a: Align, [x, y]: Pt, ar: number): Pt {
  const c = Math.cos(a.rot * RAD) * a.scale, s = Math.sin(a.rot * RAD) * a.scale, px = (x - 0.5) * ar, py = y - 0.5
  return [0.5 + a.dx + (c * px - s * py) / ar, 0.5 + a.dy + s * px + c * py]
}
/** That lays B's two points on A's two. null: they are too close together, or say something no two cameras do. */
export function fitTwo(a: readonly [Pt, Pt], b: readonly [Pt, Pt], ar: number): Align | null {
  const ax = (a[1][0] - a[0][0]) * ar, ay = a[1][1] - a[0][1], bx = (b[1][0] - b[0][0]) * ar, by = b[1][1] - b[0][1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by)
  if (la < 0.05 || lb < 0.05) return null
  const scale = la / lb, turn = (Math.atan2(ay, ax) - Math.atan2(by, bx)) / RAD, rot = ((turn + 540) % 360) - 180
  if (scale < LEAST || scale > MOST || Math.abs(rot) > MOST_ROT) return null
  const [x, y] = laid({ dx: 0, dy: 0, scale, rot }, b[0], ar), [u, v] = laid({ dx: 0, dy: 0, scale, rot }, b[1], ar)
  // Both points count alike: what a finger is off by is shared.
  const to = { dx: (a[0][0] - x + a[1][0] - u) / 2, dy: (a[0][1] - y + a[1][1] - v) / 2 }
  return Math.max(Math.abs(to.dx), Math.abs(to.dy)) > MOST_OFF ? null : held({ ...to, scale, rot })
}
/** The same with the two laps swapped: A's picture laid on B's. */
export function turnedRound(a: Align, ar: number): Align {
  const back = { dx: 0, dy: 0, scale: 1 / a.scale, rot: -a.rot }, [x, y] = laid(back, [0.5 + a.dx, 0.5 + a.dy], ar)
  return held({ ...back, dx: 0.5 - x, dy: 0.5 - y })
}

// ---- remembered, for each pair of laps ----
const KEY = 'pacer.compare.align', MOST_PAIRS = 60
type Kept = Record<string, readonly [dx: number, dy: number, scale: number, rot: number]>
const name = (a: string, b: string): string => `${a} ${b}`
function read(): Kept { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown; return v && typeof v === 'object' && !Array.isArray(v) ? (v as Kept) : {} } catch { return {} } }
/** `ar`: of A's picture; `same`: B's has that shape too, or what is known of B on A says nothing of A on B. */
export function keptAlign(a: string, b: string, ar: number, same: boolean): Align {
  const all = read(), of = (k: string): Align | null => { const v = all[k]; return Array.isArray(v) && v.length === 4 && v.every(Number.isFinite) ? held({ dx: v[0], dy: v[1], scale: v[2], rot: v[3] }) : null }
  const there = of(name(a, b)), back = there || !same ? null : of(name(b, a))
  return there ?? (back ? turnedRound(back, ar) : PLAIN)
}
export function keepAlign(a: string, b: string, l: Align): void {
  const all = read(), k = name(a, b)
  delete all[k]
  delete all[name(b, a)]
  const rest = Object.entries(all).slice(1 - MOST_PAIRS)
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(isPlain(l) ? rest : [...rest, [k, [l.dx, l.dy, l.scale, l.rot]]]))) } catch { /* until the page is left */ }
}
