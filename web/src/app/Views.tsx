// The map and chart slots, connected to the store (WEB-18): the selected lap is drawn on both,
// and the shared marker (marker.ts) moves to the lap's start whenever the selection changes.

import { useEffect } from 'preact/hooks'
import { SpeedChart } from './SpeedChart'
import { useStore } from './store'
import { TrackMap } from './TrackMap'
import { chartMarker, mapMarker, scrubTo, setMarker } from './marker'

function useLapStartMarker(): void {
  const session = useStore((s) => s.session)
  const lapN = useStore((s) => s.selectedLapN)
  useEffect(() => {
    const lap = session?.laps.find((l) => l.n === lapN)
    // After the views' own effects (children run first), so both setters are registered.
    setMarker(lap ? lap.startIdx : null)
  }, [session, lapN])
}

/** WEB-31: the fastest lap, drawn thin beside a selected lap that is not it (null otherwise). */
function useBestBeside(): number | null {
  const session = useStore((s) => s.session)
  const lapN = useStore((s) => s.selectedLapN)
  const best = session?.summary.fastestN ?? null
  return lapN !== null && best !== null && lapN !== best ? best : null
}

export function MapView() {
  const session = useStore((s) => s.session)
  const lapN = useStore((s) => s.selectedLapN)
  const best = useBestBeside()
  useLapStartMarker()
  return session ? <TrackMap session={session} lapN={lapN} secondaryLapN={best} markerRef={mapMarker} /> : null
}

export function ChartView() {
  const session = useStore((s) => s.session)
  const lapN = useStore((s) => s.selectedLapN)
  const best = useBestBeside()
  useLapStartMarker()
  return session ? (
    <SpeedChart session={session} lapN={lapN} secondaryLapN={best} markerRef={chartMarker} onScrub={scrubTo} />
  ) : null
}
