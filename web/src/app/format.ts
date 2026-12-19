// Every number the session view prints goes through here. Speeds arrive in m/s and become
// km/h only at display (AGENTS.md rule 5).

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

/** m/s → "km/h" figure, no unit. */
export function kmh(mps: number | null | undefined, digits = 0): string {
  if (mps == null || !Number.isFinite(mps)) return DASH
  return (mps * 3.6).toFixed(digits)
}
