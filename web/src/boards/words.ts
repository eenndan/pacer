// The boards' small words (WEB-217).
import { hundredths } from '../app/format'
import { day } from '../social/ui'

/** How long ago, short: now, 5 min, 3 h, 12 d; after two months the date. */
export function ago(at: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - at) / 60_000)), d = Math.floor(m / 1440)
  return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : d < 60 ? `${d} d` : day(at)
}
/** For how long something has been held: 12 d, 7 months. */
export function held(from: number, to = Date.now()): string {
  const d = Math.floor(Math.max(0, to - from) / 864e5)
  return d < 1 ? 'under a day' : d < 60 ? `${d} d` : `${Math.round(d / 30.4)} months`
}
/** A corner's time: hundredths, as finer than that GPS timing does not go. */
export const cornerS = (ms: number): string => `${hundredths(ms)}`
/** Between two times as printed, so that the column adds up. */
export const cornerGap = (ms: number, first: number): string => `+${((Math.round(ms / 10) - Math.round(first / 10)) / 100).toFixed(2)}`
/** Said once, under a list of times, and not beside each (SRV-101.26): what it means, for "closer than GPS can measure" left people asking whether the first had won. */
export const NEAR = 'Places very close to each other could as well be the other way round: GPS measures no closer.'
