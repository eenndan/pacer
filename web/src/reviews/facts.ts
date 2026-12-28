// What was measured in a corner, in words (WEB-220). Filled in by itself beside a note, and never typed: the lap reviewed against the other.
import { U, kmh } from '../app/format'
import { type CornerRow, differsIn } from '../social/learn'

export interface Fact { text: string; tone: 'loss' | 'gain' | 'even' }
export function factsIn(r: CornerRow): Fact[] {
  const out: Fact[] = [{ text: Math.abs(r.dMs) < r.levelMs ? 'Too close for GPS to tell' : `${(Math.round(Math.abs(r.dMs) / 10) / 100).toFixed(2)} s ${r.dMs > 0 ? 'slower' : 'quicker'}`, tone: Math.abs(r.dMs) < r.levelMs ? 'even' : r.dMs > 0 ? 'loss' : 'gain' }]
  const { a, b } = r, is = differsIn(r)
  if (is.brakeM) out.push({ text: `Brakes ${Math.round(Math.abs(is.brakeM) * U.m)} ${U.dist} ${is.brakeM > 0 ? 'earlier' : 'later'}`, tone: 'even' })
  for (const [k, where] of [['min', 'at the slowest point'], ['exit', 'on the way out']] as const) {
    const d = Number(kmh(a[k])) - Number(kmh(b[k]))
    if (is[k]) out.push({ text: `${Math.abs(d)} ${U.speed} ${d < 0 ? 'slower' : 'quicker'} ${where}`, tone: 'even' })
  }
  return out
}
/** Words to begin a note with: a tap puts them in the field. Of what to do, only what was measured here: a pedal and the hands on the wheel are in no GPS (WEB-334). */
export function starters(r: CornerRow, kind: 'keep' | 'try' | 'question'): string[] {
  const is = differsIn(r), early = is.brakeM > 0, slow = is.min < 0, exit = is.exit < 0, won = -r.dMs >= r.levelMs
  if (kind === 'keep') return [...(is.min > 0 ? ['Good speed at the slowest point, keep it.'] : []), ...(is.exit > 0 ? ['Lovely exit.'] : []), ...(won ? ['Quicker here. This is how to take it.'] : []), 'Leave it as it is.'].slice(0, 3)
  if (kind === 'question') return [...(early ? ['What do you brake by here?'] : []), ...(slow ? ['Could you carry more speed in?'] : []), 'What do you look at here?', 'Is there a bump on this line?'].slice(0, 3)
  return [...(early ? ['Brake a little later.'] : []), ...(slow ? ['Keep more speed at the slowest point.'] : []), ...(exit ? ['Leave the corner with more speed.'] : []), ...(is.entry < 0 ? ['Come in with more speed.'] : []), ...(r.dMs >= r.levelMs ? ['Watch both laps here, side by side.'] : [])].slice(0, 3)
}
