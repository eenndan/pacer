// What the two sheets share (WEB-128, WEB-218): the dialog itself, the choices of what is shown, and handing a finished file to the
// operating system's own sheet, only at the press of a button and only where it takes files.

import type { VNode } from 'preact'
import { Chip } from '../kit/controls'
import { Icon, type IconName } from '../kit/Icon'
import { openSheet as sheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import './cards.css'
import { lineOf } from '../social/ui'

export const mb = (n: number): string => `${n < 1e6 ? (n / 1e6).toFixed(2) : (n / 1e6).toFixed(1)} MB`

/** Opens `what` in a sheet over the page; goes with the page it was opened on. */
export function openSheet(from: HTMLElement, label: string, what: (close: () => void) => VNode): void {
  if (document.querySelector('.card-dialog') || !from.getClientRects().length) return   // the page it was pressed on was left meanwhile (WEB-185)
  void sheet({ title: label, kind: 'wide', class: 'card-dialog', tall: 0.94 }, what)
  // Not while a clip is being made: a press beside the sheet, or Esc, must not lose it.
  const box = document.querySelector('.card-dialog')
  const held = (e: Event) => { if (e.target === box && box?.querySelector('[data-making]')) { e.preventDefault(); e.stopImmediatePropagation() } }
  box?.addEventListener('cancel', held, true)
  box?.addEventListener('click', held, true)
}

/** What is shown or left out: a chip each. */
export function Shows(props: { label: string; of: { key: string; label: string; on: boolean; set: (on: boolean) => void }[]; off?: boolean }) {
  return <div class={`card-chips ${props.off ? 'off' : ''}`} role="group" aria-label={props.label}>{props.of.map((o) => <Chip key={o.key} icon={o.on ? 'check' : 'plus'} on={o.on} onClick={() => { if (!props.off) o.set(!o.on) }}>{o.label}</Chip>)}</div>
}
/** A round action with its word under it. */
export const Act = (props: { icon: IconName; label: string; onClick: (e: MouseEvent) => void; off?: boolean; main?: boolean }) => (
  <button type="button" class={`card-act ${props.main ? 'main' : ''}`} disabled={props.off} onClick={props.onClick}><i><Icon name={props.icon} size={24} /></i>{props.label}</button>
)

/** Whether the operating system's sheet takes such a file. */
export function takes(name: string, type: string): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File(['.'], name, { type })] })
  } catch {
    return false
  }
}
export function ShareButton(props: { name: string; type: string; file: () => Promise<Blob>; off?: boolean }) {
  return takes(props.name, props.type) ? <Act icon="share-network" label="Share" off={props.off} onClick={() => void send(props.name, props.type, props.file)} /> : null
}
/** To the system's own sheet. */
export async function send(name: string, type: string, file: () => Promise<Blob>): Promise<void> {
  try {
    await navigator.share({ files: [new File([await file()], name, { type })] })
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast(e instanceof DOMException ? "The system's share sheet didn't open. Save the file instead" : lineOf(e), { bad: true })
  }
}

/** The fields that say why, for a failure of ours or of the browser's. */
export const why = (e: unknown): string => (e instanceof DOMException ? `The file couldn't be saved: ${e.message}` : e instanceof Error && e.constructor === Error ? e.message : lineOf(e))
