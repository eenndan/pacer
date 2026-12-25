// The laps a logger's own timer had (SRV-41), where its file has them: shown as that timer's beside ours, and nothing goes by them. DOM-free.
import type { Lap, Session } from '../contracts'

/** `laps`: [from, to, its time], seconds from the file's first position; `best`: the quickest it names; `dp`: the decimals its times are good for. */
export interface OwnLaps { laps: [number, number, number][]; best: number | null; dp: 1 | 2 | 3 }

/** Its time for this lap, where the two are of one and the same: its line may be another one, a little way before ours or after it. */
export function ownTime(s: Session, l: Lap): string | null {
  const own = s.raw.logger?.own, it = own?.laps.find(([a, b]) => Math.min(b, l.endT) - Math.max(a, l.startT) > 0.8 * (Math.max(b, l.endT) - Math.min(a, l.startT)))
  return own && it ? clock(it[2], own.dp) : null
}
export const clock = (s: number, dp: number): string => {
  const n = Math.round(s * 10 ** dp), m = Math.floor(n / (60 * 10 ** dp))
  return `${m}:${((n - m * 60 * 10 ** dp) / 10 ** dp).toFixed(dp).padStart(dp + 3, '0')}`
}
