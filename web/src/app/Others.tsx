// SRV-103: the other recordings of what was chosen together, a press away. They were named, and to be looked for in the files again; of two karts' files by the same names there was no way at all.
import { useStore } from './store'

export function Others({ class: c = 'again' }: { class?: string }) {
  const others = useStore((s) => s.others)
  return <>{others?.map((name, k) => <button key={k} type="button" class={c} onClick={() => { document.querySelector<HTMLDialogElement>('dialog.debrief')?.close(); void import('./boot').then((m) => m.openOther(k)) }}>Open {name}</button>)}</>
}

/** What this browser had no room for. The laps are on the page all the same, and can be looked at, posted from and exported. */
export const unkeptSays = (u: 'laps' | 'all' | undefined): string => u === 'laps' ? 'No room left in this browser: it keeps the lap times of this recording, but to look at its laps again you will need its files.'
  : u ? 'This browser keeps nothing of this recording: its storage is full or off. Do what you want with it before you close this page.' : ''
