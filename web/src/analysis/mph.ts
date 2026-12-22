// WEB-106: mph in the texts the scan worker prints. The worker prints every km/h string's mph one beside it, from
// the same unrounded km/h (studio/units.py: × 0.621371, the same decimals), under the key `mph` of the row, tile
// or note that holds it; `inMph` lays them over. So a change of unit re-reads the open session, from the files or
// the cache alike, and nothing is scanned or computed again.

import type { Session } from '../contracts'
import { pyFixed } from './ideal'

/** units.KMH_TO_MPH */
export const MPH = 0.621371

/** A row's mph cells, by their index in `cells`. */
export type Mph = { [k: number]: string }

/** The speeds `v` (km/h; null prints a dash) as a row's cells from index `at`: in km/h, and in mph. */
export function speedCells(at: number, v: (number | null)[], print = (x: number) => pyFixed(x, 1)): [string[], Mph] {
  const mph: Mph = {}
  return [v.map((x, k) => {
    if (x === null) return '—'
    mph[at + k] = print(x * MPH)
    return print(x)
  }), mph]
}

/** `o` with every `mph` in it laid over what it stands beside. */
function over<T>(o: T): T {
  if (Array.isArray(o)) return o.map(over) as T
  if (!o || Object.getPrototypeOf(o) !== Object.prototype) return o
  const { mph, ...rest } = o as Record<string, unknown>
  for (const k in rest) rest[k] = over(rest[k])
  if (rest.cells && mph) rest.cells = Object.assign(rest.cells, mph)
  else Object.assign(rest, mph)
  return rest as T
}

/** The unit the texts of `s` are in, and what a km/h figure is times to print beside them. */
export const unitOf = (s: { mph?: true }): [string, number] => (s.mph ? ['mph', MPH] : ['km/h', 1])

/** stats_straights._SPEED_SLIP, by unit. */
export const SPEED_SLIP = ['several km/h', 'a few mph'] as const

/** Whether the session's texts can be read in mph: a cached one from before WEB-106 has its km/h only. */
export const hasMph = (s: Session): boolean => !!(s.stats?.perLap ?? s.stats?.corners)?.[0]?.mph

/** The session as the Stats page and the report read it in mph: a copy, marked `mph`; the session itself where it
 *  has no mph texts, so a page never mixes the two units. */
export const inMph = (s: Session): Session => (hasMph(s) ? { ...s, mph: true, stats: over(s.stats), coaching: over(s.coaching) } : s)
