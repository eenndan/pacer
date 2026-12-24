// The demo's video panel (WEB-22) until its film is there (film.ts, WEB-176), and for good where that cannot be had: the
// picture is drawn, an "onboard view" of the track ahead, projected from the session's own x/y at the virtual clock's
// time, with the speed, in the film's colours. Same controls and lap clock as the Player; VirtualClockSync stands in for
// VideoSync, so the marker, chart scrub, Space and lap clicks run the code a real file runs.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { U } from '../app/format'
import { formatLapTime } from '../video/mediaClock'
import type { SyncApi } from '../app/VideoPanel'
import { change, film } from './film'
import { VirtualClockSync } from './virtualClock'

export interface DemoPlayerProps {
  session: Session
  lapN: number | null
  onFrame?: (sampleIdx: number, mediaT: number) => void
  apiRef?: { current: VirtualClockSync | null }
  /** WEB-176: the film is about to take this view's place; what the player it gets is to go on from. */
  carry: (go: (to: SyncApi) => void) => void
  /** This browser could not play it. */
  noFilm: boolean
}

// The look is app.css's `.player` (WEB-27), the same as the real Player's.
const PLAY = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" /></svg>
const PAUSE = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z" /></svg>

const AHEAD_M = 140 // how far up the road is drawn
const HALF_W = 4.5 // half the track's width, m
const EYE_M = 1.1 // the camera's height over the road

/** The session's position, heading and speed at media time `t`, interpolated between fixes. */
function poseAt(s: Session, idx: number, t: number) {
  const m = s.mediaT
  let i = idx
  if (i > 0 && m[i]! > t) i--
  const j = Math.min(i + 1, m.length - 1)
  const f = j > i ? Math.min(Math.max((t - m[i]!) / (m[j]! - m[i]!), 0), 1) : 0
  const lerp = (a: Float64Array) => a[i]! + (a[j]! - a[i]!) * f
  return { i, x: lerp(s.x), y: lerp(s.y), d: lerp(s.dist), v: lerp(s.speed) }
}

function draw(c: HTMLCanvasElement, s: Session, idx: number, t: number): void {
  const dpr = devicePixelRatio || 1
  const W = Math.max(1, Math.round(c.clientWidth * dpr))
  const H = Math.max(1, Math.round(c.clientHeight * dpr))
  if (c.width !== W || c.height !== H) {
    c.width = W
    c.height = H
  }
  const g = c.getContext('2d')
  if (!g) return
  const p = poseAt(s, idx, t)
  const n = s.x.length
  // Heading: towards the point ~6 m on, which steadies the 10 Hz fixes.
  let k = p.i + 1
  while (k < n - 1 && s.dist[k]! - p.d < 6) k++
  let hx = s.x[k]! - p.x
  let hy = s.y[k]! - p.y
  const hl = Math.hypot(hx, hy) || 1
  hx /= hl
  hy /= hl
  const horizon = H * 0.42
  const F = W * 0.9
  const sky = g.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#5f9bd1')
  sky.addColorStop(1, '#cfe3f0')
  g.fillStyle = sky
  g.fillRect(0, 0, W, horizon)
  g.fillStyle = '#5d9a4c'
  g.fillRect(0, horizon, W, H - horizon)
  // Ground point (wx, wy) → screen, in the kart's frame; null behind the eye.
  const proj = (wx: number, wy: number): [number, number] | null => {
    const dx = wx - p.x
    const dy = wy - p.y
    const z = dx * hx + dy * hy
    const lat = dx * -hy + dy * hx
    if (z < 1.5) return null
    return [W / 2 - (lat / z) * F, horizon + (EYE_M / z) * F]
  }
  const left: [number, number][] = []
  const right: [number, number][] = []
  for (let j = Math.max(p.i - 2, 0); j < n - 1 && s.dist[j]! - p.d < AHEAD_M; j++) {
    const nx = -(s.y[j + 1]! - s.y[j]!)
    const ny = s.x[j + 1]! - s.x[j]!
    const nl = Math.hypot(nx, ny) || 1
    const a = proj(s.x[j]! + (nx / nl) * HALF_W, s.y[j]! + (ny / nl) * HALF_W)
    const b = proj(s.x[j]! - (nx / nl) * HALF_W, s.y[j]! - (ny / nl) * HALF_W)
    if (a && b) {
      left.push(a)
      right.push(b)
    }
  }
  if (left.length > 1) {
    g.beginPath()
    left.forEach(([x, y], q) => (q ? g.lineTo(x, y) : g.moveTo(x, y)))
    for (let q = right.length - 1; q >= 0; q--) g.lineTo(right[q]![0], right[q]![1])
    g.closePath()
    g.fillStyle = '#585c64'
    g.fill()
    g.lineWidth = 2 * dpr
    g.strokeStyle = '#e8eaed'
    for (const edge of [left, right]) {
      g.beginPath()
      edge.forEach(([x, y], q) => (q ? g.lineTo(x, y) : g.moveTo(x, y)))
      g.stroke()
    }
  }
  g.fillStyle = '#e8eaed'
  g.font = `600 ${Math.round(34 * dpr)}px system-ui,-apple-system,sans-serif`
  g.textBaseline = 'bottom'
  g.fillText(`${Math.round(p.v * U.kmh)} ${U.speed}`, 16 * dpr, H - 14 * dpr)
  g.font = `${Math.round(12 * dpr)}px system-ui,-apple-system,sans-serif`
  g.textBaseline = 'top'
  g.fillStyle = '#15181d'
  g.fillText('SYNTHETIC DEMO — drawn from the telemetry, not filmed', 12 * dpr, 10 * dpr)
}

