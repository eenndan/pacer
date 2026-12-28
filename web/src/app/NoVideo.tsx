// A recording of another logger has no picture (WEB-285): in the video's place, its laps' line with the kart on it, on the same controls. The clock is
// the demo's (demo/virtualClock.ts), so Play, the lap rows, the passes and the marks run the code a video runs. Its own lazy chunk.

import { useEffect, useRef, useState } from 'preact/hooks'
import { filmAway } from '../analysis/beside'
import type { Session } from '../contracts'
import { VirtualClockSync } from '../demo/virtualClock'
import type { DemoPlayerProps } from '../demo/DemoPlayer'
import { formatLapTime } from '../video/mediaClock'
import { THEME } from './canvas'

const PLAY = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" /></svg>
const PAUSE = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z" /></svg>

/** The lap's line, whole, and the kart at `t` between two of its fixes. */
function draw(c: HTMLCanvasElement, s: Session, lapN: number | null, idx: number, t: number): void {
  const dpr = devicePixelRatio || 1, W = Math.max(1, Math.round(c.clientWidth * dpr)), H = Math.max(1, Math.round(c.clientHeight * dpr))
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
  const g = c.getContext('2d'), lap = s.laps.find((l) => l.n === lapN) ?? s.laps[0], n = s.x.length
  if (!g || !n) return
  const from = lap?.startIdx ?? 0, to = lap?.endIdx ?? n - 1, step = Math.max(1, Math.floor((to - from) / 4000))
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = from; i <= to; i += step) { x0 = Math.min(x0, s.x[i]!); x1 = Math.max(x1, s.x[i]!); y0 = Math.min(y0, s.y[i]!); y1 = Math.max(y1, s.y[i]!) }
  // The readout lies at the lower left (fullscreen.ts): where there is room for both, the line is over it.
  const pad = (H > 260 * dpr ? 24 : 16) * dpr, foot = H > 150 * dpr ? 84 * dpr : 0, k = Math.min((W - 2 * pad) / Math.max(1, x1 - x0), (H - foot - 2 * pad) / Math.max(1, y1 - y0))
  const at = (x: number, y: number): [number, number] => [W / 2 + (x - (x0 + x1) / 2) * k, (H - foot) / 2 - (y - (y0 + y1) / 2) * k]
  g.fillStyle = THEME.bg
  g.fillRect(0, 0, W, H)
  g.lineJoin = g.lineCap = 'round'
  g.beginPath()
  for (let i = from; i <= to; i += step) g.lineTo(...at(s.x[i]!, s.y[i]!))
  g.lineWidth = 4 * dpr
  g.strokeStyle = THEME.secondary
  g.stroke()
  const m = s.mediaT, i = idx > 0 && m[idx]! > t ? idx - 1 : idx, j = Math.min(i + 1, n - 1), f = j > i ? Math.min(1, Math.max(0, (t - m[i]!) / (m[j]! - m[i]!))) : 0
  const [px, py] = at(s.x[i]! + (s.x[j]! - s.x[i]!) * f, s.y[i]! + (s.y[j]! - s.y[i]!) * f)
  g.beginPath()
  g.arc(px, py, 8 * dpr, 0, 2 * Math.PI)
  g.fillStyle = THEME.marker
  g.fill()
  g.lineWidth = 2 * dpr
  g.strokeStyle = THEME.fg
  g.stroke()
}

export default function NoVideo(props: DemoPlayerProps) {
  const canvas = useRef<HTMLCanvasElement>(null), clock = useRef<HTMLSpanElement>(null), sync = useRef<VirtualClockSync | null>(null), now = useRef(props)
  now.current = props
  const [playing, setPlaying] = useState(false), from = props.session.raw.logger, away = filmAway(props.session)
  useEffect(() => {
    const c = canvas.current!, v = new VirtualClockSync(props.session)
    sync.current = v
    if (props.apiRef) props.apiRef.current = v
    v.onPlayState = setPlaying
    let at: [number, number] = [0, props.session.mediaT[0] ?? 0]
    const paint = (): void => draw(c, now.current.session, now.current.lapN, ...at)
    const off = v.onFrame((i, t) => {
      at = [i, t]
      const p = now.current, lap = p.session.laps.find((l) => l.n === p.lapN)
      p.onFrame?.(i, t)
      paint()
      if (clock.current) clock.current.textContent = formatLapTime(lap ? t - lap.startMediaT : t)
    })
    const ro = new ResizeObserver(paint)
    ro.observe(c)
    v.seek(props.session.mediaT[0] ?? 0)
    return () => {
      ro.disconnect()
      off()
      sync.current = null
      v.destroy()
      if (props.apiRef && props.apiRef.current === v) props.apiRef.current = null
    }
  }, [props.session])
  useEffect(() => {
    const v = sync.current, lap = props.session.laps.find((l) => l.n === props.lapN)
    if (v && lap && v.lapN !== lap.n) v.showLap(lap)
  }, [props.lapN, props.session])
  const toggle = (): void => sync.current?.toggle()
  return (
    <div class="player" data-novideo>
      <canvas ref={canvas} class="player-pic" onClick={toggle} role="img" aria-label="The lap's line and where the kart is on it" />
      <div class="player-row">
        <button type="button" class="player-btn" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? PAUSE : PLAY}</button>
        <span class="player-note">{away || !from ? 'Without its film' : from.film ? 'The video does not have this lap' : `No video: another logger's ${from.format}, ${from.hz} Hz`}{from?.derived ? ', speed from its places' : ''}</span>
        <span ref={clock} class="player-clock" aria-label="lap time">0:00.000</span>
      </div>
    </div>
  )
}
