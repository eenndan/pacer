import { useMemo, useRef } from 'preact/hooks'
import type { PlayerSide } from '../compare/ComparePlayer'
import { Chase } from './Chase'
import type { Pair } from './usePair'

/** The player's two laps; one without a video is shown from above. `moved`: tell it each place the player tells. */
export function useSides(pair: Pair): { sides: readonly [PlayerSide, PlayerSide]; moved: (f: number) => void } {
  const all = useRef(new Set<(f: number) => void>()).current, at = useRef(0)
  const join = (move: (f: number) => void) => { all.add(move); move(at.current); return () => void all.delete(move) }
  const sides = useMemo(() => pair.sides.map((s, i) => (s.clip || s.empty ? s : { ...s, empty: <Chase cmp={pair.cmp} slot={i as 0 | 1} join={join} /> })) as [PlayerSide, PlayerSide], [pair])
  const moved = useRef((f: number) => { at.current = f; for (const m of all) m(f) }).current
  return { sides, moved }
}
