// Between the studio's player and whoever records a talk over it (WEB-252): the player's look and what is being drawn, out; a drawing to go on
// showing, back in. Small, so that the studio may import it; the recorder is a chunk of its own.
import { useEffect, useReducer } from 'preact/hooks'
import type { Drawing } from '../compare/drawing'
import type { Look } from '../compare/types'
import { to } from '../social/routes'

export interface Hands { drawing: (d: Drawing | null) => void; drew: (d: Drawing, text: string) => void; show: Drawing | null; /** The pencil was taken up or put down. */ pen: (on: boolean) => void }
let look: Look | null = null, hands: Hands | null = null
const heard = new Set<() => void>()
/** The player's own object, which it goes on writing to. */
export const saw = (l: Look): void => { look = l }
export const lookNow = (): Look | null => look
export const take = (h: Hands | null): void => { hands = h; for (const f of [...heard]) f() }
/** The player's pencil, taken up or put down by a press outside it. */
export const pencil: { current: (() => void) | null } = { current: null }
/** Null: nobody records. */
export function useHands(): Hands | null {
  const [, draw] = useReducer((n: number) => n + 1, 0)
  useEffect(() => { const f = () => draw(0); heard.add(f); return () => void heard.delete(f) }, [])
  return hands
}
/** Where a talk goes that was asked for elsewhere (WEB-268): an answer in a conversation, or to a request for a review. `lap`: it is to be about. */
export type Aim = { to: 'thread'; id: string; re?: string } | { to: 'review'; id: string; lap: string }
const aims = new WeakMap<object, Aim>()
export const aimOf = (st: object): Aim | null => aims.get(st) ?? null
/** Out of the studio's address: `?talk&thread=<id>&re=<message>`, `?talk&review=<id>&lap=<post>`. */
export function aimAt(st: object, q: URLSearchParams): void {
  const thread = q.get('thread'), review = q.get('review'), lap = q.get('lap'), re = q.get('re')
  if (thread) aims.set(st, { to: 'thread', id: thread, ...(re ? { re } : {}) })
  else if (review && lap) aims.set(st, { to: 'review', id: review, lap })
}
/** To the studio, to talk over these laps, the reference first. */
export function talkHref(laps: readonly string[], aim: Aim, atM?: number): string {
  const q = new URLSearchParams(aim.to === 'thread' ? { thread: aim.id, ...(aim.re ? { re: aim.re } : {}) } : { review: aim.id, lap: aim.lap })
  return `${to.compare(...laps)}?talk&${q}${atM === undefined ? '' : `&at=${Math.round(atM)}`}`
}
export const openTalk = (st: import('../compare/store').Studio): void => void import('./TalkBar').then((m) => m.openBar(st), console.error)
