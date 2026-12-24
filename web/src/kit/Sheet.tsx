// A sheet (WEB-203): from the bottom of a phone, dragged by its top, a dialog in the middle elsewhere, or a panel at the right.
// <Sheet open …> in a page, or openSheet((close) => …) from anywhere. Escape, the ground behind it and its x close it; the focus goes
// back to what opened it (the browser's own rule for <dialog>).
import { render, type ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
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
      const kb = phone.matches && v!.scale < 1.05 && innerHeight - v!.height > 120
      d.style.bottom = kb ? `${Math.max(0, innerHeight - v!.height - v!.offsetTop)}px` : ''
      d.style.maxHeight = kb ? `${v!.height - 8}px` : ''
    }
    v?.addEventListener('resize', fit)
    v?.addEventListener('scroll', fit)
    return () => { v?.removeEventListener('resize', fit); v?.removeEventListener('scroll', fit); removeEventListener('hashchange', turned); if (d.open) d.close() }
  }, [])
  // The drag: 1:1 under the finger, from the top row, or from the content while that is at its own top.
  const drag = useRef<{ id: number; y: number; at: number; v: number; dy: number; on: boolean } | null>(null)
  const down = (e: PointerEvent) => {
    if (!phone.matches || e.button || (e.target as HTMLElement).closest('button, a, input, textarea')) return
    drag.current = { id: e.pointerId, y: e.clientY, at: e.timeStamp, v: 0, dy: 0, on: false }
  }
  const move = (e: PointerEvent) => {
    const g = drag.current, d = ref.current!
    if (!g || g.id !== e.pointerId) return
    const dy = e.clientY - g.y
    if (!g.on) {
      if (Math.abs(dy) < 6) return
      g.on = true
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      d.style.transition = 'none'
    }
    g.v = (dy - g.dy) / Math.max(1, e.timeStamp - g.at)
    g.at = e.timeStamp
    g.dy = dy
    d.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`
  }
  const up = () => {
    const g = drag.current, d = ref.current!
    drag.current = null
    if (!g?.on) return
    d.style.transition = ''
    if (g.dy > d.offsetHeight * 0.35 || g.v > 0.5) {
      // On from where the finger left it.
      going.current = true
      d.classList.add('going', 'thrown')
      d.style.transform = 'translateY(105%)'
      setTimeout(() => { d.close(); now.current.onClose() }, EXIT)
    } else d.style.transform = ''
  }
  return (
    <dialog ref={ref} tabIndex={-1} class={`k-sheet ${props.kind ?? 'dialog'} ${props.class ?? ''}`} aria-label={props.title} style={props.tall ? { '--tall': `${props.tall * 100}dvh` } : undefined}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); close() } }} onClick={(e) => { if (e.target === e.currentTarget) close() }}
      onKeyDown={(e) => e.stopPropagation()}>
      <div class="k-sheet-in">
        <div class="k-sheet-top" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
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
