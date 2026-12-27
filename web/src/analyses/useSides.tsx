import { useContext, useMemo, useRef } from 'preact/hooks'
import { lapLevel } from '../compare/level'
import type { PlayerSide } from '../compare/ComparePlayer'
import { Later } from '../social/ui'
import { Seat } from './seat'
import type { Pair } from './usePair'

const map = () => import('../compare/DriveMap').then((m) => ({ default: m.DriveMap }))   // few pairs have no video
type Move = (f: number) => void
/** The player's two laps; where one has no video both are driven on a map, once. `moved`: tell it each place the player tells. */
export function useSides(pair: Pair): { sides: readonly [PlayerSide, PlayerSide]; moved: Move; /** Under this many seconds the two are level, as Compare has it. */ level: number } {
  const seat = useContext(Seat), all = useRef(new Set<Move>()).current, at = useRef(0), hold = useRef((_: boolean) => {}), held = useRef((on: boolean) => hold.current(on)).current
  const join = useRef((move: Move) => { all.add(move); move(at.current); return () => void all.delete(move) }).current
  const sides = useMemo(() => {
    const { cmp } = pair, i = pair.sides.findIndex((s) => !s.clip && !s.empty)
    return pair.sides.map((s, k) => (k !== i ? s : { ...s, map: { id: (k ? pair.a : pair.b).id, held }, empty: <Later quiet load={map} with={{ laps: cmp.laps.map((l) => l.lap), slots: [0, seat], parts: cmp.parts, corners: cmp.corners, join, hold, label: 'No video: both laps on the track, from above' }} /> })) as [PlayerSide, PlayerSide]
  }, [pair, seat])
  const moved = useRef((f: number) => { at.current = f; for (const m of all) m(f) }).current
  return { sides, moved, level: lapLevel(pair.a, pair.b) }
}
