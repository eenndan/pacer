/** Puts words that change with every picture of a film into `e` (SRV-100). Into the text that is there: `textContent` puts another text in its place, and with that the
 *  browser asks every `:has()` and `:empty` of the style sheets again, and lays the page out. */
export function put(e: Element, words: string): void {
  const t = e.firstChild
  if (t && !t.nextSibling && t.nodeType === 3 && words) { if ((t as Text).data !== words) (t as Text).data = words } else if (e.textContent !== words) e.textContent = words
}
