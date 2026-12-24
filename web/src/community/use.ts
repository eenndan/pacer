// A page's question about the community (WEB-204): asked again when one of `names` (store.ts collections) changes here or in another tab, when a
// sample driver does something (scenes.ts), and when a lap or a person is gone. What is shown stays until the new answer is there.
import { useEffect, useRef, useState } from 'preact/hooks'
import { onGone } from '../social/gone'
import { lineOf } from '../social/ui'
import { onKept } from './store'

export interface Live<T> { data: T | null; error: string | null; retry: () => void; /** Shows this at once: before a write is kept. */ set: (v: T) => void }
export function useLive<T>(load: () => Promise<T>, deps: unknown[], names: readonly string[] = []): Live<T> {
  const [s, set] = useState<{ data: T | null; error: string | null }>({ data: null, error: null }), now = useRef({ load, turn: 0, ask: () => {} }).current
  now.load = load
  useEffect(() => {
    let there = false
    now.ask = () => {
      const turn = ++now.turn
      now.load().then((data) => { if (turn === now.turn) { there = true; set({ data, error: null }) } }, (e) => { if (turn === now.turn && !there) set({ data: null, error: lineOf(e) }) })
    }
    set((was) => (was.data === null && was.error === null ? was : { data: null, error: null }))
    now.ask()
    const off = [onKept((all) => { if (all.some((n) => n === '~scenes' || names.includes(n))) now.ask() }), onGone(() => now.ask())]
    return () => { now.turn++; for (const f of off) f() }
  }, deps)
  return { ...s, retry: () => now.ask(), set: (data) => set({ data, error: null }) }
}
