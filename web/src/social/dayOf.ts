// What day a lap is told with, everywhere. Pure, and alone: it is wanted on pages that want nothing else of came.ts.
import { LANG } from '../kit/lang'
/** The day a lap is told with: the one it was driven where the driver said so, else the one it was shared, and called that. The year only where it is another than this one. */
export function dayOf(l: { createdAt: number; droveOn?: string }): { at: number; on: string; said: string } {
  const d = new Date(l.droveOn ? `${l.droveOn}T12:00` : l.createdAt), on = d.toLocaleDateString(LANG, { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
  return { at: d.getTime(), on, said: l.droveOn ? on : `Shared ${on}` }
}
