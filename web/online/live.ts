// What the server tells while the page is open: which lists changed, which laps are gone, who writes. It comes back by itself after a break.
import { touch } from '../src/community/store'
import { tellGone } from '../src/social/gone'
import { AS } from './look'
import { OUT, missed, onWho, owner, who } from './seen'
import { changed, keptChanged, talkChanged } from './wire'

export interface Told { names?: string[]; gone?: { all?: string[]; feed?: string[]; following?: string[] }; writing?: { thread: string; who: string } }
const heard = new Set<(m: Told) => void>()
export const onTold = (f: (m: Told) => void): (() => void) => { heard.add(f); return () => void heard.delete(f) }

let ws: WebSocket | null = null, wait = 1000, nth = 0, open = false
/** Which line it is that is open now; 0: none, and nobody says when something changes. */
export const line = (): number => (open ? nth : 0)
export function listen(): void {
  if (AS || ws || !navigator.onLine || !who()) return   // nobody signed in: there is nobody to tell
  ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/live`)
  ws.onopen = () => { wait = 1000; open = true; nth++; talkChanged(); touch('threads') }   // nobody told what was written before it stood: an open conversation went on without it (SRV-101). The bell asks by itself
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
  ws.onclose = (e) => { const was = open; ws = null; open = false; if (e.code === 4001 || !was) void ended(); setTimeout(listen, wait); wait = Math.min(wait * 2, 6e4) }
}
/** This browser was signed out from another one, as somebody does whose phone was taken: what lay open here could be read on, for a page goes on as it is where a session only ran out (SRV-101). Asleep at that moment it hears of it as its line does not come. */
async function ended(): Promise<void> {
  // By whose page it is, not by who reads: another answer may have said first that nobody does.
  if (asking || !owner() || missed() || !navigator.onLine) return
  asking = true
  try {
    const [{ state }, { clean }] = await Promise.all([import('./account'), import('./api')]), out = async () => { const s = await state().catch(() => null); return !!s && !s.me && !!s.ended && !missed() }
    if (!(await out())) return
    // Who shows once more that it is them has another cookie a moment after the old session is gone: asked twice.
    await new Promise((ok) => setTimeout(ok, 3000))
    if (!(await out())) return
    await import('./send').then((m) => m.gone(null)).catch(() => {})
    await clean('#/', async () => sessionStorage.setItem(OUT, '1'))
  } finally { asking = false }
}
let asking = false
/** Signed in or out: the old line was another person's. */
export const again = (): void => { wait = 1000; if (ws) ws.close(); else listen() }
addEventListener('online', listen)
onWho((id) => { again(); if (!id) void ended() })
