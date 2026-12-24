// The g-meter (WEB-36): a friction circle of Session.g (analysis/gmeter.ts, studio/gmeter.py), a
// secondary panel collapsed by default (WEB-1). Open, it follows the one marker (marker.ts): the
// dot at the marker's sample, a 1 s fading trail behind it, the selected lap's whole g-g trace
// faint underneath, and a text readout of the same instant for non-visual use.
//
// The dot is the force you FEEL (the desktop dial's convention, gmeter_overlay): braking pushes it
// up, accelerating down, a right-hand corner throws it left.
//
// THE CLOCKS (Session.g_at_time): on an 'accl' meter the lateral is read at the marker's media
// time WITHOUT the GPS lag (the ACCL content carries that lag too) and the longitudinal at its
// telemetry time; on a 'gps' meter both at the telemetry time.
//
// WEB-171: with a second video beside the first (ComparePane.tsx) a second circle is under this one, that video's own: its recording,
// its lap, its sample (CompareController.tick's set_pane_g).
//
// WEB-193: the grip used, a shape under the dot: gmeter_overlay.DialFilter's envelope (the hull of its last 240 points, eight seconds of
// playing, held to each side's steady peak), as over the full-screen video. It starts anew with a lap.
//
// Cost: nothing runs while the panel is closed; open, one draw per marker move — no allocation in
// it (the lap's trace is a Path2D built once per lap and size). window.__pacerGDraw counts draws
// and their milliseconds for scripts/edge-cases.mjs.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { gMarker, markerIdx } from './marker'
import { useStore } from './store'

declare global {
  interface Window { __pacerGDraw?: { n: number; ms: number; lat: number; long: number; hull?: [number, number][] } }
}

const SIZE = 168          // CSS px
const RANGE_G = 2.0       // the circle's edge
const TRAIL_S = 1.0
const TICK_MS = 30, JUMP_S = 0.5 // the envelope is fed at the desktop's 30 Hz or below; past a jump it follows no more

/** The last index with t[i] <= x (0 when x is before the start). */
function at(t: Float64Array, x: number): number {
  let lo = 0, hi = t.length - 1
  if (!(x > t[0])) return 0
  if (x >= t[hi]) return hi
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= x) lo = m; else hi = m }
  return x - t[lo] < t[hi] - x ? lo : hi
}

/** The readout: "1.42 g lat · 0.31 g brake". */
export function gReadout(lat: number, long: number): string {
  const a = Math.abs(long)
  return `${Math.abs(lat).toFixed(2)} g lat · ${a.toFixed(2)} g ${long < 0 && a >= 0.005 ? 'brake' : 'accel'}`
}

