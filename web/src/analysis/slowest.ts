// The slowest time through each corner over the clean laps (SRV-103): the one figure that the desktop's table (statsTables.ts cornerRows) has none of. One lap behind another kart made C5's spread 0.99 s, and the
// table said nothing of which. By that table's own rules, from the times that the page has: what it is counted over is what "Best" is counted over (slowest_check.ts).
import type { Session } from '../contracts'
import { pyFixed } from './ideal'

/** By the corners' order; "—" where no lap has a time that counts. `of`: another end of the same times, for the check. */
export const slowest = (s: Session, of = Math.max): string[] => (s.corners?.list ?? []).map((_, k) => {
  const t = (s.stats?.byLap?.rows ?? []).flatMap((r) => { const at = r.muted[k] ? undefined : s.laps.find((l) => l.n === r.n)?.corners?.[k]?.timeS; return at !== undefined && Number.isFinite(at) ? [at] : [] })
  return t.length ? pyFixed(of(...t), 2) : '—'
})
