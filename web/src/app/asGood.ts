// SRV-30: the laps that are as good as the best, as far as this recording's GPS can tell. The limit is the one two laps of it are compared by
// (compare/level.ts), of which how far each lap's time is known (analysis/open.ts) is a part, as it goes with a lap that is posted.
import { median } from '../analysis/np'
import { openMsOf } from '../analysis/open'
import type { Session } from '../contracts'
import { clockLevel, isLevel, LAP_LEVELS } from '../compare/level'
import { LEVEL_S } from '../compare/types'
import { traceOfLap } from '../social/fromSession'

export interface AsGood { laps: number[]; levelS: number }
const known = [new WeakMap<object, AsGood | null>(), new WeakMap<object, AsGood | null>()] as const, MOST_S = LAP_LEVELS.at(-1)!
/** `guessed`: over a start line that was guessed too: how far its GPS can be trusted is the same (SRV-100). */
export function asGood(s: Session, guessed = false): AsGood | null {
  const by = s.steady ?? s.laps, kept = known[+guessed]!, had = kept.get(by)   // SRV-35: the limit is another once the drift is known
  if (had !== undefined) return had
  const best = s.laps.find((l) => l.n === s.summary.fastestN), trace = best && (guessed || !s.track.provisional) ? traceOfLap(s, best) : null
  let is: AsGood | null = null
  if (best && trace) {
    // one limit for the page: what this lap and those near it ask for as a pair, the middle of them
    const near = s.laps.filter((l) => l !== best && l.clean && isLevel(l.timeS - best.timeS, Math.max(MOST_S, openMsOf(s, best) / 1000, openMsOf(s, l) / 1000)))
    const levelS = near.length ? median(near.map((l) => clockLevel({ trace }, { trace: traceOfLap(s, l) ?? undefined }))) : clockLevel({ trace })
    is = { levelS, laps: near.filter((l) => isLevel(l.timeS - best.timeS, levelS)).map((l) => l.n) }
  }
  kept.set(by, is)
  return is
}
/** Whether its clock is worse than what the desktop's step of 0.07 s was measured on. */
export const rough = (a: AsGood | null): a is AsGood => !!a && a.levelS > LEVEL_S
/** Two decimals of a step that is known so well, one of the rest. */
export const secs = (v: number): string => v.toFixed(v > 0.25 ? 1 : 2)
const names = (n: readonly number[]): string => `${n.length > 1 ? 'Laps' : 'Lap'} ${n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0]}`
export function goodSays({ laps, levelS }: AsGood): string {
  if (!laps.length) return ''
  return `${laps.length > 4 ? `${laps.length} more laps` : names(laps)} may be as good: GPS cannot tell laps under ${secs(levelS)} s apart here.`
}
/** A row of Stats ▸ Moments about the best lap, with that limit in place of the desktop's, or the best run of laps (`lap` false), without it. */
export function goodMoment(value: string, a: AsGood | null, lap = true): string {
  if (!rough(a)) return value
  const own = value.split(' · ').slice(0, 2).join(' · ')
  return lap && a.laps.length ? `${own} · ${names(a.laps)} ${a.laps.length > 1 ? 'are' : 'is'} level (under ${secs(a.levelS)} s, which GPS cannot tell apart here)` : own
}
