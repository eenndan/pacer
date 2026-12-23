// What the two sheets share (WEB-128): the dialog itself, the choices of what is shown, and handing a finished file to the
// operating system's own sheet, only at the press of a button and only where it takes files.

import type { ComponentChildren, VNode } from 'preact'
import { render } from 'preact'
import { useState } from 'preact/hooks'
import './cards.css'
import { lineOf } from '../social/ui'

export const mb = (n: number): string => `${n < 1e6 ? (n / 1e6).toFixed(2) : (n / 1e6).toFixed(1)} MB`

/** Opens `what` in a dialog over the page; goes with the page it was opened on. */
export function openSheet(from: HTMLElement, label: string, what: (close: () => void) => VNode): void {
  if (document.querySelector('.soc-dialog') || !from.getClientRects().length) return   // the page it was pressed on was left meanwhile (WEB-185)
  const box = document.createElement('dialog'), away = () => box.close()
  box.className = 'soc-dialog card-dialog'
  box.setAttribute('aria-label', label)
  box.addEventListener('keydown', (e) => e.stopPropagation())
  // Not while a clip is being made: a press beside the sheet, or Esc, must not lose it.
  const busy = () => !!box.querySelector('[data-making]')
  box.addEventListener('pointerdown', (e) => { if (e.target === box && !busy()) box.close() })
  box.addEventListener('cancel', (e) => { if (busy()) e.preventDefault() })
  box.addEventListener('close', () => {
    removeEventListener('hashchange', away)
    render(null, box)
    box.remove()
    if (from.isConnected) from.focus()
  })
  addEventListener('hashchange', away)
  document.body.append(box)
  render(what(away), box)
  box.showModal()
}

export function Check(props: { on: boolean; set: (on: boolean) => void; off?: boolean; children: ComponentChildren }) {
  return <label class="soc-check"><input type="checkbox" checked={props.on} disabled={props.off} onChange={(e) => props.set(e.currentTarget.checked)} /><span>{props.children}</span></label>
}

/** Whether the operating system's sheet takes such a file. */
export function takes(name: string, type: string): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File(['.'], name, { type })] })
  } catch {
    return false
  }
}
export function ShareButton(props: { name: string; type: string; file: () => Promise<Blob>; off?: boolean }) {
  const [error, say] = useState<string | null>(null)
  if (!takes(props.name, props.type)) return null
  const go = async () => {
    say(null)
    try {
      await navigator.share({ files: [new File([await props.file()], props.name, { type: props.type })] })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') say(e instanceof DOMException ? "The system's share sheet didn't open. Save the file instead." : lineOf(e))
    }
  }
  return <><button type="button" disabled={props.off} onClick={go}>Share…</button>{error ? <span class="soc-err" role="alert">{error}</span> : null}</>
}

/** The fields that say why, for a failure of ours or of the browser's. */
export const why = (e: unknown): string => (e instanceof DOMException ? `The file couldn't be saved: ${e.message}` : e instanceof Error && e.constructor === Error ? e.message : lineOf(e))
