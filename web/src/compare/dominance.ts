// Who is quicker where (WEB-205): each part of the track for the lap that was quickest through it, or for nobody, where the two
// quickest are level (types.ts partLevel); and the same as a ramp, how fast time is won or lost at every metre. Pure; compare/check.ts holds it.

import { type Aligned, type CompareAnswer, type Part, partLevel } from './types'

const SHORT_M = 25   // a way shorter than this is drawn with the corner after it
/** `parts`: its indexes in the answer. `winner`: a slot; null: level. `marginMs`: to the second quickest. */
export interface Stretch extends Omit<Part, 'corner'> { corner?: number; parts: number[]; winner: number | null; marginMs: number }

export function dominance(a: Pick<CompareAnswer, 'laps' | 'parts'>): Stretch[] {
  const m = a.laps[0]?.lap.lengthM ?? 0, out: Stretch[] = []
  let held: { part: Part; k: number } | null = null
  a.parts.forEach((p, k) => {
    // (The way to the line has no corner after it.)
    if (!p.corner && a.parts[k + 1]?.corner && (p.to - p.from) * m < SHORT_M) { held = { part: p, k }; return }
    const ms = p.ms.map((v, i) => v + (held?.part.ms[i] ?? 0)), order = ms.map((_, i) => i).sort((x, y) => ms[x]! - ms[y]! || x - y)
    const marginMs = order.length > 1 ? ms[order[1]!]! - ms[order[0]!]! : 0
    out.push({ name: p.name, ...(p.corner ? { corner: p.corner } : {}), from: held?.part.from ?? p.from, to: p.to, ms, parts: held ? [held.k, k] : [k], marginMs,
      level: p.level, winner: order.length > 1 && marginMs >= partLevel(p, order[0], order[1]) ? order[0]! : null })
    held = null
  })
  return out
}

/** How many stretches each slot has, and how many are level. */
export function tally(s: readonly Stretch[], slots: number): { won: number[]; level: number; of: number } {
  const won = Array.from({ length: slots }, (_, i) => s.filter((x) => x.winner === i).length)
  return { won, level: s.length - won.reduce((p, q) => p + q, 0), of: s.length }
}
/** "You are quicker in 3 of 17 parts, level in 6." */
export function tallySays(s: readonly Stretch[], names: readonly string[], focus: number): string {
  const { won, level, of } = tally(s, names.length), me = names[focus]!, n = won[focus]!
  return `${me} ${me.toLowerCase() === 'you' ? 'are' : 'is'} quicker in ${n || 'none'} of ${of} parts${level ? `, level in ${level}` : ''}.`
}

export const RAMP = 0.01   // s of a metre, either way: the ends of the ramp
const OVER_M = 30
/** Time the lap loses (above 0) or wins on the reference at each sample, seconds to a metre, over the 30 m around it. */
export function gainRamp(ref: Aligned, lap: Aligned): number[] {
  const a = ref.lap, b = lap.lap, n = a.t.length, step = a.lengthM / (n - 1), h = Math.max(1, Math.round(OVER_M / 2 / step))
  return a.t.map((_, i) => {
    const p = Math.max(0, i - h), q = Math.min(n - 1, i + h), d = b.t[q]! - a.t[q]! - (b.t[p]! - a.t[p]!)
    return Math.min(RAMP, Math.max(-RAMP, d / ((q - p) * step)))
  })
}
