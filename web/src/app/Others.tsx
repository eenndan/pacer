// SRV-103: what this browser keeps of the open recording, said on its first page and on the analysis.
import { store, useStore } from './store'

/** What this browser had no room for. The laps are on the page all the same, and can be looked at, posted from and exported. */
export const unkeptSays = (u: 'laps' | 'all' | undefined): string => u === 'laps' ? 'No room left in this browser: of this recording it keeps the lap times alone. To compare its laps another day, open its files again.'
  : u ? 'This browser keeps nothing of this recording: its storage is full or off. Do what you want with it before you close this page.' : ''
/** Beside it on the analysis. */
export const Room = () => <>
  <a class="act go" href="#/me?privacy">What takes room</a>
  <button type="button" class="again" onClick={() => { const { session } = store.get(); if (session) void import('./boot').then((m) => m.keepNow(session)) }}>Try again</button>
</>
/** SRV-100: the way to all that was put in at once, which is on the first page. */
export function AllOf() {
  const n = useStore((s) => s.beside?.rows.length ?? 0)
  return n > 1 ? <button type="button" class="again" onClick={(e) => { const from = e.currentTarget; void import('./Debrief').then((m) => m.openDebrief(from)) }}>{n > 2 ? `All ${n}` : 'Both'} recordings</button> : null
}
