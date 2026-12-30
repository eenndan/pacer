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

/** A lap's Δbest: the difference of the two times as printed (_signal.printed_gap_ms), so the table adds up. */
export function gapTo(s: number, best: number): string {
  const ms = Math.round(s * 1000) - Math.round(best * 1000)
  return ms ? gap(ms / 1000) : '0.000'
}

/** SRV-35: a time or a gap that is an estimate, to the decimals it is good for. */
export const about = (text: string, to?: 1 | 2, mark = ''): string => (to && /\d$/.test(text) ? mark + text.slice(0, to - 3) : text)

/** Whole ms as hundredths of a second, the sign left out. By the ms and not by the seconds: 0.345 is a little less in binary, and one loss was read as 0.34 and as 0.35 on one page (SRV-95). */
export const hundredths = (ms: number): string => (Math.round(Math.abs(ms) / 10) / 100).toFixed(2)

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

/** The hues that mean ahead and behind (WEB-161): the green and red, or the desktop's colour-blind blue and orange
 *  (theme._PALETTES, View ▸ Colour-blind-safe cues). `ramp`: the data scale's three anchors, low to high; `best`: a
 *  sector's session best. Chosen on Me or in Stats, kept in this browser; read at every paint, and on the page as the
 *  CSS variables below. */
const STANDARD = { cb: false, ahead: '#26e07a', behind: '#ff4d4d', best: '#b794f6', ramp: ['#E8746B', '#EFE45A', '#5DD6A0'] }
export const HUE = { ...STANDARD }
export function setCues(cb: boolean): void {
  const a = '#4C9BFF', b = '#F0902B'
  Object.assign(HUE, cb ? { cb, ahead: a, behind: b, best: '#38C7C7', ramp: [b, '#EDE7DC', a] } : STANDARD)
  const root = globalThis.document?.documentElement, page = root?.style, [lo, mid, hi] = HUE.ramp
  if (root?.dataset) root.dataset.cues = cb ? 'cb' : ''
  // --behind-lit: the behind hue on a selected row; the rest are what the canvases draw with
  for (const [k, v] of Object.entries({ faster: HUE.ahead, slower: HUE.behind, 'behind-lit': cb ? b : '#ff7070', best: HUE.best, lo, mid, hi })) page?.setProperty(`--${k}`, v!)
}
try {
  if (localStorage.getItem('pacer.cues') === 'cb') setCues(true)
} catch { /* no storage: green and red */ }

/** A length on the ground, in the chosen unit: 697 → "697 m", "2287 ft". */
export const metres = (m: number): string => `${Math.round(m * U.m)} ${U.dist}`

/** m/s → the figure in the chosen unit, no unit. */
export function kmh(mps: number | null | undefined, digits = 0): string {
  if (mps == null || !Number.isFinite(mps)) return DASH
  return (mps * U.kmh).toFixed(digits)
}
/** A length as it is shown. */
export const shownM = (m: number): number => Math.round(Math.abs(m) * U.m)
/** How far apart two brake points are, metres before the apex, of the figures as they are shown: 29 and 37 are 8 apart, though 8.6 were measured (SRV-69). Everywhere: of the same two laps Compare said 7 m and the review 8 (two of two coaches, SRV-97.36). */
export const apartM = (a: number | null, b: number | null): number => Math.abs(shownM(a ?? 0) - shownM(b ?? 0))
