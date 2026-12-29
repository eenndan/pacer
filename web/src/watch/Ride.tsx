// A lap without a film, in Watch: driven on its track with a camera that goes along, and beside it the lap it is held against (SRV-101, docs/walks/2026-12-29-without-films.md).
// The whole line with a dot on it was one picture for every lap of a track, and eight of eight left at the second or third. The painter is Compare's, where no lap has a film.
import { useCallback, useMemo } from 'preact/hooks'
import { DriveMap, type Join } from '../compare/DriveMap'
import type { CornerCard } from '../compare/types'
import type { LapTrace } from '../social/contracts'
import type { Corner } from '../social/learn'
import type { Ticker } from '../social/watchHud'

export default function Ride(props: { lap: LapTrace; other: LapTrace | null; corners: readonly Corner[]; tick: Ticker; tall: boolean }) {
  const { lap, other, corners, tick } = props, laps = useMemo(() => (other ? [lap, other] : [lap]), [lap, other])
  const cards = useMemo(() => corners.map(({ n, enter, apex, exit }) => ({ n, enter, apex, exit, part: -1, laps: [] }) as unknown as CornerCard), [corners])
  const join = useCallback<Join>((move) => tick.on((_, seen) => move(seen)), [tick])
  return <DriveMap laps={laps} corners={cards} join={join} near={props.tall ? 1.5 : 1} north inset={false} label="The lap driven again on its track" />
}
