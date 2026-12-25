// Why a ⚠ lap is out of the bests, in the desktop's sentence: the Stats tables' hovers and the Laps table's.

import type { Session } from '../contracts'
import { pyFixed } from './ideal'

const DROPOUT = 'GPS dropout in this lap or at its line — its time, distance and map are less reliable.'

/** chapters._numbers / _files (_MAX_NAMED_SKIPS = 3). */
function names(m: [number, string][]): string {
  const nums = m.map(([n]) => String(n))
  const numbers = nums.length === 1 ? `chapter ${nums[0]}` : `chapters ${nums.slice(0, -1).join(', ')} and ${nums.at(-1)}`
  const files = m.slice(0, 3).map(([, f]) => f).join(', ') + (m.length > 3 ? `, +${m.length - 3} more` : '')
  return `${numbers}, ${files}`
}

/** A ⚠ lap's sentence (Session.lap_warnings, a dropout's None → lap_table.DROPOUT_TOOLTIP). */
export function warnTip(n: number, s: Session): string {
  const w = s.stats?.cellTip?.warn.find((x) => x[0] === n)
  if (!w) return DROPOUT
  if (typeof w[1] === 'number' && s.drifted?.includes(n)) return `GPS drifted by up to ${pyFixed(w[1], 0)} m in lap ${n}: the kart drove the road of your other laps, but its time is in doubt, so it is kept out of the bests.`
  if (typeof w[1] === 'number') return `Lap ${n} left the line your other laps drive by ${pyFixed(w[1], 0)} m, so it is kept out of the bests.`
  return `Lap ${n} was timed across ${w[2] ? 'a chapter that could not be read' : 'a missing chapter'} (${names(w[1])}), so its ` +
    'time is wrong and it is kept out of the bests.'
}
