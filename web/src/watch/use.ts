import { useEffect, useLayoutEffect, useRef, useState, type MutableRef } from 'preact/hooks'

/** Side by side and room for more: a computer's window. */
export const WIDE = '(min-width: 768px) and (min-height: 521px) and (min-aspect-ratio: 1/1)'
export function useMatch(query: string): boolean {
  const [on, set] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query), told = () => set(m.matches)
    told()
    m.addEventListener('change', told)
    return () => m.removeEventListener('change', told)
  }, [query])
  return on
}
/** Asked until there is an answer: without one again after 5, 10, 20 s and so on, a minute at the most, or as soon as the line is back. Nor is there one where
 *  the file of the worker that lays laps over each other did not come. `refused`: any other fault. Returns what ends it. */
export function askUntil(ask: () => Promise<void>, refused: (e: unknown) => void): () => void {
  let on = true, timer = 0, next = 5000
  const go = () => {
    clearTimeout(timer)
    removeEventListener('pacer:back', go)
    ask().catch((e: unknown) => {
      if (!on) return
      if ((e as { code?: string }).code !== 'unavailable') return refused(e)
      timer = window.setTimeout(go, next)
      next = Math.min(2 * next, 60_000)
      addEventListener('pacer:back', go)
    })
  }
  go()
  return () => { on = false; clearTimeout(timer); removeEventListener('pacer:back', go) }
}

/** An element's size, once it has one, and at each change. */
export function useSize(el: MutableRef<HTMLElement | null>): { w: number; h: number } | null {
  const [s, set] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => { const { width: w, height: h } = e!.contentRect; if (w && h) set((was) => (was?.w === w && was.h === h ? was : { w, h })) })
    ro.observe(el.current!)
    return () => ro.disconnect()
  }, [])
  return s
}

/** `TWICE_MS`: from a finger let go to the next one down (kit/Media.tsx, SRV-45). */
const HOLD_MS = 400, TWICE_MS = 200, SLIP = 10
/** The picture's gestures: a tap, two of them, and a press held. Each has a button that does the same. */
export function useTaps(does: { one: () => void; two: (x: number, y: number) => void; hold: (on: boolean) => void }) {
  const now = useRef(does)
  now.current = does
  const s = useRef({ x: 0, y: 0, hold: 0, held: false, two: false, timer: 0 }).current
  const end = () => {
    clearTimeout(s.hold)
    if (s.held) now.current.hold(false)
  }
  useEffect(() => () => { clearTimeout(s.hold); clearTimeout(s.timer) }, [])
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button) return
      s.two = !!s.timer
      clearTimeout(s.timer)
      s.timer = 0
      s.x = e.clientX; s.y = e.clientY; s.held = false
      clearTimeout(s.hold)
      s.hold = window.setTimeout(() => { s.held = true; now.current.hold(true) }, HOLD_MS)
    },
    onPointerMove: (e: PointerEvent) => { if (!s.held && Math.hypot(e.clientX - s.x, e.clientY - s.y) > SLIP) clearTimeout(s.hold) },
    onPointerUp: end, onPointerCancel: end, onPointerLeave: end,
    onContextMenu: (e: Event) => { if (s.held) e.preventDefault() },
    onClick: (e: MouseEvent) => {
      if (s.held) { s.held = false; return }
      // The timer: both came down before the first click was heard (kit/Media.tsx, SRV-77).
      if (s.two || s.timer) { clearTimeout(s.timer); s.timer = 0; s.two = false; return now.current.two(e.clientX, e.clientY) }
      s.timer = window.setTimeout(() => { s.timer = 0; now.current.one() }, TWICE_MS)
    },
  }
}
