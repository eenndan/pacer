// Whether what others said and dropped comes up over a playing lap (WEB-219): one choice for every player, kept in this browser. And one word
// between the bar a reaction is pressed in and the layer it flies up on.
import { useEffect, useState } from 'preact/hooks'
import type { Reaction } from '../community/types'

const KEY = 'pacer.places'
let on = true
try { on = localStorage.getItem(KEY) !== 'off' } catch { /* no storage: shown */ }
const heard = new Set<() => void>()
export function useShown(): [boolean, (v: boolean) => void] {
  const [, draw] = useState(0)
  useEffect(() => { const f = () => draw((n) => n + 1); heard.add(f); return () => void heard.delete(f) }, [])
  return [on, (v) => { on = v; try { localStorage.setItem(KEY, v ? 'on' : 'off') } catch { /* for this page then */ } for (const f of [...heard]) f() }]
}
type Pop = (postId: string, what: Reaction) => void
const layers = new Set<Pop>()
export const onPop = (f: Pop): (() => void) => { layers.add(f); return () => void layers.delete(f) }
export const pop: Pop = (postId, what) => { for (const f of [...layers]) f(postId, what) }
