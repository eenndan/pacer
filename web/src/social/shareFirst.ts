// "Post a lap" from anywhere (WEB-131, WEB-173, WEB-218): of the open recording at once; with none open, from one of the library, a file or
// the demo (PostSource.tsx). A file or the demo is opened first, by the drop screen's own ways, and the sheet comes once its laps are there.

import { store } from '../app/store'
import { toast } from '../kit/toast'

const lost = (e: unknown): void => { console.error(e); toast("That didn't load. Try again", { bad: true }) }

let forget: (() => void) | null = null
/** The sheet, over the recording that is opened next. */
export function whenOpen(): void {
  forget?.()
  // Nothing says that the file dialog was cancelled. But a press, a key or a drop on the page before a file is being read says
  // that it is over, and then whatever is opened next was not opened to be shared.
  const over = () => { if (!document.body.classList.contains('acked')) forget?.() }
  const events = ['pointerdown', 'keydown', 'drop'] as const, before = store.get().session
  const off = store.subscribe((s) => {
    if ((!s.session || s.session === before) && !s.error) return
    forget?.()
    if (s.session && s.session !== before) openOne()
  })
  forget = () => { off(); for (const e of events) removeEventListener(e, over, true); forget = null }
  setTimeout(() => { if (forget) for (const e of events) addEventListener(e, over, true) })   // not the press that is going on
}
function openOne(): void {
  void import('./ShareSheet').then((m) => {
    const { session, files, selectedLapN, demo } = store.get()
    if (session && !m.openComposer({ session, files, lapN: selectedLapN, demo: !!demo })) toast('No timed lap in this recording', { bad: true })
  }).catch(lost)
}

/** A video chosen now, inside the press: over an open recording too (main.ts `pick`). */
export function fromFile(): void {
  whenOpen()
  dispatchEvent(new Event('pacer:add'))
}
export const demoHere = (): boolean => !!document.getElementById('drop') && !!document.querySelector('#demo')
export function fromDemo(): void {
  whenOpen()
  document.querySelector<HTMLElement>('#demo')?.click()
}

export function shareALap(): void {
  if (store.get().session?.laps.some((l) => l.valid)) return openOne()
  void import('./PostSource').then((m) => m.openSource()).catch(lost)
}
