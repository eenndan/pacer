// A sheet (WEB-203): from the bottom of a phone, dragged down by its top or, at its own top, by what is in it (drag.ts), a dialog in the middle elsewhere, or a panel at the right.
// <Sheet open …> in a page, or openSheet((close) => …) from anywhere. Escape, the ground behind it and its x close it; the focus goes
// back to what opened it (the browser's own rule for <dialog>).
import { render, type ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { dragDown } from './drag'
import { Icon } from './Icon'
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
  children: ComponentChildren
}

const phone = matchMedia('(max-width: 767px)')
/** Where a keyboard on the screen takes half of it: a phone also lying on its side (SRV-45). */
const small = matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)')
const EXIT = 190

export function Sheet(props: SheetProps & { open?: boolean }) {
  return props.open === false ? null : <Opened {...props} />
}

function Opened(props: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null), going = useRef(false), now = useRef(props)
  now.current = props
  const close = () => {
    if (going.current) return
    going.current = true
    const d = ref.current
    if (d) d.style.transform = ''
    d?.classList.add('going')
    setTimeout(() => { d?.close(); now.current.onClose() }, EXIT)
  }
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    if (!d.querySelector('[autofocus]')) d.focus()   // not its x
    const turned = () => close()
    addEventListener('hashchange', turned)
    // A phone's keyboard covers the page's foot and moves nothing: the sheet stands on it, and is no higher than what is left (WEB-234).
    const v = visualViewport, fit = () => {
      const kb = small.matches && v!.scale < 1.05 && innerHeight - v!.height > 120
      d.style.bottom = kb ? `${Math.max(0, innerHeight - v!.height - v!.offsetTop)}px` : ''
      d.style.maxHeight = kb ? `${v!.height - 8}px` : ''
    }
    v?.addEventListener('resize', fit)
    v?.addEventListener('scroll', fit)
    // Thrown: on from where the finger left it.
    const still = dragDown(d, { when: () => phone.matches && !going.current, top: '.k-sheet-top', close: () => {
      going.current = true
      d.classList.add('going', 'thrown')
      d.style.transform = 'translateY(105%)'
      setTimeout(() => { d.close(); now.current.onClose() }, EXIT)
    } })
    return () => { still(); v?.removeEventListener('resize', fit); v?.removeEventListener('scroll', fit); removeEventListener('hashchange', turned); if (d.open) d.close() }
  }, [])
  return (
    <dialog ref={ref} tabIndex={-1} class={`k-sheet ${props.kind ?? 'dialog'} ${props.class ?? ''}`} aria-label={props.title} style={props.tall ? { '--tall': `${props.tall * 100}dvh` } : undefined}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); close() } }} onClick={(e) => { if (e.target === e.currentTarget) close() }}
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
