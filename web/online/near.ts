// A card's lap, asked for when the card is nearly to be seen: a list of all records there are is no reason to fetch as many laps with their lines (SRV-17).
import { useEffect, useRef, useState } from 'preact/hooks'
import type { LapPost } from '../src/social/contracts'
import { lapsOf } from './reader'

/** Without an id nothing is asked for. */
export function useNear(id: string): [box: { current: HTMLLIElement | null }, post: LapPost | undefined] {
  const box = useRef<HTMLLIElement>(null), [post, set] = useState<LapPost>()
  useEffect(() => {
    if (!id) return
    let on = true
    const look = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) { look.disconnect(); lapsOf([id]).then((m) => on && set(m.get(id)), () => {}) } }, { rootMargin: '600px' })
    if (box.current) look.observe(box.current)
    return () => { on = false; look.disconnect() }
  }, [id])
  return [box, post]
}
