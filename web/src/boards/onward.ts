// "Show all" goes with the press. A key's focus goes on by social/keepPlace.ts; after a finger or a voice's double tap it was on nothing, and the voice began again at the top (SRV-97). It goes to the first that is new.
/** `more` shows the rest of the list that stands before the button in its section; at once, or once it has come. */
export function onward(e: { currentTarget: EventTarget | null }, more: () => void | Promise<unknown>): void {
  const button = e.currentTarget as HTMLElement, list = [...button.parentElement!.children].filter((x) => /^[OU]L$/.test(x.tagName) && x.compareDocumentPosition(button) & 4).at(-1), had = new Set(list?.children)
  const go = (left: number): void => {
    const fresh = [...list?.children ?? []].find((x) => !had.has(x)), to = fresh?.querySelector<HTMLElement>('a[href], button')
    // Not where somebody has gone on meanwhile.
    if (to) { if (!document.activeElement || document.activeElement === document.body || document.activeElement === button) to.focus({ preventScroll: true }) }
    else if (left) requestAnimationFrame(() => go(left - 1))
  }
  void Promise.resolve(more()).then(() => go(30), () => {})
}
