// SRV-103: the other recordings of what was chosen together, a press away. They were named, and to be looked for in the files again; of two karts' files by the same names there was no way at all.
import { store, useStore } from './store'

export function Others({ class: c = 'again' }: { class?: string }) {
  const others = useStore((s) => s.others)
  return <>{others?.map((name, k) => <button key={k} type="button" class={c} onClick={() => { document.querySelector<HTMLDialogElement>('dialog.debrief')?.close(); void import('./boot').then((m) => m.openOther(k)) }}>Open {name}</button>)}{others?.length ? <KeepThem class={c} n={others.length} /> : null}</>
}
/** SRV-100: only the one that opened was kept, and the others of the day were gone with the page. They are kept by a press and not by themselves: another driver's among them would count for one's own bests. */
function KeepThem({ class: c, n }: { class: string; n: number }) {
  const kept = useStore((s) => s.othersKept), now = useStore((s) => s.keeping), more = kept ? kept.filter((k) => !k).length : 0
  if (now && now.at < now.of) return <span class="keep-says" role="status">Reading {now.at + 1} of {now.of} for your library. Leave this page open.</span>
  const lost = now?.lost.length ? `${now.lost.join(', ')} couldn't be kept. ` : ''
  if (!kept) return null
  return more && !lost ? <><span class="keep-says">Only the open one is kept. {more > 1 ? 'Are the others' : 'Is the other'} yours too?</span><button type="button" class={c} onClick={() => void import('./boot').then((m) => m.keepOthers())}>Keep {more > 1 ? `all ${more}` : 'it'} in the library</button></>
    : <span class="keep-says" role="status">{lost}{more ? '' : `${n > 1 ? 'They are' : 'It is'} in your library too.`} <a href="#/library">See the library</a></span>
}

/** What this browser had no room for. The laps are on the page all the same, and can be looked at, posted from and exported. */
export const unkeptSays = (u: 'laps' | 'all' | undefined): string => u === 'laps' ? 'No room left in this browser: of this recording it keeps the lap times alone. To compare its laps another day, open its files again.'
  : u ? 'This browser keeps nothing of this recording: its storage is full or off. Do what you want with it before you close this page.' : ''
/** Beside it on the analysis. */
export const Room = () => <>
  <a class="act go" href="#/me?privacy">What takes room</a>
  <button type="button" class="again" onClick={() => { const { session } = store.get(); if (session) void import('./boot').then((m) => m.keepNow(session)) }}>Try again</button>
</>
