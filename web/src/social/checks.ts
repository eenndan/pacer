// What a lap handed over may hold (WEB-111), for the local answer; a server owes the same. The types keep an honest
// caller to it; this refuses the rest, so that nothing the contract does not name is ever kept with a lap.

import { DRIFT_AT, DRIFT_MOST_DM, OPEN_MOST_MS, SESSION_LAPS_MAX, type LapTelemetry, type LapTrace, type SessionLaps } from './contracts'

export const ms = (s: number) => Math.round(s * 1000)

const COLUMNS = ['t', 'speed', 'x', 'y'] as const
const TRACE = [...COLUMNS, 'lengthM', 'minSpeed', 'maxSpeed'], G = ['across', 'along', 'source']
const only = (o: object, names: readonly string[]) => Object.keys(o).every((k) => names.includes(k))
const column = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every(Number.isFinite)

/** LapTrace.openMs: whole ms in its range. */
export const isOpen = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= OPEN_MOST_MS
/** LapTrace.drift: a pair for each of its places, whole decimetres. */
export const isDrift = (v: unknown): v is number[] => Array.isArray(v) && v.length === 2 * DRIFT_AT && v.every((d) => Number.isInteger(d) && Math.abs(d) <= DRIFT_MOST_DM)
/** A trace, or a telemetry, of a lap of this time: its own columns and nothing else, a clock from 0 to the lap's time that
 *  never goes back, the slowest and the quickest those of its samples, its line about its own middle (so not a place). */
export function traceHolds(c: LapTrace | LapTelemetry, lapTimeS: number, whole = false): boolean {
  const n = c?.t?.length, g = (c as LapTelemetry)?.g
  if (!(n >= 2) || !only(c, whole ? [...TRACE, 'logger', 'openMs', 'drift', 'g'] : [...TRACE, 'logger', 'openMs', 'drift']) || (c.logger !== undefined && c.logger !== true) || (c.openMs !== undefined && !isOpen(c.openMs)) || (c.drift !== undefined && !isDrift(c.drift)) || !COLUMNS.every((k) => column(c[k], n))) return false
  const least = (v: number[]) => v.reduce((a, b) => Math.min(a, b)), most = (v: number[]) => v.reduce((a, b) => Math.max(a, b))
  return c.t[0] === 0 && ms(c.t[n - 1]!) === ms(lapTimeS) && c.t.every((v, i) => !i || v >= c.t[i - 1]!)
    && c.lengthM > 0 && Number.isFinite(c.lengthM) && c.minSpeed === least(c.speed) && c.maxSpeed === most(c.speed)
    && [c.x, c.y].every((v) => Math.abs(least(v) + most(v)) <= 1)
    && (g === undefined || (only(g, G) && column(g.across, n) && column(g.along, n) && (g.source === 'accl' || g.source === 'gps')))
}

/** A session as it is kept: only what the contract names, times to the ms; null when it is not one. */
export function sessionOf({ bestN, laps }: SessionLaps, lapTimeS: number): SessionLaps | null {
  if (laps.length < 2 || laps.length > SESSION_LAPS_MAX) return null
  if (!laps.every((l, i) => Number.isInteger(l.n) && l.n > (laps[i - 1]?.n ?? 0) && l.timeS > 0 && Number.isFinite(l.timeS)
    && (!l.sectorsS || (l.sectorsS.length === 3 && l.sectorsS.reduce((a, s) => a + ms(s), 0) === ms(l.timeS))))) return null
  if (ms(laps.find((l) => l.n === bestN)?.timeS ?? 0) !== ms(lapTimeS)) return null
  return { bestN, laps: laps.map(({ n, timeS, sectorsS, off }) => ({ n, timeS: ms(timeS) / 1000, ...(sectorsS ? { sectorsS } : {}), ...(off ? { off } : {}) })) }
}
