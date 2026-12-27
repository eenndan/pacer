// What goes over the wire: arguments by their place (JSON has no `undefined`), and bytes that were sent ahead by their name (PUT /api/blob).
import type { Ctx } from './ctx'
import { Sent, no } from './ctx'
import { list, sql } from './sql'

/** Of a question: 8 MB, and signed out, where there is nothing long to say, 100 KB. */
const LONG = 8e6, SHORT = 1e5
/** Files in one question; how deep an argument goes. */
const FILES = 8, DEEP = 40

/** The body, read no further than it may be long: a length that is not told, or not true, takes no memory. */
async function textOf(c: Ctx, req: Request, most: number): Promise<string> {
  if (Number(req.headers.get('content-length') ?? 0) > most) throw no('That is too large.')
  const utf8 = new TextDecoder()
  let out = '', n = 0
  if (req.body) for await (const part of req.body as unknown as AsyncIterable<Uint8Array>) {
    n += part.byteLength
    // Read on for a while and keep nothing: refused with half of it still on its way, the connection broke, and with it the next question on it (SRV-77).
    if (n > most) { out = ''; if (n > most + LONG) break } else out += utf8.decode(part, { stream: true })
  }
  if (n > most) throw no('That is too large.')
  c.came = n
  return out + utf8.decode()
}
export async function argsOf(c: Ctx, req: Request): Promise<unknown[]> {
  const text = await textOf(c, req, c.me ? LONG : SHORT)
  let o: unknown
  try { o = JSON.parse(text || '{}') } catch { throw no('That could not be read.') }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw no('That could not be read.')
  const asked = new Set<string>()
  const look = (x: unknown, deep: number): void => {
    if (!x || typeof x !== 'object') return
    // `__proto__` is a name like any other to JSON, and none to whoever copies an object by its names.
    if (deep > DEEP || Object.hasOwn(x, '__proto__')) throw no('That could not be read.')
    const key = (x as { $blob?: unknown }).$blob
    if (typeof key === 'string') { asked.add(key); if (asked.size > FILES) throw no('Those are too many files.'); return }
    for (const v of Array.isArray(x) ? x : Object.values(x)) look(v, deep + 1)
  }
  look(o, 0)
  // One's own, not used yet, and not so old that the clean-up may be at it (cron.ts).
  const mine = new Map((asked.size && c.me ? await c.all<{ key: string; size: number; type: string }>(sql`SELECT key, size, type FROM blobs WHERE key IN ${list(asked)} AND user_id = ${c.who} AND used_by IS NULL AND type <> '' AND at > ${c.now - 3e6}`) : []).map((b) => [b.key, new Sent(b.key, b.size, b.type)]))
  const laid = (x: unknown): unknown => {
    if (!asked.size || !x || typeof x !== 'object') return x
    if (Array.isArray(x)) return x.map(laid)
    const key = (x as { $blob?: unknown }).$blob
    if (typeof key === 'string') { const b = mine.get(key); if (!b) throw no('The file did not come.'); return b }
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, laid(v)]))
  }
  const out: unknown[] = []
  for (const [i, v] of Object.entries(o)) { if (!/^\d$/.test(i)) throw no('That could not be read.'); out[+i] = laid(v) }
  return out
}
