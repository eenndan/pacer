// The map and chart slots, connected to the store (WEB-18): the selected lap is drawn on both,
// and the shared marker (marker.ts) moves to the lap's start whenever the selection changes.

import { useEffect } from 'preact/hooks'
import { SpeedChart } from './SpeedChart'
import { pickedRef, refLapOf, shown, store, useStore } from './store'
import { TrackMap } from './TrackMap'
import { chartMarker, mapMarker, mapSectors, scrubTo, setMarker } from './marker'
import { LazyChartTools, LazyMapLine, LazySectors } from './lazySlots'
import './chartInk.css'

function useLapStartMarker(): void {
  const session = useStore(shown)
  const lapN = useStore((s) => s.selectedLapN)
  useEffect(() => {
    const lap = session?.laps.find((l) => l.n === lapN)
    // After the views' own effects (children run first), so both setters are registered.
    setMarker(lap ? lap.startIdx : null)
  }, [session, lapN])
}

/** WEB-31: the fastest lap, drawn thin beside a selected lap that is not it (null otherwise);
 *  WEB-35: the reference lap the user picked in its place. */
/** WEB-54: an Add sector click redraws the map inside the click (the store's subscriber runs in
 *  it), not after Preact's next render and effects — measured two frames later that way. */
function useSectorRedraw(): void {
  useEffect(() => store.subscribe((s) => {
    if (s.sectorsRev !== undefined) mapSectors.current?.setSectors(s.session?.sectorLines ?? null)
  }), [])
}

function useBestBeside(): number | null {
  const lapN = useStore((s) => s.selectedLapN)
  const ref = useStore(refLapOf)
  return lapN !== null && ref !== null && lapN !== ref ? ref : null
}

/** WEB-35: the picked reference's chip over the chart — the pair's legend (a solid swatch for the
 *  selected lap, a dashed one for the reference: told apart without colour) and its reset. Absent,
 *  and taking no room, until a reference is picked. */
function RefChip() {
  const ref = useStore(pickedRef)
  const lapN = useStore((s) => s.selectedLapN)
  const best = useStore((s) => s.session?.summary.fastestN ?? null)
  if (ref === null) return null
  const same = ref === lapN
  return (
    <button type="button" class="vs-chip" onClick={() => store.set({ refLapN: null })}
      title="Compare with the fastest lap again (C)"
      aria-label={`Comparing ${lapN !== null && !same ? `lap ${lapN} ` : ''}with lap ${ref}${ref === best ? ', the fastest' : ''}; reset to the fastest lap`}>
      {lapN !== null && !same ? <><i class="sw solid" />{lapN} </> : null}
      vs <i class="sw dash" />lap {ref}{same ? ' (this lap)' : ''} <span aria-hidden="true">×</span>
    </button>
  )
}

export function MapView() {
  const session = useStore((s) => s.session), view = useStore(shown)
  const lapN = useStore((s) => s.selectedLapN)
  const best = useBestBeside()
  const picked = useStore(pickedRef) !== null
  const rev = useStore((s) => s.sectorsRev)
  useLapStartMarker()
  useSectorRedraw()
  return session ? (
    <>
      <TrackMap session={view!} lapN={lapN} secondaryLapN={best} ghost={picked} markerRef={mapMarker} sectorsRef={mapSectors}
        sectors={session.sectorLines} sectorsRev={rev} />
      {!session.videoOnly ? <LazySectors session={session} /> : null}
      {session.laps.length && !session.videoOnly ? <LazyMapLine session={session} /> : null}
    </>
  ) : null
}

export function ChartView() {
  const session = useStore(shown)
  const lapN = useStore((s) => s.selectedLapN)
  const best = useBestBeside()
  const picked = useStore(pickedRef) !== null
  useLapStartMarker()
  return session ? (
    <>
      <SpeedChart session={session} lapN={lapN} secondaryLapN={best} compare={picked} markerRef={chartMarker} onScrub={scrubTo} />
      <div class="chart-tools chip-row" role="group" aria-label="Chart">
        <RefChip />
        {session.laps.length && !session.estimate ? <LazyChartTools session={session} /> : null}
      </div>
    </>
  ) : null
}