/** A slow machine may have no idle moment at all: the film was then never asked for, and "loading" stood there for good (WEB-264). */
const LATEST = { timeout: 2000 } as IdleRequestOptions & number   // setTimeout, where there is no other, takes it for 0

export default function DemoPlayer(props: DemoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const clockRef = useRef<HTMLSpanElement>(null)
  const syncRef = useRef<VirtualClockSync | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const [playing, setPlaying] = useState(false)
  const [none, setNone] = useState(props.noFilm)

  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const sync = new VirtualClockSync(props.session)
    syncRef.current = sync
    if (props.apiRef) props.apiRef.current = sync
    sync.onPlayState = setPlaying
    let at: [number, number] = [0, props.session.mediaT[0] ?? 0]
    const off = sync.onFrame((idx, t) => {
      at = [idx, t]
      const p = propsRef.current
      p.onFrame?.(idx, t)
      draw(c, p.session, idx, t)
      const lap = p.lapN === null ? undefined : p.session.laps.find((l) => l.n === p.lapN)
      const el = clockRef.current
      if (el) el.textContent = lap ? formatLapTime(t - lap.startMediaT) : formatLapTime(t)
    })
    const ro = new ResizeObserver(() => draw(c, propsRef.current.session, at[0], at[1]))
    ro.observe(c)
    sync.seek(props.session.mediaT[0] ?? 0)
    let stop: (() => boolean) | null = null, gone = false
    if (!props.noFilm) (window.requestIdleCallback ?? setTimeout)(() => {
      if (!gone) void film().then((f) => { if (gone) return; if (f) stop = change(sync, f, props.carry); else setNone(true) })
    }, LATEST)
    return () => {
      gone = true
      const over = stop?.()
      ro.disconnect()
      off()
      syncRef.current = null
      if (over) return   // the film's player ends the clock, and takes its place in apiRef
      sync.destroy()
      if (props.apiRef && props.apiRef.current === sync) props.apiRef.current = null
    }
  }, [props.session])

  // A lap change shows that lap's start, paused (unless playLap already started it).
  useEffect(() => {
    const sync = syncRef.current
    if (!sync || props.lapN === null) return
    const lap = props.session.laps.find((l) => l.n === props.lapN)
    if (lap && sync.lapN !== lap.n) sync.showLap(lap)
  }, [props.lapN, props.session])

  const toggle = (): void => syncRef.current?.toggle()
  return (
    <div class="player">
      <canvas ref={canvasRef} class="player-pic" onClick={toggle} aria-label="Synthetic onboard view" />
      <div class="player-row">
        <button type="button" class="player-btn" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? PAUSE : PLAY}
        </button>
        <span class="player-note">{none ? 'No video: drawn from the laps' : 'The video is loading…'}</span>
        <span ref={clockRef} class="player-clock" aria-label="lap time">
          0:00.000
        </span>
      </div>
    </div>
  )
}
