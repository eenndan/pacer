// So often in so long, by person or by address. One statement, so that two at once are both counted.
import { SocialError } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { sql } from './sql'

export async function limit(c: Ctx, what: string, n: number, windowMs: number, whose = c.who || (c.req.headers.get('cf-connecting-ip') ?? 'nobody')): Promise<void> {
  const at = Math.floor(c.now / windowMs), key = `${what}|${whose}|${at}`
  const r = await c.one<{ n: number }>(sql`INSERT INTO limits (key, n, ends_at) VALUES (${key}, 1, ${(at + 1) * windowMs}) ON CONFLICT (key) DO UPDATE SET n = n + 1 RETURNING n`)
  if ((r?.n ?? 0) > n) throw new SocialError('unavailable', 'That was a lot at once. Try again in a while.')
}
