// WEB-172: a small form over the page, for what a recording is given by hand (saveTrack.ts, diaryDialog.ts). Plain DOM, as the marks' editor is; its
// looks are its own, for it stands on the library as well as on the open recording. What `ok` answers is why it was not done; '' closes it.

import { focusBack } from '../kit/back'
import { leave, turned } from '../kit/left'
import { modal } from '../kit/modal'
import './dialog.css'

export function form(from: HTMLElement | null, title: string, body: string, act: string, ready: (d: HTMLDialogElement) => void, ok: (d: HTMLDialogElement) => Promise<string>, no = 'Cancel'): Promise<boolean> {
  if ([...document.querySelectorAll('dialog[open]')].some((o) => !from || !o.contains(from)) || (from && !from.getClientRects().length)) return Promise.resolve(false)   // over nothing but what it is asked from (SRV-100); or its page was left meanwhile (WEB-185)
  const d = document.createElement('dialog')
  d.className = 'form-dialog'
  d.setAttribute('aria-labelledby', 'form-h')
  d.innerHTML = `<form><h2 id="form-h"></h2>${body}<p class="form-err" role="alert"></p><div class="form-acts"><button class="primary">${act}</button><button type="button" data-no>${no}</button></div></form>`
  d.querySelector('h2')!.textContent = title
  const err = d.querySelector('.form-err')!, go = d.querySelector<HTMLButtonElement>('.primary')!
  let done = false, left = false
  // Back, or a link: it is of the page before, and the focus is the new one's. One that is being kept stays until it is, or says why not.
  const still = turned(() => { left = true; if (!go.disabled) leave(d) })
  d.addEventListener('keydown', (e) => e.stopPropagation())   // the page's own keys stay out
  d.querySelector<HTMLButtonElement>('[data-no]')!.onclick = () => d.close()
  d.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault()
    if (go.disabled) return
    go.disabled = true
    err.textContent = ''
    void ok(d).then((why) => { if (why) err.textContent = why; else { done = true; d.close() } }, (x) => { console.error(x); err.textContent = "That wasn't kept. Try again." }).finally(() => (go.disabled = false))
  })
  document.body.append(d)
  modal(d)
  ready(d)
  return new Promise((is) => d.addEventListener('close', () => {
    still()
    d.remove()
    if (!left) focusBack(from, null, {})
    is(done)
  }))
}
