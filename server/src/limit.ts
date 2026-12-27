// So often in so long, by person or by address. One statement, so that two at once are both counted.
import { SocialError } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { localAt } from './ready'
import { sql } from './sql'

/** Where a request comes from. Cloudflare's edge says it, and refuses a visitor who sends the header along (error 1000; docs/DEPLOY.md, section 0): it is believed
 *  where the edge was, which `cf` shows, a thing no request can bring with it. Without either all are one, with one limit. On a developer's machine whoever
 *  asks may say. Of an IPv6 address the network: one line has 2^64 of them. */
export function addressOf(c: Ctx): string {
  const ip = ((c.req.cf || localAt(c.env, c.req) ? c.req.headers.get('cf-connecting-ip') : null) ?? 'nobody').slice(0, 60).toLowerCase()
  if (!ip.includes(':') || ip.includes('.')) return ip
  const [a = '', b] = ip.split('::'), from = a.split(':').filter(Boolean), to = (b ?? '').split(':').filter(Boolean)
  return [...from, ...(b === undefined ? [] : Array<string>(Math.max(0, 8 - from.length - to.length)).fill('0')), ...to].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':')
}
/** The line it is on, wider than `addressOf`: whoever has one address of such a block often has all of it. For what is counted for one receiver, where few others there want the same. */
export function networkOf(c: Ctx): string {
  const at = addressOf(c), v4 = /^(\d+\.\d+\.\d+)\.\d+$/.exec(at)
  return v4 ? v4[1]! : at.split(':').slice(0, 3).join(':')
}
/** And so often in a day, of what others are told of or have to look at (SRV-91): the limit of an hour or a minute, reached every time, is a flood by the evening. Far above what anybody does by hand.
 *  Default applied 2026-12-26 (docs/SAFETY.md). */
const A_DAY: Readonly<Record<string, number>> = { message: 3000, thread: 100, comment: 600, 'analysis-comment': 600, tie: 1000 }, DAY = 864e5
export async function limit(c: Ctx, what: string, n: number, windowMs: number, whose = c.who || addressOf(c), line = 'That was a lot at once. Try again in a while.'): Promise<void> {
  const at = Math.floor(c.now / windowMs), key = `${what}|${whose}|${at}`
  const r = await c.one<{ n: number }>(sql`INSERT INTO limits (key, n, ends_at) VALUES (${key}, 1, ${(at + 1) * windowMs}) ON CONFLICT (key) DO UPDATE SET n = n + 1 RETURNING n`)
  if ((r?.n ?? 0) > n) throw new SocialError('unavailable', line)
  if (windowMs < DAY && Object.hasOwn(A_DAY, what)) await limit(c, `${what}-day`, A_DAY[what]!, DAY, whose)
}
