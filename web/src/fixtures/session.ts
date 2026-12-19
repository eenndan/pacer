// A synthetic Session generated in code, so UI packages can render without a real recording.
// An oval of ~900 m (two 262 m straights, two R = 60 m bends) driven at 10 Hz: a slow out-lap
// from just before the line (lap 1, invalid), seven flying laps of slightly different pace,
// then a short in-lap that is not counted. Every array is filled from the same simulation, so
// x/y, dist, speed, t and the laps agree with one another.

import type { Lap, RawTelemetry, Session, Summary } from '../contracts'

const HZ = 10
const R = 60
const L = 261.5
const C = 2 * L + 2 * Math.PI * R // one lap, ≈ 900 m
const LAT0 = 51.5
const LON0 = -0.5
const M_PER_DEG = 111_320
const MEDIA_OFFSET_S = 0.5 // first GPS fix half a second into the video

// Speed factor per lap index (0 = out-lap); higher is faster, so lap 3 (1.02) is fastest.
const PACE = [0.6, 1.0, 1.02, 0.985, 1.01, 0.995, 0.97, 1.005]
const IN_LAP_PACE = 0.5
const PRE_LINE_M = 50

/** Position on the oval at distance u from the start/finish line (mid bottom straight). */
function pos(s: number): [number, number] {
  const u = ((s % C) + C) % C
  const a = L / 2
  const b = a + Math.PI * R
  const c = b + L
  const d = c + Math.PI * R
  if (u < a) return [u, -R]
  if (u < b) {
    const th = (u - a) / R
    return [a + R * Math.sin(th), -R * Math.cos(th)]
  }
  if (u < c) return [a - (u - b), R]
  if (u < d) {
    const th = (u - c) / R
    return [-a - R * Math.sin(th), R * Math.cos(th)]
  }
  return [-a + (u - d), -R]
}

/** Fast on the straights' middles, slow mid-bend; scaled by the lap's pace. */
function speedAt(s: number): number {
  const lap = Math.floor(s / C)
  const k = s < 0 ? 0.4 : lap < PACE.length ? PACE[lap]! : IN_LAP_PACE
  return k * (18 + 4 * Math.cos((4 * Math.PI * s) / C))
}

export function makeFixtureSession(): Session {
  const dt = 1 / HZ
  const sEnd = PACE.length * C + 40
  const ts: number[] = []
  const ss: number[] = []
  const vs: number[] = []
  const crossT: number[] = [] // the GPS time of each crossing of s = k·C
  let s = -PRE_LINE_M
  let t = 0
  while (s < sEnd) {
    const v = speedAt(s)
    ts.push(t)
    ss.push(s)
    vs.push(v)
    const sNext = s + v * dt
    const k = Math.floor(sNext / C)
    if (sNext >= 0 && (s < 0 || Math.floor(s / C) < k) && k <= PACE.length) {
      crossT.push(t + ((k * C - s) / (sNext - s)) * dt)
    }
    s = sNext
    t += dt
  }

  const n = ts.length
  const tArr = Float64Array.from(ts)
  const mediaT = tArr.map((v) => v + MEDIA_OFFSET_S)
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  const dist = new Float64Array(n)
  const speed = Float64Array.from(vs)
  const lat = new Float64Array(n)
  const lon = new Float64Array(n)
  const cosLat = Math.cos((LAT0 * Math.PI) / 180)
  for (let i = 0; i < n; i++) {
    const [px, py] = pos(ss[i]!)
    x[i] = px
    y[i] = py
    dist[i] = ss[i]! + PRE_LINE_M
    lat[i] = LAT0 + py / M_PER_DEG
    lon[i] = LON0 + px / (M_PER_DEG * cosLat)
  }

  const firstAtOrAfter = (tt: number) => {
    let i = 0
    while (i < n - 1 && tArr[i]! < tt) i++
    return i
  }
  const laps: Lap[] = []
  for (let k = 0; k + 1 < crossT.length; k++) {
    const startT = crossT[k]!
    const endT = crossT[k + 1]!
    // `?fixture=invalid` (WEB-41, scripts/edge-cases.mjs): every lap fails the checks.
    const valid = k !== 0 && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('fixture')?.includes('invalid'))
    laps.push({
      n: k + 1,
      startT,
      endT,
      timeS: endT - startT,
      startMediaT: startT + MEDIA_OFFSET_S,
      endMediaT: endT + MEDIA_OFFSET_S,
      startIdx: firstAtOrAfter(startT),
      endIdx: firstAtOrAfter(endT) - 1,
      distanceM: C,
      valid,
      clean: valid,
    })
  }

  const raw: RawTelemetry = {
    t: tArr,
    mediaT,
    lat,
    lon,
    alt: new Float64Array(n).fill(50),
    speed,
    dop: new Float32Array(n).fill(1.2),
    fix: new Uint8Array(n).fill(3),
    chapterFirstIdx: Uint32Array.of(0),
    chapterMediaStartS: Float64Array.of(0),
    chapterDurationS: Float64Array.of(mediaT[n - 1]! + 0.5),
    camera: 'HERO11 Black',
    gps: 'GPS9',
  }

  return {
    key: 'fixture-oval',
    name: 'Fixture oval',
    bytes: 0,
    t: tArr,
    mediaT,
    x,
    y,
    dist,
    speed,
    laps,
    track: { name: null, provisional: true, line: [0, -R - 6, 0, -R + 6] },
    summary: summarize(laps),
    raw,
  }
}

export function summarize(laps: Lap[]): Summary {
  const valid = laps.filter((l) => l.valid).sort((a, b) => a.timeS - b.timeS)
  const clean = laps.filter((l) => l.clean).map((l) => l.timeS)
  const best = valid[0]
  const second = valid[1]
  let spreadS: number | null = null
  let sigmaS: number | null = null
  if (clean.length >= 2) {
    spreadS = Math.max(...clean) - Math.min(...clean)
    const mean = clean.reduce((a, b) => a + b, 0) / clean.length
    sigmaS = Math.sqrt(clean.reduce((a, b) => a + (b - mean) ** 2, 0) / (clean.length - 1))
  }
  return {
    fastestN: best?.n ?? null,
    fastestS: best?.timeS ?? null,
    gapToSecondS: best && second ? second.timeS - best.timeS : null,
    lapCount: laps.length,
    cleanCount: clean.length,
    spreadS,
    sigmaS,
  }
}
