// What the corner times of two laps go by where GPS wandered (SRV-40, SRV-51): under a comparison, and under every post that has one (SRV-62).
import type { Aligned } from './types'

/** Lap `i` against the first. */
export const GoesBy = ({ laps, i = 1, matching }: { laps: readonly Aligned[] | undefined; i?: number; /** Their films are read just now: what is said may change under the reader (SRV-63). */ matching?: boolean }) => {
  // An answer turned for its reader is laid on the second: what was placed by the films is the first then (SRV-104.31).
  const lap = laps?.[0]?.filmed ? laps[0] : laps?.[i], two = [laps?.[0], lap]
  const says = !lap ? null : lap.filmed ? `Placed by the two films${lap.felt ? ', and in some corners by what the camera felt of the road' : ''}${lap.lent ? `, as read in ${lap.lent.by ? `${lap.lent.by}’s` : 'its author’s'} browser` : ''}.` : two.some((l) => l?.drifts) ? `Corner times go by GPS, which ${lap.roamM ? 'may have ' : ''}drifted on these laps.` : two.some((l) => l?.driftless) ? 'GPS drift taken out.' : null
  return says || matching ? <p class="k-meta">{says ? `${says} Lap times as measured.` : ''}{matching ? `${says ? ' ' : ''}The films are being matched: places and corner times may shift.` : ''}</p> : null
}
