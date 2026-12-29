// A sheet (WEB-203): from the bottom of a phone, dragged down by its top or, at its own top, by what is in it (drag.ts), a dialog in the middle elsewhere, or a panel at the right.
// <Sheet open …> in a page, or openSheet((close) => …) from anywhere. Escape, the ground behind it and its x close it; the focus goes
// back to what opened it (the browser's own rule for <dialog>).
import { render, type ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { dragDown } from './drag'
import { Icon } from './Icon'
import { keyboard } from './modal'
import { toast } from './toast'
import './Sheet.css'

export interface SheetProps {
  onClose: () => void
  /** Its heading; `bare` leaves the row out and says it to a screen reader alone. */
  title: string
  bare?: boolean
  /** 'panel': at the right edge of a wide window; 'wide': 960. */
  kind?: 'dialog' | 'panel' | 'wide'
  /** Always open at this height of a phone's window, as a part of it: comments, a picker. */
  tall?: number
  /** Beside the title: one button. */
  end?: ComponentChildren
  class?: string
  /** Something is typed in it that nothing keeps: a press beside it, or the finger that throws it, does not take that along; its x does (SRV-105). */
  typed?: boolean
  children: ComponentChildren
}

const phone = matchMedia('(max-width: 767px)')
const EXIT = 190

export function Sheet(props: SheetProps & { open?: boolean }) {
  return props.open === false ? null : <Opened {...props} />
}

function Opened(props: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null), going = useRef(false), gone = useRef(false), now = useRef(props)
  now.current = props
  const end = () => { if (gone.current) return; gone.current = true
    // A sheet that came while this one went has the focus in it: the browser gives it back to what opened this one, which is out of reach by then, and an address that was typed went nowhere (SRV-105).
    const had = document.activeElement as HTMLElement | null, over = had?.closest('dialog[open]')
    ref.current?.close(); now.current.onClose()
    if (over && over !== ref.current && over.isConnected && document.activeElement !== had) had!.focus({ preventScroll: true })
  }
  const close = () => {
    if (going.current) return
    going.current = true
    const d = ref.current
    if (d) d.style.transform = ''
    d?.classList.add('going')
    setTimeout(end, EXIT)
  }
  const wrote = useRef(false)
  /** A hand that slipped, not one that chose. */
  const stays = (key?: boolean): boolean => {
    if (!props.typed || !wrote.current) return false
    if (key) wrote.current = false   // asked once: Escape again is meant
    toast('It is still open: what you typed is not kept yet', { action: { label: 'Close it', run: close } })
    return true
  }
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    if (!d.querySelector('[autofocus]')) d.focus()   // not its x
    // Another page: at once. While it went, for EXIT ms, it was modal still, no field of the new page took the focus, and a title that was typed there went nowhere (SRV-104).
    // Not by capture: WebKit then closed it before the page turned (SocialApp.tsx), so the focus was given back to a button that was about to go, and went on from there to its neighbour and not to the new heading.
    const turned = () => end()
    addEventListener('hashchange', turned)
    const flat = keyboard(d)
    // Thrown: on from where the finger left it.
    const still = dragDown(d, { when: () => phone.matches && !going.current, top: '.k-sheet-top', close: () => {
      if (stays()) { d.style.transform = ''; return }
      going.current = true
      d.classList.add('going', 'thrown')
      d.style.transform = 'translateY(105%)'
      setTimeout(end, EXIT)
    } })
    return () => { still(); flat(); removeEventListener('hashchange', turned); if (d.open) d.close() }
  }, [])
  return (
    <dialog ref={ref} tabIndex={-1} class={`k-sheet ${props.kind ?? 'dialog'} ${props.class ?? ''}`} aria-label={props.title} style={props.tall ? { '--tall': `${props.tall * 100}dvh` } : undefined}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); if (!e.isTrusted || !stays(true)) close() } }} onClick={(e) => { if (e.target === e.currentTarget && !stays()) close() }} onInput={() => { wrote.current = true }}
      onKeyDown={(e) => e.stopPropagation()}>
      <div class="k-sheet-in">
        <div class="k-sheet-top">
          <i class="k-sheet-grab" aria-hidden="true" />
          {props.bare ? null : <div class="k-sheet-row"><h2 class="k-head">{props.title}</h2>{props.end}<button type="button" class="k-icon-btn k-sheet-x" aria-label="Close" onClick={close}><Icon name="x" size={20} /></button></div>}
        </div>
        <div class="k-sheet-body">{props.children}</div>
      </div>
    </dialog>
  )
}

/** A sheet that belongs to no page's tree. `body` gets the way to close it; the promise ends when it is closed. */
export function openSheet(o: Omit<SheetProps, 'children' | 'onClose'>, body: (close: () => void) => ComponentChildren): Promise<void> {
  return new Promise((ok) => {
    const host = document.createElement('div')
    document.body.append(host)
    const end = () => { render(null, host); host.remove(); ok() }
    const close = () => host.querySelector('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }))
    render(<Sheet {...o} onClose={end}>{body(close)}</Sheet>, host)
  })
}

/** A row of a sheet's list: an icon, what it does, and one line more. */
export function SheetRow(props: { icon: ComponentChildren; title: string; line?: string; onClick?: (e: MouseEvent) => void; href?: string; on?: boolean }) {
  const in_ = <><span class="k-row-icon">{props.icon}</span><span class="k-row-what"><b>{props.title}</b>{props.line ? <span class="k-meta">{props.line}</span> : null}</span>{props.on ? <Icon name="check" size={20} /> : null}</>
  return props.href ? <a class="k-row" href={props.href} onClick={props.onClick}>{in_}</a> : <button type="button" class="k-row" aria-pressed={props.on} onClick={props.onClick}>{in_}</button>
}
