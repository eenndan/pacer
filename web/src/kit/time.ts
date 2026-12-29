// Time as a list says it (WEB-219): "now", "5 min", "3 h", "2 d", then the date. The full date goes in `title`: when(ms).
import { LANG } from './lang'
let near: Intl.DateTimeFormat | null = null, far: Intl.DateTimeFormat | null = null, whole: Intl.DateTimeFormat | null = null
export function ago(ms: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - ms) / 60_000))
  if (m < 1) return 'now'
  if (m < 60) return `${m} min`
  if (m < 1440) return `${Math.floor(m / 60)} h`
  if (m < 7 * 1440) return `${Math.floor(m / 1440)} d`
  return new Date(ms).getFullYear() === new Date(now).getFullYear() ? (near ??= new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short' })).format(ms) : (far ??= new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short', year: 'numeric' })).format(ms)
}
export const when = (ms: number): string => (whole ??= new Intl.DateTimeFormat(LANG, { dateStyle: 'medium', timeStyle: 'short' })).format(ms)
/** When it was put here, said so: a bare "2 min" on a lap was taken for when it was driven (SRV-101). */
export const posted = (at: number): string => `Posted ${ago(at).replace(/^\d+ (min|h|d|w)$/, '$& ago').replace(/^now$/, 'just now')}`
