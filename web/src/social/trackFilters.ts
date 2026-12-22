// A track's leaderboard as its address holds it (WEB-112): `#/track/quillmere?class=Senior&cond=Dry&when=month`. Home's rules
// (filters.ts), with the calendar's periods in place of a number of days: a leaderboard is of a month, a feed of the last week.

import { CONDITIONS, VEHICLE_CLASSES, type Conditions, type LeaderboardFilters, type VehicleClass } from './contracts'

export type When = 'year' | 'month'
export interface BoardFilters { class?: VehicleClass; cond?: Conditions; when?: When }
export const PERIODS: [When, string][] = [['year', 'This year'], ['month', 'This month']]

const one = <T extends string>(all: readonly T[], v: string | null): T | undefined => all.find((x) => x === v)
export function readBoard(q = ''): BoardFilters {
  const p = new URLSearchParams(q), out: BoardFilters = {}
  const cls = one(VEHICLE_CLASSES, p.get('class')), cond = one(CONDITIONS, p.get('cond')), when = one(['year', 'month'] as const, p.get('when'))
  if (cls) out.class = cls
  if (cond) out.cond = cond
  if (when) out.when = when
  return out
}
/** Always in one order, so one choice has one address. */
export const writeBoard = (f: BoardFilters): string => new URLSearchParams((['class', 'cond', 'when'] as const).flatMap((k) => (f[k] ? [[k, f[k]!]] : []))).toString()

/** The period from its first midnight here, by the reader's own clock. */
export function boardQuery(f: BoardFilters, now: number): LeaderboardFilters {
  const d = new Date(now), since = f.when && new Date(d.getFullYear(), f.when === 'month' ? d.getMonth() : 0, 1).getTime()
  return { vehicleClass: f.class, conditions: f.cond, since: since || undefined }
}
