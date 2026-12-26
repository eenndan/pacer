// The words of a slider that moves by itself (SRV-93). A screen reader reads the slider that has the focus each time its words change:
// at each frame, over everything else. So while it has the focus they change on a key, and once it has come to rest.

let rest: ReturnType<typeof setTimeout> | undefined, key = -1e9
addEventListener('keydown', () => { key = performance.now() }, true)
export function inWords(el: Element | null | undefined, words: string, still = 300): void {
  if (!el) return
  const put = () => el.setAttribute('aria-valuetext', words), free = el !== document.activeElement
  if (!free) clearTimeout(rest)
  if (free || performance.now() - key < 400) put()
  else rest = setTimeout(put, still)
}
