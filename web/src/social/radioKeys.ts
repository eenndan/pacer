// The arrows among things of which one is chosen, where they are pictures (SRV-101; kit/controls.tsx has it for words): Tab comes to the chosen one and goes on.
export function radioKeys(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return   // Alt and an arrow go back a page
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=radio]:not(:disabled, [aria-disabled=true])')], i = all.indexOf(e.target as HTMLElement)
  if (!step || i < 0) return
  e.preventDefault()
  const next = all[(i + step + all.length) % all.length]!
  next.focus()
  next.click()
}
/** The one Tab comes to: the chosen, or the first while none of them is. */
export const radioTab = <T,>(all: readonly T[], x: T, on: T): 0 | -1 => (x === (all.includes(on) ? on : all[0]) ? 0 : -1)
