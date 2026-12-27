// From "is blocked" to where that is undone (SRV-101): the link led to the top of the settings, at Dark and Light.
export function toHidden(): void {
  const end = Date.now() + 8000, look = (): void => {
    const d = document.getElementById('st-hidden') as HTMLDetailsElement | null
    if (!d) { if (Date.now() < end) setTimeout(look, 100); return }
    d.open = true
    d.scrollIntoView({ block: 'center' })
    d.querySelector('summary')?.focus({ preventScroll: true })
  }
  setTimeout(look, 50)
}
