// Thin Preact wrapper over TrackMapView. The view owns the canvas; Preact only forwards prop
// changes. markerRef.current is set to the view's setMarker so a video-sync loop can move the
// marker every frame without re-rendering anything.

import { useEffect, useRef } from 'preact/hooks'
import type { Session } from '../contracts'
import { TrackMapView } from './trackMapView'

export interface MarkerRef {
  current: ((sampleIdx: number | null) => void) | null
}

export interface TrackMapProps {
  session: Session
  lapN: number | null
  secondaryLapN?: number | null
  markerRef: MarkerRef
  /** Accepted for symmetry with SpeedChart; the map does not scrub yet. */
  onScrub?: (sampleIdx: number) => void
  class?: string
}

export function TrackMap({ session, lapN, secondaryLapN = null, markerRef, class: cls }: TrackMapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<TrackMapView | null>(null)

  useEffect(() => {
    const view = new TrackMapView(canvasRef.current!)
    viewRef.current = view
    markerRef.current = view.setMarker.bind(view)
    return () => {
      if (viewRef.current === view) viewRef.current = null
      markerRef.current = null
      view.destroy()
    }
  }, [markerRef])

  useEffect(() => {
    viewRef.current?.setSession(session)
  }, [session])

  useEffect(() => {
    viewRef.current?.setLaps(lapN, secondaryLapN)
  }, [session, lapN, secondaryLapN])

  return (
    <canvas
      ref={canvasRef}
      class={cls}
      role="img"
      aria-label="Track map"
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  )
}
