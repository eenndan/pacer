// Thin Preact wrapper over SpeedChartView. markerRef.current is set to the view's setMarker so a
// video-sync loop can move the cursor every frame without re-rendering; onScrub is read through a
// ref so a new callback each render does not rebuild the view.

import { useStore } from './store'
import { useEffect, useRef } from 'preact/hooks'
import { arrive } from './canvas'
import type { Session } from '../contracts'
import { SpeedChartView } from './speedChartView'
import type { MarkerRef } from './TrackMap'

export interface SpeedChartProps {
  session: Session
  lapN: number | null
  secondaryLapN?: number | null
  /** WEB-35: the secondary is a reference the user picked: dashed, its Δ the pair's. */
  compare?: boolean
  markerRef: MarkerRef
  onScrub?: (sampleIdx: number) => void
  class?: string
}

export function SpeedChart({
  session,
  lapN,
  secondaryLapN = null,
  compare = false,
  markerRef,
  onScrub,
  class: cls,
}: SpeedChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<SpeedChartView | null>(null)
  const scrubRef = useRef(onScrub)
  scrubRef.current = onScrub

  useEffect(() => {
    const view = new SpeedChartView(canvasRef.current!)
    view.onScrub = (i) => scrubRef.current?.(i)
    viewRef.current = view
    markerRef.current = (i) => view.setMarker(i)
    return () => {
      if (viewRef.current === view) viewRef.current = null
      markerRef.current = null
      view.destroy()
    }
  }, [markerRef])

  const late = useStore((s) => s.late)   // WEB-36: brake / coast re-derived in place
  const sectorsRev = useStore((s) => s.sectorsRev)   // WEB-55: the boundary guides follow the lines
  useEffect(() => {
    viewRef.current?.setSession(session)
  }, [session, late])

  // The label follows the laps drawn (WEB-42): set on the element, not through state, so a lap
  // change costs no re-render. `late` too (WEB-45): setSession above clears the laps, so the late
  // message left the chart blank until the next lap change.
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.setLaps(lapN, secondaryLapN, compare)
    arrive(canvasRef.current, `${lapN} ${secondaryLapN} ${compare}`)
    canvasRef.current?.setAttribute('aria-label', view.describe())
  }, [session, late, lapN, secondaryLapN, compare, sectorsRev])

  return (
    <canvas
      ref={canvasRef}
      class={cls}
      role="img"
      aria-label="Speed against distance"
      style={{ display: 'block', width: '100%', height: '100%', cursor: 'crosshair' }}
    />
  )
}
