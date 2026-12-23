// A long list drawn as far as it was looked at (WEB-148): some rows, and more before their end comes into sight. What was drawn
// stays, so the browser's own search, focus and Back work as in a whole list.

import { useEffect, useRef } from 'preact/hooks'

export function More(props: { more: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  // Made anew after each time, for one still in sight says nothing more.
  useEffect(() => {
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && props.more(), { rootMargin: '1000px' })
    io.observe(box.current!)
    return () => io.disconnect()
  })
  return <div ref={box} aria-hidden="true" />
}
