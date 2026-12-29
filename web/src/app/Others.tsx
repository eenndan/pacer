// SRV-103: the other recordings of what was chosen together, a press away. They were named, and to be looked for in the files again; of two karts' files by the same names there was no way at all.
import { useRef } from 'preact/hooks'
import { exporting } from '../exporting'
import { tokenOf } from '../social/mine'
import { store, useStore } from './store'

export function Others({ class: c = 'again' }: { class?: string }) {
  const others = useStore((s) => s.others)
  return <>{others?.map((name, k) => <button key={k} type="button" class={c} onClick={() => { document.querySelector<HTMLDialogElement>('dialog.debrief')?.close(); void import('./boot').then((m) => m.openOther(k)) }}>Open {name}</button>)}{others?.length ? <KeepThem class={c} /> : null}</>
}
/** SRV-100: only the one that opened was kept, and the others of the day were gone with the page. They are kept by a press and not by themselves: another driver's among them count for one's own bests until that is said (pages/MyDayPage.tsx). */
function KeepThem({ class: c }: { class: string }) {
  const b = useStore((s) => s.beside), s = useStore((x) => x.session), film = useStore((x) => !!x.files[0]?.handle), says = useRef<HTMLSpanElement>(null)
  if (!b) return null
  const { all, kept, more, lost } = b, busy = b.at !== undefined, one = more === 1
  const keep = (): void => {
    if (exporting()) return void import('../kit/toast').then(({ toast }) => toast('Export in progress: keep them when it is done.', { bad: true }))
    says.current?.focus()   // the button goes
    void import('./boot').then((m) => m.keepOthers())
  }
  return <>
    <span class="keep-says" role={c ? undefined : 'status' /* on the analysis the line round it speaks already */} tabIndex={-1} ref={says}>{busy ? `Reading ${b.at! + 1} of ${b.of} for your library. Leave this page open.`
      : [...lost, more ? all === 1 ? 'It is not kept yet.' : `${more} of them ${one ? 'is' : 'are'} not kept yet.` : kept ? lost.length ? `${kept} ${kept > 1 ? 'are' : 'is'} in your library.` : `${all > 1 ? 'They are' : 'It is'} in your library too${film ? '' : ': the laps, not the film'}.` : ''].filter(Boolean).join(' ')}</span>
    {busy || !more ? null : <button type="button" class={c} onClick={keep}>Keep {one ? 'it' : `${more === all ? 'all' : 'these'} ${more}`} in the library</button>}
    {!busy && kept && !more ? <><a href="#/library">See the library</a>{s ? <a href={`#/myday/${tokenOf(s)}?who`}>Not all yours? Say who drove</a> : null}</> : null}
  </>
}

/** What this browser had no room for. The laps are on the page all the same, and can be looked at, posted from and exported. */
export const unkeptSays = (u: 'laps' | 'all' | undefined): string => u === 'laps' ? 'No room left in this browser: of this recording it keeps the lap times alone. To compare its laps another day, open its files again.'
  : u ? 'This browser keeps nothing of this recording: its storage is full or off. Do what you want with it before you close this page.' : ''
/** Beside it on the analysis. */
export const Room = () => <>
  <a class="act go" href="#/me?privacy">What takes room</a>
  <button type="button" class="again" onClick={() => { const { session } = store.get(); if (session) void import('./boot').then((m) => m.keepNow(session)) }}>Try again</button>
</>
