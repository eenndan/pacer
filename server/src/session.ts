// The cookie: a random secret the page cannot read; the database has its hash alone.
import { Ctx, type Env, type Me } from './ctx'
import { USER, userOf, type UserRow } from './dress'
import { sql, Sql } from './sql'

export const DAYS = 90
/** So long after signing in it counts as shown who one is. */
export const RECENT = 6e5
/** Over https it has the beginning that a browser takes from this very host alone, for all of it and never in the clear: an address beside it under the same domain cannot lay a
 *  session of its own into somebody's browser (SRV-91). Plain http there is on a developer's machine only (ready.ts `inTheClear`). */
const secured = (req: Request): boolean => new URL(req.url).protocol === 'https:'
const nameFor = (req: Request): string => (secured(req) ? '__Host-pacer_session' : 'pacer_session')
export const hashOf = async (s: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')
/** The same with the host's key: for what is short enough to be tried out by whoever has the database. */
export async function keyed(c: Ctx, s: string): Promise<string> {
  const e = new TextEncoder(), key = await crypto.subtle.importKey('raw', e.encode(c.env.CODE_KEY ?? 'a developer\'s machine'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, e.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export const secret = (bytes = 32): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/[+/=]/g, (x) => ({ '+': '-', '/': '_', '=': '' })[x]!)

const inCookie = (req: Request): string | null => new RegExp(`(?:^|;\\s*)${nameFor(req)}=([\\w-]{20,100})`).exec(req.headers.get('cookie') ?? '')?.[1] ?? null
export async function whoAsks(env: Env, req: Request, exec: Pick<ExecutionContext, 'waitUntil'>): Promise<Ctx> {
  const token = inCookie(req), out = new Ctx(env, null, req, exec)
  if (!token) return out
  const id = await hashOf(token), r = await out.one<UserRow & { staff: number; used_at: number; made_at: number; narrow: number; banned_at: number | null }>(sql`SELECT ${new Sql(USER.split(', ').map((x) => `u.${x}`).join(', '), [])}, u.staff, u.banned_at, s.made_at, s.used_at, s.narrow FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ${id} AND s.ends_at > ${out.now}`)
  if (!r) return out
  const me: Me = { id: r.id, user: userOf(r), staff: !!r.staff }, c = new Ctx(env, me, req, exec, id)
  c.cost.push(...out.cost)
  // Nobody everywhere but where `shut` is asked for.
  if (r.banned_at !== null || r.narrow) { if (r.made_at > c.now - RECENT) out.shut = c; return out }
  if (c.now - r.used_at > 36e5) c.later(c.run(sql`UPDATE sessions SET used_at = ${c.now}, ends_at = ${c.now + DAYS * 864e5} WHERE id = ${id}`))
  return c
}
/** Signs `userId` in: the header for the answer. `at`: when they showed who they are, if that was not just now. `narrow`: for nothing but taking everything out and closing. */
export async function begin(c: Ctx, userId: string, { at = c.now, narrow = false } = {}): Promise<string> {
  const token = secret(), lasts = narrow ? RECENT : DAYS * 864e5
  await c.run(sql`INSERT INTO sessions (id, user_id, made_at, used_at, ends_at, device, narrow) VALUES (${await hashOf(token)}, ${userId}, ${at}, ${c.now}, ${c.now + lasts}, ${(c.req.headers.get('user-agent') ?? '').slice(0, 200)}, ${narrow ? 1 : 0})`)
  return cookie(c, token, lasts / 1000)
}
export const cookie = (c: Ctx, token: string, maxAge: number): string => `${nameFor(c.req)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secured(c.req) ? '; Secure' : ''}`
/** A method that signs in or out answers with this: its value, and the cookie beside it. */
export class WithCookie { constructor(readonly value: unknown, readonly cookie: string) {} }
