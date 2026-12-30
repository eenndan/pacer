// A day's dates and words (SRV-46). A made day is called what its maker's calendar called it; one that is only found goes by the reader's own.
import { hundredths } from '../app/format.ts'
import { LANG } from '../kit/lang.ts'
import type { DayCard } from '../community/types'
import type { User } from '../social/contracts'

const DAY = 864e5, LOOK = 30
/** The midnight before, here. */
export const midnight = (at: number): number => new Date(at).setHours(0, 0, 0, 0)
export const isoOf = (from: number): string => { const d = new Date(from), two = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
/** The midnight after the one it began with: 23 or 25 hours on, where the clocks are changed that day. */
export const endOf = (from: number): number => (midnight(from) === from ? midnight(from + 1.5 * DAY) : from + DAY)
/** The last thirty midnights and the one to come, the first first: noon less so many days, so that a day of 23 or 25 hours is one day. */
export const starts = (now = Date.now()): number[] => { const noon = midnight(now) + DAY / 2; return Array.from({ length: LOOK + 1 }, (_, i) => midnight(noon - (LOOK - 1 - i) * DAY)) }

const short = new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'long' }), long = new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'long', year: 'numeric' })
export function dayText(iso: string): string {
  const at = new Date(`${iso}T12:00:00`)
  return iso === isoOf(Date.now()) ? 'Today' : iso === isoOf(midnight(Date.now()) - DAY / 2) ? 'Yesterday' : (at.getFullYear() === new Date().getFullYear() ? short : long).format(at)
}
/** Somebody who comes at nine is there by one: a race that was driven still asked who comes until midnight (SRV-101). */
const AFTER_MS = 4 * 36e5
/** Whether a day somebody was asked to is behind the reader: some hours after its time, or once it is out. */
export const over = (on: string, at?: string, now = Date.now()): boolean => (at ? new Date(`${on}T${at}`).getTime() + AFTER_MS : endOf(new Date(`${on}T00:00`).getTime())) <= now
export const secs = (ms: number): string => `${hundredths(ms)} s`
export const called = (u: User, me: string): string => (u.id === me ? 'You' : u.name)
/** "Ada", "Ada and Bo", "Ada, Bo and 2 others". */
export function names(all: readonly string[], most = 3): string {
  if (all.length < 2) return all[0] ?? ''
  if (all.length <= most) return `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`
  return `${all.slice(0, most - 1).join(', ')} and ${all.length - most + 1} others`
}
/** Of the reader's days, the one Home tells of: they are asked, or in it, or somebody was there too; none that is over. */
export const forHome = (all: readonly DayCard[]): DayCard | null => { const on = all.filter((d) => d.state === 'open' && !d.sample); return on.find((d) => d.me === 'asked') ?? on.find((d) => d.made) ?? on.find((d) => d.drivers > 1) ?? null }
/** And the one a track's page tells of. `all`: at that track, those that ask first, then the last first. */
export const forTrack = (all: readonly DayCard[]): DayCard | null => all.find((d) => !d.sample && (d.made || d.drivers > 1)) ?? null
/** Who was there, in a line. */
export function whoText(d: DayCard, me: string): string {
  if (d.me === 'asked') return `${d.by?.name ?? 'Somebody'} asks: were you there too?`
  const first = [...d.people].sort((a, b) => Number(b.id === me) - Number(a.id === me)).slice(0, 2).map((u) => called(u, me)), more = d.drivers - first.length
  return d.drivers === 1 && first[0] === 'You' ? 'Only you so far' : more > 0 ? `${first.join(', ')} and ${more === 1 ? '1 other' : `${more} others`}` : names(first)
}
/** "Saturday 3 January", never "Today": for a line that is sent, and read on another day. */
export const LONG = short
