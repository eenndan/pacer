// The media clock (studio/media_clock.py): one affine map per recording from the telemetry axis
// (the GPS9 true clock the laps are timed on) to the media time whose picture shows that instant.
//
//   media = rate * t + offset - gpsLag
//
// `fit` reduces the two axes to that map exactly as the desktop does (a least-squares line through
// media - telemetry, its slope shrunk toward 0 by the 50 ppm drift prior), and refuses with the
// identity where the desktop does. `gpsLag` — the GPS stamps' latency behind the picture, ~0.46 s on
// a HERO13 — the desktop MEASURES from the gyro (rotation.measure_lag), which RawTelemetry does not
// carry; it is 0 unless the caller supplies one.

import { mean, std } from './np'

export const MAX_RATE_DEVIATION = 1e-3
export const MAX_CORRECTION_S = 5.0
export const MAX_RESIDUAL_RMS_S = 0.5
export const MIN_SAMPLES = 100
export const MIN_SPAN_S = 60.0
export const MAX_GPS_LAG_S = 1.0
export const PAYLOAD_BEAT_S = 100.1
export const PACKING_AMPLITUDE_S = 0.05
export const DRIFT_PRIOR = 50e-6

export interface MediaClock { rate: number; offset: number; gpsLag: number
  /** WEB-71: the fit's unshrunk slope and its 1σ (MediaClock.rate_fitted / rate_sigma); absent on IDENTITY. */
  rateFitted?: number; rateSigma?: number }

export const IDENTITY: MediaClock = { rate: 1, offset: 0, gpsLag: 0 }

export function toMedia(c: MediaClock, t: number): number {
  return c.rate * t + c.offset - c.gpsLag
}

export function toTelemetry(c: MediaClock, m: number): number {
  return (m + c.gpsLag - c.offset) / c.rate
}

/** media_clock.with_gps_lag: refused (unchanged) for a non-finite lag or one past 1 s. */
export function withGpsLag(c: MediaClock, lag: number | null | undefined): MediaClock {
  if (lag == null || !Number.isFinite(lag) || Math.abs(lag) > MAX_GPS_LAG_S) return c
  return { ...c, gpsLag: lag }
}

/** media_clock.fit */
export function fit(tel: Float64Array, med: Float64Array): MediaClock {
  const n = tel.length
  if (n !== med.length || n < MIN_SAMPLES) return IDENTITY
  if (tel[n - 1] - tel[0] < MIN_SPAN_S) return IDENTITY
  const d = new Float64Array(n)
  let any = false
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(tel[i]) || !Number.isFinite(med[i])) return IDENTITY
    d[i] = med[i] - tel[i]
    if (d[i] !== 0) any = true
  }
  if (!any) return IDENTITY
  // np.polyfit(tel, d, 1): the least-squares line, here in its centred closed form.
  const tm = mean(tel), dm = mean(d)
  let sxx = 0, sxy = 0
  for (let i = 0; i < n; i++) {
    sxx += (tel[i] - tm) ** 2
    sxy += (tel[i] - tm) * (d[i] - dm)
  }
  const slope = sxy / sxx
  const intercept = dm - slope * tm
  const rate = 1 + slope
  const resid = new Float64Array(n)
  let correction = 0
  for (let i = 0; i < n; i++) {
    const line = slope * tel[i] + intercept
    resid[i] = d[i] - line
    correction = Math.max(correction, Math.abs(line))
  }
  const rms = std(resid)
  if (Math.abs(slope) > MAX_RATE_DEVIATION || correction > MAX_CORRECTION_S
      || rms > MAX_RESIDUAL_RMS_S || rate <= 0) return IDENTITY
  const span = tel[n - 1] - tel[0]
  const amplitude = Math.max(PACKING_AMPLITUDE_S, Math.sqrt(3) * rms)
  const beat = amplitude * PAYLOAD_BEAT_S / (span * span)
  const textbook = sxx > 0 ? rms / Math.sqrt(sxx) : 0
  const sigma = Math.hypot(beat, textbook)
  const applied = slope * DRIFT_PRIOR ** 2 / (DRIFT_PRIOR ** 2 + sigma ** 2)
  let off = 0
  for (let i = 0; i < n; i++) off += d[i] - applied * tel[i]
  return { rate: 1 + applied, offset: off / n, gpsLag: 0, rateFitted: slope, rateSigma: sigma }
}
