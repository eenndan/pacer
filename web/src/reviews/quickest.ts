// The lap a driver's own page holds theirs against (social/heldTo.ts): the quickest of another driver there, in the same class and weather. A review held it against its writer alone, and three of three coaches wrote
// "it is not turn 2" to whoever lost 0.43 s there to the quickest, for they lose there themselves (SRV-101 at a desk; SRV-97.18). Both are so, and each says against whom.
import { useEffect, useState } from 'preact/hooks'
import { boardNear } from '../boards/places'
import { factsOf } from '../community/facts'
import type { LapPost } from '../social/contracts'
import { topOf } from './facts'
import type { CornerRow } from '../social/learn'

export interface Quickest { lap: LapPost; rows: readonly CornerRow[]; /** Nobody is quicker there, its driver neither. */ first: boolean }
/** Null also where it could not be had, or goes another way round, so that its corners say nothing of these. */
async function quickest(lap: LapPost, vs: LapPost | null): Promise<Quickest | null> {
  const board = await boardNear(lap.track.id, { vehicleClass: lap.vehicleClass, conditions: lap.conditions }, { first: 2 }), top = topOf(board.rows.map((r) => r.post), lap, vs)
  if (!top) return null
  const f = await factsOf(lap, top.lap)
  return f.laps[1]?.real ? { ...top, rows: f.compared.rows } : null
}
/** "Hana Weiss, the quickest here"; of the reader's own lap "you, ...". */
export const whomSaid = (q: Pick<Quickest, 'lap' | 'first'>): string => `${q.lap.mine ? 'you' : q.lap.author.name}, the quickest ${q.first ? '' : 'other driver '}here`
/** Undefined: it is still looked for. */
export function useQuickest(lap: LapPost, vs: LapPost | null, off = false): Quickest | null | undefined {
  const [got, set] = useState<Quickest | null | undefined>(undefined)
  useEffect(() => { let on = true; set(undefined); if (!off) void quickest(lap, vs).then((q) => { if (on) set(q) }, () => { if (on) set(null) }); return () => { on = false } }, [lap.id, vs?.id, off])
  return got
}
/** As a name in a row: the first of it. */
export const short = (q: Quickest): string => (q.lap.mine ? 'You' : q.lap.author.name.split(' ')[0]!)
