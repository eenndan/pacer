// What the server tells while the page is open: which lists changed, which laps are gone, who writes. It comes back by itself after a break.
import { touch } from '../src/community/store'
import { tellGone } from '../src/social/gone'
import { AS } from './look'
import { onWho, who } from './seen'
import { changed, keptChanged } from './wire'

export interface Told { names?: string[]; gone?: { all?: string[]; feed?: string[]; following?: string[] }; writing?: { thread: string; who: string } }
const heard = new Set<(m: Told) => void>()
export const onTold = (f: (m: Told) => void): (() => void) => { heard.add(f); return () => void heard.delete(f) }

let ws: WebSocket | null = null, wait = 1000, nth = 0, open = false
/** Which line it is that is open now; 0: none, and nobody says when something changes. */
export const line = (): number => (open ? nth : 0)
export function listen(): void {
  if (AS || ws || !navigator.onLine || !who()) return   // nobody signed in: there is nobody to tell
  ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/live`)
  ws.onopen = () => { wait = 1000; open = true; nth++ }
  ws.onmessage = (e: MessageEvent<string>) => {
    if (e.data === 'pong') return
    const m = JSON.parse(e.data) as Told
    // Of one's own settings the server tells this page too, which sent them.
    if (m.names?.join() === 'kept' && !m.gone) keptChanged()
    else if (m.names || m.gone) changed()
    if (m.names) touch(...m.names)
    if (m.gone) { const a = new Set(m.gone.all), f = new Set(m.gone.feed), w = new Set(m.gone.following); tellGone(({ id }, from) => a.has(id) || (!!from && f.has(id)) || (from === 'following' && w.has(id)), false) }
    for (const g of [...heard]) g(m)
  }
  ws.onclose = () => { ws = null; open = false; setTimeout(listen, wait); wait = Math.min(wait * 2, 6e4) }
}
/** Signed in or out: the old line was another person's. */
export const again = (): void => { wait = 1000; if (ws) ws.close(); else listen() }
addEventListener('online', listen)
onWho(again)
