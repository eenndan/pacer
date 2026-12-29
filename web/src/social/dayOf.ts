// What day a lap is told with, everywhere. Pure, and alone: it is wanted on pages that want nothing else of came.ts.
import { LANG } from '../kit/lang'
import { posted } from '../kit/time'
/** The day a lap is told with: the one it was driven where the driver said so, else the one it was shared, and called that. The year only where it is another than this one. */
export function dayOf(l: { createdAt: number; droveOn?: string }): { at: number; on: string; said: string } {
  const d = new Date(l.droveOn ? `${l.droveOn}T12:00` : l.createdAt), on = d.toLocaleDateString(LANG, { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
  return { at: d.getTime(), on, said: l.droveOn ? on : `Shared ${on}` }
}
/** Beside a driver's name on their lap: after a week when it was driven, where that is known. "Posted 8 Nov" left three of four unsure whether they drove that day (SRV-101). */
export const drivenOr = (l: { createdAt: number; droveOn?: string }): string => (l.droveOn && Date.now() - l.createdAt > 7 * 864e5 ? `Driven ${dayOf(l).on}` : posted(l.createdAt))
