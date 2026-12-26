// What a phone does to a sheet that a computer does not (SRV-76): the page under it goes along with a finger, and the keyboard lies over its foot.
import { keepPage } from './drag'
import './kit.css'

/** While a keyboard lies over the page's foot (it moves nothing by itself, WEB-234), `el` has [data-kb], --vh and --vt, the height that is left and
 *  where that begins, and --kb, how far its end is from the window's. */
export function keyboard(el: HTMLElement): () => void {
  const v = visualViewport, set = (k: string, px: number | null) => (px === null ? el.style.removeProperty(k) : el.style.setProperty(k, `${px}px`))
  const fit = () => {
    const on = v!.scale < 1.05 && innerHeight - v!.height > 120
    el.toggleAttribute('data-kb', on)
    set('--vh', on ? v!.height : null)
    set('--vt', on ? v!.offsetTop : null)
    set('--kb', on ? Math.max(0, innerHeight - v!.height - v!.offsetTop) : null)
  }
  v?.addEventListener('resize', fit)
  v?.addEventListener('scroll', fit)
  if (v) fit()
  return () => { v?.removeEventListener('resize', fit); v?.removeEventListener('scroll', fit) }
}

/** `d.showModal()`, for a dialog that is no <Sheet>. */
export function modal(d: HTMLDialogElement): void {
  d.showModal()
  const off = [keepPage(d), keyboard(d)]
  d.addEventListener('close', (e) => { if (e.target === d) for (const f of off.splice(0)) f() })
}
