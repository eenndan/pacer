// Shared laps as a Session (WEB-102), so that the analysis app's own map, speed chart and g-meter draw them:
// lap 1 is the lap being studied, lap 2 the one it is compared with. The way back from fromSession.ts.
//
// What a Session has that a shared lap cannot say (the ideal lap, coaching, the other laps) is left out; the
// views leave out what they miss. Its corners (WEB-107, learn.ts) are there to be named on the map and the chart;
// there is no warp with them, so the Δ pairs equal fractions of the two laps' distance, as the lap's own page
// does (maths.ts deltaTo).

import type { Lap, Session } from '../contracts'
import type { LapTelemetry } from './contracts'
import type { Corner } from './learn'
import { atFraction } from './maths'

export interface Studied { tele: LapTelemetry; label: string }

const G_HZ = 50   // the g-meter's grid: its trail counts samples (app/GMeter.tsx)

/** How far `b` lies from `a` on the ground, on average over the lap: each is centred on its own middle, and
 *  two laps of one track have not quite the same one. */
export function offset(a: LapTelemetry, b: LapTelemetry): [number, number] {
  const n = b.x.length, m = a.x.length
  let x = 0, y = 0
  for (let i = 0; i < n; i++) {
    const k = Math.round((i * (m - 1)) / (n - 1))
    x += a.x[k]! - b.x[i]!
    y += a.y[k]! - b.y[i]!
  }
  return [x / n, y / n]
}

export function toSession(key: string, name: string, track: string, laps: readonly [Studied, ...Studied[]], corners: readonly Corner[] = []): Session {
  const total = laps.reduce((n, l) => n + l.tele.t.length, 0), first = laps[0].tele
  const col = () => new Float64Array(total)
  const t = col(), x = col(), y = col(), dist = col(), speed = col()
  const edges = new Float64Array(4 * laps.length), out: Lap[] = []
  let i = 0, t0 = 0, d0 = 0
  laps.forEach(({ tele, label }, k) => {
    const n = tele.t.length, step = tele.lengthM / (n - 1), at = i
    const [ox, oy] = k ? offset(first, tele) : [0, 0]
    for (let j = 0; j < n; j++, i++) {
      t[i] = t0 + tele.t[j]!
      dist[i] = d0 + j * step
      speed[i] = tele.speed[j]!
      x[i] = tele.x[j]! + ox
      y[i] = tele.y[j]! + oy
    }
    const timeS = tele.t[n - 1]!
    // The samples end on the two crossings: nothing before the first, one step to the last (analysis/delta.ts).
    edges.set([0, step, tele.speed[0]!, tele.speed[n - 1]!], 4 * k)
    out.push({ n: k + 1, label, startT: t0, endT: t0 + timeS, timeS, startMediaT: t0, endMediaT: t0 + timeS,
      startIdx: at, endIdx: at + n - 1, distanceM: tele.lengthM, openMs: tele.openMs ?? 0, valid: true, clean: true })
    t0 += timeS + 1   // a second between them: no sample belongs to both
    d0 += tele.lengthM
  })
  const none = new Float64Array(0)
  const best = out.reduce((a, b) => (b.timeS < a.timeS ? b : a))
  // The line across the start, square to the first steps of the lap.
  const [dx, dy] = [first.x[4]! - first.x[0]!, first.y[4]! - first.y[0]!], w = 5 / (Math.hypot(dx, dy) || 1)
  const s: Session = {
    key, name, bytes: 0, t, mediaT: t, x, y, dist, speed, laps: out, lapEdges: edges,
    track: { name: track, provisional: false, line: [first.x[0]! - dy * w, first.y[0]! + dx * w, first.x[0]! + dy * w, first.y[0]! - dx * w] },
    summary: { fastestN: best.n, fastestS: best.timeS, gapToSecondS: null, lapCount: out.length, cleanCount: out.length, spreadS: null, sigmaS: null },
    raw: { t: none, mediaT: none, lat: none, lon: none, alt: none, speed: none, dop: new Float32Array(0), fix: new Uint8Array(0),
      chapterFirstIdx: new Uint32Array(0), chapterMediaStartS: none, chapterDurationS: none, camera: '', gps: 'none' },
  }
  if (corners.length) {
    const m = first.lengthM
    // Its name on the inside of the turn, as on the lap's own page (draw.ts).
    const name = ({ apex, left }: Corner): { dx: number; dy: number } => {
      const go = (v: number[]) => atFraction(v, apex + 0.004) - atFraction(v, apex - 0.004), x = go(first.x), y = go(first.y), l = (Math.hypot(x, y) || 1) * (left ? 1 : -1)
      return { dx: (-15 * y) / l, dy: (-15 * x) / l }
    }
    s.corners = { refLapN: 1, refDistM: m, list: corners.map((c) => ({ ...name(c), n: c.n, startDist: c.enter * m, apexDist: c.apex * m, endDist: c.exit * m,
      direction: c.left ? 'left' : 'right', turnDeg: c.turnDeg, x: atFraction(first.x, c.apex), y: atFraction(first.y, c.apex) })) }
  }
  const g = first.g
  if (g) {
    const n = Math.max(2, Math.ceil(first.t[first.t.length - 1]! * G_HZ) + 1), at = Float64Array.from({ length: n }, (_, k) => k / G_HZ)
    let j = 0
    const lat = new Float64Array(n), long = new Float64Array(n), m = first.t.length
    for (let k = 0; k < n; k++) {
      while (j < m - 2 && first.t[j + 1]! < at[k]!) j++
      const d = first.t[j + 1]! - first.t[j]!, f = d > 0 ? Math.min(1, Math.max(0, (at[k]! - first.t[j]!) / d)) : 0
      lat[k] = g.across[j]! + (g.across[j + 1]! - g.across[j]!) * f
      long[k] = g.along[j]! + (g.along[j + 1]! - g.along[j]!) * f
    }
    s.g = { t: at, lat, long, source: g.source }
  }
  return s
}
