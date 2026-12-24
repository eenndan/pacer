// Between the studio's player and whoever records a talk over it (WEB-252): the player's look and what is being drawn, out; a drawing to go on
// showing, back in. Small, so that the studio may import it; the recorder is a chunk of its own.
import { useEffect, useReducer } from 'preact/hooks'
import type { Drawing } from '../compare/drawing'
import type { Look } from '../compare/types'

export interface Hands { drawing: (d: Drawing | null) => void; drew: (d: Drawing, text: string) => void; show: Drawing | null }
let look: Look | null = null, hands: Hands | null = null
const heard = new Set<() => void>()
/** The player's own object, which it goes on writing to. */
export const saw = (l: Look): void => { look = l }
export const lookNow = (): Look | null => look
export const take = (h: Hands | null): void => { hands = h; for (const f of [...heard]) f() }
/** Null: nobody records. */
export function useHands(): Hands | null {
  const [, draw] = useReducer((n: number) => n + 1, 0)
  useEffect(() => { const f = () => draw(0); heard.add(f); return () => void heard.delete(f) }, [])
  return hands
}
export const openTalk = (st: import('../compare/store').Studio): void => void import('./TalkBar').then((m) => m.openBar(st), console.error)
