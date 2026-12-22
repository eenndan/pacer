// Every number the session view prints goes through here. Speeds arrive in m/s and become
// km/h, or mph, only at display (AGENTS.md rule 5).

const DASH = '—'

/** 63.4567 → "1:03.457"; under a minute still shows "0:". */
export function lapTime(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return DASH
  const ms = Math.round(s * 1000)
  const m = Math.floor(ms / 60000)
  const rest = (ms - m * 60000) / 1000
  return `${m}:${rest.toFixed(3).padStart(6, '0')}`
}

/** A gap: 0.1234 → "+0.123", always signed. */
export function gap(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return DASH
  const v = Math.round(s * 1000) / 1000
  return `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(3)}`
}

/** Seconds as a plain figure with 3 decimals: 0.4321 → "0.432 s". */
export function seconds(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return DASH
  return `${s.toFixed(3)} s`
}

/** The units of the views (WEB-105): one choice, made on Me and kept in this browser. mph is the desktop's
 *  (studio/units.py: km/h × 0.621371, the same decimals); feet are the web's own, the desktop has metres only.
 *  Read at every display, never by the arithmetic behind it. */
export const U = { mph: false, speed: 'km/h', kmh: 3.6, dist: 'm', m: 1 }
export function setUnits(mph: boolean): void {
  Object.assign(U, mph ? { mph, speed: 'mph', kmh: 3.6 * 0.621371, dist: 'ft', m: 1 / 0.3048 } : { mph, speed: 'km/h', kmh: 3.6, dist: 'm', m: 1 })
}
try {
  if (localStorage.getItem('pacer.units') === 'mph') setUnits(true)
} catch { /* no storage: km/h */ }

/** A length on the ground, in the chosen unit: 697 → "697 m", "2287 ft". */
export const metres = (m: number): string => `${Math.round(m * U.m)} ${U.dist}`

/** m/s → the figure in the chosen unit, no unit. */
export function kmh(mps: number | null | undefined, digits = 0): string {
  if (mps == null || !Number.isFinite(mps)) return DASH
  return (mps * U.kmh).toFixed(digits)
}
