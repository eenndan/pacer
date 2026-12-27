// A club's small words (WEB-256).
import type { User } from '../social/contracts'

const near = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }), far = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), named = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short' }), farDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const at = (iso: string): Date => new Date(`${iso}T12:00:00`)
/** "Sunday 20 Dec", "Sat, 2 Jan 2027"; "8 Dec – 20 Dec". */
export function daysText(from: string, to: string): string {
  const now = new Date().getFullYear(), f = at(to).getFullYear() === now && at(from).getFullYear() === now ? near : far
  return from === to ? (f === near ? named : farDay).format(at(from)) : `${f.format(at(from))} – ${f.format(at(to))}`
}
export const isEver = (d: { from: string; to: string }): boolean => d.from === '2000-01-01'
export const EVER = { from: '2000-01-01', to: '2099-12-31' } as const
export const secs = (ms: number): string => `${(ms / 1000).toFixed(2)} s`
export const called = (u: User, me: string): string => (u.id === me ? 'You' : u.name)
/** "Ada", "Ada and Bo", "Ada and 2 others". */
export const listed = (names: readonly string[]): string => (names.length < 3 ? names.join(' and ') : `${names[0]} and ${names.length - 1} others`)
