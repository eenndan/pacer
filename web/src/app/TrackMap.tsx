// Thin Preact wrapper over TrackMapView. The view owns the canvas; Preact only forwards prop
// changes. markerRef.current is set to the view's setMarker so a video-sync loop can move the
// marker every frame without re-rendering anything.

import { useEffect, useRef } from 'preact/hooks'
import { arrive } from './canvas'
import type { Session } from '../contracts'
import { TrackMapView } from './trackMapView'

export interface MarkerRef {
  current: ((sampleIdx: number | null) => void) | null
}

export interface TrackMapProps {
  session: Session
  lapN: number | null
  secondaryLapN?: number | null
  /** WEB-35: draw the secondary lap's place at the marker's (the desktop's compare ghost). */
  ghost?: boolean
  markerRef: MarkerRef
  /** Accepted for symmetry with SpeedChart; the map does not scrub yet. */
  onScrub?: (sampleIdx: number) => void
  class?: string
  /** WEB-54: the sector lines (Session.sectorLines), redrawn when `sectorsRev` moves. */
  sectors?: readonly (readonly number[])[] | undefined
  sectorsRev?: number | undefined
  /** WEB-54: set to the view's setSectors, for a redraw straight from a store change. */
  sectorsRef?: { current: TrackMapView | null }
}

export function TrackMap({ session, lapN, secondaryLapN = null, ghost = false, markerRef, class: cls, sectors, sectorsRev, sectorsRef }: TrackMapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<TrackMapView | null>(null)

  useEffect(() => {
    const view = new TrackMapView(canvasRef.current!)
    viewRef.current = view
    markerRef.current = (i) => view.setMarker(i)
    if (sectorsRef) sectorsRef.current = view
    return () => {
      if (viewRef.current === view) viewRef.current = null
      markerRef.current = null
      if (sectorsRef) sectorsRef.current = null
      view.destroy()
    }
  }, [markerRef])

  useEffect(() => {
    viewRef.current?.setSession(session, true)
  }, [session])

  useEffect(() => {
    viewRef.current?.setLaps(lapN, secondaryLapN, ghost)
    arrive(canvasRef.current, `${lapN} ${secondaryLapN} ${ghost}`)
  }, [session, lapN, secondaryLapN, ghost])

  useEffect(() => {
    viewRef.current?.setSectors(sectors ?? null)
  }, [session, sectors, sectorsRev])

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
