// Home's filters as its address holds them (WEB-105): `#/?track=marrow-bay&class=Senior&cond=Dry&when=7d&video=1&sort=pace`,
// so a reload, Back and a copied link keep them. A value nobody offers counts as not given.

import { CONDITIONS, VEHICLE_CLASSES, type FeedQuery } from './contracts'

export type FilterName = 'track' | 'class' | 'cond' | 'when' | 'video' | 'sort'
export type Filters = Partial<Record<FilterName, string>>
const DAYS: Record<string, number> = { '1d': 1, '7d': 7, '30d': 30 }
export const WHEN: [string, string][] = [['1d', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days']]
const ORDER: FilterName[] = ['track', 'class', 'cond', 'when', 'video', 'sort']
const OFFERED: Record<FilterName, (v: string) => boolean> = {
  track: (v) => v.length < 80, class: (v) => (VEHICLE_CLASSES as readonly string[]).includes(v), cond: (v) => (CONDITIONS as readonly string[]).includes(v),
  when: (v) => v in DAYS, video: (v) => v === '1', sort: (v) => v === 'pace',
}

export function readFilters(q = ''): Filters {
  const p = new URLSearchParams(q), out: Filters = {}
  for (const k of ORDER) {
    const v = p.get(k)
    if (v && OFFERED[k](v)) out[k] = v
  }
  return out
}
/** Always in one order, so one choice has one address. */
export const writeFilters = (f: Filters): string => new URLSearchParams(ORDER.flatMap((k) => (f[k] ? [[k, f[k]!]] : []))).toString()

export function queryOf(f: Filters, now: number): FeedQuery {
  return { trackId: f.track, vehicleClass: f.class as FeedQuery['vehicleClass'], conditions: f.cond as FeedQuery['conditions'], video: !!f.video,
    since: f.when ? now - DAYS[f.when]! * 864e5 : undefined, sort: f.sort === 'pace' ? 'pace' : 'newest' }
}
/** Home's third tab (WEB-213): `#/?show=compared`. */
export const onlyCompared = (q = ''): boolean => new URLSearchParams(q).get('show') === 'compared'
