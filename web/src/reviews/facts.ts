// What was measured in a corner, in words (WEB-220). Filled in by itself beside a note, and never typed: the lap reviewed against the other.
import { U, kmh } from '../app/format'
import { CORNER_LEVEL } from '../compare/types'
import { BRAKE_M, type CornerRow } from '../social/learn'

export interface Fact { text: string; tone: 'loss' | 'gain' | 'even' }
export function factsIn(r: CornerRow): Fact[] {
  const out: Fact[] = [{ text: Math.abs(r.dMs) < CORNER_LEVEL ? 'Level' : `${r.dMs > 0 ? '+' : '−'}${(Math.abs(r.dMs) / 1000).toFixed(2)} s`, tone: Math.abs(r.dMs) < CORNER_LEVEL ? 'even' : r.dMs > 0 ? 'loss' : 'gain' }]
  const { a, b } = r
  if (a.brakeM !== null && b.brakeM !== null && Math.abs(a.brakeM - b.brakeM) >= BRAKE_M) out.push({ text: `Brakes ${Math.round(Math.abs(a.brakeM - b.brakeM) * U.m)} ${U.dist} ${a.brakeM > b.brakeM ? 'earlier' : 'later'}`, tone: 'even' })
  for (const [k, where] of [['min', 'at the slowest point'], ['exit', 'on the way out']] as const) {
    const d = Number(kmh(a[k])) - Number(kmh(b[k]))
    if (Math.abs(d) >= 2) out.push({ text: `${Math.abs(d)} ${U.speed} ${d < 0 ? 'slower' : 'quicker'} ${where}`, tone: 'even' })
  }
  return out
}
/** Words to begin a note with, by what the figures show: a tap puts them in the field. */
export function starters(r: CornerRow, kind: 'keep' | 'try' | 'question'): string[] {
  const { a, b } = r, early = a.brakeM !== null && b.brakeM !== null && a.brakeM - b.brakeM >= BRAKE_M, slow = Number(kmh(b.min)) - Number(kmh(a.min)) >= 2, exit = Number(kmh(b.exit)) - Number(kmh(a.exit)) >= 2
  if (kind === 'keep') return ['Good speed here, keep it.', 'This is how to take it.', 'Lovely exit.']
  if (kind === 'question') return [...(early ? ['What do you brake by here?'] : []), ...(slow ? ['Could you carry more speed in?'] : []), 'What do you look at here?', 'Is there a bump on this line?'].slice(0, 3)
  return [...(early ? ['Brake a little later.'] : []), ...(slow ? ['Come off the brake sooner and roll more speed in.'] : []), ...(exit ? ['Get on the throttle sooner on the way out.'] : []), 'Turn in a little later.', 'Use all of the track on the way out.'].slice(0, 3)
}
