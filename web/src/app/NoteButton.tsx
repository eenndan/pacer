// SRV-100: to a note for next time from the pages of a recording too. It stood on its first page alone, and who had closed that looked for it in Marks and in Coaching (two of two).
import type { Session } from '../contracts'
import { Icon } from '../kit/Icon'
import { store, useStore } from './store'
import './noteNext.css'

export function NoteButton({ session: s }: { session: Session }) {
  return useStore((x) => !!x.demo) || !s.corners?.list.length ? null
    : <button type="button" class="k-btn note-next" onClick={() => void import('./NoteNext').then((m) => m.openNote(s)).catch((e) => { console.error(e); store.set({ error: "That didn't load. Try again." }) })}><Icon name="steering-wheel" size={18} />Write a note for next time</button>
}
