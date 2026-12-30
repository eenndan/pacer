// Who has a page open, one object a person: what changed for them is told at once, over a WebSocket that sleeps while nothing is said (hibernation).
// It carries names and ids, never what is in them: the page asks again, and is answered by its own rights.
import { DurableObject } from 'cloudflare:workers'
import { nudge } from './push'
import type { Ctx, Env } from './ctx'

/** `names`: collections and lists to ask for again ('messages', 'activity', 'stories', ...). `gone`: laps the reader may see no more. */
export interface Told { names?: string[]; gone?: { all?: string[]; feed?: string[]; following?: string[] }; writing?: { thread: string; who: string } }

export class Live extends DurableObject<Env> {
  override async fetch(): Promise<Response> {
    if (this.ctx.getWebSockets().length >= 20) return new Response(null, { status: 429 })
    const [page, here] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket]
    this.ctx.acceptWebSocket(here)
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    return new Response(null, { status: 101, webSocket: page })
  }
  async tell(m: Told): Promise<void> { const s = JSON.stringify(m); for (const w of this.ctx.getWebSockets()) try { w.send(s) } catch { /* it has just closed */ } }
  /** Signed out everywhere, or gone. */
  async end(): Promise<void> { for (const w of this.ctx.getWebSockets()) w.close(4001, 'signed out') }
  override async webSocketMessage(): Promise<void> { /* pages only listen */ }
  override async webSocketClose(ws: WebSocket, code: number): Promise<void> { try { ws.close(code === 1005 || code === 1006 ? 1000 : code) } catch { /* closed */ } }
}
/** After the answer is out. `who`: user ids; more than 200 are not told one by one (their pages ask when they are looked at again). */
export function tell(c: Ctx, who: Iterable<string>, m: Told): void {
  const all = [...new Set(who)].filter(Boolean).slice(0, 200)
  // And a device where Pacer is closed, if its owner wants that.
  if (all.length && m.names?.includes('activity')) c.later(nudge(c, all))
  if (all.length) c.later(Promise.all(all.map((id) => c.env.LIVE.get(c.env.LIVE.idFromName(id)).tell(m))))
}
