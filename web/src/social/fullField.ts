// A field that is nearly full says so (SRV-101). A browser takes no more letters than `maxlength` and is silent about it: names, captions and stories were posted ending in half a word.
// It is said in the field itself, at its end, where room is made for it: as a line over the page it lay on the next field, and came for a name that fits.
import './fullField.css'

/** So few are left that it is worth saying: a tenth, from 5 to 20. */
const few = (most: number): number => Math.min(20, Math.max(5, Math.round(most / 10)))
let field: HTMLInputElement | null = null, note: HTMLElement | null = null, aloud: HTMLElement | null = null, was = '', frame = 0, x = 0, y = 0, letters = 0, composing = false

function away(): void {
  cancelAnimationFrame(frame)
  if (field) field.style.paddingInlineEnd = was
  note?.remove(); aloud?.remove()
  field = note = aloud = null
}
/** At the end of the field, wherever that is by now: a sheet slides, a page scrolls, a field grows. */
function place(): void {
  if (!field || !note) return
  if (!field.isConnected) return away()
  // Sent, or a name put in from a list: the page changes the words itself, and tells nobody.
  if (field.value.length !== letters && !composing) { const left = field.maxLength - field.value.length; return left <= few(field.maxLength) ? say(field, left) : away() }
  const r = field.getBoundingClientRect(), n = note.getBoundingClientRect(), to = field.tagName === 'TEXTAREA' ? r.bottom - n.height - 8 : r.top + (r.height - n.height) / 2, side = r.right - n.width - 10
  // By how far it is from there: in a sheet on its way it is held by the sheet, and not by the window.
  x += Math.round(side - n.left); y += Math.round(to - n.top)
  note.style.transform = `translate(${x}px, ${y}px)`
  // Scrolled out of sight the field takes it along: it would lie on what is there now.
  const there = document.elementFromPoint(r.right - 12, to + n.height / 2)
  note.style.visibility = there === field ? '' : 'hidden'
  frame = requestAnimationFrame(place)
}
function say(f: HTMLInputElement, left: number, refused = false): void {
  if (field !== f) {
    away()
    field = f
    was = f.style.paddingInlineEnd
    x = y = 0
    note = document.createElement('span'); note.className = 'ff'; note.setAttribute('aria-hidden', 'true')
    aloud = document.createElement('span'); aloud.className = 'soc-sr'; aloud.setAttribute('role', 'status')
    // In a sheet: what is outside of one is under it.
    ;(f.closest('dialog') ?? document.body).append(note, aloud)
  }
  letters = f.value.length
  const n = note!, full = left <= 0
  n.textContent = full ? `Full: ${f.maxLength}` : `${left} left`
  n.classList.toggle('full', full)
  // Heard when it begins and when it is full, not with every letter.
  if (full || !aloud!.textContent || aloud!.textContent.startsWith('Full')) aloud!.textContent = full ? `Full: ${f.maxLength} letters at most` : `${left} letters left`
  f.style.paddingInlineEnd = `${Math.ceil(n.getBoundingClientRect().width) + 16}px`
  if (refused) { n.classList.remove('no'); void n.offsetWidth; n.classList.add('no') }
  cancelAnimationFrame(frame)
  place()
}
/** A code of six figures is not a text cut short. */
const counts = (f: HTMLInputElement): boolean => f.maxLength >= 20 && f.inputMode !== 'numeric' && typeof f.value === 'string'

export function sayWhenFull(): void {
  addEventListener('focusout', (e) => { if (e.target === field) away() })
  const look = (e: Event) => {
    const f = e.target as HTMLInputElement
    // While a word is put together (a phone's keyboard does so with every one) the field holds more than it will keep.
    if (!counts(f) || (e as InputEvent).isComposing) return
    const left = f.maxLength - f.value.length
    if (left <= few(f.maxLength)) say(f, left); else if (f === field) away()
  }
  addEventListener('input', look)
  addEventListener('compositionstart', () => { composing = true })
  addEventListener('compositionend', (e) => { composing = false; look(e) })
  addEventListener('beforeinput', (e) => {
    const f = e.target as HTMLInputElement, more = e.data ?? e.dataTransfer?.getData('text')
    if (more && !e.isComposing && counts(f) && f.value.length - ((f.selectionEnd ?? 0) - (f.selectionStart ?? 0)) + more.length > f.maxLength) say(f, 0, true)
  })
}
