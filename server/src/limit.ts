// So often in so long, by person or by address. One statement, so that two at once are both counted.
import { SocialError } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { sql } from './sql'

/** Where a request comes from, as Cloudflare writes it over whatever was sent (on a developer's machine nobody does). Of an IPv6 address the network: one line has 2^64 of them. */
export function addressOf(c: Ctx): string {
  const ip = (c.req.headers.get('cf-connecting-ip') ?? 'nobody').slice(0, 60).toLowerCase()
  if (!ip.includes(':') || ip.includes('.')) return ip
  const [a = '', b] = ip.split('::'), from = a.split(':').filter(Boolean), to = (b ?? '').split(':').filter(Boolean)
  return [...from, ...(b === undefined ? [] : Array<string>(Math.max(0, 8 - from.length - to.length)).fill('0')), ...to].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':')
}
export async function limit(c: Ctx, what: string, n: number, windowMs: number, whose = c.who || addressOf(c)): Promise<void> {
  const at = Math.floor(c.now / windowMs), key = `${what}|${whose}|${at}`
  const r = await c.one<{ n: number }>(sql`INSERT INTO limits (key, n, ends_at) VALUES (${key}, 1, ${(at + 1) * windowMs}) ON CONFLICT (key) DO UPDATE SET n = n + 1 RETURNING n`)
  if ((r?.n ?? 0) > n) throw new SocialError('unavailable', 'That was a lot at once. Try again in a while.')
}
