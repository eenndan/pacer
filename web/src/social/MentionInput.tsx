// A line of text in which `@` offers whom to name (WEB-117): the ARIA combobox pattern over a short list. ↑ and ↓ choose, Enter or
// a press takes, Esc closes the list alone. What is typed is never held up: the answer to the last letter is the one shown.

import { useLayoutEffect, useRef, useState, type MutableRef } from 'preact/hooks'
import { api } from './api'
import type { User } from './contracts'
import './mention.css'
import { byFile } from '../friends/names'
import { typingAt } from './mention'
import { Avatar } from '../kit/Avatar'

/** Each list has an id of its own. (Preact's `useId` would be one more thing in the first chunk of all.) */
let made = 0

/** `up`: the list opens above the line, for one at the end of a page. `long`: it grows with its words; Enter makes no new line, and sends the form it is in. */
export function MentionInput(props: { value: string; onValue: (v: string) => void; max: number; label?: string; placeholder?: string; up?: boolean; long?: boolean; field?: MutableRef<HTMLInputElement | null> }) {
  const { value, onValue } = props, [id] = useState(() => `soc-names-${++made}`)
  const own = useRef<HTMLInputElement>(null), field = props.field ?? own
  const [offer, set] = useState<User[]>([]), [on, setOn] = useState(0)
  const asked = useRef(0), caret = useRef<number | null>(null)
  const close = () => { asked.current++; set([]) }
  const typing = () => { const e = field.current; return e && document.activeElement === e ? typingAt(e.value, e.selectionStart ?? 0) : null }
  const look = () => {
    const n = ++asked.current, t = typing()
    if (!t) return set([])
    api.mentionable(t.said).then((l) => { if (n === asked.current && typing()) { set(l); setOn(0) } }, () => n === asked.current && set([]))
  }
  const take = (u: User) => {
    const t = typing()
    if (!t) return close()
    const before = `${value.slice(0, t.from)}@${u.handle} `, next = before + value.slice(t.from + 1 + t.said.length).replace(/^ /, '')
    close()
    if (next.length > props.max) return
    caret.current = before.length
    onValue(next)
  }
  useLayoutEffect(() => {
    if (caret.current !== null) field.current?.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [value])
  const key = (e: KeyboardEvent) => {
    const enter = props.long && e.key === 'Enter' && !e.isComposing && e.keyCode !== 229   // 229: Safari's, for the one that ends a word put together
    if (enter) e.preventDefault()
    if (!offer.length || e.isComposing) return void (enter && field.current?.form?.requestSubmit())
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) setOn((on + step + offer.length) % offer.length)
    else if (e.key === 'Escape') close()
    // Typed out already, there is nothing to take: Enter is the form's.
    else if (e.key === 'Enter' && typing()?.said.toLowerCase() !== offer[on]!.handle) take(offer[on]!)
    else return void (enter && field.current?.form?.requestSubmit())
    e.preventDefault()
    e.stopPropagation()
  }
  const open = offer.length > 0
  useLayoutEffect(() => {
    const e = props.long ? field.current : null
    if (!e) return
    const fit = () => { e.style.height = 'auto'; e.style.height = `${e.scrollHeight}px` }
    // With words kept from before it is there before its sheet is, and has no height yet.
    if (e.scrollHeight) return fit()
    e.style.height = ''
    const later = requestAnimationFrame(fit)
    return () => cancelAnimationFrame(later)
  }, [value])
  // In a dialog Chrome asks to close it before, or without, telling of the key; so from the frame the names are in.
  useLayoutEffect(() => {
    const box = open ? field.current?.closest('dialog') : null, stay = (e: Event) => { e.preventDefault(); close() }
    box?.addEventListener('cancel', stay)
    return () => box?.removeEventListener('cancel', stay)
  }, [open])
  const Field = (props.long ? 'textarea' : 'input') as 'input'   // both have what is asked of it here
  return (
    <span class="soc-naming">
      <Field {...(props.long ? { rows: 1 } : { type: 'text' })} ref={field} aria-label={props.label} placeholder={props.placeholder} maxLength={props.max} value={value} autocomplete="off"
        role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={id} aria-activedescendant={open ? `${id}-${on}` : undefined}
        onInput={(e: { currentTarget: HTMLInputElement }) => { onValue(props.long ? e.currentTarget.value.replace(/\s*\n\s*/g, ' ') : e.currentTarget.value); look() }} onClick={look} onKeyDown={key} onBlur={close} />
      <ul id={id} role="listbox" aria-label="Drivers" class={props.up ? 'up' : undefined} hidden={!open}>
        {offer.map((u, i) => (
          <li key={u.id} id={`${id}-${i}`} role="option" aria-selected={i === on} onPointerDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); take(u) }}>
            <Avatar user={u} size={32} /><span><b>{u.name}</b><small>@{u.handle}{byFile(u) ? ', not told' : ''}</small></span>
          </li>
        ))}
      </ul>
    </span>
  )
}
