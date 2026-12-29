/** The focus back to `from`, as something over the page has gone: but not from where the reader is by then (SRV-105). A dialog's `close` comes after it, on a slow machine half a second, and whoever had pressed Tab meanwhile was
 *  taken back. What stood in it (`of`), or was pressed for it, is no such place. */
export function focusBack(from: Element | null | undefined, of?: Element | null, o: FocusOptions = { preventScroll: true }): void {
  const at = document.activeElement
  if (from?.isConnected && (!at || at === document.body || (of !== document.body && of?.contains(at)))) (from as HTMLElement).focus(o)
}

/** The focus to `to`, on a page that comes in under a sheet of the page before: that is modal for a moment more, and nothing under it is given the focus. Asked for once, the card one had come from never had it,
 *  and who goes by keys began at the top of Home again (SRV-94). Then again as soon as the sheet is gone, before the page's heading is offered it (SocialApp.tsx `land`). */
export function focusUnder(to: HTMLElement | null | undefined, o: FocusOptions = { preventScroll: true }): void {
  to?.focus(o)
  const over = () => document.querySelector('dialog[open]')
  if (!to || document.activeElement === to || !over()) return
  const seen = new MutationObserver(() => {
    if (over()) return   // of several the last
    seen.disconnect()
    focusBack(to, null, o)
  })
  seen.observe(document.documentElement, { childList: true, subtree: true, attributeFilter: ['open'] })
  setTimeout(() => seen.disconnect(), 1000)
}
