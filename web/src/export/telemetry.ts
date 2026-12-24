// What the overlay says on the frame at media time `t` of a single-lap export: the lap, a pass of it (WEB-170) or the whole
// recording, whose laps it follows — export_video.overlay_values_at and _frame_strip_runs, in the web's strip (WEB-4).
// DOM-free, runs in the export worker; check.mjs holds it to the desktop's frames (dump_export_scopes.py).
import { Dial, convexHull, gAt } from '../analysis/readout'
import type { Session } from '../contracts'
import { pyFixed } from '../analysis/ideal'
import { interpAt } from '../analysis/lag'
import type { OverlayFrame } from './overlay'
import type { LapJob, LapSpan } from './protocol'

const EPS = 1e-4 // s: timestamp slack for the cut
const TAIL_S = 2.4 // the comet tail on the mini-map
const ON_LINE_S = 1e-9
const LAST_HOLD_S = 2
/** The dial's filter is the desktop's, made for 30 samples a second: a faster video feeds it every other frame. */
const FEED_S = 1 / 30 - 0.004
const SCALES = [0.25, 0.5, 1, 2, 5, 10, 20, 30, 60] // broadcast._SCALE_STEPS

/** broadcast.delta_scale: the bar's half-range, the first round step at or above the largest Δ it shows. */
export const deltaScale = (max: number): number => SCALES.find((s) => s >= max) ?? Math.ceil(max / 60) * 60
const printed = (d: number): number => Number(pyFixed(d, 2))

export function makeTelemetry(job: Omit<LapJob, 'type' | 'mode' | 'chapters' | 'out'>, fps: number): (t: number) => OverlayFrame {
  const { mediaT: T, x, y, speed, pass, laps } = job
  const n = T.length
  const find = (t: number) => {
    // last i with T[i] <= t, clamped to [0, n-2]
    let lo = 0, hi = n - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m }
    return Math.max(0, Math.min(n - 2, lo))
  }
  const lerp = (a: ArrayLike<number>, i: number, u: number) => a[i] + (a[i + 1] - a[i]) * u
  const at = (t: number) => {
    if (n < 2) return { i: 0, u: 0 }
    const i = find(t)
    const span = T[i + 1] - T[i]
    const u = span > 0 ? Math.max(0, Math.min(1, (t - T[i]) / span)) : 0
    return { i, u }
  }
  const guess = { j: 0 }
  const from = job.cut?.from ?? job.lap.startMediaT

  /** The lap's own numbers. A lap's file ends on the lap table's time and gap; followed laps run into one another. */
  const lapAt = (lap: LapSpan, t: number): { elapsedS: number; deltaS: number | null } => {
    // the lap's last frame (the one the finish falls inside or after) shows the lap's own time,
    // not the media-clock span, so the clip ends on the number in the lap table
    // on the clock the lap was timed on, which the camera's runs a few parts in 100 000 past (_strip_runs)
    const run = (t - lap.startMediaT) * lap.timeS / (lap.endMediaT - lap.startMediaT)
    const elapsedS = laps ? Math.min(run, lap.timeS) : t + 1 / fps >= lap.endMediaT - EPS ? lap.timeS : Math.min(run, lap.timeS - 0.001)
    // Δ to the fastest lap (WEB-31), or to the reference (WEB-192): none before the start line; the lap table's gap at the flag
    const dl = lap.delta
    return { elapsedS, deltaS: !dl || t < lap.startMediaT - EPS ? null : elapsedS >= lap.timeS ? dl.gapS : interpAt(elapsedS, dl.elapsed, dl.deltaS, guess) }
  }
  // the bar's scale, per lap: the largest Δ its own frames print
  const scales = new Map<number, number>()
  const scaleOf = (lap: LapSpan): number => {
    let s = scales.get(lap.n)
    if (s === undefined) {
      let max = 0
      for (let k = Math.max(0, Math.ceil((lap.startMediaT - from) * fps - EPS)), t = 0; (t = from + k / fps) < lap.endMediaT; k++) max = Math.max(max, Math.abs(printed(lapAt(lap, t).deltaS ?? 0)))
      scales.set(lap.n, (s = deltaScale(max)))
    }
    return s
  }

  // The g-meter: the envelope is the lap's (the pass's) alone, empty before it and held after it (OverlayPainter.advance_and_snapshot).
  const dial = job.g ? new Dial() : null
  dial?.setLap(-1) // the run-up's, dropped at the line
  let fedAt = -Infinity, hull: [number, number][] = []
  const feed = (t: number, lapN: number | null, done: boolean): OverlayFrame['dial'] => {
    if (t - fedAt >= FEED_S) {
      fedAt = t
      dial!.setLap(lapN)
      dial!.feed(gAt(job.g as Session, t), false)
      if (!done) hull = lapN === null ? [] : convexHull(dial!.hull)
    }
    const { x: dx, y: dy, have, seen, trail, text } = dial!
    return seen ? { x: dx, y: dy, have, trail, text, hull } : undefined
  }

  return (t) => {
    const { i, u } = at(t)
    const mx = n ? lerp(x, i, u) : NaN, my = n ? lerp(y, i, u) : NaN
    // the comet tail: samples inside (t - TAIL_S, t], then the marker itself
    const j0 = find(t - TAIL_S) + 1
    const m = Math.max(0, i - j0 + 1)
    const tailX = new Float32Array(m + 1), tailY = new Float32Array(m + 1)
    for (let k = 0; k < m; k++) { tailX[k] = x[j0 + k]; tailY[k] = y[j0 + k] }
    tailX[m] = mx; tailY[m] = my
    const lap = laps ? laps.find((l) => t >= l.startMediaT && t < l.endMediaT) ?? null : job.lap
    const places = { trackX: job.line?.x ?? x, trackY: job.line?.y ?? y, at: t, markerX: mx, markerY: my, tailX, tailY }
    const speedMs = n && lap ? lerp(speed, i, u) : NaN // the desktop prints one inside a lap alone
    // the lap before this moment, for two seconds from its flag (broadcast.LAST_HOLD_S)
    const l = laps && job.extras?.look === 'broadcast' ? laps.find((p) => t >= p.endMediaT && t < p.endMediaT + LAST_HOLD_S) : undefined
    const last = l && { timeS: l.timeS, gapS: l.delta?.gapS ?? null, best: l.isBest, flagged: !!l.flagged }
    if (!lap) return { lapN: null, last, lapElapsedS: 0, lapTimeS: 0, isBest: false, speedMs, ...places, dial: dial ? feed(t, null, false) : undefined }
    if (pass) {
      const done = t >= pass.exit - ON_LINE_S
      return {
        lapN: lap.n, lapElapsedS: 0, lapTimeS: lap.timeS, isBest: false, speedMs, ...places,
        pass: { text: done ? `${pass.label} · ${pyFixed(pass.timeS, 2)} s` : pass.label, done },
        dial: dial ? feed(t, t >= pass.entry - ON_LINE_S ? lap.n : null, done) : undefined,
      }
    }
    const { elapsedS, deltaS } = lapAt(lap, t)
    const pending = !laps && t < lap.startMediaT - EPS, over = !laps && t >= lap.endMediaT - EPS
    return {
      pending, over, last,
      lapN: lap.n, lapElapsedS: elapsedS, deltaS, ref: job.ref, lapTimeS: lap.timeS, isBest: lap.isBest, speedMs, ...places,
      flagged: lap.flagged, tag: lap.flagged && !laps,
      bar: job.bar && deltaS !== null && !lap.isBest ? scaleOf(lap) : undefined,
      dial: dial ? feed(t, pending ? null : lap.n, over) : undefined,
    }
  }
}
