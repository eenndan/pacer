// "Share a lap…" where no recording is open (WEB-131; on a challenge, a club and a track too, WEB-173): the drop screen's own way to a file, and once its laps are there, the
// share sheet, filled in. So from Home to one's first shared lap it is: this, the file, Share.

import { store } from '../app/store'

const press = (sel: string): void => document.querySelector<HTMLElement>(sel)?.click()
/** The share button, once the navigation shows it (nav.ts): it is hidden under a page and without a lap to share. */
const SHARE = '#nav-do button:not([hidden])'
function sheet(tries = 60): void {
  if (document.querySelector(SHARE)) return press(SHARE)
  if (tries) requestAnimationFrame(() => sheet(tries - 1))
}

let forget: (() => void) | null = null
export function shareALap(): void {
  forget?.()
  if (!document.getElementById('drop')) {      // a recording is open, or on its way
    location.hash = '#/analyse'
    if (store.get().session) return sheet()
  }
  // Nothing says that the file dialog was cancelled. But a press, a key or a drop on the page before a file is being read says
  // that it is over, and then whatever is opened next was not opened to be shared.
  const over = () => { if (!document.body.classList.contains('acked')) forget?.() }
  const events = ['pointerdown', 'keydown', 'drop'] as const
  const off = store.subscribe((s) => {
    if (!s.session && !s.error) return
    forget?.()
    if (s.session && location.hash === '#/analyse') sheet()
  })
  forget = () => { off(); for (const e of events) removeEventListener(e, over, true); forget = null }
  for (const e of events) addEventListener(e, over, true)
  press('#choose')
}