type Marker = typeof gMarker
/** One circle and its readout, drawn while the panel is open. `name`: whose it is, where there are two. */
function Circle(props: { s: Session; g: NonNullable<Session['g']>; lapN: number | null; marker: Marker; place: () => number | null; open: boolean; name?: string; summary?: { current: HTMLSpanElement | null } }) {
  const { s, g, lapN, marker, place, open, name, summary } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const readout = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
    cv.width = Math.round(SIZE * dpr); cv.height = Math.round(SIZE * dpr)
    const c = SIZE / 2, k = (SIZE / 2 - 6) / RANGE_G
    const lag = s.gpsLagS ?? 0
    const accl = g.source === 'accl'
    const cs = getComputedStyle(cv)
    const ink = cs.getPropertyValue('--fg').trim() || '#ddd'
    const dim = cs.getPropertyValue('--dim').trim() || '#888'
    const accent = cs.getPropertyValue('--acc').trim() || '#ffb21e'
    // The selected lap's g-g trace, once.
    const lap = s.laps.find((l) => l.n === lapN)
    const trace = new Path2D()
    if (lap) {
      const i0 = at(g.t, accl ? lap.startMediaT + lag : lap.startT), i1 = at(g.t, accl ? lap.endMediaT + lag : lap.endT)
      const j0 = at(g.t, lap.startT)
      for (let i = i0; i <= i1; i++) {
        const j = Math.min(g.t.length - 1, accl ? j0 + (i - i0) : i)
        const x = c + g.lat[i] * k, y = c + g.long[j] * k
        if (i === i0) trace.moveTo(x, y); else trace.lineTo(x, y)
      }
    }
    const trail = Math.max(1, Math.round(TRAIL_S * 50))
    const stats = (window.__pacerGDraw ??= { n: 0, ms: 0, lat: NaN, long: NaN })
    // asked for here: the full-screen readout's chunk, which the first load need not know of
    let shape: typeof import('../analysis/readout') | null = null, dial: import('../analysis/readout').Dial | null = null
    void import('../analysis/readout').then((m) => { shape = m; dial = new m.Dial() }, () => {})
    let fedAt = -Infinity, fedT = NaN, hull = new Path2D()
    /** One sample of the drive into its lap's envelope; a seek or a scrub is no movement of the kart. */
    const feed = (idx: number, lat: number, long: number) => {
      const now = performance.now(), t = s.t[idx]!, jump = !(t >= fedT && t - fedT < JUMP_S)
      if (!dial || !shape || t === fedT || (!jump && now - fedAt < TICK_MS)) return
      fedAt = now; fedT = t
      dial.setLap(s.laps.find((l) => idx >= l.startIdx && idx <= l.endIdx)?.n ?? null)
      dial.feed([lat, long], jump)
      hull = new Path2D()
      const pts = shape.convexHull(dial.hull)
      if (pts.length > 2) { for (const [x, y] of pts) hull.lineTo(c + x * k, c + y * k); hull.closePath() }
      stats.hull = pts
    }
    const draw = (idx: number | null) => {
      const t0 = performance.now()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, SIZE, SIZE)
      ctx.lineWidth = 1
      ctx.strokeStyle = dim
      ctx.globalAlpha = 0.5
      for (const r of [0.5, 1.0, 1.5, 2.0]) { ctx.beginPath(); ctx.arc(c, c, r * k, 0, 2 * Math.PI); ctx.stroke() }
      ctx.beginPath(); ctx.moveTo(c, 4); ctx.lineTo(c, SIZE - 4); ctx.moveTo(4, c); ctx.lineTo(SIZE - 4, c); ctx.stroke()
      ctx.globalAlpha = 0.25
      ctx.strokeStyle = ink
      ctx.stroke(trace)
      if (idx !== null && idx >= 0 && idx < s.t.length) {
        const i = at(g.t, accl ? s.mediaT[idx] + lag : s.t[idx])
        const j = accl ? at(g.t, s.t[idx]) : i
        feed(idx, g.lat[i], g.long[j])
        ctx.strokeStyle = ctx.fillStyle = accent
        ctx.globalAlpha = 0.15
        ctx.fill(hull)
        ctx.globalAlpha = 0.85
        ctx.lineWidth = 1.4
        ctx.stroke(hull)
        ctx.lineWidth = 2
        for (let b = Math.min(trail, i, j); b > 0; b--) {
          ctx.globalAlpha = 0.6 * (1 - b / trail)
          ctx.beginPath()
          ctx.moveTo(c + g.lat[i - b] * k, c + g.long[j - b] * k)
          ctx.lineTo(c + g.lat[i - b + 1] * k, c + g.long[j - b + 1] * k)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
        ctx.fillStyle = accent
        ctx.beginPath(); ctx.arc(c + g.lat[i] * k, c + g.long[j] * k, 4.5, 0, 2 * Math.PI); ctx.fill()
        const text = gReadout(g.lat[i], g.long[j])
        if (readout.current) readout.current.textContent = text
        if (summary?.current) summary.current.textContent = text
        if (summary) { stats.lat = g.lat[i]; stats.long = g.long[j] }
      }
      ctx.globalAlpha = 1
      stats.n++; stats.ms += performance.now() - t0
    }
    if (open) { draw(place()); marker.current = draw }
    else marker.current = null
    return () => { if (marker.current === draw) marker.current = null }
  }, [g, s.laps, lapN, open, marker])

  return (
    <>
      <canvas ref={canvas} class="gmeter-canvas" style={{ width: `${SIZE}px`, height: `${SIZE}px` }}
        role="img" aria-label={`Friction circle${name ? `, ${name}` : ''}: the force felt at the marker, with a one-second trail and the selected lap's trace`} />
      <div class="gmeter-text">
        <p>{name ? `${name} · ` : ''}<span class="gmeter-readout" ref={readout}>—</span></p>
        {summary ? <p class="note">The dot is the force you feel: braking pushes it up, accelerating down, and a right-hand corner throws it left. Rings every 0.5 g. The shaded shape is the grip used in the last eight seconds or so.</p> : null}
        {g.note ? <p class="note gmeter-note">{g.note}</p> : null}
      </div>
    </>
  )
}

/** WEB-102: a shared lap's (social/Study.tsx) names its lap, brings its own marker, so the open session's
 *  g-meter behind it is left alone, and starts open. */
export default function GMeterPanel(props: { session: Session; lapN?: number; marker?: typeof gMarker; at?: () => number | null; open?: boolean }) {
  const s = props.session
  const g = s.g
  const selected = useStore((st) => st.selectedLapN), lapN = props.lapN ?? selected
  const marker = props.marker ?? gMarker, place = props.at ?? markerIdx
  const [open, setOpen] = useState(props.open ?? true)
  const summary = useRef<HTMLSpanElement>(null)
  const two = useStore((st) => st.paneB), b = props.lapN === undefined && two ? two : null

  if (!g) return null
  const body = <>
      <div class="where-body gmeter-body">
        <Circle s={s} g={g} lapN={lapN} marker={marker} place={place} open={open} summary={summary} name={b ? `Lap ${lapN}` : undefined} />
      </div>
      {b?.s.g && open ? (
        <div class="where-body gmeter-body" data-pane-g="b">
          <Circle key={b.s.key} s={b.s} g={b.s.g} lapN={b.n} marker={b.marker} place={b.at} open name={b.s === s ? `Lap ${b.n}, the second video` : `Reference lap ${b.n}`} />
        </div>
      ) : null}
  </>
  // WEB-209: on the analysis page it is a part of Stats ▸ Driving, there while that is open
  if (props.open === undefined) return <div class="gmeter">{body}</div>
  return (
    <details class="where gmeter" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span class="where-title">g-meter</span>
        <span class="where-head" ref={summary}>{g.source === 'gps' ? 'from the GPS trajectory' : 'from the accelerometer'}</span>
      </summary>
      {body}
    </details>
  )
}
