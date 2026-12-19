// Dev page (/dev-map.html): the fixture session's fastest lap on the map and chart, with the
// marker animated along it in real time, as the video-sync loop will drive it. Dragging on the
// chart scrubs and pauses the animation for two seconds. Also prints the cost of one setMarker.

import { h, render } from 'preact'
import { makeFixtureSession } from '../fixtures/session'
import { SpeedChart } from './SpeedChart'
import { TrackMap, type MarkerRef } from './TrackMap'

const session = makeFixtureSession()
const lapN = session.summary.fastestN
const lap = session.laps.find((l) => l.n === lapN)!
const secondaryLapN = session.laps.find((l) => l.valid && l.n !== lapN)?.n ?? null
const mapMarker: MarkerRef = { current: null }
const chartMarker: MarkerRef = { current: null }
let pausedUntil = 0
let idx = lap.startIdx

let tNow = lap.startT

const onScrub = (i: number) => {
  idx = i
  tNow = session.t[i]!
  pausedUntil = performance.now() + 2000
  mapMarker.current?.(i)
}

render(h(TrackMap, { session, lapN, secondaryLapN, markerRef: mapMarker }), document.getElementById('map')!)
render(
  h(SpeedChart, { session, lapN, secondaryLapN, markerRef: chartMarker, onScrub }),
  document.getElementById('chart')!,
)

function measure(name: string, f: ((i: number | null) => void) | null): string {
  if (!f) return `${name}: n/a`
  const t0 = performance.now()
  for (let k = 0; k < 1000; k++) f(lap.startIdx + (k % (lap.endIdx - lap.startIdx)))
  const ms = (performance.now() - t0) / 1000
  return `${name} setMarker ${(ms * 1000).toFixed(1)} µs/call`
}

// Preact runs effects after paint, so the views (and markerRef) exist a tick later.
setTimeout(() => {
  const costs = [measure('map', mapMarker.current), measure('chart', chartMarker.current)]
  ;(window as unknown as { markerCost: string[] }).markerCost = costs
  document.getElementById('info')!.textContent =
    `lap ${lapN} (fastest) vs lap ${secondaryLapN} · ${costs.join(' · ')} (1000 calls each)`
  let last = performance.now()
  const tick = (now: number) => {
    const dt = (now - last) / 1000
    last = now
    if (now >= pausedUntil) {
      // Advance in real time along the lap's GPS clock, looping.
      tNow += dt
      if (tNow >= lap.endT) tNow = lap.startT
      if (session.t[idx]! > tNow) idx = lap.startIdx
      while (idx < lap.endIdx && session.t[idx + 1]! <= tNow) idx++
      mapMarker.current?.(idx)
      chartMarker.current?.(idx)
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}, 100)
