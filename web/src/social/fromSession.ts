// A lap of the open session as the trace a post carries (WEB-98): built in memory from the columns the
// map draws. Local metres re-centred on the lap — no latitude, longitude, clock time or file name.
// WEB-102: and as its telemetry in full, from the same columns, with the g-meter's two channels.

import { OWN_G } from '../analysis/loggerG'
import { driftOf, openMsOf } from '../analysis/open'
import { interp } from '../analysis/lag'
import { type LapLine, lapLine } from '../analysis/mapLine'
import type { Lap, Session } from '../contracts'
import type { LapTelemetry, LapTrace } from './contracts'
import { TELEMETRY_N, alongLap, atFraction, makeTrace } from './maths'

function lineOfLap(s: Session, lap: Lap): LapLine {
  const l = lapLine(s, lap)
  if (l) return l
  // An older cached Session has no crossings: the lap's own samples.
  const cut = (a: Float64Array) => a.subarray(lap.startIdx, lap.endIdx + 1)
  return { dist: cut(s.dist), t: cut(s.t).map((v) => v - s.t[lap.startIdx]!), speed: cut(s.speed), x: cut(s.x), y: cut(s.y) }
}

/** WEB-285: a lap of another logger says so wherever it goes. SRV-34: and any lap how far its time is known. SRV-40: and how far its places had drifted. */
function from<T extends LapTrace>(s: Session, lap: Lap, l: T | null): T | null {
  const openMs = l ? openMsOf(s, lap) : 0, drift = l && driftOf(s, lap, (part) => atFraction(l.t, part))
  return l && (s.raw.logger || openMs || drift) ? { ...l, ...(s.raw.logger ? { logger: true } : {}), ...(openMs ? { openMs } : {}), ...(drift ? { drift } : {}) } : l
}
export const traceOfLap = (s: Session, lap: Lap): LapTrace | null => from(s, lap, makeTrace(lineOfLap(s, lap), lap.timeS))

export function telemetryOfLap(s: Session, lap: Lap): LapTelemetry | null {
  const l = lineOfLap(s, lap), whole = from<LapTelemetry>(s, lap, makeTrace(l, lap.timeS, TELEMETRY_N)), g = s.g
  if (!whole || !g?.t.length) return whole
  // The clocks are the g-meter's own (app/GMeter.tsx): an accelerometer's lateral is read at the camera's
  // time without the GPS lag, everything else at the GPS's.
  const onGps = alongLap(l.dist, l.t, TELEMETRY_N).map((t) => lap.startT + t)
  const media = g.source === 'accl' ? interp(onGps, s.t, s.mediaT).map((t) => t + (s.gpsLagS ?? 0)) : onGps
  const read = (at: Float64Array, v: Float64Array) => Array.from(interp(at, g.t, v), (x) => Math.round(x * 100) / 100)
  const lat = read(media, g.lat), long = read(onGps, g.long)
  return [...lat, ...long].every(Number.isFinite) ? { ...whole, g: { across: lat, along: long, source: g.note === OWN_G ? 'accl' : g.source } } : whole
}
