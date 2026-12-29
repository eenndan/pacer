// Times of a conversation (WEB-220): how long ago in a list, the hour between two groups of messages.
import { LANG } from '../kit/lang'
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
/** "now", "5 min", "3 h", "2 d", "6 w". */
export function ago(at: number, now = Date.now()): string {
  const d = Math.max(0, now - at)
  return d < MIN ? 'now' : d < HOUR ? `${Math.floor(d / MIN)} min` : d < DAY ? `${Math.floor(d / HOUR)} h` : d < 14 * DAY ? `${Math.floor(d / DAY)} d` : d < 365 * DAY ? `${Math.floor(d / (7 * DAY))} w` : `${Math.floor(d / (365 * DAY))} y`
}
const f = (o: Intl.DateTimeFormatOptions) => { let made: Intl.DateTimeFormat | null = null; return (ms: number) => (made ??= new Intl.DateTimeFormat(LANG, o)).format(ms) }
const hour = f({ hour: 'numeric', minute: '2-digit' }), week = f({ weekday: 'long' }), date = f({ day: 'numeric', month: 'short' })
export const full = f({ dateStyle: 'medium', timeStyle: 'short' })
const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
/** Over a group of messages: "14:20", "Yesterday 14:20", "Sunday 14:20", "4 Dec 14:20". */
export function stamp(at: number, now = Date.now()): string {
  const days = Math.round((midnight(now) - midnight(at)) / DAY)
  return days < 1 ? hour(at) : `${days === 1 ? 'Yesterday' : days < 7 ? week(at) : date(at)} ${hour(at)}`
}
/** Said within so long of the one before it, by the same driver: one group. */
export const GROUP = 5 * MIN
/** A longer silence than this has its time written. */
export const SILENCE = 45 * MIN
