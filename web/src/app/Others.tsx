// SRV-103: the other recordings of what was chosen together, a press away. They were named, and to be looked for in the files again; of two karts' files by the same names there was no way at all.
import { useStore } from './store'

export function Others({ class: c = 'again' }: { class?: string }) {
  const others = useStore((s) => s.others)
  return <>{others?.map((name, k) => <button key={k} type="button" class={c} onClick={() => { document.querySelector<HTMLDialogElement>('dialog.debrief')?.close(); void import('./boot').then((m) => m.openOther(k)) }}>Open {name}</button>)}</>
}
