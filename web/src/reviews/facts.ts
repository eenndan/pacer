// What was measured in a corner, in words (WEB-220). Filled in by itself beside a note, and never typed: the lap reviewed against the other.
import { U, kmh } from '../app/format'
import { BRAKE_M, type CornerRow } from '../social/learn'

export interface Fact { text: string; tone: 'loss' | 'gain' | 'even' }
export function factsIn(r: CornerRow): Fact[] {
  const out: Fact[] = [{ text: Math.abs(r.dMs) < r.levelMs ? 'Level' : `${r.dMs > 0 ? '+' : '−'}${(Math.round(Math.abs(r.dMs) / 10) / 100).toFixed(2)} s`, tone: Math.abs(r.dMs) < r.levelMs ? 'even' : r.dMs > 0 ? 'loss' : 'gain' }]
  const { a, b } = r
  if (a.brakeM !== null && b.brakeM !== null && Math.abs(a.brakeM - b.brakeM) >= BRAKE_M) out.push({ text: `Brakes ${Math.round(Math.abs(a.brakeM - b.brakeM) * U.m)} ${U.dist} ${a.brakeM > b.brakeM ? 'earlier' : 'later'}`, tone: 'even' })
  for (const [k, where] of [['min', 'at the slowest point'], ['exit', 'on the way out']] as const) {
    const d = Number(kmh(a[k])) - Number(kmh(b[k]))
    if (Math.abs(d) >= 2) out.push({ text: `${Math.abs(d)} ${U.speed} ${d < 0 ? 'slower' : 'quicker'} ${where}`, tone: 'even' })
  }
  return out
}
/** Words to begin a note with: a tap puts them in the field. Of what to do, only what was measured here: a pedal and the hands on the wheel are in no GPS (WEB-334). */
export function starters(r: CornerRow, kind: 'keep' | 'try' | 'question'): string[] {
  const { a, b } = r, early = a.brakeM !== null && b.brakeM !== null && a.brakeM - b.brakeM >= BRAKE_M, by = (k: 'entry' | 'min' | 'exit') => Number(kmh(b[k])) - Number(kmh(a[k])), slow = by('min') >= 2, exit = by('exit') >= 2, won = -r.dMs >= r.levelMs
  if (kind === 'keep') return [...(by('min') <= -2 ? ['Good speed at the slowest point, keep it.'] : []), ...(by('exit') <= -2 ? ['Lovely exit.'] : []), ...(won ? ['Quicker here. This is how to take it.'] : []), 'Leave it as it is.'].slice(0, 3)
  if (kind === 'question') return [...(early ? ['What do you brake by here?'] : []), ...(slow ? ['Could you carry more speed in?'] : []), 'What do you look at here?', 'Is there a bump on this line?'].slice(0, 3)
  return [...(early ? ['Brake a little later.'] : []), ...(slow ? ['Keep more speed at the slowest point.'] : []), ...(exit ? ['Leave the corner with more speed.'] : []), ...(by('entry') >= 2 ? ['Come in with more speed.'] : []), ...(r.dMs >= r.levelMs ? ['Watch both laps here, side by side.'] : [])].slice(0, 3)
}
