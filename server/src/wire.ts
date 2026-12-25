// What goes over the wire: arguments by their place (JSON has no `undefined`), and bytes that were sent ahead by their name (PUT /api/blob).
import type { Ctx } from './ctx'
import { Sent, no } from './ctx'
import { sql } from './sql'

export async function argsOf(c: Ctx, req: Request): Promise<unknown[]> {
  if (Number(req.headers.get('content-length') ?? 0) > 8e6) throw no('That is too large.')
  const asked: string[] = [], text = await req.text()
  if (text.length > 8e6) throw no('That is too large.')
  let o: Record<string, unknown>
  try { o = JSON.parse(text || '{}', (_, x: { $blob?: unknown } | null) => { if (x && typeof x === 'object' && typeof x.$blob === 'string') asked.push(x.$blob); return x }) as Record<string, unknown> } catch { throw no('That could not be read.') }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw no('That could not be read.')
  const mine = new Map<string, Sent>()
  for (const key of asked) { const b = await c.one<{ size: number; type: string }>(sql`SELECT size, type FROM blobs WHERE key = ${key} AND user_id = ${c.who} AND used_by IS NULL`); if (b) mine.set(key, new Sent(key, b.size, b.type)) }
  const laid = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(laid)
    if (!x || typeof x !== 'object') return x
    const key = (x as { $blob?: unknown }).$blob
    if (typeof key === 'string') { const b = mine.get(key); if (!b) throw no('The file did not come.'); return b }
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, laid(v)]))
  }
  const out: unknown[] = []
  for (const [i, v] of Object.entries(o)) { if (!/^\d$/.test(i)) throw no('That could not be read.'); out[+i] = laid(v) }
  return out
}
