// SRV-103: the other recordings of what was chosen together, a press away. They were named, and to be looked for in the files again; of two karts' files by the same names there was no way at all.
import { store, useStore } from './store'

export function Others({ class: c = 'again' }: { class?: string }) {
  const others = useStore((s) => s.others)
  return <>{others?.map((name, k) => <button key={k} type="button" class={c} onClick={() => { document.querySelector<HTMLDialogElement>('dialog.debrief')?.close(); void import('./boot').then((m) => m.openOther(k)) }}>Open {name}</button>)}</>
}

/** What this browser had no room for. The laps are on the page all the same, and can be looked at, posted from and exported. */
export const unkeptSays = (u: 'laps' | 'all' | undefined): string => u === 'laps' ? 'No room left in this browser: of this recording it keeps the lap times alone. To compare its laps another day, open its files again.'
  : u ? 'This browser keeps nothing of this recording: its storage is full or off. Do what you want with it before you close this page.' : ''
/** Beside it on the analysis. */
export const Room = () => <>
  <a class="act go" href="#/me?privacy">What takes room</a>
  <button type="button" class="again" onClick={() => { const { session } = store.get(); if (session) void import('./boot').then((m) => m.keepNow(session)) }}>Try again</button>
</>
