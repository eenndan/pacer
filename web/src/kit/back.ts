/** The focus back to `from`, as something over the page has gone: but not from where the reader is by then (SRV-105). A dialog's `close` comes after it, on a slow machine half a second, and whoever had pressed Tab meanwhile was
 *  taken back. What stood in it (`of`), or was pressed for it, is no such place. */
export function focusBack(from: Element | null | undefined, of?: Element | null, o: FocusOptions = { preventScroll: true }): void {
  const at = document.activeElement
  if (from?.isConnected && (!at || at === document.body || (of !== document.body && of?.contains(at)))) (from as HTMLElement).focus(o)
}
