// The field one came for has the caret, where there are keys to type with (SRV-104.36): "Write to Robin", a chat, whom to send to; one typed at once and it went nowhere (three people at a desk). Not on a phone, where
// it would open the keyboard over what one came to read.
import type { RefObject } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'

const keys = matchMedia('(hover: hover) and (pointer: fine)')
/** Whether a hand has gone on to something else meanwhile. What only stands there for the page to begin at (a heading, a sheet) gives way, and `from`, which led here. */
const taken = (from?: Element | null): boolean => { const a = document.activeElement; return !!a && a !== document.body && a !== from && a.matches('input, textarea, select, button, a, summary, [contenteditable], [tabindex="0"]') }
/** Put on the field. `when`: it is this one, and it is there. `from`: what had the focus as one set out for it. */
export function useCaret<T extends HTMLElement>(when = true, field?: RefObject<T>, from?: Element | null): RefObject<T> {
  const own = useRef<T>(null), ref = field ?? own
  // Right behind the sheet and the page, which put the focus where they begin as they are drawn, and before anything is seen.
  useLayoutEffect(() => { if (when && keys.matches) queueMicrotask(() => { if (ref.current && !taken(from)) ref.current.focus({ preventScroll: true }) }) }, [when])
  return ref
}
/** What is typed from here on, till it is asked for: on a sheet that has no field yet and leads to one. `first`: the key it began with. */
let typing: (() => string) | null = null
export function heard(first: string): void {
  let q = first
  const key = (e: KeyboardEvent) => { if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { q += e.key; e.preventDefault() } else if (e.key === 'Backspace') q = q.slice(0, -1) }
  addEventListener('keydown', key, true)
  const end = (): string => { clearTimeout(late); removeEventListener('keydown', key, true); typing = null; return q }, late = setTimeout(end, 4000)   // the field did not come
  typing = end
}
/** For the field it leads to, once. */
export const typedSoFar = (): string => typing?.() ?? ''
