// A club's small words (WEB-256).
import { hundredths } from '../app/format'
import { LANG } from '../kit/lang'
import type { User } from '../social/contracts'

const near = new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short' }), far = new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short', year: 'numeric' }), named = new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'short' })
const at = (iso: string): Date => new Date(`${iso}T12:00:00`)
/** "Sunday 20 Dec"; "8 Dec – 20 Dec". */
export function daysText(from: string, to: string): string {
  // In January next year is two weeks away: with its weekday, and without a number nobody asks for. Of a day half a year off it is asked for, in the same year too: "15 Jan" was two days.
  const close = (iso: string): boolean => Math.abs(at(iso).getTime() - Date.now()) < 180 * 864e5, f = close(to) && close(from) ? near : far
  return from === to ? (f === near ? named : far).format(at(from)) : `${f.format(at(from))} – ${f.format(at(to))}`
}
export const isEver = (d: { from: string; to: string }): boolean => d.from === '2000-01-01'
export const EVER = { from: '2000-01-01', to: '2099-12-31' } as const
export const secs = (ms: number): string => `${hundredths(ms)} s`
export const called = (u: User, me: string): string => (u.id === me ? 'You' : u.name)
/** "Ada", "Ada and Bo", "Ada and 2 others". */
export const listed = (names: readonly string[]): string => (names.length < 3 ? names.join(' and ') : `${names[0]} and ${names.length - 1} others`)
