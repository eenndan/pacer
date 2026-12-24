// A place on a lap in words, and the signs of the five reactions (WEB-219).
import { U, kmh } from '../app/format'
import type { Comment, LapPost, LapTrace } from '../social/contracts'
import { cornerAt } from '../social/CornersLater'
import type { Corner } from '../social/learn'
import { atFraction } from '../social/maths'
import type { Reaction } from '../community/types'

export const GLYPH: Record<Reaction, string> = { fire: '🔥', clean: '✨', late: '😮', how: '🤔', ouch: '🤕' }

/** "0:21.4" */
export const clock = (s: number): string => { const t = Math.round(s * 10) / 10, m = Math.floor(t / 60); return `${m}:${(t - 60 * m).toFixed(1).padStart(4, '0')}` }
/** A stretch's least speed, m/s. */
function least(t: LapTrace, a: number, b: number): number {
  let v = Math.min(atFraction(t.speed, a), atFraction(t.speed, b))
  const n = t.speed.length - 1
  for (let i = Math.ceil(a * n); i <= b * n; i++) v = Math.min(v, t.speed[i]!)
  return v
}
export interface Moment { /** "C5", "C5 to C6", or nothing between corners. */ corner: string | null; text: string; from: number; to?: number }
/** "C5 · 0:21.4 · 78 km/h"; of a stretch "C5 · 0:21.4 to 0:24.0 · from 52 km/h". */
export function momentOf(post: Pick<LapPost, 'trace'>, corners: readonly Corner[], atM: number, toM?: number): Moment {
  const t = post.trace, L = t.lengthM, f = Math.min(1, atM / L), a = cornerAt(corners, f, L), name = (c?: Corner) => (c ? `C${c.n}` : null)
  if (toM === undefined) return { corner: name(a), from: f, text: [name(a), clock(atFraction(t.t, f)), `${kmh(atFraction(t.speed, f))} ${U.speed}`].filter(Boolean).join(' · ') }
  const g = Math.min(1, toM / L), inside = corners.filter((c) => c.apex >= f && c.apex <= g), first = inside[0] ?? a, last = inside[inside.length - 1] ?? first
  const corner = first && last && first !== last ? `C${first.n} to C${last.n}` : name(first)
  return { corner, from: f, to: g, text: [corner, `${clock(atFraction(t.t, f))} to ${clock(atFraction(t.t, g))}`, `slowest ${kmh(least(t, f, g))} ${U.speed}`].filter(Boolean).join(' · ') }
}
export const isQuestion = (c: Pick<Comment, 'text' | 'replyTo'>): boolean => !c.replyTo && c.text.includes('?')
