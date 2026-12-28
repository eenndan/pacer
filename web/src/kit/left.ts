// A dialog and the page it was opened on, when that page is left (SRV-105). Apart from modal.ts, which every sheet brings: two dialogs need this.

/** Ends a dialog of the page before: taken away and not closed, for closing gives the focus back to what opened it, which is about to go; it went on from there to a neighbour, and not to the
 *  new page's heading (SRV-104 saw it in WebKit). Who listens for its `close` hears it all the same. */
export function leave(d: HTMLDialogElement): void { d.remove(); d.dispatchEvent(new Event('close')) }
/** `f`, once another page has been gone to, by Back or a link, and before that page is drawn: one that is drawn under a modal dialog can give nothing the focus. `popstate` comes before
 *  `hashchange`, which the pages go by (social/SocialApp.tsx), in every browser; what a page writes of itself into the address calls neither. Answers how to leave off. */
export function turned(f: () => void): () => void {
  const at = location.hash, on = (): void => { if (location.hash !== at) f() }, all = ['popstate', 'hashchange']
  for (const e of all) addEventListener(e, on, true)
  return () => { for (const e of all) removeEventListener(e, on, true) }
}
