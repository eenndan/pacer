// One line over the page, gone in 4 s (WEB-203): toast('Saved', { action: { label: 'Undo', run } }). A new one takes the last one's place.
import './kit.css'

let box: HTMLElement | null = null, timer = 0
export function toast(text: string, o: { action?: { label: string; run: () => void }; bad?: boolean; ms?: number } = {}): () => void {
  if (!box) {
    box = document.createElement('div')
    box.className = 'k-toasts'
    box.setAttribute('role', 'status')
    box.setAttribute('aria-live', 'polite')
    box.popover = 'manual'   // over an open sheet too: both are in the top layer
    document.body.append(box)
  }
  box.hidePopover?.()
  box.showPopover?.()
  const t = document.createElement('div'), line = document.createElement('span')
  t.className = o.bad ? 'k-toast bad' : 'k-toast'
  line.textContent = text
  t.append(line)
  const end = () => { if (t.isConnected) { t.remove(); box!.hidePopover?.() } }
  if (o.action) {
    const { label, run } = o.action, b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.onclick = () => { end(); run() }
    t.append(b)
  }
  box.replaceChildren(t)
  clearTimeout(timer)
  const wait = () => { timer = window.setTimeout(() => (t.matches(':hover, :focus-within') ? wait() : end()), o.ms ?? (o.action ? 6000 : 4000)) }
  wait()
  return end
}
