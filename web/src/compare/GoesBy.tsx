// What the corner times of two laps go by where GPS wandered (SRV-40, SRV-51): under a comparison, and under every post that has one (SRV-62).
import type { Aligned } from './types'

/** Lap `i` against the first. */
export const GoesBy = ({ laps, i = 1 }: { laps: readonly Aligned[] | undefined; i?: number }) => {
  const lap = laps?.[i], two = [laps?.[0], lap]
  const says = !lap ? null : lap.filmed ? `Placed by the two films${lap.lent?.by ? `, as read in ${lap.lent.by}’s browser` : ''}.` : two.some((l) => l?.drifts) ? 'Corner times go by GPS, which drifted on these laps.' : two.some((l) => l?.driftless) ? 'GPS drift taken out.' : null
  return says ? <p class="k-meta">{says} Lap times as measured.</p> : null
}
