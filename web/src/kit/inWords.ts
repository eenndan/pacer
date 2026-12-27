// The words of a slider that moves by itself (SRV-93). A screen reader reads the slider that has the focus each time its words change:
// at each frame, over everything else. So while it has the focus they change on a key, and once it has come to rest: no new words for a second and a half.
// After 0.3 s a film that hesitated, or a busy machine, had it read out in the middle of the lap, up to three times in as many seconds (SRV-94).

const STILL_MS = 1500
/** What each is still to say. Newer words take its place, said at once or not. */
const rest = new WeakMap<Element, ReturnType<typeof setTimeout>>()
let key = -1e9
addEventListener('keydown', () => { key = performance.now() }, true)
export function inWords(el: Element | null | undefined, words: string): void {
  if (!el) return
  const put = () => el.setAttribute('aria-valuetext', words), free = el !== document.activeElement
  clearTimeout(rest.get(el))
  if (free || performance.now() - key < 400) put()
  else rest.set(el, setTimeout(put, STILL_MS))
}
