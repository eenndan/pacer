// A field that is full says so (SRV-101). A browser takes no more letters than `maxlength` and is silent about it: names, captions and stories were posted ending in half a word.
import { toast } from '../kit/toast'

let last: EventTarget | null = null, at = 0, near: EventTarget | null = null, away: (() => void) | null = null
export function sayWhenFull(): void {
  // It is of this field: over the next page it was read as that one's.
  addEventListener('focusout', (e) => { if (e.target === near || e.target === last) { away?.(); away = null } })
  // While a word is put together (a phone's keyboard does so with every one) the field holds it already: it is looked at once it stands.
  addEventListener('compositionend', (e) => { const f = e.target as HTMLInputElement; if (f.value?.length >= f.maxLength) say(f) })
  // And before it is: five texts were written twice by one who learned of it at the last letter.
  addEventListener('input', (e) => {
    const f = e.target as HTMLInputElement, left = f.maxLength - f.value?.length
    if (!(f.maxLength >= 60) || !(e as InputEvent).inputType?.startsWith('insert')) return
    if (left > f.maxLength * 0.3) { if (near === f) near = null } else if (left > 0 && left <= f.maxLength * 0.2 && near !== f) {
      near = f
      // How many are left was wrong by the next word: the line stands while one writes on.
      away = toast(`Almost full: ${f.maxLength} letters at most`, { news: () => document.activeElement === f })   // after a line with Undo, not in its place
    }
  })
  addEventListener('beforeinput', (e) => {
    const f = e.target as HTMLInputElement, more = e.data ?? e.dataTransfer?.getData('text')
    if (more && !e.isComposing && f.value?.length - ((f.selectionEnd ?? 0) - (f.selectionStart ?? 0)) + more.length > f.maxLength) say(f)
  })
}
function say(f: HTMLInputElement): void {
  // A code of six figures is not a text cut short.
  if (!(f.maxLength > 0) || f.inputMode === 'numeric') return
  if (f === last && Date.now() - at < 5000) return
  last = f
  at = Date.now()
  away = toast(`Full: ${f.maxLength} letters at most`, { bad: true })
}
